-- Spotlight Autopilot and Instagram Autopilot.
--
-- Two scheduled jobs that work behind the scenes and only ever fill REVIEW
-- QUEUES. Neither publishes, sends, approves or changes a business.
--
--   spotlight-autopilot  every 15 min: picks the next few businesses (claimed
--     listings first, then unclaimed listings, then new Instagram businesses
--     waiting in the Review queue), builds each spotlight the same way the
--     Studio does, and files it as needs_review with source 'autopilot'.
--     MP4s are rendered when an admin downloads them (no Instagram media is
--     stored).
--
--   instagram-autopilot  every 15 min: checks handles found in businesses'
--     own posts (@mentions) and posts tagging @nowopenafrica, and files real
--     Instagram Business accounts into the Review queue as candidates. It
--     runs only while the 'instagram_graph' source is active with automated
--     access permitted: that switch is the founder's decision, recorded in
--     radar_sources, not something this migration makes.
--
-- Comments use -- on purpose: Postgres block comments nest (see the SQL
-- comment trap note in the handover).

-- ── spotlight_projects: where a spotlight came from ─────────────────────────
alter table public.spotlight_projects
  add column if not exists source text not null default 'studio',
  add column if not exists origin text,
  add column if not exists candidate_key text;

alter table public.spotlight_projects drop constraint if exists spotlight_projects_source_check;
alter table public.spotlight_projects add constraint spotlight_projects_source_check
  check (source in ('studio', 'public', 'autopilot'));
alter table public.spotlight_projects drop constraint if exists spotlight_projects_origin_check;
alter table public.spotlight_projects add constraint spotlight_projects_origin_check
  check (origin is null or origin in ('claimed', 'unclaimed', 'online'));

-- Requests from the public page were filed before this column existed.
update public.spotlight_projects set source = 'public'
where source = 'studio' and design ? 'publicRequest';

create index if not exists spotlight_projects_source_idx
  on public.spotlight_projects (source, status, created_at desc);
create index if not exists spotlight_projects_candidate_idx
  on public.spotlight_projects (candidate_key, created_at desc);

-- ── settings and run log ────────────────────────────────────────────────────
create table if not exists public.autopilot_settings (
  key           text primary key check (key in ('spotlight', 'instagram')),
  enabled       boolean not null default false,
  batch_size    int not null default 3 check (batch_size between 1 and 10),
  queue_cap     int not null default 150 check (queue_cap between 10 and 2000),
  config        jsonb not null default '{}'::jsonb,
  last_run_at   timestamptz,
  last_result   jsonb,
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);

-- The founder asked for the Spotlight Autopilot to run: on from the start.
-- The Instagram Autopilot is switched on too, but does nothing until the
-- instagram_graph source is authorised (it reports that on every run).
insert into public.autopilot_settings (key, enabled, batch_size, queue_cap)
values ('spotlight', true, 3, 150), ('instagram', true, 4, 200)
on conflict (key) do nothing;

create table if not exists public.autopilot_runs (
  id          bigserial primary key,
  key         text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  ok          boolean,
  summary     jsonb not null default '{}'::jsonb
);
create index if not exists autopilot_runs_key_idx on public.autopilot_runs (key, started_at desc);

-- A candidate that could not be built is not retried every 15 minutes.
create table if not exists public.autopilot_skips (
  key            text not null,
  candidate_key  text not null,
  reason         text,
  retry_after    timestamptz not null,
  created_at     timestamptz not null default now(),
  primary key (key, candidate_key)
);

-- Handles found in posts, waiting to be checked as Instagram Business accounts.
create table if not exists public.instagram_discovery_queue (
  handle         text primary key check (handle ~ '^[a-z0-9._]{1,30}$'),
  found_via      text not null,
  found_in       text,
  seen_count     int not null default 1,
  first_seen_at  timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  status         text not null default 'queued'
                 check (status in ('queued', 'filed', 'listed', 'already_filed', 'not_business', 'no_name', 'error', 'skipped')),
  checked_at     timestamptz,
  note           text
);
create index if not exists instagram_discovery_queue_next_idx
  on public.instagram_discovery_queue (status, seen_count desc, last_seen_at desc);

alter table public.autopilot_settings enable row level security;
alter table public.autopilot_runs enable row level security;
alter table public.autopilot_skips enable row level security;
alter table public.instagram_discovery_queue enable row level security;

drop policy if exists "Admins read autopilot_settings" on public.autopilot_settings;
create policy "Admins read autopilot_settings" on public.autopilot_settings
  for select to authenticated using (public.is_admin());
drop policy if exists "Admins update autopilot_settings" on public.autopilot_settings;
create policy "Admins update autopilot_settings" on public.autopilot_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins read autopilot_runs" on public.autopilot_runs;
create policy "Admins read autopilot_runs" on public.autopilot_runs
  for select to authenticated using (public.is_admin());
drop policy if exists "Admins read autopilot_skips" on public.autopilot_skips;
create policy "Admins read autopilot_skips" on public.autopilot_skips
  for select to authenticated using (public.is_admin());
drop policy if exists "Admins read instagram_discovery_queue" on public.instagram_discovery_queue;
create policy "Admins read instagram_discovery_queue" on public.instagram_discovery_queue
  for select to authenticated using (public.is_admin());

