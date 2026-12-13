-- An evergreen post the publisher handed back to the planner carries
-- last_error 'MISSED: …' until the planner gives it a new time. Without this
-- filter the overdue sweep would pick the same rows up again on every tick.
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
     and coalesce(v.last_error, '') not like 'MISSED%'
     and c.status in ('approved','sent')
     and c.approved_by is not null
     and coalesce(v.planned_at, c.planned_at) < p_now - make_interval(mins => p_grace_minutes)
   order by coalesce(v.planned_at, c.planned_at)
   limit p_limit;
$$;
revoke all on function public.brand_social_overdue(timestamptz, int, text[], int) from public, anon, authenticated;
grant execute on function public.brand_social_overdue(timestamptz, int, text[], int) to service_role;
