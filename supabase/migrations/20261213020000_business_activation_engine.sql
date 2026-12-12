-- Business Activation engine, phases 2 and 3: contact intelligence and email campaigns.
--
-- Builds on what exists rather than beside it:
--   businesses                 one row per business; the relationship record
--   business_evidence          where each contact came from (source, date)
--   business_contact_findings  contacts the sweep read from websites and Instagram
--   claimreach_outreach        the message ledger (one row per message)
--   claimreach_suppressions    opt-outs, keyed by CONTACT so they follow the person
--
-- New here:
--   activation_contacts        view: one row per business with its contact status
--   activation_campaigns       a campaign: audience, steps, cap, approval
--   activation_enrollments     a business in a campaign; ONE active per business, ever
--   activation_events          append-only timeline for every business
--
-- Nothing here sends. activation-run (an edge function) sends, and only when:
--   the activation_outreach flag is on, email_outreach_enabled is on, the
--   campaign was approved by an admin and is running, and the database's own
--   send-time checks (activation_reserve) pass.
--
-- Statuses that can be worked out are never stored: "claimed" is read from
-- businesses.claim_status, "claim started" from business_claims.

-- ── The switch ──────────────────────────────────────────────────────────────

insert into public.feature_flags (key, enabled, label, description, default_when_unreachable)
values ('activation_outreach', false, 'Business activation outreach',
        'Lets approved, running activation campaigns send email. Off stops every campaign at once.',
        false)
on conflict (key) do nothing;

-- ── Contact intelligence ────────────────────────────────────────────────────

create index if not exists idx_claimreach_outreach_campaign_day
  on public.claimreach_outreach (campaign_id, created_at);
create index if not exists idx_claimreach_outreach_provider
  on public.claimreach_outreach (provider_message_id) where provider_message_id is not null;
create index if not exists idx_claimreach_suppressions_contact
  on public.claimreach_suppressions (lower(contact));
create index if not exists idx_claimreach_suppressions_business
  on public.claimreach_suppressions (business_id);

/*
 * One row per business. The email a campaign may use must have a recorded
 * source (§7 of the ClaimReach rules): either the listing's own email with an
 * evidence row naming where it was found, or an email the contact sweep read
 * from the business's own website or Instagram. A listing email with no
 * recorded source is shown, but is never sendable.
 *
 * contact_status:
 *   claimed      the business is owned; no claim outreach
 *   suppressed   it has a sourced email, but that email or business opted out
 *   ready        a sourced email nobody has opted out
 *   unverified   some way to reach it, but no sourced email
 *   missing      nothing at all
 */
create or replace view public.activation_contacts as
select
  b.id                      as business_id,
  b.name,
  b.username,
  b.category,
  b.location,
  b.source_name,
  b.claim_status,
  b.created_at,
  (coalesce(b.source_name, '') <> 'Wikidata')                           as owner_run,
  nullif(lower(btrim(b.email)), '')                                     as listing_email,
  em.email,
  em.email_source_url,
  em.email_seen_at,
  em.email_origin,
  coalesce(em.email_verified, false)                                    as email_verified,
  (coalesce(btrim(b.phone), '') <> '' or ph.found)                      as has_phone,
  (coalesce(btrim(b.whatsapp), '') <> '' or wa.found)                   as has_whatsapp,
  (coalesce(b.social_links::text, '') ilike '%instagram%')              as has_instagram,
  (coalesce(btrim(b.website), '') <> '')                                as has_website,
  coalesce(sup.suppressed, false)                                       as suppressed,
  case
    when b.claim_status = 'claimed' then 'claimed'
    when em.email is not null and coalesce(sup.suppressed, false) then 'suppressed'
    when em.email is not null then 'ready'
    when coalesce(btrim(b.email), '') <> '' or coalesce(btrim(b.phone), '') <> ''
      or coalesce(btrim(b.whatsapp), '') <> ''
      or coalesce(b.social_links::text, '') ilike '%instagram%'
      or ph.found or wa.found then 'unverified'
    else 'missing'
  end                                                                    as contact_status
from public.businesses b
left join lateral (
  select x.email, x.email_source_url, x.email_seen_at, x.email_origin, x.email_verified
    from (
      select lower(btrim(b.email)) as email, e.source_url as email_source_url,
             e.observed_at as email_seen_at, 'listing'::text as email_origin,
             (e.status in ('owner_confirmed', 'admin_verified')) as email_verified, 1 as pri
        from public.business_evidence e
       where e.business_id = b.id
         and e.field_name = 'email'
         and coalesce(btrim(b.email), '') <> ''
         and lower(btrim(e.field_value)) = lower(btrim(b.email))
         and e.status in ('owner_confirmed','admin_verified','source_confirmed','multiple_sources','single_source')
         and coalesce(btrim(e.source_url), '') <> ''
         and e.superseded_at is null
      union all
      select lower(btrim(f.value)), f.source_url, f.found_at, 'finding', false, 2
        from public.business_contact_findings f
       where f.business_id = b.id
         and f.kind = 'email'
         and coalesce(btrim(f.value), '') <> ''
         and coalesce(btrim(f.source_url), '') <> ''
    ) x
   order by x.pri, x.email_seen_at desc nulls last
   limit 1
) em on true
left join lateral (
  select true as found from public.business_contact_findings f
   where f.business_id = b.id and f.kind = 'phone' limit 1
) ph on true
left join lateral (
  select true as found from public.business_contact_findings f
   where f.business_id = b.id and f.kind = 'whatsapp' limit 1
) wa on true
left join lateral (
  select true as suppressed from public.claimreach_suppressions s
   where (s.business_id = b.id or (em.email is not null and lower(s.contact) = em.email))
     and (s.channel is null or s.channel in ('email', 'any'))
     and (s.expires_at is null or s.expires_at > now())
   limit 1
) sup on true
where b.is_listable;

