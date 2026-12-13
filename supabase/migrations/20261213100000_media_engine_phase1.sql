-- Media Engine phase 1 (docs/media-engine/DESIGN.md).
--
-- * Per-channel time: brand_social_variants.planned_at overrides the post's
--   planned_at, so one post can go to Facebook at 08:30 and Instagram at 10:00.
-- * 'missed': a dated post whose time passed while nothing could publish it.
-- * Evergreen / expiry / recycling columns on content.
-- * brand_social_attempts: one row per publishing attempt (the audit trail).
-- * brand_social_alerts: when each alert was last emailed (no repeats within a day).
-- * Emergency stop with a log of who pressed it, when and why.
-- * Planner settings (daily target, pillar mix, recycle interval, reserve alert).
-- * Two service-role functions the publisher reads its work from.

alter table public.brand_social_variants add column if not exists planned_at timestamptz;

alter table public.brand_social_variants drop constraint if exists brand_social_variants_dispatch_status_check;
alter table public.brand_social_variants add constraint brand_social_variants_dispatch_status_check
  check (dispatch_status = any (array['pending','sending','sent','failed','missed']));

create index if not exists brand_social_variants_planned_at_idx on public.brand_social_variants (planned_at) where planned_at is not null;

alter table public.brand_social_content
  add column if not exists evergreen boolean not null default false,
  add column if not exists expires_at timestamptz,
  add column if not exists recycled_from uuid references public.brand_social_content(id) on delete set null,
  add column if not exists no_recycle boolean not null default false;

create table if not exists public.brand_social_attempts (
  id bigserial primary key,
  variant_id uuid not null references public.brand_social_variants(id) on delete cascade,
  channel text not null,
  route text not null,
  trigger text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  outcome text not null default 'started'
    check (outcome in ('started','sent','failed','retry','processing','uncertain','auth','blocked','skipped')),
  error text,
  external_post_id text
);
create index if not exists brand_social_attempts_started_idx on public.brand_social_attempts (started_at desc);
create index if not exists brand_social_attempts_variant_idx on public.brand_social_attempts (variant_id);
alter table public.brand_social_attempts enable row level security;
drop policy if exists brand_social_attempts_admin_read on public.brand_social_attempts;
create policy brand_social_attempts_admin_read on public.brand_social_attempts for select using (public.is_admin());

create table if not exists public.brand_social_alerts (
  key text primary key,
  last_sent_at timestamptz not null,
  payload jsonb
);
alter table public.brand_social_alerts enable row level security;
drop policy if exists brand_social_alerts_admin_read on public.brand_social_alerts;
create policy brand_social_alerts_admin_read on public.brand_social_alerts for select using (public.is_admin());

create table if not exists public.brand_social_stop_log (
  id bigserial primary key,
  stopped boolean not null,
  reason text,
  by_user uuid,
  at timestamptz not null default now()
);
alter table public.brand_social_stop_log enable row level security;
drop policy if exists brand_social_stop_log_admin_read on public.brand_social_stop_log;
create policy brand_social_stop_log_admin_read on public.brand_social_stop_log for select using (public.is_admin());

alter table public.brand_social_settings
  add column if not exists stopped_at timestamptz,
  add column if not exists stopped_by uuid,
  add column if not exists stop_reason text,
  add column if not exists daily_unit_target int not null default 12,
  add column if not exists pillar_mix jsonb not null default '{"business":35,"advertise":20,"create":20,"africa":15,"community":10}'::jsonb,
  add column if not exists recycle_after_days int not null default 30,
  add column if not exists reserve_alert_days int not null default 14;

alter table public.brand_social_settings drop constraint if exists brand_social_settings_daily_unit_target_check;
alter table public.brand_social_settings add constraint brand_social_settings_daily_unit_target_check check (daily_unit_target between 1 and 30);
alter table public.brand_social_settings drop constraint if exists brand_social_settings_recycle_after_days_check;
alter table public.brand_social_settings add constraint brand_social_settings_recycle_after_days_check check (recycle_after_days between 7 and 365);
alter table public.brand_social_settings drop constraint if exists brand_social_settings_reserve_alert_days_check;
alter table public.brand_social_settings add constraint brand_social_settings_reserve_alert_days_check check (reserve_alert_days between 1 and 90);

