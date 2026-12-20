-- Premium downloads: a Premium library design costs NOC to download.
--
-- Founder, 2026-12-20: "premium creatives requires NOC on download, prompt
-- NOC cost when about to download". The price is the one already set on
-- 2026-12-12: credit_actions create.template.premium-library (25 NOC).
--
-- WHAT THIS DOES
--   1. Lets exactly that one template row be switched on. The CHECK from
--      20261118020000 kept every template row off "until entitlements exist";
--      this migration is those entitlements, for this one price. Every other
--      template row (the per-item tiers) stays held off.
--   2. Switches the row on.
--   3. Adds two functions the Create page and the Studio call:
--        premium_download_quote(key) -> cost, owned, available, signed_in
--        premium_download_buy(key)   -> charges once per person per design
--
-- WHY THE REFERENCE CARRIES THE USER
--   credit_apply de-duplicates on (type, reference) across ALL users. A
--   reference of just the design key would let the first buyer's charge
--   answer everyone after them, for free. The reference is built here, from
--   auth.uid(), never accepted from the caller.
--
-- ENTITLEMENT = THE LEDGER ROW
--   Buying records a usage transaction 'premium-dl:<user>:<key>'. Owning a
--   design is that row existing. So a second download of the same design is
--   free, a download that failed after paying can simply be retried, and
--   there is no second table to drift from the ledger.

alter table public.credit_actions
  drop constraint if exists credit_actions_template_off;
alter table public.credit_actions
  add constraint credit_actions_template_off
  check (category <> 'template' or not enabled or slug = 'create.template.premium-library');

comment on constraint credit_actions_template_off on public.credit_actions is
  'Per-item Create template prices stay configuration only. create.template.premium-library may be on: premium_download_buy (20261220220000) is its entitlement.';

update public.credit_actions
   set enabled = true, updated_at = now()
 where slug = 'create.template.premium-library';

create or replace function public.premium_download_quote(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_cost integer;
  v_owned boolean := false;
  v_available integer;
begin
  if p_key is null or p_key !~ '^[A-Za-z0-9_.:-]{1,120}$' then
    raise exception 'Not a design key.' using errcode = 'invalid_parameter_value';
  end if;
  select credit_cost into v_cost
    from public.credit_actions
   where slug = 'create.template.premium-library' and enabled;
  if v_user is not null then
    select exists (
      select 1 from public.credit_transactions
       where user_id = v_user and type = 'usage'
         and reference = 'premium-dl:' || v_user::text || ':' || p_key
    ) into v_owned;
    v_available := public.credit_available(v_user);
  end if;
  return jsonb_build_object(
    'cost', v_cost,
    'on_sale', v_cost is not null,
    'owned', v_owned,
    'available', v_available,
    'signed_in', v_user is not null
  );
end $$;

create or replace function public.premium_download_buy(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_ref text;
  v_txn public.credit_transactions;
begin
  if v_user is null then
    raise exception 'Sign in to download premium designs.' using errcode = 'insufficient_privilege';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9_.:-]{1,120}$' then
    raise exception 'Not a design key.' using errcode = 'invalid_parameter_value';
  end if;
  v_ref := 'premium-dl:' || v_user::text || ':' || p_key;

  if exists (select 1 from public.credit_transactions
              where user_id = v_user and type = 'usage' and reference = v_ref) then
    return jsonb_build_object('owned', true, 'charged', false);
  end if;

  -- Raises 'Not enough credits ...' (check_violation) or refuses a switched-off
  -- action; nothing is recorded then. Two racing calls land one charge: the
  -- ledger's (type, reference) uniqueness returns the first row to the second.
  v_txn := public.credit_charge('create.template.premium-library', v_ref, null);
  return jsonb_build_object(
    'owned', true,
    'charged', true,
    'cost', abs(coalesce(v_txn.amount, 0)),
    'balance_after', v_txn.balance_after
  );
end $$;

revoke all on function public.premium_download_quote(text) from public, anon;
revoke all on function public.premium_download_buy(text) from public, anon;
grant execute on function public.premium_download_quote(text) to authenticated;
grant execute on function public.premium_download_buy(text) to authenticated;