-- Read only through the staff-checked functions below.
revoke all on public.activation_contacts from public, anon, authenticated;

-- ── Campaigns ───────────────────────────────────────────────────────────────

create table if not exists public.activation_campaigns (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(btrim(name)) between 1 and 120),
  description  text,
  channel      text not null default 'email' check (channel in ('email')),
  /*
   * Who is in it. owner_run_only defaults to true: the founder's decision of
   * 12 December 2026 was owner-run listings only, Wikidata institutions out.
   * {owner_run_only: bool, categories: text[], locations: text[]}
   */
  audience     jsonb not null default '{"owner_run_only": true}'::jsonb,
  /* [{day: int, template: text}], day 0 first, ascending. */
  steps        jsonb not null default
    '[{"day":0,"template":"introduction"},{"day":3,"template":"reminder"},{"day":7,"template":"benefits"},{"day":14,"template":"explore"},{"day":30,"template":"final"}]'::jsonb,
  daily_cap    integer not null default 25 check (daily_cap between 1 and 300),
  status       text not null default 'draft'
               check (status in ('draft', 'approved', 'running', 'paused', 'finished')),
  approved_by  uuid references auth.users(id),
  approved_at  timestamptz,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Nothing past draft without a named approver.
  constraint activation_campaign_approved check (status = 'draft' or approved_by is not null),
  constraint activation_campaign_steps_array check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 8)
);

/*
 * Guard: changing WHO is contacted or WHAT they receive sends the campaign
 * back to draft, so an approval always covers what will actually be sent.
 * The approver is always the person making the change, never a value supplied
 * in the row.
 */
create or replace function public.activation_campaign_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    if (new.audience is distinct from old.audience
        or new.steps is distinct from old.steps
        or new.channel is distinct from old.channel)
       and old.status <> 'draft' then
      if old.status = 'running' then
        raise exception 'Pause the campaign before changing who it reaches or what it sends.'
          using errcode = '22023';
      end if;
      new.status := 'draft';
      new.approved_by := null;
      new.approved_at := null;
    end if;
    if new.approved_by is distinct from old.approved_by and new.approved_by is not null then
      new.approved_by := coalesce(auth.uid(), new.approved_by);
      new.approved_at := now();
    end if;
    if old.status = 'finished' and new.status <> 'finished' then
      raise exception 'A finished campaign cannot be restarted. Create a new one.'
        using errcode = '22023';
    end if;
  else
    new.status := 'draft';
    new.approved_by := null;
    new.approved_at := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_activation_campaign_guard on public.activation_campaigns;
create trigger trg_activation_campaign_guard
  before insert or update on public.activation_campaigns
  for each row execute function public.activation_campaign_guard();

alter table public.activation_campaigns enable row level security;
drop policy if exists activation_campaigns_staff_read on public.activation_campaigns;
create policy activation_campaigns_staff_read on public.activation_campaigns
  for select to authenticated using (public.is_staff());
drop policy if exists activation_campaigns_admin_write on public.activation_campaigns;
create policy activation_campaigns_admin_write on public.activation_campaigns
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ── Enrollments ─────────────────────────────────────────────────────────────

create table if not exists public.activation_enrollments (
  id            uuid primary key default gen_random_uuid(),
  campaign_id   uuid not null references public.activation_campaigns(id) on delete cascade,
  business_id   uuid not null references public.businesses(id) on delete cascade,
  contact       text not null,
  step          integer not null default 0,         -- index of the NEXT step to send
  attempts      integer not null default 0,         -- failed sends of the current step
  state         text not null default 'active' check (state in ('active', 'completed', 'stopped')),
  stop_reason   text,
  started_at    timestamptz,                        -- first successful send; steps count from here
  next_due_at   timestamptz not null default now(),
  last_sent_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (campaign_id, business_id)
);

-- Two campaigns, or two agents, can never work the same business at once.
create unique index if not exists uniq_activation_one_active_per_business
  on public.activation_enrollments (business_id) where state = 'active';
create index if not exists idx_activation_enrollments_due
  on public.activation_enrollments (next_due_at) where state = 'active';

alter table public.activation_enrollments enable row level security;
drop policy if exists activation_enrollments_staff_read on public.activation_enrollments;
create policy activation_enrollments_staff_read on public.activation_enrollments
  for select to authenticated using (public.is_staff());

