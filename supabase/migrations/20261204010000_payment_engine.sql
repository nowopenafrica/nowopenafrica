-- Payment engine: a gateway registry, server-priced checkouts, a webhook
-- delivery log, and refund / dispute flags. (2026-12-04)
--
-- WHY
--   · Plan, add-on, boost and booking checkouts took their amount from the
--     browser. A tampered page could pay N50 for a N18,000 plan and
--     planActivation would grant it. From now on a checkout row is created by
--     the payment-checkout / initialize-transaction functions (service_role),
--     which price it themselves and stamp price_source = 'server'. The browser
--     may only record a 'lead' (an unpaid interest capture).
--   · NowOpen is adding gateways (Paystack today; Flutterwave, PayPal, Stripe,
--     Korapay, Monnify, OPay, Moniepoint next). payment_providers says which
--     exist, which are switched on, and where each one is offered. A gateway
--     cannot be switched on until its adapter has been built and tested
--     (adapter_ready), so a row here never means "this works" by itself.
--   · Nothing recorded what a webhook delivered. payment_webhook_events does,
--     one row per distinct delivery, so replays are visible and refused.
--   · Refunds and chargebacks were ignored. They now FLAG the intent for an
--     admin; nothing is reversed automatically (the ledger's own admin refund
--     functions stay the only way NOC is taken back).

-- ── 1. Gateway registry ─────────────────────────────────────────────────
create table if not exists public.payment_providers (
  code          text primary key check (code ~ '^[a-z0-9_]+$'),
  name          text not null,
  enabled       boolean not null default false,
  adapter_ready boolean not null default false,
  scope         text not null check (scope in ('local', 'international', 'both')),
  countries     text[] not null default '{}',   -- ISO 3166 alpha-2 where it is offered first
  currencies    text[] not null default '{}',   -- ISO 4217 it can charge in
  methods       text[] not null default '{}',   -- card, bank_transfer, ussd, mobile_money, paypal, wallet …
  priority      integer not null default 100,   -- lower = shown first among equals
  settles_to    text,                           -- where its payouts land, e.g. 'NGN bank', 'Grey USD'
  notes         text,
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  constraint payment_providers_ready_before_enabled check (not enabled or adapter_ready)
);

alter table public.payment_providers enable row level security;

drop policy if exists "Anyone can see the payment gateways" on public.payment_providers;
create policy "Anyone can see the payment gateways" on public.payment_providers
  for select to anon, authenticated using (true);
-- No insert/update/delete policies: changes go through payment_admin_set_provider.

-- Only Paystack has an adapter today. The other rows are the founder's chosen
-- gateways (2026-12-04), recorded switched off; their countries, currencies
-- and methods are re-checked against each provider's docs when its adapter
-- is built, and notes says so.
insert into public.payment_providers
  (code, name, enabled, adapter_ready, scope, countries, currencies, methods, priority, settles_to, notes)
values
  ('paystack', 'Paystack', true, true, 'both',
   '{NG,GH,ZA,KE}', '{NGN,GHS,ZAR,KES,USD}', '{card,bank_transfer,ussd,mobile_money,bank}', 10,
   'Local bank account', 'Live adapter. Production still uses TEST keys as of 2026-12-04.'),
  ('flutterwave', 'Flutterwave', false, false, 'both',
   '{NG,GH,KE,ZA,UG,TZ,RW,ZM,CI,SN,CM,EG}', '{NGN,USD,GBP,EUR,GHS,KES,ZAR,UGX,TZS,RWF,ZMW,XOF,XAF,EGP}',
   '{card,bank_transfer,ussd,mobile_money}', 20, null, 'Adapter not built. Coverage to confirm from Flutterwave docs.'),
  ('paypal', 'PayPal', false, false, 'international',
   '{US,GB,CA,EU}', '{USD,GBP,EUR,CAD}', '{paypal,card}', 30, null,
   'Adapter not built. Confirm the business account can receive in our country.'),
  ('stripe', 'Stripe', false, false, 'international',
   '{US,GB,CA,EU}', '{USD,GBP,EUR,CAD}', '{card}', 25, 'Grey USD (ACH)',
   'Adapter not built. Needs a Stripe-supported entity; payouts could land in Grey USD.'),
  ('korapay', 'Korapay', false, false, 'local',
   '{NG,KE,GH}', '{NGN,KES,GHS,USD}', '{card,bank_transfer,mobile_money}', 40, null, 'Adapter not built.'),
  ('monnify', 'Monnify', false, false, 'local',
   '{NG}', '{NGN}', '{card,bank_transfer,ussd}', 45, null, 'Adapter not built.'),
  ('opay', 'OPay', false, false, 'local',
   '{NG}', '{NGN}', '{card,bank_transfer,wallet,ussd}', 50, null, 'Adapter not built.'),
  ('moniepoint', 'Moniepoint', false, false, 'local',
   '{NG}', '{NGN}', '{card,bank_transfer}', 55, null, 'Adapter not built.')