-- Record a handle seen in a post (counts repeats; never resurrects a checked one).
create or replace function public.note_instagram_handle(p_handle text, p_via text, p_in text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.instagram_discovery_queue (handle, found_via, found_in)
  values (lower(p_handle), p_via, p_in)
  on conflict (handle) do update
    set seen_count = public.instagram_discovery_queue.seen_count + 1,
        last_seen_at = now();
$$;
revoke all on function public.note_instagram_handle(text, text, text) from public, anon, authenticated;

-- ── who is next for a spotlight ─────────────────────────────────────────────
-- Claimed listings first, then unclaimed (those with an Instagram handle
-- before website-only ones: their own posts make better spotlights), then
-- new Instagram businesses waiting in the Review queue. Anything spotlighted
-- in the last 60 days, or skipped and not yet due for a retry, is left out.
create or replace function public.spotlight_autopilot_candidates(p_limit int)
returns table (origin text, candidate_key text, business_id uuid, handle text, website text, name text)
language sql
stable
security definer
set search_path = public
as $$
  with recent as (
    select sp.candidate_key from public.spotlight_projects sp
    where sp.candidate_key is not null and sp.created_at > now() - interval '60 days'
    union
    select 'business:' || sp.business_id::text from public.spotlight_projects sp
    where sp.business_id is not null and sp.created_at > now() - interval '60 days'
    union
    select s.candidate_key from public.autopilot_skips s
    where s.key = 'spotlight' and s.retry_after > now()
  ),
  listed as (
    select
      case when b.claim_status = 'claimed' then 'claimed' else 'unclaimed' end as origin,
      'business:' || b.id::text as candidate_key,
      b.id as business_id,
      nullif(btrim(b.social_links->>'instagram'), '') as handle,
      nullif(btrim(b.website), '') as website,
      b.name,
      case when b.claim_status = 'claimed' then 0 else 1 end as tier,
      case when coalesce(b.social_links->>'instagram', '') <> '' then 0 else 1 end as sub
    from public.businesses b
    where b.is_listable and b.profile_state = 'published'
      and coalesce(b.removal_status, 'none') = 'none'
      and (coalesce(b.social_links->>'instagram', '') <> '' or coalesce(b.website, '') <> '')
  ),
  online as (
    select
      'online' as origin,
      'ig:' || lower(rtrim(regexp_replace(rc.source_record_id, '^https?://(www\.)?instagram\.com/', '', 'i'), '/')) as candidate_key,
      null::uuid as business_id,
      lower(rtrim(regexp_replace(rc.source_record_id, '^https?://(www\.)?instagram\.com/', '', 'i'), '/')) as handle,
      nullif(btrim(rc.website), '') as website,
      rc.name,
      2 as tier,
      0 as sub
    from public.radar_candidates rc
    where rc.source_key in ('public_instagram', 'instagram_graph')
      and rc.status in ('pending', 'review')
      and rc.published_business_id is null
      and rc.duplicate_of is null
      and rc.source_record_id ~* '^https?://(www\.)?instagram\.com/[a-z0-9._]+/?$'
  ),
  pool as (select * from listed union all select * from online)
  select p.origin, p.candidate_key, p.business_id, p.handle, p.website, p.name
  from pool p
  where p.candidate_key not in (select r.candidate_key from recent r where r.candidate_key is not null)
  order by p.tier, p.sub, md5(p.candidate_key || to_char(now(), 'YYYY-MM-DD'))
  limit greatest(1, least(p_limit, 10));
$$;
revoke all on function public.spotlight_autopilot_candidates(int) from public, anon, authenticated;

-- ── the two ticks ───────────────────────────────────────────────────────────
create or replace function public.tick_autopilot(p_function text)
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_key text; v_anon text; v_id bigint;
begin
  if p_function not in ('spotlight-autopilot', 'instagram-autopilot') then
    raise exception 'tick_autopilot: unknown function %', p_function;
  end if;
  select value into v_key  from public.private_config where key = 'automation_secret';
  select value into v_anon from public.private_config where key = 'anon_key';
  -- Fail closed and quietly, like tick_instagram_gallery: the function refuses without the secret too.
  if v_key is null then
    raise notice 'tick_autopilot: automation_secret not configured.';
    return null;
  end if;
  select net.http_post(
    url     := 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/' || p_function,
    body    := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(v_anon, ''),
      'x-automation-key', v_key
    ),
    timeout_milliseconds := 150000
  ) into v_id;
  return v_id;
end;
$$;
revoke all on function public.tick_autopilot(text) from public, anon, authenticated;

comment on function public.tick_autopilot(text) is
  'Asks spotlight-autopilot or instagram-autopilot to run one batch. Both only fill review queues; both fail closed without AUTOMATION_SECRET.';

-- Offset from the jobs already on 0/15/30/45 and the gallery refresh on 3/23/43.
select cron.unschedule('nowopen-spotlight-autopilot')
where exists (select 1 from cron.job where jobname = 'nowopen-spotlight-autopilot');
select cron.schedule('nowopen-spotlight-autopilot', '6,21,36,51 * * * *',
  $cron$select public.tick_autopilot('spotlight-autopilot');$cron$);

select cron.unschedule('nowopen-instagram-autopilot')
where exists (select 1 from cron.job where jobname = 'nowopen-instagram-autopilot');
select cron.schedule('nowopen-instagram-autopilot', '10,25,40,55 * * * *',
  $cron$select public.tick_autopilot('instagram-autopilot');$cron$);