alter table public.claimreach_outreach
  add column if not exists enrollment_id uuid references public.activation_enrollments(id) on delete set null,
  add column if not exists step integer;

-- ── Timeline ────────────────────────────────────────────────────────────────

create table if not exists public.activation_events (
  id             bigint generated always as identity primary key,
  business_id    uuid references public.businesses(id) on delete cascade,
  campaign_id    uuid references public.activation_campaigns(id) on delete set null,
  enrollment_id  uuid references public.activation_enrollments(id) on delete set null,
  outreach_id    uuid references public.claimreach_outreach(id) on delete set null,
  kind           text not null check (kind in (
                   'enrolled', 'sent', 'send_failed', 'delivered', 'bounced', 'complained',
                   'opened', 'clicked', 'claim_link_opened', 'unsubscribed', 'stopped',
                   'completed', 'claim_started', 'claimed', 'test_sent',
                   'campaign_approved', 'campaign_started', 'campaign_paused', 'campaign_finished')),
  channel        text,
  detail         jsonb not null default '{}'::jsonb,
  actor          uuid default auth.uid(),
  created_at     timestamptz not null default now()
);
create index if not exists idx_activation_events_business on public.activation_events (business_id, created_at desc);
create index if not exists idx_activation_events_campaign on public.activation_events (campaign_id, kind);

alter table public.activation_events enable row level security;
drop policy if exists activation_events_staff_read on public.activation_events;
create policy activation_events_staff_read on public.activation_events
  for select to authenticated using (public.is_staff());

-- ── Stopping, from what really happened ─────────────────────────────────────

create or replace function public.activation_stop_business(p_business uuid, p_reason text, p_kind text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  for r in
    update public.activation_enrollments
       set state = 'stopped', stop_reason = p_reason, updated_at = now()
     where business_id = p_business and state = 'active'
    returning id, campaign_id
  loop
    insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, detail)
    values (p_business, r.campaign_id, r.id, p_kind, jsonb_build_object('reason', p_reason));
  end loop;
end $$;
revoke all on function public.activation_stop_business(uuid, text, text) from public, anon, authenticated;

-- A claim filed stops claim invitations at once; approval is recorded too.
create or replace function public.activation_on_claim()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.activation_stop_business(new.business_id, 'claim_started', 'claim_started');
    -- The messages that reached this business now record the outcome. Forward only.
    update public.claimreach_outreach
       set status = 'claim_started', status_at = now()
     where business_id = new.business_id
       and status in ('sent', 'delivered', 'opened', 'clicked', 'replied');
  elsif new.status = 'approved' and old.status is distinct from 'approved' then
    insert into public.activation_events (business_id, kind, detail)
    values (new.business_id, 'claimed', jsonb_build_object('claim_id', new.id));
    update public.claimreach_outreach
       set status = 'claimed', status_at = now()
     where business_id = new.business_id
       and status in ('sent', 'delivered', 'opened', 'clicked', 'replied', 'claim_started');
  end if;
  return new;
end $$;

drop trigger if exists trg_activation_on_claim on public.business_claims;
create trigger trg_activation_on_claim
  after insert or update of status on public.business_claims
  for each row execute function public.activation_on_claim();

-- An opt-out, a bounce or a complaint stops every active enrollment it covers.
create or replace function public.activation_on_suppression()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r record;
begin
  if new.channel is not null and new.channel not in ('email', 'any') then
    return new;
  end if;
  for r in
    select distinct e.business_id
      from public.activation_enrollments e
     where e.state = 'active'
       and (e.business_id = new.business_id or lower(e.contact) = lower(btrim(new.contact)))
  loop
    perform public.activation_stop_business(r.business_id, new.reason,
      case when new.reason = 'opt_out' then 'unsubscribed' else 'stopped' end);
  end loop;
  return new;
end $$;

drop trigger if exists trg_activation_on_suppression on public.claimreach_suppressions;
create trigger trg_activation_on_suppression
  after insert on public.claimreach_suppressions
  for each row execute function public.activation_on_suppression();