on conflict (code) do nothing;

create or replace function public.payment_admin_set_provider(
  p_code text,
  p_enabled boolean default null,
  p_priority integer default null
)
returns public.payment_providers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.payment_providers;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can change payment gateways.' using errcode = 'insufficient_privilege';
  end if;
  update public.payment_providers
     set enabled    = coalesce(p_enabled, enabled),
         priority   = coalesce(p_priority, priority),
         updated_at = now(),
         updated_by = auth.uid()
   where code = p_code
  returning * into v_row;
  if v_row.code is null then
    raise exception 'Unknown payment gateway %', p_code using errcode = 'no_data_found';
  end if;
  return v_row;
end $$;

revoke all on function public.payment_admin_set_provider(text, boolean, integer) from public, anon;
grant execute on function public.payment_admin_set_provider(text, boolean, integer) to authenticated;

-- ── 2. What a checkout row records about its price ──────────────────────
alter table public.payment_intents
  add column if not exists price_source    text check (price_source in ('server', 'client')),
  add column if not exists fx_rate         numeric,
  add column if not exists fx_source       text,
  add column if not exists buyer_country   text,
  add column if not exists provider_domain text check (provider_domain is null or provider_domain in ('test', 'live')),
  add column if not exists flag            text check (flag in ('refund_pending', 'refunded', 'refund_failed', 'disputed', 'dispute_resolved')),
  add column if not exists flag_detail     jsonb,
  add column if not exists flagged_at      timestamptz;

comment on column public.payment_intents.price_source is
  'server = priced by payment-checkout / initialize-transaction; NULL = a row from before 2026-12-04 (browser-priced). Only server rows may grant a plan.';

-- ── 3. The browser records interest, never a checkout ───────────────────
drop policy if exists "Anyone can start a checkout" on public.payment_intents;
create policy "Anyone can start a checkout" on public.payment_intents
  for insert to anon, authenticated
  with check (
    coalesce(status, 'lead') = 'lead'
    and verified_via is null
    and price_source is null
    and flag is null
    and (user_id is null or user_id = auth.uid())
    and kind <> 'credits'
  );

create or replace function public.guard_payment_intent_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() is null or auth.role() = 'service_role' or public.is_admin() then
    return NEW;
  end if;
  if NEW.status is distinct from OLD.status
     or NEW.verified_via is distinct from OLD.verified_via
     or NEW.amount_local is distinct from OLD.amount_local
     or NEW.amount_usd is distinct from OLD.amount_usd
     or NEW.currency is distinct from OLD.currency
     or NEW.kind is distinct from OLD.kind
     or NEW.item_id is distinct from OLD.item_id
     or NEW.user_id is distinct from OLD.user_id
     or NEW.reference is distinct from OLD.reference
     or NEW.provider is distinct from OLD.provider
     or NEW.price_source is distinct from OLD.price_source
     or NEW.fx_rate is distinct from OLD.fx_rate
     or NEW.provider_domain is distinct from OLD.provider_domain
     or NEW.flag is distinct from OLD.flag
     or NEW.flag_detail is distinct from OLD.flag_detail then
    raise exception 'Payment status and amounts are set by payment verification only.'
      using errcode = 'insufficient_privilege';
  end if;
  return NEW;
end $$;

create unique index if not exists payment_intents_reference_key
  on public.payment_intents (reference) where reference is not null;

-- ── 4. Webhook delivery log ─────────────────────────────────────────────
create table if not exists public.payment_webhook_events (
  id            bigint generated always as identity primary key,
  provider      text not null,
  delivery_key  text not null,          -- provider delivery id, else sha256 of the raw body
  event_type    text,
  reference     text,
  scheme        text,                   -- which signature scheme passed
  outcome       text not null default 'received'
                check (outcome in ('received', 'processed', 'ignored', 'unmatched', 'refused', 'error')),
  detail        text,
  payload       jsonb,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  attempts      integer not null default 1,
  unique (provider, delivery_key)
);

create index if not exists payment_webhook_events_reference_idx on public.payment_webhook_events (reference);
create index if not exists payment_webhook_events_received_idx on public.payment_webhook_events (received_at desc);

alter table public.payment_webhook_events enable row level security;

drop policy if exists "Admins read webhook deliveries" on public.payment_webhook_events;
create policy "Admins read webhook deliveries" on public.payment_webhook_events
  for select to authenticated using (public.is_admin());
-- Writes: service_role only (the webhook functions). No client policies.
