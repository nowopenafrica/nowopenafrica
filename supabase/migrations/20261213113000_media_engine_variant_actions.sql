-- Admin actions on one channel version of a post, from Admin > Brand Social > Failed.
-- The variant guard keeps dispatch fields out of the browser's reach, so these
-- go through one audited, admin-only function. Every action is written to
-- brand_social_attempts (outcome 'skipped', trigger 'admin:<action>').
--
--   retry       go out on the next run (time set to now, tries reset)
--   reschedule  go out at p_planned_at (tries reset)
--   cancel      never go out (failed, no retry)
create or replace function public.brand_social_variant_action(p_variant uuid, p_action text, p_planned_at timestamptz default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v record; who text;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_action not in ('retry','reschedule','cancel') then raise exception 'Unknown action %', p_action; end if;
  select * into v from public.brand_social_variants where id = p_variant for update;
  if not found then raise exception 'That post version no longer exists.'; end if;
  if v.dispatch_status in ('sent','sending') then raise exception 'This version has already gone out (or is going out now).'; end if;
  if p_action = 'reschedule' and (p_planned_at is null or p_planned_at < now() - interval '5 minutes') then
    raise exception 'Pick a time in the future.';
  end if;
  select coalesce(email, id::text) into who from public.users where id = auth.uid();

  perform set_config('brand_social.trusted', 'on', true);
  if p_action = 'cancel' then
    update public.brand_social_variants
       set dispatch_status = 'failed', next_attempt_at = null, last_error = 'Cancelled by ' || coalesce(who, 'an admin') || '.'
     where id = p_variant;
  else
    update public.brand_social_variants
       set dispatch_status = 'pending', attempts = 0, next_attempt_at = null, last_error = null, pending_container_id = null,
           planned_at = case when p_action = 'retry' then now() else p_planned_at end
     where id = p_variant;
  end if;
  perform set_config('brand_social.trusted', 'off', true);

  insert into public.brand_social_attempts (variant_id, channel, route, trigger, finished_at, outcome, error)
  select v.id, v.channel, coalesce(ch.publish_route, 'unknown'), 'admin:' || p_action, now(), 'skipped',
         p_action || ' by ' || coalesce(who, 'an admin') || coalesce(' for ' || p_planned_at::text, '') || coalesce('; was: ' || v.last_error, '')
    from (select 1) x left join public.brand_social_channels ch on ch.id = v.channel;
end $$;
revoke all on function public.brand_social_variant_action(uuid, text, timestamptz) from public, anon;
grant execute on function public.brand_social_variant_action(uuid, text, timestamptz) to authenticated;