-- The claim link records its click on the timeline too (replaces 20261213010000's body).
create or replace function public.claimreach_resolve_claim_link(p_ref text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row  public.claimreach_outreach;
  v_path text;
begin
  if p_ref is null or length(p_ref) = 0 or length(p_ref) > 300 then
    return null;
  end if;

  select * into v_row
    from public.claimreach_outreach
   where idempotency_key = p_ref
   limit 1;
  if v_row.id is null then
    return null;
  end if;

  select case
           when coalesce(b.username, '') <> '' then '/business/' || b.username
           else '/businesses/' || b.id::text
         end
    into v_path
    from public.businesses b
   where b.id = v_row.business_id
     and b.is_listable;
  if v_path is null then
    return null;
  end if;

  update public.claimreach_outreach
     set status = 'clicked', status_at = now()
   where id = v_row.id
     and status in ('queued', 'scheduled', 'sent', 'delivered', 'opened');

  insert into public.activation_events (business_id, campaign_id, enrollment_id, outreach_id, kind, channel, actor)
  values (v_row.business_id,
          (select e.campaign_id from public.activation_enrollments e where e.id = v_row.enrollment_id),
          v_row.enrollment_id, v_row.id, 'claim_link_opened', v_row.channel, null);

  return v_path;
end $$;
revoke all on function public.claimreach_resolve_claim_link(text) from public;
grant execute on function public.claimreach_resolve_claim_link(text) to anon, authenticated;

-- ── Reading (staff) ─────────────────────────────────────────────────────────

create or replace function public.activation_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v jsonb;
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total',            count(*),
    'claimed',          count(*) filter (where claim_status = 'claimed'),
    'unclaimed',        count(*) filter (where claim_status <> 'claimed'),
    'owner_run',        count(*) filter (where owner_run),
    'owner_run_unclaimed', count(*) filter (where owner_run and claim_status <> 'claimed'),
    'status', jsonb_build_object(
      'ready',      count(*) filter (where contact_status = 'ready'),
      'unverified', count(*) filter (where contact_status = 'unverified'),
      'missing',    count(*) filter (where contact_status = 'missing'),
      'suppressed', count(*) filter (where contact_status = 'suppressed'),
      'claimed',    count(*) filter (where contact_status = 'claimed')),
    'owner_run_status', jsonb_build_object(
      'ready',      count(*) filter (where owner_run and contact_status = 'ready'),
      'unverified', count(*) filter (where owner_run and contact_status = 'unverified'),
      'missing',    count(*) filter (where owner_run and contact_status = 'missing'),
      'suppressed', count(*) filter (where owner_run and contact_status = 'suppressed')),
    'channels', jsonb_build_object(
      'sourced_email', count(*) filter (where email is not null),
      'listing_email', count(*) filter (where listing_email is not null),
      'phone',         count(*) filter (where has_phone),
      'whatsapp',      count(*) filter (where has_whatsapp),
      'instagram',     count(*) filter (where has_instagram),
      'website',       count(*) filter (where has_website))
  ) into v
  from public.activation_contacts;

  return v || jsonb_build_object(
    'messages', coalesce((select jsonb_object_agg(status, n) from (
                  select status, count(*) n from public.claimreach_outreach group by status) m), '{}'::jsonb),
    'businesses_contacted', (select count(distinct business_id) from public.claimreach_outreach
                              where status not in ('queued', 'failed')),
    'enrollments', coalesce((select jsonb_object_agg(state, n) from (
                  select state, count(*) n from public.activation_enrollments group by state) e), '{}'::jsonb),
    'claims', coalesce((select jsonb_object_agg(status, n) from (
                  select status, count(*) n from public.business_claims group by status) c), '{}'::jsonb),
    /* A claim counts as following outreach only if a message reached that business before the claim was filed. */
    'claims_after_outreach', (select count(*) from public.business_claims c
                               where exists (select 1 from public.claimreach_outreach o
                                              where o.business_id = c.business_id
                                                and o.status not in ('queued', 'failed')
                                                and o.created_at <= c.created_at)),
    'suppressions', (select count(*) from public.claimreach_suppressions),
    'flags', coalesce((select jsonb_object_agg(key, enabled) from public.feature_flags
                        where key in ('activation_outreach', 'email_outreach_enabled')), '{}'::jsonb)
  );
end $$;
revoke all on function public.activation_summary() from public, anon;
grant execute on function public.activation_summary() to authenticated;

/*
 * The business table. Filters: status, owner_run (bool), q (name), location,
 * category, channel ('email' | 'phone' | 'whatsapp' | 'instagram' | 'none').
 */
create or replace function public.activation_business_list(p_filters jsonb default '{}'::jsonb,
                                                           p_limit integer default 50,
                                                           p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := nullif(p_filters->>'status', '');
  v_owner  boolean := case when p_filters ? 'owner_run' then (p_filters->>'owner_run')::boolean end;
  v_q      text := nullif(btrim(p_filters->>'q'), '');
  v_loc    text := nullif(btrim(p_filters->>'location'), '');
  v_cat    text := nullif(btrim(p_filters->>'category'), '');
  v_chan   text := nullif(p_filters->>'channel', '');
  v_total  bigint;
  v_rows   jsonb;
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;

  create temp table _act_list on commit drop as
  select c.*
    from public.activation_contacts c
   where (v_status is null or c.contact_status = v_status)
     and (v_owner is null or c.owner_run = v_owner)
     and (v_q is null or c.name ilike '%' || v_q || '%')
     and (v_loc is null or c.location ilike '%' || v_loc || '%')
     and (v_cat is null or c.category = v_cat)
     and (v_chan is null
          or (v_chan = 'email' and c.email is not null)
          or (v_chan = 'phone' and c.has_phone)
          or (v_chan = 'whatsapp' and c.has_whatsapp)
          or (v_chan = 'instagram' and c.has_instagram)
          or (v_chan = 'none' and c.contact_status = 'missing'));

  select count(*) into v_total from _act_list;

  select coalesce(jsonb_agg(r order by r.sort_name), '[]'::jsonb) into v_rows
    from (
      select l.business_id, l.name, l.username, l.category, l.location, l.owner_run,
             l.claim_status, l.contact_status, l.email, l.email_origin, l.email_source_url,
             l.email_seen_at, l.email_verified, l.listing_email, l.has_phone, l.has_whatsapp,
             l.has_instagram, l.has_website, l.suppressed, lower(l.name) as sort_name,
             (select jsonb_build_object('status', o.status, 'at', o.status_at, 'channel', o.channel)
                from public.claimreach_outreach o where o.business_id = l.business_id
               order by o.created_at desc limit 1) as last_message,
             (select jsonb_build_object('campaign', ac.name, 'step', e.step, 'next_due_at', e.next_due_at)
                from public.activation_enrollments e join public.activation_campaigns ac on ac.id = e.campaign_id
               where e.business_id = l.business_id and e.state = 'active' limit 1) as enrollment
        from _act_list l
       order by lower(l.name)
       limit greatest(1, least(coalesce(p_limit, 50), 200))
      offset greatest(0, coalesce(p_offset, 0))
    ) r;

  drop table if exists _act_list;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $$;
revoke all on function public.activation_business_list(jsonb, integer, integer) from public, anon;
grant execute on function public.activation_business_list(jsonb, integer, integer) to authenticated;

create or replace function public.activation_business_timeline(p_business uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'contact', (select to_jsonb(c) from public.activation_contacts c where c.business_id = p_business),
    'events', coalesce((select jsonb_agg(jsonb_build_object('at', ev.created_at, 'kind', ev.kind,
                         'channel', ev.channel, 'detail', ev.detail,
                         'campaign', (select name from public.activation_campaigns where id = ev.campaign_id))
                         order by ev.created_at desc)
                         from public.activation_events ev where ev.business_id = p_business), '[]'::jsonb),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('at', o.created_at, 'status', o.status,
                         'status_at', o.status_at, 'channel', o.channel, 'step', o.step,
                         'template', o.template_key, 'error', o.error) order by o.created_at desc)
                         from public.claimreach_outreach o where o.business_id = p_business), '[]'::jsonb),
    'claims', coalesce((select jsonb_agg(jsonb_build_object('at', bc.created_at, 'status', bc.status)
                         order by bc.created_at desc)
                         from public.business_claims bc where bc.business_id = p_business), '[]'::jsonb),
    'suppressions', coalesce((select jsonb_agg(jsonb_build_object('at', s.created_at, 'reason', s.reason,
                         'channel', s.channel) order by s.created_at desc)
                         from public.claimreach_suppressions s where s.business_id = p_business), '[]'::jsonb)
  );
