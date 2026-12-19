-- NowOpen AI: daily call caps (2026-12-19).
--
-- The free Groq models allow about 100 requests a day each, shared by every
-- task. On 12-19 two schedules (Spotlight autopilot every 15 minutes, the
-- recategorise sweep twice an hour) made 213 of 306 calls and the models ran
-- out by evening. A cap stops a task once it has made that many calls in a
-- Lagos day; the gateway then refuses without calling any provider, and the
-- callers already fall back (Spotlight uses rules copy; the sweep stops).
--
-- Additive: one nullable column (null = no cap), two values set, and
-- ai_monitor re-created to report the cap.
-- Rollback: alter table public.ai_task_routes drop column daily_call_cap;
-- then re-run the ai_monitor definition from 20261219180000.

alter table public.ai_task_routes
  add column if not exists daily_call_cap integer check (daily_call_cap >= 0);

comment on column public.ai_task_routes.daily_call_cap is
  'Most calls the task may make in a Lagos day (calls refused by the cap do not count). Null = no cap.';

update public.ai_task_routes set daily_call_cap = 30
 where task in ('media.spotlight_write', 'business.recategorise') and daily_call_cap is null;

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
          'daily_call_cap', r.daily_call_cap,
          'spend_today_usd', coalesce(u.spend_today, 0),
          'calls_today', coalesce(u.calls_today, 0),
          'failures_today', coalesce(u.failures_today, 0),
          'refused_today', coalesce(u.refused_today, 0),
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
                 count(*) filter (where created_at >= v_today and not coalesce(reason ilike '%daily call cap%', false)) calls_today,
                 count(*) filter (where created_at >= v_today and not ok and not coalesce(reason ilike '%daily call cap%', false)) failures_today,
                 count(*) filter (where created_at >= v_today and coalesce(reason ilike '%daily call cap%', false)) refused_today,
                 count(*) calls,
                 count(*) filter (where ok) ok,
                 sum(cost_usd) spend,
                 count(*) filter (where ok and cost_usd is null) unpriced_ok,
                 round(avg(latency_ms))::integer avg_latency,
                 max(created_at) filter (where not ok and not coalesce(reason ilike '%daily call cap%', false)) last_failure_at,
                 (array_agg(left(reason, 300) order by created_at desc) filter (where not ok and not coalesce(reason ilike '%daily call cap%', false)))[1] last_failure_reason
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
