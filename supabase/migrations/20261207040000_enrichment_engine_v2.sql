/*
  # Enrichment engine v2 — grounded website facts reach profiles, under a policy

  WHAT WAS WRONG (measured on the live database, 2026-12-07)

  - 14,841 public listings; 14,276 show a description under 80 characters
    ("library", "university in Tanzania"); 14,811 have no About.
  - The extractor had read 377 descriptions and ~1,900 other facts off
    businesses' own websites. Zero became proposals, ever: the executor used the
    auto-apply bar (80) as the bar for proposing, and every fact scored a flat 30.
  - 1,647 jobs died on "Invalid gzip header", 673 on a duplicate-evidence bug,
    400 hung until the sweeper released them.
  - ~3,400 jobs a week re-ran businesses with no website, which have nothing for
    the text pass to read.

  The executor fixes (grounding.ts, safeFetch.ts, enrich-business) ship with
  this. Here:

    1. business_evidence.evidence_excerpt — the verbatim passage behind a fact,
       for the reviewer.
    2. business_enrichment_settings — ONE row: the platform's publication policy
       for UNCLAIMED listings, pause switch and spend caps. Admin-only.
    3. auto_apply_due_proposals — one new branch: on an UNCLAIMED listing, a
       text fact from an approved source, at or above the policy confidence,
       applies ONLY when the live field is empty or a stub, and only up to a
       daily cap. It never overwrites real text, never touches a claimed or
       claim-pending listing, and is OFF until an admin switches it on.
    4. queue_due_enrichment_businesses — websites with thin profiles first; one
       catch-up pass for every website under engine v2; everything else waits
       `refresh_days` instead of 7.
    5. enrichment_overview() — the numbers the admin card shows, from real rows.

  Re-runnable: every statement is IF NOT EXISTS / CREATE OR REPLACE / ON
  CONFLICT DO NOTHING.
*/

-- ═══════════════════════════════════════════════════════════════════════
-- 1. THE QUOTE BEHIND A FACT
-- ═══════════════════════════════════════════════════════════════════════
alter table public.business_evidence
  add column if not exists evidence_excerpt text;

comment on column public.business_evidence.evidence_excerpt is
  'Verbatim passage from the source that states the value, checked against the fetched page (enrichment/grounding.ts). Reviewer-facing; capped at 600 characters by the executor.';

-- ═══════════════════════════════════════════════════════════════════════
-- 2. THE POLICY
-- ═══════════════════════════════════════════════════════════════════════
create table if not exists public.business_enrichment_settings (
  id boolean primary key default true check (id),
  paused boolean not null default false,
  auto_publish_enabled boolean not null default false,
  auto_publish_fields text[] not null default array['description','tagline','about'],
  auto_publish_sources text[] not null default array['official_website'],
  auto_publish_min_confidence integer not null default 70
    check (auto_publish_min_confidence between 50 and 100),
  stub_length integer not null default 80 check (stub_length between 0 and 400),
  max_auto_publish_per_day integer not null default 300
    check (max_auto_publish_per_day between 0 and 5000),
  ai_daily_call_cap integer not null default 400 check (ai_daily_call_cap between 0 and 20000),
  refresh_days integer not null default 30 check (refresh_days between 7 and 365),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  -- Only text fields the write core already accepts, and never contact or
  -- identity fields: a phone number is not something to publish unreviewed.
  constraint business_enrichment_settings_fields_check check (
    auto_publish_fields <@ array['description','tagline','about','business_type','service_area']
  )
);

comment on table public.business_enrichment_settings is
  'One row. The platform''s enrichment policy for UNCLAIMED listings (there is no owner to ask). Claimed listings follow their owner''s business_sync_preferences. Edited in Admin → Enrichment.';

insert into public.business_enrichment_settings (id) values (true)
on conflict (id) do nothing;

alter table public.business_enrichment_settings enable row level security;

drop policy if exists business_enrichment_settings_admin_read on public.business_enrichment_settings;
create policy business_enrichment_settings_admin_read on public.business_enrichment_settings
  for select to authenticated using (public.is_admin());

drop policy if exists business_enrichment_settings_admin_update on public.business_enrichment_settings;
create policy business_enrichment_settings_admin_update on public.business_enrichment_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.business_enrichment_settings from anon;
grant select, update on public.business_enrichment_settings to authenticated;

-- Stamp who changed the policy, server-side.
create or replace function public.stamp_enrichment_settings()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  new.id := true;
  return new;
end $$;

drop trigger if exists stamp_enrichment_settings on public.business_enrichment_settings;
create trigger stamp_enrichment_settings
  before update on public.business_enrichment_settings
  for each row execute function public.stamp_enrichment_settings();