end $$;
revoke all on function public.activation_business_timeline(uuid) from public, anon;
grant execute on function public.activation_business_timeline(uuid) to authenticated;

-- ── Audience and enrollment (admin) ─────────────────────────────────────────

create or replace function public.activation_audience_match(p_audience jsonb, c public.activation_contacts)
returns boolean
language sql
immutable
as $$
  select c.claim_status <> 'claimed'
     and (coalesce((p_audience->>'owner_run_only')::boolean, true) = false or c.owner_run)
     and (jsonb_array_length(coalesce(p_audience->'categories', '[]'::jsonb)) = 0
          or c.category in (select jsonb_array_elements_text(p_audience->'categories')))
     and (jsonb_array_length(coalesce(p_audience->'locations', '[]'::jsonb)) = 0
          or exists (select 1 from jsonb_array_elements_text(p_audience->'locations') l
                      where c.location ilike '%' || l || '%'))
$$;

create or replace function public.activation_campaign_audience(p_campaign uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_aud jsonb;
begin
  if not public.is_staff() then
    raise exception 'Staff only.' using errcode = '42501';
  end if;
  select audience into v_aud from public.activation_campaigns where id = p_campaign;
  if v_aud is null then
    raise exception 'No such campaign.' using errcode = 'P0002';
  end if;
  return (
    select jsonb_build_object(
      'matches', count(*),
      'ready', count(*) filter (where c.contact_status = 'ready'),
      'ready_free', count(*) filter (where c.contact_status = 'ready'
                       and not exists (select 1 from public.activation_enrollments e
                                        where e.business_id = c.business_id
                                          and (e.state = 'active' or e.campaign_id = p_campaign))),
      'unverified', count(*) filter (where c.contact_status = 'unverified'),
      'missing', count(*) filter (where c.contact_status = 'missing'),
      'suppressed', count(*) filter (where c.contact_status = 'suppressed'),
      'enrolled', (select count(*) from public.activation_enrollments e where e.campaign_id = p_campaign),
      'sample', (select coalesce(jsonb_agg(jsonb_build_object('business_id', s.business_id, 'name', s.name,
                   'location', s.location, 'email', s.email)), '[]'::jsonb)
                   from (select c2.* from public.activation_contacts c2
                          where c2.contact_status = 'ready' and public.activation_audience_match(v_aud, c2)
                          order by c2.created_at desc limit 5) s)
    )
    from public.activation_contacts c
    where public.activation_audience_match(v_aud, c)
  );
end $$;
revoke all on function public.activation_campaign_audience(uuid) from public, anon;
grant execute on function public.activation_campaign_audience(uuid) to authenticated;

/*
 * Approve, start, pause, finish. Starting enrolls every ready business in the
 * audience that no other campaign is working. Enrolling again later (after the
 * contact sweep finds more emails) is the same call with p_action 'enroll'.
 */
create or replace function public.activation_campaign_action(p_campaign uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c        public.activation_campaigns;
  v_added  integer := 0;
  v_kind   text;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  select * into c from public.activation_campaigns where id = p_campaign for update;
  if c.id is null then
    raise exception 'No such campaign.' using errcode = 'P0002';
  end if;

  if p_action = 'approve' then
    if c.status <> 'draft' then raise exception 'Only a draft can be approved.' using errcode = '22023'; end if;
    update public.activation_campaigns set status = 'approved', approved_by = auth.uid() where id = c.id;
    v_kind := 'campaign_approved';
  elsif p_action = 'start' then
    if c.status not in ('approved', 'paused') then
      raise exception 'Approve the campaign before starting it.' using errcode = '22023';
    end if;
    update public.activation_campaigns set status = 'running' where id = c.id;
    v_kind := 'campaign_started';
  elsif p_action = 'pause' then
    if c.status <> 'running' then raise exception 'Only a running campaign can be paused.' using errcode = '22023'; end if;
    update public.activation_campaigns set status = 'paused' where id = c.id;
    v_kind := 'campaign_paused';
  elsif p_action = 'finish' then
    update public.activation_campaigns set status = 'finished',
           approved_by = coalesce(c.approved_by, auth.uid()) where id = c.id;
    update public.activation_enrollments set state = 'stopped', stop_reason = 'campaign_finished', updated_at = now()
     where campaign_id = c.id and state = 'active';
    v_kind := 'campaign_finished';
  elsif p_action = 'enroll' then
    if c.status not in ('running', 'paused', 'approved') then
      raise exception 'Approve the campaign before enrolling businesses.' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown action %.', p_action using errcode = '22023';
  end if;

  if p_action in ('start', 'enroll') then
    with ins as (
      insert into public.activation_enrollments (campaign_id, business_id, contact, next_due_at)
      select c.id, ac.business_id, ac.email, now()
        from public.activation_contacts ac
       where ac.contact_status = 'ready'
         and public.activation_audience_match(c.audience, ac)
      on conflict do nothing
      returning id, business_id
    ), ev as (
      insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, channel)
      select i.business_id, c.id, i.id, 'enrolled', c.channel from ins i
      returning 1
    )
    select count(*) into v_added from ev;
  end if;

  if v_kind is not null then
    insert into public.activation_events (campaign_id, kind) values (c.id, v_kind);
  end if;

  return jsonb_build_object('ok', true, 'enrolled', v_added);
end $$;
revoke all on function public.activation_campaign_action(uuid, text) from public, anon;
grant execute on function public.activation_campaign_action(uuid, text) to authenticated;

-- ── Sending (service role only) ─────────────────────────────────────────────

/*
 * Reserve the next messages to send, re-checking under a row lock everything
 * whose violation cannot be undone. Anything that fails a check is stopped
 * with its reason, so it shows on the timeline rather than silently waiting.
 *
 * Quiet hours: nothing is reserved outside 08:00-18:59 Lagos time, or on a
 * Sunday. A business already messaged by any channel in the last 48 hours is
 * left until later.
 */
create or replace function public.activation_reserve(p_limit integer default 20)
returns table (
  out_outreach_id uuid, out_token text, out_enrollment_id uuid, out_campaign_id uuid,
  out_campaign_name text, out_business_id uuid, out_business_name text, out_category text,
  out_location text, out_path text, out_contact text, out_template text, out_step integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  e        record;
  v_local  timestamp := now() at time zone 'Africa/Lagos';
  v_left   integer := greatest(0, least(coalesce(p_limit, 20), 50));
  v_today  integer;
  v_tpl    text;
  v_key    text;
  v_id     uuid;
  v_stop   text;
begin
  if not exists (select 1 from public.feature_flags where key = 'activation_outreach' and enabled)
     or not exists (select 1 from public.feature_flags where key = 'email_outreach_enabled' and enabled) then
    return;
  end if;
  if extract(hour from v_local) < 8 or extract(hour from v_local) >= 19 or extract(dow from v_local) = 0 then
    return;
  end if;

  for e in
    select en.*, ac.name as campaign_name, ac.steps, ac.daily_cap,
           b.name as business_name, b.category, b.location, b.claim_status, b.is_listable,
           case when coalesce(b.username, '') <> '' then '/business/' || b.username
                else '/businesses/' || b.id::text end as path
      from public.activation_enrollments en
      join public.activation_campaigns ac on ac.id = en.campaign_id and ac.status = 'running'
      join public.businesses b on b.id = en.business_id
     where en.state = 'active'
       and en.next_due_at <= now()
     order by en.next_due_at
     limit 200
     for update of en skip locked
  loop
    exit when v_left = 0;

    v_stop := null;
    if e.claim_status = 'claimed' then v_stop := 'claimed';
    elsif not e.is_listable then v_stop := 'not_listed';
    elsif exists (select 1 from public.business_claims bc
                   where bc.business_id = e.business_id and bc.status = 'pending') then v_stop := 'claim_started';
    elsif exists (select 1 from public.claimreach_suppressions s
                   where (s.business_id = e.business_id or lower(s.contact) = lower(e.contact))
                     and (s.channel is null or s.channel in ('email', 'any'))
                     and (s.expires_at is null or s.expires_at > now())) then v_stop := 'suppressed';
    elsif not exists (select 1 from public.activation_contacts c
                       where c.business_id = e.business_id and c.email = lower(e.contact)) then v_stop := 'contact_lost';
    elsif e.step >= jsonb_array_length(e.steps) then v_stop := 'finished';
    end if;

    if v_stop is not null then
      update public.activation_enrollments
         set state = case when v_stop = 'finished' then 'completed' else 'stopped' end,
             stop_reason = v_stop, updated_at = now()
       where id = e.id;
      insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, detail, actor)
      values (e.business_id, e.campaign_id, e.id,
              case when v_stop = 'finished' then 'completed' else 'stopped' end,
              jsonb_build_object('reason', v_stop), null);
      continue;
    end if;

    -- Another message to this business in the last 48 hours: try again later.
    if exists (select 1 from public.claimreach_outreach o
                where o.business_id = e.business_id
                  and o.created_at > now() - interval '48 hours') then
      update public.activation_enrollments set next_due_at = now() + interval '6 hours', updated_at = now()
       where id = e.id;
      continue;
    end if;

    -- The campaign's daily cap, counted from the ledger.
    select count(*) into v_today from public.claimreach_outreach
     where campaign_id = e.campaign_id and created_at >= date_trunc('day', now());
    if v_today >= e.daily_cap then
      continue;
    end if;

    v_tpl := e.steps -> e.step ->> 'template';
    v_key := 'act:' || e.id::text || ':' || e.step || ':' || e.attempts;

    insert into public.claimreach_outreach
      (business_id, contact, channel, status, status_at, campaign_id, template_key,
       idempotency_key, enrollment_id, step)
    values (e.business_id, lower(e.contact), 'email', 'queued', now(), e.campaign_id, v_tpl,
            v_key, e.id, e.step)
    on conflict (idempotency_key) where idempotency_key is not null do nothing
    returning id into v_id;

    if v_id is null then
      continue;   -- already reserved by another run
    end if;

    -- Hold the enrollment while this message is in flight.
    update public.activation_enrollments set next_due_at = now() + interval '1 hour', updated_at = now()
     where id = e.id;

    out_outreach_id := v_id; out_token := v_key; out_enrollment_id := e.id;
    out_campaign_id := e.campaign_id; out_campaign_name := e.campaign_name;
    out_business_id := e.business_id; out_business_name := e.business_name;
    out_category := e.category; out_location := e.location; out_path := e.path;
    out_contact := lower(e.contact); out_template := v_tpl; out_step := e.step;
    v_left := v_left - 1;
    return next;
  end loop;
end $$;
revoke all on function public.activation_reserve(integer) from public, anon, authenticated;

/*
 * Report a send. Success moves the enrollment to its next step, timed from
 * the first send. A failure is retried an hour later, at most three times,
 * then the enrollment stops with the reason visible.
 */
create or replace function public.activation_report(p_outreach uuid, p_ok boolean,
                                                    p_provider_id text default null,
                                                    p_error text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o   public.claimreach_outreach;
  en  public.activation_enrollments;
  v_steps jsonb;
  v_next  integer;
  v_start timestamptz;
begin
  select * into o from public.claimreach_outreach where id = p_outreach for update;
  if o.id is null or o.status <> 'queued' then
    return;
  end if;
  select * into en from public.activation_enrollments where id = o.enrollment_id for update;
  select steps into v_steps from public.activation_campaigns where id = en.campaign_id;

  if p_ok then
    update public.claimreach_outreach
       set status = 'sent', status_at = now(), provider_message_id = p_provider_id, error = null
     where id = o.id;
    insert into public.activation_events (business_id, campaign_id, enrollment_id, outreach_id, kind, channel, detail, actor)
    values (o.business_id, en.campaign_id, en.id, o.id, 'sent', o.channel,
            jsonb_build_object('step', o.step, 'template', o.template_key), null);

    if en.id is not null then
      v_start := coalesce(en.started_at, now());
      v_next := en.step + 1;
      if v_next >= jsonb_array_length(v_steps) then
        update public.activation_enrollments
           set step = v_next, attempts = 0, started_at = v_start, last_sent_at = now(),
               state = 'completed', stop_reason = 'finished', updated_at = now()
         where id = en.id;
        insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, actor)
        values (o.business_id, en.campaign_id, en.id, 'completed', null);
      else
        update public.activation_enrollments
           set step = v_next, attempts = 0, started_at = v_start, last_sent_at = now(),
               next_due_at = greatest(now() + interval '1 day',
                                      v_start + make_interval(days => (v_steps -> v_next ->> 'day')::int)),
               updated_at = now()
         where id = en.id;
      end if;
    end if;
  else
    update public.claimreach_outreach
       set status = 'failed', status_at = now(), error = left(coalesce(p_error, 'send failed'), 400)
     where id = o.id;
    insert into public.activation_events (business_id, campaign_id, enrollment_id, outreach_id, kind, channel, detail, actor)
    values (o.business_id, en.campaign_id, en.id, o.id, 'send_failed', o.channel,
            jsonb_build_object('error', left(coalesce(p_error, ''), 400)), null);
    if en.id is not null then
      if en.attempts + 1 >= 3 then
        update public.activation_enrollments
           set attempts = en.attempts + 1, state = 'stopped', stop_reason = 'send_failed', updated_at = now()
         where id = en.id;
        insert into public.activation_events (business_id, campaign_id, enrollment_id, kind, detail, actor)
        values (o.business_id, en.campaign_id, en.id, 'stopped', jsonb_build_object('reason', 'send_failed'), null);
      else
        update public.activation_enrollments
           set attempts = en.attempts + 1, next_due_at = now() + interval '1 hour', updated_at = now()
         where id = en.id;
      end if;
    end if;
  end if;
end $$;
revoke all on function public.activation_report(uuid, boolean, text, text) from public, anon, authenticated;

/*
 * What the mail service reports later. Only moves a message forward, never
 * back. A bounce or a complaint suppresses the address for every campaign.
 */
create or replace function public.activation_delivery_event(p_provider_id text, p_kind text, p_detail text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  o    public.claimreach_outreach;
  v_rank_old integer;
  v_rank_new integer;
  v_status text;
  v_camp uuid;
begin
  if p_kind not in ('delivered', 'bounced', 'complained', 'opened', 'clicked') then
    return false;
  end if;
  select * into o from public.claimreach_outreach where provider_message_id = p_provider_id limit 1;
  if o.id is null then
    return false;
  end if;
  select campaign_id into v_camp from public.activation_enrollments where id = o.enrollment_id;

  v_status := case p_kind when 'bounced' then 'failed' when 'complained' then 'opted_out' else p_kind end;
  v_rank_old := case o.status when 'queued' then 0 when 'sent' then 1 when 'delivered' then 2
                  when 'opened' then 3 when 'clicked' then 4 else 9 end;
  v_rank_new := case v_status when 'delivered' then 2 when 'opened' then 3 when 'clicked' then 4 else 10 end;

  if v_rank_new > v_rank_old then
    update public.claimreach_outreach
       set status = v_status, status_at = now(),
           error = case when p_kind = 'bounced' then left(coalesce(p_detail, 'bounced'), 400) else error end
     where id = o.id;
  end if;

  insert into public.activation_events (business_id, campaign_id, enrollment_id, outreach_id, kind, channel, detail, actor)
  values (o.business_id, coalesce(v_camp, o.campaign_id), o.enrollment_id, o.id, p_kind, o.channel,
          case when p_detail is null then '{}'::jsonb else jsonb_build_object('detail', left(p_detail, 400)) end, null);

  if p_kind in ('bounced', 'complained') then
    insert into public.claimreach_suppressions (business_id, contact, channel, reason, source, notes)
    values (o.business_id, o.contact, 'email',
            case when p_kind = 'bounced' then 'invalid_contact' else 'complaint' end,
            'resend_webhook', left(coalesce(p_detail, p_kind), 400))
    on conflict do nothing;
  end if;
  return true;
end $$;
revoke all on function public.activation_delivery_event(text, text, text) from public, anon, authenticated;

-- ── Schedule ────────────────────────────────────────────────────────────────

/*
 * Every 15 minutes. activation-run refuses without the automation secret, and
 * sends nothing while activation_outreach is off or no campaign is running.
 */
create or replace function public.tick_activation()
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_key text; v_anon text; v_id bigint;
begin
  if not exists (select 1 from public.feature_flags where key = 'activation_outreach' and enabled) then
    return null;   -- nothing to do; do not even wake the function
  end if;
  if not exists (select 1 from public.activation_campaigns where status = 'running') then
    return null;
  end if;
  select value into v_key  from public.private_config where key = 'automation_secret';
  select value into v_anon from public.private_config where key = 'anon_key';
  if v_key is null then
    raise notice 'tick_activation: automation_secret not configured.';
    return null;
  end if;
  select net.http_post(
    url     := 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/activation-run',
    body    := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(v_anon, ''),
      'x-automation-key', v_key
    ),
    timeout_milliseconds := 150000
  ) into v_id;
  return v_id;
end $$;
revoke all on function public.tick_activation() from public, anon, authenticated;

select cron.unschedule('nowopen-activation')
where exists (select 1 from cron.job where jobname = 'nowopen-activation');
select cron.schedule('nowopen-activation', '8,23,38,53 * * * *',
  $cron$select public.tick_activation();$cron$);
