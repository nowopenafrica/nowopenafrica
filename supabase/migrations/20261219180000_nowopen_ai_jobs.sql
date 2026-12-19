-- NowOpen AI Phase 2: orchestration (2026-12-19).
--
-- 1. ai_jobs: a queue for AI work that should not keep a person waiting, or
--    that must survive an interruption. Edge functions stop after about 150
--    seconds; a job is leased, and a job whose worker died is picked up again
--    when its lease runs out (DoD 16: "AI jobs can recover after interruptions").
-- 2. ai_job_claim: hands out one job at a time, atomically (SKIP LOCKED).
-- 3. tick_ai_jobs + pg_cron (every minute): wakes the ai-jobs worker only when
--    there is work, the same way tick_importer does.
-- 4. ai_monitor: one admin-only read for the control panel: spend against each
--    task's budget, failures, provider health and the queue.
-- 5. my_ai_activity: a signed-in person's own AI history, without prompts.
--
-- New objects only; nothing existing is altered.
-- Rollback: select cron.unschedule('nowopen-ai-jobs'); drop function
-- public.my_ai_activity, public.ai_monitor, public.tick_ai_jobs,
-- public.ai_job_claim; drop table public.ai_jobs; delete from
-- public.private_config where key = 'ai_jobs_endpoint'.