-- ═══════════════════════════════════════════════════════════════════════
-- 3. AUTO-APPLY: one new branch for unclaimed text
-- ═══════════════════════════════════════════════════════════════════════
/*
  Same signature as 20260913040000, so CREATE OR REPLACE is a true replace.
  Everything that version did is restated unchanged; the only addition is the
  block marked PLATFORM TEXT POLICY.
*/
CREATE OR REPLACE FUNCTION public.auto_apply_due_proposals(p_business uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_pref public.business_sync_preferences;
  v_policy public.business_enrichment_settings;
  v record;
  v_flag boolean;
  v_claim text;
  v_count integer := 0;
  v_live text;
  v_today integer;
BEGIN
  SELECT claim_status INTO v_claim FROM public.businesses WHERE id = p_business;
  IF NOT FOUND THEN RETURN 0; END IF;
  SELECT * INTO v_pref FROM public.business_sync_preferences WHERE business_id = p_business;
  IF NOT FOUND THEN
    IF v_claim = 'unclaimed' THEN
      v_pref.sync_enabled := true;
      v_pref.auto_apply_hours := false;
      v_pref.auto_apply_source_images := true;
      v_pref.auto_apply_discovery_fields := false;
      v_pref.notify_on_change := false;
      v_pref.approval_threshold := 60;
      v_pref.confirm_24_hours := false;
    ELSE
      RETURN 0;
    END IF;
  END IF;
  IF v_pref.sync_enabled = false THEN RETURN 0; END IF;

  SELECT * INTO v_policy FROM public.business_enrichment_settings WHERE id = true;

  FOR v IN
    SELECT id, field_name, proposed_value, confidence, source_id, source_url, evidence_id
      FROM public.business_change_proposals
     WHERE business_id = p_business AND status = 'pending'
     ORDER BY confidence DESC
  LOOP
    -- ── PLATFORM TEXT POLICY (unclaimed listings only) ─────────────────
    IF v_claim = 'unclaimed'
       AND v_policy.id IS NOT NULL
       AND v_policy.auto_publish_enabled
       AND NOT v_policy.paused
       AND v.field_name = ANY (v_policy.auto_publish_fields)
    THEN
      IF v.evidence_id IS NULL THEN CONTINUE; END IF;
      IF v.source_id IS NULL OR NOT (v.source_id = ANY (v_policy.auto_publish_sources)) THEN CONTINUE; END IF;
      IF v.confidence < v_policy.auto_publish_min_confidence THEN CONTINUE; END IF;

      -- Read the LIVE value, not the proposal's snapshot: only an empty field
      -- or a stub may be filled. Real text is a human's job to replace.
      -- Field name is constrained by the settings CHECK; quote_ident anyway.
      EXECUTE format('select %I::text from public.businesses where id = $1', v.field_name)
         INTO v_live USING p_business;
      IF length(btrim(coalesce(v_live, ''))) >= v_policy.stub_length THEN CONTINUE; END IF;

      SELECT count(*) INTO v_today
        FROM public.business_change_proposals
       WHERE auto_applied
         AND note = 'Auto-published by platform enrichment policy (unclaimed listing)'
         AND reviewed_at >= date_trunc('day', now());
      IF v_today >= v_policy.max_auto_publish_per_day THEN CONTINUE; END IF;

      UPDATE public.business_change_proposals
         SET status = 'approved', reviewed_at = now(), auto_applied = true,
             note = 'Auto-published by platform enrichment policy (unclaimed listing)'
       WHERE id = v.id;
      PERFORM public._apply_proposal_write(v.id);
      v_count := v_count + 1;
      CONTINUE;
    END IF;
    -- ────────────────────────────────────────────────────────────────────

    IF v.field_name = 'opening_hours' THEN v_flag := v_pref.auto_apply_hours;
    ELSIF v.field_name IN ('logo_url','image_url') THEN v_flag := v_pref.auto_apply_source_images;
    ELSE v_flag := v_pref.auto_apply_discovery_fields;
    END IF;

    IF v.field_name = 'opening_hours'
       AND v_pref.confirm_24_hours
       AND v.proposed_value ~* '24\s*/\s*7|24[\s-]*hours|always open'
    THEN
      IF v.evidence_id IS NULL THEN CONTINUE; END IF;
      UPDATE public.business_change_proposals
         SET status = 'approved', reviewed_at = now(), auto_applied = true,
             note = 'Auto-applied by owner preference'
       WHERE id = v.id;
      PERFORM public._apply_proposal_write(v.id);
      v_count := v_count + 1;
      CONTINUE;
    END IF;

    IF NOT v_flag THEN CONTINUE; END IF;

    IF v.field_name IN ('logo_url','image_url') AND v_claim = 'unclaimed' THEN
      IF v.confidence < 60 THEN CONTINUE; END IF;
    ELSE
      IF v.confidence < v_pref.approval_threshold THEN CONTINUE; END IF;
    END IF;

    IF v.evidence_id IS NULL THEN CONTINUE; END IF;

    UPDATE public.business_change_proposals
       SET status = 'approved', reviewed_at = now(), auto_applied = true,
           note = CASE WHEN v_claim = 'unclaimed'
                  THEN 'Auto-applied by platform (unclaimed listing)'
                  ELSE 'Auto-applied by owner preference' END
     WHERE id = v.id;

    PERFORM public._apply_proposal_write(v.id);
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.auto_apply_due_proposals(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_apply_due_proposals(uuid) TO service_role;

-- ═══════════════════════════════════════════════════════════════════════
-- 4. THE QUEUE: websites with thin profiles first
-- ═══════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.queue_due_enrichment_businesses(p_max integer DEFAULT 20)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_inserted integer;
  v_refresh interval;
  v_paused boolean;
BEGIN
  SELECT make_interval(days => coalesce(refresh_days, 30)), coalesce(paused, false)
    INTO v_refresh, v_paused
    FROM public.business_enrichment_settings WHERE id = true;
  v_refresh := coalesce(v_refresh, interval '30 days');
  IF coalesce(v_paused, false) THEN RETURN 0; END IF;

  WITH eligible AS (
    SELECT b.id, b.updated_at,
           (b.opening_hours IS NULL AND b.hours IS NULL) AS no_hours,
           (b.hours_last_verified IS NULL OR b.hours_last_verified < now() - interval '30 days') AS hours_stale,
           (coalesce(btrim(b.website), '') <> '') AS has_site,
           (length(btrim(coalesce(b.description, ''))) < 80) AS thin
      FROM public.businesses b
      LEFT JOIN public.business_sync_preferences p ON p.business_id = b.id
     WHERE b.is_listable
       AND coalesce(b.removal_status, 'none') <> 'removed'
       AND coalesce(p.sync_enabled, true)
  ),
  due AS (
    -- Hours: unchanged, including the 45-day politeness window toward OSM.
    SELECT e.id AS business_id,
           'hours_resolution'::text AS job_type,
           CASE WHEN e.no_hours THEN 'hours never set'
                ELSE 'hours last verified over 30 days ago' END AS reason,
           40 AS priority,
           '{"sources": ["openstreetmap"]}'::jsonb AS payload,
           e.updated_at
      FROM eligible e
     WHERE (e.no_hours OR e.hours_stale)
       AND NOT EXISTS (
         SELECT 1 FROM public.business_enrichment_jobs j
          WHERE j.business_id = e.id AND j.job_type = 'hours_resolution'
            AND j.status = 'succeeded' AND j.finished_at > now() - interval '45 days')

    UNION ALL

    -- The general pass. A website with a thin profile goes first (30); any
    -- website not yet read by engine v2 gets one catch-up pass; everything
    -- else waits refresh_days, because without a website there is little new
    -- for the text pass to find.
    SELECT e.id,
           'enrichment'::text,
           CASE WHEN e.has_site AND e.thin THEN 'website, thin profile'
                WHEN e.has_site THEN 'website refresh'
                ELSE 'rolling refresh pass' END,
           CASE WHEN e.has_site AND e.thin THEN 30
                WHEN e.has_site THEN 45
                ELSE 55 END,
           '{"ai_resolver": true, "engine": 2}'::jsonb,
           e.updated_at
      FROM eligible e
     WHERE NOT EXISTS (
       SELECT 1 FROM public.business_enrichment_jobs j
        WHERE j.business_id = e.id AND j.job_type = 'enrichment'
          AND j.status = 'succeeded'
          AND (
            -- every business rests at least a week between passes
            j.finished_at > now() - interval '7 days'
            -- and refresh_days after a pass that counts: any pass for a
            -- business without a website, an engine-v2 pass for one with one
            OR (j.finished_at > now() - v_refresh
                AND (NOT e.has_site OR (j.payload->>'engine') = '2'))
          ))
  ),
  fresh AS (
    SELECT d.* FROM due d
     WHERE NOT EXISTS (
       SELECT 1 FROM public.business_enrichment_jobs a
        WHERE a.business_id = d.business_id AND a.job_type = d.job_type
          AND a.status IN ('queued', 'running'))
     ORDER BY d.priority, d.updated_at
     LIMIT p_max
  )
  INSERT INTO public.business_enrichment_jobs
    (business_id, job_type, status, priority, payload, queue_reason, run_at)
  SELECT f.business_id, f.job_type, 'queued', f.priority, f.payload, f.reason, now()
    FROM fresh f
  ON CONFLICT (business_id, job_type) WHERE status IN ('queued','running') DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END $$;
REVOKE ALL ON FUNCTION public.queue_due_enrichment_businesses(integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.queue_due_enrichment_businesses(integer) TO service_role;

/*
  Jobs already queued under v1 (5,475 measured) carry no engine marker and sit
  in priority order 50. Lift the website ones with thin profiles to the front
  so the catch-up starts with the listings it can actually improve. Touches
  only queued rows; re-running it moves nothing further.
*/
update public.business_enrichment_jobs j
   set priority = 30,
       payload = j.payload || '{"engine": 2}'::jsonb,
       queue_reason = 'website, thin profile'
  from public.businesses b
 where b.id = j.business_id
   and j.status = 'queued'
   and j.job_type = 'enrichment'
   and j.priority <> 30
   and coalesce(btrim(b.website), '') <> ''
   and length(btrim(coalesce(b.description, ''))) < 80;

-- ═══════════════════════════════════════════════════════════════════════
-- 5. THE NUMBERS THE ADMIN CARD SHOWS
-- ═══════════════════════════════════════════════════════════════════════
create or replace function public.enrichment_overview()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'listable',            (select count(*) from businesses where is_listable),
    'unclaimed',           (select count(*) from businesses where is_listable and claim_status = 'unclaimed'),
    'thin_description',    (select count(*) from businesses where is_listable and length(btrim(coalesce(description,''))) < 80),
    'no_about',            (select count(*) from businesses where is_listable and coalesce(btrim(about),'') = ''),
    'with_website',        (select count(*) from businesses where is_listable and coalesce(btrim(website),'') <> ''),
    'website_thin',        (select count(*) from businesses where is_listable and coalesce(btrim(website),'') <> ''
                                                     and length(btrim(coalesce(description,''))) < 80),
    'pending_text',        (select count(*) from business_change_proposals
                             where status = 'pending' and field_name in ('description','tagline','about','business_type','service_area','employees')),
    'pending_total',       (select count(*) from business_change_proposals where status = 'pending'),
    'auto_published_today',(select count(*) from business_change_proposals
                             where note = 'Auto-published by platform enrichment policy (unclaimed listing)'
                               and reviewed_at >= date_trunc('day', now())),
    'auto_published_7d',   (select count(*) from business_change_proposals
                             where note = 'Auto-published by platform enrichment policy (unclaimed listing)'
                               and reviewed_at >= now() - interval '7 days'),
    'reviewed_text_7d',    (select count(*) from business_change_proposals
                             where not auto_applied and status in ('approved','rejected')
                               and field_name in ('description','tagline','about','business_type','service_area')
                               and reviewed_at >= now() - interval '7 days'),
    'grounded_evidence_7d',(select count(*) from business_evidence
                             where evidence_excerpt is not null and observed_at >= now() - interval '7 days'),
    'jobs_24h',            (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
                              select status, count(*) n from business_enrichment_jobs
                               where coalesce(finished_at, created_at) >= now() - interval '24 hours'
                               group by status) s),
    'queued',              (select count(*) from business_enrichment_jobs where status = 'queued'),
    'ai_calls_today',      (select coalesce(sum(llm_calls), 0) from business_enrichment_jobs
                             where finished_at >= date_trunc('day', now() at time zone 'utc')),
    'tokens_7d',           (select jsonb_build_object(
                                'input', coalesce(sum(llm_input_tokens), 0),
                                'output', coalesce(sum(llm_output_tokens), 0),
                                'measured_jobs', count(llm_calls),
                                'unmeasured_jobs', count(*) - count(llm_calls))
                              from business_enrichment_jobs
                             where job_type = 'enrichment' and status = 'succeeded'
                               and finished_at >= now() - interval '7 days'),
    'top_failures_7d',     (select coalesce(jsonb_agg(f), '[]'::jsonb) from (
                              select left(error, 120) as error, count(*) as n from business_enrichment_jobs
                               where status = 'failed' and finished_at >= now() - interval '7 days'
                               group by 1 order by 2 desc limit 5) f),
    'settings',            (select to_jsonb(s) - 'id' from business_enrichment_settings s where id = true)
  ) into v;
  return v;
end $$;
revoke all on function public.enrichment_overview() from public, anon;
grant execute on function public.enrichment_overview() to authenticated;