-- Emergency stop. Stopping keeps every queued post; resuming lets them go at
-- their times (anything that passed while stopped follows the missed rules).
create or replace function public.brand_social_emergency_stop(p_stop boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_stop and coalesce(btrim(p_reason), '') = '' then raise exception 'Say why publishing is being stopped.'; end if;
  update public.brand_social_settings
     set direct_publish_enabled = not p_stop,
         stopped_at = case when p_stop then now() else null end,
         stopped_by = case when p_stop then auth.uid() else null end,
         stop_reason = case when p_stop then btrim(p_reason) else null end,
         updated_at = now(), updated_by = auth.uid()
   where id = true;
  insert into public.brand_social_stop_log (stopped, reason, by_user) values (p_stop, nullif(btrim(coalesce(p_reason, '')), ''), auth.uid());
end $$;
revoke all on function public.brand_social_emergency_stop(boolean, text) from public, anon;
grant execute on function public.brand_social_emergency_stop(boolean, text) to authenticated;

-- One variant row (+ its post as "brand_social_content" and the effective time),
-- shaped like the PostgREST embed the publisher already reads.
create or replace function public.brand_social_variant_row(v public.brand_social_variants, c public.brand_social_content)
returns jsonb
language sql
stable
as $$
  select to_jsonb(v) || jsonb_build_object(
    'effective_planned_at', coalesce(v.planned_at, c.planned_at),
    'brand_social_content', jsonb_build_object(
      'id', c.id, 'code', c.code, 'status', c.status, 'approved_by', c.approved_by, 'planned_at', c.planned_at,
      'media_url', c.media_url, 'media_urls', c.media_urls, 'destination_url', c.destination_url,
      'campaign_id', c.campaign_id, 'evergreen', c.evergreen, 'expires_at', c.expires_at));
$$;
revoke all on function public.brand_social_variant_row(public.brand_social_variants, public.brand_social_content) from public, anon, authenticated;

-- Due now: effective time inside [now - grace, now].
create or replace function public.brand_social_due_candidates(p_now timestamptz, p_grace_minutes int, p_channels text[], p_limit int)
returns setof jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.brand_social_variant_row(v, c)
    from public.brand_social_variants v
    join public.brand_social_content c on c.id = v.content_id
   where v.channel = any (p_channels)
     and v.dispatch_status in ('pending','failed')
     and c.status in ('approved','sent')
     and c.approved_by is not null
     and coalesce(v.planned_at, c.planned_at) <= p_now
     and coalesce(v.planned_at, c.planned_at) >= p_now - make_interval(mins => p_grace_minutes)
   order by coalesce(v.planned_at, c.planned_at)
   limit p_limit;
$$;

-- Overdue: effective time older than the grace window, still waiting to go.
-- Excludes UNCERTAIN (a person or the lookup decides those) and anything
-- whose retries are exhausted (it already shows as failed).
create or replace function public.brand_social_overdue(p_now timestamptz, p_grace_minutes int, p_channels text[], p_limit int)
returns setof jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.brand_social_variant_row(v, c)
    from public.brand_social_variants v
    join public.brand_social_content c on c.id = v.content_id
   where v.channel = any (p_channels)
     and (v.dispatch_status = 'pending' or (v.dispatch_status = 'failed' and v.next_attempt_at is not null))
     and coalesce(v.last_error, '') not like 'UNCERTAIN%'
     and c.status in ('approved','sent')
     and c.approved_by is not null
     and coalesce(v.planned_at, c.planned_at) < p_now - make_interval(mins => p_grace_minutes)
   order by coalesce(v.planned_at, c.planned_at)
   limit p_limit;
$$;

revoke all on function public.brand_social_due_candidates(timestamptz, int, text[], int) from public, anon, authenticated;
revoke all on function public.brand_social_overdue(timestamptz, int, text[], int) from public, anon, authenticated;
grant execute on function public.brand_social_due_candidates(timestamptz, int, text[], int) to service_role;
grant execute on function public.brand_social_overdue(timestamptz, int, text[], int) to service_role;
grant execute on function public.brand_social_variant_row(public.brand_social_variants, public.brand_social_content) to service_role;