create table if not exists public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  task text not null check (task ~ '^[a-z]+\.[a-z_]+$'),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  -- The request. The system prompt is internal and is never shown to the person
  -- the job is for; my_ai_activity leaves it out.
  system text not null check (length(system) <= 200000),
  turns jsonb not null check (jsonb_typeof(turns) = 'array' and pg_column_size(turns) <= 400000),
  max_tokens integer check (max_tokens between 16 and 64000),
  -- The outcome.
  result_text text,
  error text,
  provider text,
  model text,
  cost_usd numeric(12, 6),
  -- Scheduling. attempts counts every time a worker took the job, including
  -- runs that were interrupted.
  attempts integer not null default 0,
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  run_after timestamptz not null default now(),
  lease_until timestamptz,
  -- Who and why.
  user_id uuid references auth.users (id) on delete set null,
  ref text check (length(ref) <= 200),
  idempotency_key text check (length(idempotency_key) <= 200),
  created_by text not null default 'server' check (created_by in ('server', 'admin')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index if not exists ai_jobs_idempotency
  on public.ai_jobs (task, idempotency_key) where idempotency_key is not null;
create index if not exists ai_jobs_due on public.ai_jobs (status, run_after);
create index if not exists ai_jobs_user on public.ai_jobs (user_id, created_at desc);
create index if not exists ai_jobs_created on public.ai_jobs (created_at desc);

alter table public.ai_jobs enable row level security;
drop policy if exists ai_jobs_admin_read on public.ai_jobs;
create policy ai_jobs_admin_read on public.ai_jobs for select using (public.is_admin());
-- No insert/update/delete policy: only edge functions (service role) write.

-- ── claim ────────────────────────────────────────────────────────────────
create or replace function public.ai_job_claim(p_lease_seconds integer default 240)
returns setof public.ai_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A job whose worker kept dying has used its attempts: stop retrying it.
  update public.ai_jobs
     set status = 'failed',
         error = coalesce(error || ' · ', '') || 'interrupted on every attempt',
         lease_until = null, finished_at = now(), updated_at = now()
   where status = 'running' and lease_until < now() and attempts >= max_attempts;

  return query
  update public.ai_jobs j
     set status = 'running',
         attempts = j.attempts + 1,
         lease_until = now() + make_interval(secs => greatest(30, least(p_lease_seconds, 900))),
         started_at = coalesce(j.started_at, now()),
         updated_at = now()
   where j.id = (
     select id from public.ai_jobs
      where (status = 'queued' and run_after <= now())
         or (status = 'running' and lease_until < now())
      order by run_after, created_at
      limit 1
      for update skip locked)
  returning j.*;
end;
$$;
revoke all on function public.ai_job_claim(integer) from public, anon, authenticated;
grant execute on function public.ai_job_claim(integer) to service_role;

-- ── worker wake-up ───────────────────────────────────────────────────────
insert into public.private_config (key, value, updated_at)
values ('ai_jobs_endpoint', 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/ai-jobs', now())
on conflict (key) do nothing;

create or replace function public.tick_ai_jobs()
returns bigint
language plpgsql
security definer
set search_path = public, extensions
as $$
declare v_url text; v_key text; v_anon text; v_id bigint;
begin
  if not exists (
    select 1 from public.ai_jobs
     where (status = 'queued' and run_after <= now())
        or (status = 'running' and lease_until < now())
  ) then
    return null;
  end if;

  select value into v_url  from public.private_config where key = 'ai_jobs_endpoint';
  select value into v_key  from public.private_config where key = 'automation_secret';
  select value into v_anon from public.private_config where key = 'anon_key';
  if v_url is null or v_key is null then
    raise notice 'tick_ai_jobs: ai_jobs_endpoint or automation_secret not configured.';
    return null;
  end if;

  select net.http_post(
    url     := v_url,
    body    := '{"action":"work"}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(v_anon, ''),
      'x-automation-key', v_key),
    timeout_milliseconds := 55000
  ) into v_id;
  return v_id;
end;
$$;
revoke all on function public.tick_ai_jobs() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'nowopen-ai-jobs';
select cron.schedule('nowopen-ai-jobs', '* * * * *', 'select public.tick_ai_jobs();');

-- ── monitoring (admin only) ──────────────────────────────────────────────
create or replace function public.ai_monitor(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 7), 31));
  v_today timestamptz := (date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos';
  v_since timestamptz := v_today - make_interval(days => v_days - 1);
  v_out jsonb;
begin
  if not public.is_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'generated_at', now(),
    'day_start', v_today,
    'days', v_days,
    'tasks', coalesce((
      select jsonb_agg(t order by t->>'task')
      from (
        select jsonb_build_object(
          'task', coalesce(r.task, u.task),
          'department', r.department,
          'enabled', r.enabled,
          'daily_budget_usd', r.daily_budget_usd,
          'spend_today_usd', coalesce(u.spend_today, 0),
          'calls_today', coalesce(u.calls_today, 0),
          'failures_today', coalesce(u.failures_today, 0),
          'calls', coalesce(u.calls, 0),
          'ok', coalesce(u.ok, 0),
          'spend_usd', coalesce(u.spend, 0),
          'unpriced_ok', coalesce(u.unpriced_ok, 0),
          'avg_latency_ms', u.avg_latency,
          'last_failure_at', u.last_failure_at,
          'last_failure_reason', u.last_failure_reason
        ) t
        from public.ai_task_routes r
        full join (
          select task,
                 sum(cost_usd) filter (where created_at >= v_today) spend_today,
                 count(*) filter (where created_at >= v_today) calls_today,
                 count(*) filter (where created_at >= v_today and not ok) failures_today,
                 count(*) calls,
                 count(*) filter (where ok) ok,
                 sum(cost_usd) spend,
                 count(*) filter (where ok and cost_usd is null) unpriced_ok,
                 round(avg(latency_ms))::integer avg_latency,
                 max(created_at) filter (where not ok) last_failure_at,
                 (array_agg(left(reason, 300) order by created_at desc) filter (where not ok))[1] last_failure_reason
            from public.ai_usage
           where created_at >= v_since
           group by task
        ) u on u.task = r.task
      ) x
    ), '[]'::jsonb),
    'providers', coalesce((
      select jsonb_agg(p order by p->>'provider', p->>'model')
      from (
        select jsonb_build_object(
          'provider', a->>'provider',
          'model', a->>'model',
          'tries', count(*),
          'ok', count(*) filter (where (a->>'ok')::boolean),
          'rate_limited', count(*) filter (where a->>'status' = '429'),
          'last_ok_at', max(u.created_at) filter (where (a->>'ok')::boolean),
          'last_error', (array_agg(left(coalesce(a->>'detail', a->>'status'), 300) order by u.created_at desc)
                          filter (where not coalesce((a->>'ok')::boolean, false)))[1]
        ) p
        from public.ai_usage u
        cross join lateral jsonb_array_elements(coalesce(u.attempts, '[]'::jsonb)) a
        where u.created_at >= now() - interval '24 hours'
          and a ? 'provider' and a->>'provider' is not null
        group by a->>'provider', a->>'model'
      ) y
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'calls', d.calls, 'ok', d.ok, 'spend_usd', d.spend) order by d.day)
      from (
        select (date_trunc('day', created_at at time zone 'Africa/Lagos'))::date as day,
               count(*) calls, count(*) filter (where ok) ok, coalesce(sum(cost_usd), 0) spend
          from public.ai_usage
         where created_at >= v_since
         group by 1
      ) d
    ), '[]'::jsonb),
    'jobs', jsonb_build_object(
      'queued', (select count(*) from public.ai_jobs where status = 'queued'),
      'running', (select count(*) from public.ai_jobs where status = 'running'),
      'failed_24h', (select count(*) from public.ai_jobs where status = 'failed' and finished_at >= now() - interval '24 hours'),
      'succeeded_24h', (select count(*) from public.ai_jobs where status = 'succeeded' and finished_at >= now() - interval '24 hours'),
      'oldest_queued_at', (select min(created_at) from public.ai_jobs where status = 'queued'),
      'stuck', (select count(*) from public.ai_jobs where status = 'running' and lease_until < now())
    )
  ) into v_out;
  return v_out;
end;
$$;
revoke all on function public.ai_monitor(integer) from public, anon;
grant execute on function public.ai_monitor(integer) to authenticated;

-- ── a person's own history ───────────────────────────────────────────────
create or replace function public.my_ai_activity(p_limit integer default 50)
returns table (kind text, at timestamptz, task text, description text, ok boolean, status text, result_text text)
language sql
stable
security definer
set search_path = public
as $$
  select * from (
    select 'call'::text, u.created_at, u.task, r.description, u.ok, case when u.ok then 'done' else 'failed' end, null::text
      from public.ai_usage u
      left join public.ai_task_routes r on r.task = u.task
     where auth.uid() is not null and u.user_id = auth.uid()
       and (u.ref is null or u.ref not like 'job:%')
    union all
    select 'job'::text, j.created_at, j.task, r.description, j.status = 'succeeded', j.status, j.result_text
      from public.ai_jobs j
      left join public.ai_task_routes r on r.task = j.task
     where auth.uid() is not null and j.user_id = auth.uid()
  ) x
  order by 2 desc
  limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;
revoke all on function public.my_ai_activity(integer) from public, anon;
grant execute on function public.my_ai_activity(integer) to authenticated;
