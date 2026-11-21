/*
  # Onboarding ledgers: readable by admins only

  FOUND 2026-11-22: `onboarding_messages_list` and
  `onboarding_manual_sends_list` are SECURITY DEFINER, so they bypass RLS on
  tables whose grants were revoked precisely to keep them private, and they
  checked no role. Execute was granted to `authenticated`, so ANY signed-in
  account could read every onboarding send: recipients' phone numbers and
  emails, message text, provider errors.

  The only screen that reads them is the admin Onboarding tab, which is
  admin-only, and the sibling `onboarding_messages_requeue` already requires
  is_admin(). These now match it. Same columns, same ordering, same limits:
  for an admin nothing changes; for anyone else the result is empty.
*/

create or replace function public.onboarding_manual_sends_list(
  p_limit  integer default 50,
  p_offset integer default 0
)
returns setof public.onboarding_manual_sends
language sql
stable
security definer
set search_path = public
as $$
  select * from public.onboarding_manual_sends
  where public.is_admin()
  order by created_at desc
  limit greatest(1, least(p_limit, 200))
  offset greatest(0, p_offset);
$$;

create or replace function public.onboarding_messages_list(
  p_limit  integer default 50,
  p_offset integer default 0
)
returns setof public.onboarding_messages
language sql
stable
security definer
set search_path = public
as $$
  select * from public.onboarding_messages
  where public.is_admin()
  order by created_at desc
  limit greatest(1, least(p_limit, 200))
  offset greatest(0, p_offset);
$$;

revoke all on function public.onboarding_manual_sends_list(integer, integer) from public, anon;
revoke all on function public.onboarding_messages_list(integer, integer) from public, anon;
grant execute on function public.onboarding_manual_sends_list(integer, integer) to authenticated;
grant execute on function public.onboarding_messages_list(integer, integer) to authenticated;

comment on function public.onboarding_manual_sends_list(integer, integer) is
  'Admin Onboarding tab. SECURITY DEFINER, so it checks is_admin() itself - empty for anyone else.';
comment on function public.onboarding_messages_list(integer, integer) is
  'Admin Onboarding tab. SECURITY DEFINER, so it checks is_admin() itself - empty for anyone else.';
