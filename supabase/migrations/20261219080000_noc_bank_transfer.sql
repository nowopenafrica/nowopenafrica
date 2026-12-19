-- NOC top-ups by bank transfer to NowOpen's own accounts (OPay, Moniepoint
-- for naira; Grey for dollars), next to Paystack (card, bank, USSD).
--
--   1. noc_start_transfer(pack)     prices from the pack row, same market
--      gates as noc_start_purchase (off / sandbox = admins / live = everyone).
--      Creates a noc_purchase_orders row (so reports, history and refunds see
--      it) plus a noc_transfer_orders row, and returns NowOpen's accounts for
--      that currency with a short reference to use as the transfer description.
--   2. noc_submit_transfer(...)     the buyer says they sent it (payer name,
--      date, optional receipt in their own private folder).
--   3. noc_admin_confirm_transfer   an admin who has seen the money arrive
--      enters the amount received; only the exact price credits the wallet,
--      through the same ledger as a card purchase (class 'purchased').
--      noc_admin_reject_transfer   says why, and the buyer can try again.
--
-- A buyer's word or receipt never credits anything. NowOpen's receiving
-- accounts are typed in by an admin (never seeded here) and every change is
-- audited. Accounts are shown only inside a started top-up.

-- ---------------------------------------------------------------------------
-- NowOpen's receiving accounts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.noc_receiving_accounts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider       text NOT NULL CHECK (length(btrim(provider)) BETWEEN 2 AND 60),          -- "OPay", "Moniepoint", "Grey"
  currency       text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  account_name   text NOT NULL CHECK (length(btrim(account_name)) BETWEEN 2 AND 120),
  account_number text NOT NULL CHECK (account_number ~ '^[A-Za-z0-9 -]{4,40}$'),
  bank_name      text CHECK (bank_name IS NULL OR length(bank_name) <= 120),             -- e.g. "Lead Bank" behind a Grey USD account
  routing_number text CHECK (routing_number IS NULL OR routing_number ~ '^[0-9]{9}$'),   -- US ACH
  swift_code     text CHECK (swift_code IS NULL OR swift_code ~ '^[A-Z0-9]{8}([A-Z0-9]{3})?$'),
  account_type   text CHECK (account_type IS NULL OR length(account_type) <= 40),
  bank_address   text CHECK (bank_address IS NULL OR length(bank_address) <= 300),
  instructions   text CHECK (instructions IS NULL OR length(instructions) <= 500),
  enabled        boolean NOT NULL DEFAULT true,
  sort_order     integer NOT NULL DEFAULT 100,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid REFERENCES public.users(id) ON DELETE SET NULL,
  archived_at    timestamptz
);

ALTER TABLE public.noc_receiving_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.noc_receiving_accounts FROM anon, authenticated;
GRANT SELECT ON public.noc_receiving_accounts TO authenticated;
DROP POLICY IF EXISTS noc_receiving_accounts_admin ON public.noc_receiving_accounts;
CREATE POLICY noc_receiving_accounts_admin ON public.noc_receiving_accounts
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.noc_admin_save_account(
  p_id uuid, p_provider text, p_currency text, p_account_name text, p_account_number text,
  p_bank_name text DEFAULT NULL, p_routing_number text DEFAULT NULL, p_swift_code text DEFAULT NULL,
  p_account_type text DEFAULT NULL, p_bank_address text DEFAULT NULL, p_instructions text DEFAULT NULL,
  p_enabled boolean DEFAULT true, p_sort_order integer DEFAULT 100)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_id uuid; v_before jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.noc_receiving_accounts (provider, currency, account_name, account_number, bank_name, routing_number,
      swift_code, account_type, bank_address, instructions, enabled, sort_order, updated_by)
    VALUES (btrim(p_provider), upper(btrim(p_currency)), btrim(p_account_name), btrim(p_account_number),
      nullif(btrim(p_bank_name), ''), nullif(regexp_replace(coalesce(p_routing_number, ''), '\D', '', 'g'), ''),
      nullif(upper(btrim(p_swift_code)), ''), nullif(btrim(p_account_type), ''), nullif(btrim(p_bank_address), ''),
      nullif(btrim(p_instructions), ''), coalesce(p_enabled, true), coalesce(p_sort_order, 100), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    SELECT to_jsonb(a) - 'account_number' || jsonb_build_object('account_last4', right(a.account_number, 4))
      INTO v_before FROM public.noc_receiving_accounts a WHERE id = p_id AND archived_at IS NULL;
    IF v_before IS NULL THEN RAISE EXCEPTION 'That account was not found.' USING ERRCODE = 'P0002'; END IF;
    UPDATE public.noc_receiving_accounts SET
      provider = btrim(p_provider), currency = upper(btrim(p_currency)), account_name = btrim(p_account_name),
      account_number = btrim(p_account_number), bank_name = nullif(btrim(p_bank_name), ''),
      routing_number = nullif(regexp_replace(coalesce(p_routing_number, ''), '\D', '', 'g'), ''),
      swift_code = nullif(upper(btrim(p_swift_code)), ''), account_type = nullif(btrim(p_account_type), ''),
      bank_address = nullif(btrim(p_bank_address), ''), instructions = nullif(btrim(p_instructions), ''),
      enabled = coalesce(p_enabled, true), sort_order = coalesce(p_sort_order, 100), updated_at = now(), updated_by = auth.uid()
    WHERE id = p_id;
    v_id := p_id;
  END IF;
  -- The audit keeps only the last four digits.
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), CASE WHEN p_id IS NULL THEN 'noc_account_added' ELSE 'noc_account_changed' END,
          'noc_receiving_account', v_id::text,
          jsonb_build_object('before', v_before, 'provider', p_provider, 'currency', upper(p_currency),
                             'account_last4', right(btrim(p_account_number), 4), 'enabled', p_enabled));
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.noc_admin_archive_account(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  UPDATE public.noc_receiving_accounts SET archived_at = now(), enabled = false, updated_at = now(), updated_by = auth.uid()
   WHERE id = p_id AND archived_at IS NULL;
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), 'noc_account_archived', 'noc_receiving_account', p_id::text, '{}'::jsonb);
END $$;

-- ---------------------------------------------------------------------------
-- Transfer orders
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.noc_transfer_orders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL UNIQUE REFERENCES public.noc_purchase_orders(id) ON DELETE RESTRICT,
  user_id         uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reference       text NOT NULL UNIQUE CHECK (reference ~ '^NOC-[A-Z0-9]{5}-[A-Z0-9]{5}$'),
  status          text NOT NULL DEFAULT 'awaiting_transfer'
                  CHECK (status IN ('awaiting_transfer', 'submitted', 'confirmed', 'rejected', 'cancelled')),
  account_id      uuid REFERENCES public.noc_receiving_accounts(id),
  payer_name      text CHECK (payer_name IS NULL OR length(btrim(payer_name)) BETWEEN 2 AND 120),
  paid_on         date,
  receipt_path    text CHECK (receipt_path IS NULL OR length(receipt_path) <= 300),
  submitted_at    timestamptz,
  received_minor  bigint CHECK (received_minor IS NULL OR received_minor > 0),
  reviewed_by     uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at     timestamptz,
  reject_reason   text CHECK (reject_reason IS NULL OR length(btrim(reject_reason)) BETWEEN 3 AND 300),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS noc_transfer_orders_user_idx ON public.noc_transfer_orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS noc_transfer_orders_status_idx ON public.noc_transfer_orders (status, submitted_at);

ALTER TABLE public.noc_transfer_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.noc_transfer_orders FROM anon, authenticated;
GRANT SELECT ON public.noc_transfer_orders TO authenticated;
DROP POLICY IF EXISTS noc_transfer_orders_read ON public.noc_transfer_orders;
CREATE POLICY noc_transfer_orders_read ON public.noc_transfer_orders
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

-- Receipts: private bucket, each person writes and reads only their own folder;
-- admins read all. 10 MB, images and PDF.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('noc-transfer-receipts', 'noc-transfer-receipts', false, 10485760,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "NOC transfer receipts: owner uploads" ON storage.objects;
CREATE POLICY "NOC transfer receipts: owner uploads" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'noc-transfer-receipts' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "NOC transfer receipts: owner or admin reads" ON storage.objects;
CREATE POLICY "NOC transfer receipts: owner or admin reads" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'noc-transfer-receipts' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()));

-- "NOC-7K2QX-M4PZR": easy to type into a banking app, no 0/O/1/I confusion.
CREATE OR REPLACE FUNCTION public.noc_transfer_reference()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE a constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text := ''; b bytea := extensions.gen_random_bytes(10); i int;
BEGIN
  FOR i IN 0..9 LOOP s := s || substr(a, (get_byte(b, i) % 32) + 1, 1); END LOOP;
  RETURN 'NOC-' || left(s, 5) || '-' || right(s, 5);
END $$;

-- The accounts a buyer may pay into for one currency (public fields only).
CREATE OR REPLACE FUNCTION public.noc_accounts_for(p_currency text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'provider', provider, 'currency', currency, 'account_name', account_name,
    'account_number', account_number, 'bank_name', bank_name, 'routing_number', routing_number,
    'swift_code', swift_code, 'account_type', account_type, 'bank_address', bank_address,
    'instructions', instructions) ORDER BY sort_order, provider), '[]'::jsonb)
  FROM public.noc_receiving_accounts
  WHERE currency = upper(p_currency) AND enabled AND archived_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.noc_accounts_for(text) FROM PUBLIC, anon, authenticated;

-- What the browser needs to show a transfer, for its owner (or an admin).
CREATE OR REPLACE FUNCTION public.noc_transfer_view(p_reference text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE t public.noc_transfer_orders; o public.noc_purchase_orders; p public.credit_packages;
BEGIN
  SELECT * INTO t FROM public.noc_transfer_orders WHERE reference = upper(btrim(p_reference));
  IF t.id IS NULL OR (t.user_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin()) THEN
    RAISE EXCEPTION 'That top-up was not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO o FROM public.noc_purchase_orders WHERE id = t.order_id;
  SELECT * INTO p FROM public.credit_packages WHERE slug = o.pack_slug;
  RETURN jsonb_build_object(
    'reference', t.reference, 'status', t.status, 'pack', o.pack_slug, 'pack_name', p.name,
    'credits', o.credits + o.bonus_credits, 'amount_minor', o.price_minor, 'currency', o.currency, 'mode', o.mode,
    'payer_name', t.payer_name, 'paid_on', t.paid_on, 'has_receipt', t.receipt_path IS NOT NULL,
    'submitted_at', t.submitted_at, 'reject_reason', t.reject_reason, 'created_at', t.created_at,
    -- Accounts only while there is something to pay.
    'accounts', CASE WHEN t.status IN ('awaiting_transfer', 'rejected', 'submitted') THEN public.noc_accounts_for(o.currency) ELSE '[]'::jsonb END);
END $$;

CREATE OR REPLACE FUNCTION public.noc_start_transfer(p_pack text, p_market text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user uuid := auth.uid(); v_prog public.noc_programme; v_market public.noc_markets; v_pack public.credit_packages;
  v_mode text; v_open integer; v_ref text; v_order uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Sign in to buy credits.' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO v_prog FROM public.noc_programme WHERE id;
  SELECT * INTO v_market FROM public.noc_markets WHERE code = coalesce(p_market, v_prog.default_market);
  IF NOT FOUND OR NOT v_market.enabled THEN RAISE EXCEPTION 'NOC is not offered in that market.' USING ERRCODE = 'restrict_violation'; END IF;
  v_mode := v_market.purchase_mode;
  IF v_mode = 'off' THEN RAISE EXCEPTION 'Credit top-ups are not open yet.' USING ERRCODE = 'restrict_violation'; END IF;
  IF v_mode = 'sandbox' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Credit top-ups are being tested and are not open yet.' USING ERRCODE = 'restrict_violation';
  END IF;

  SELECT * INTO v_pack FROM public.credit_packages WHERE slug = p_pack;
  IF NOT FOUND OR NOT v_pack.active OR v_pack.price_minor IS NULL THEN
    RAISE EXCEPTION 'That pack is not for sale.' USING ERRCODE = 'restrict_violation';
  END IF;
  IF v_pack.currency <> v_market.currency OR coalesce(v_pack.market, v_market.code) <> v_market.code THEN
    RAISE EXCEPTION 'That pack is not sold in %.', v_market.name USING ERRCODE = 'restrict_violation';
  END IF;
  IF public.noc_accounts_for(v_market.currency) = '[]'::jsonb THEN
    RAISE EXCEPTION 'Bank transfer is not available for % yet. Pay by card, bank or USSD instead.', v_market.currency
      USING ERRCODE = 'restrict_violation';
  END IF;

  SELECT count(*) INTO v_open FROM public.noc_transfer_orders
   WHERE user_id = v_user AND status IN ('awaiting_transfer', 'submitted');
  IF v_open >= 3 THEN
    RAISE EXCEPTION 'You already have 3 bank transfer top-ups open. Finish or cancel one first.' USING ERRCODE = 'check_violation';
  END IF;

  LOOP
    v_ref := public.noc_transfer_reference();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.noc_transfer_orders WHERE reference = v_ref)
          AND NOT EXISTS (SELECT 1 FROM public.noc_purchase_orders WHERE reference = v_ref);
  END LOOP;

  INSERT INTO public.noc_purchase_orders
    (reference, user_id, market, pack_slug, credits, bonus_credits, price_minor, currency, minor_per_noc, mode, note)
  VALUES (v_ref, v_user, v_market.code, v_pack.slug, v_pack.credits, v_pack.bonus_credits,
          v_pack.price_minor, v_market.currency, v_market.minor_per_noc, v_mode, 'bank transfer')
  RETURNING id INTO v_order;
  INSERT INTO public.noc_transfer_orders (order_id, user_id, reference) VALUES (v_order, v_user, v_ref);
  RETURN public.noc_transfer_view(v_ref);
END $$;

CREATE OR REPLACE FUNCTION public.noc_submit_transfer(p_reference text, p_payer_name text, p_paid_on date, p_receipt_path text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE t public.noc_transfer_orders;
BEGIN
  SELECT * INTO t FROM public.noc_transfer_orders WHERE reference = upper(btrim(p_reference)) FOR UPDATE;
  IF t.id IS NULL OR t.user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'That top-up was not found.' USING ERRCODE = 'P0002'; END IF;
  IF t.status NOT IN ('awaiting_transfer', 'rejected') THEN
    RAISE EXCEPTION 'This top-up is already %.', replace(t.status, '_', ' ') USING ERRCODE = 'check_violation';
  END IF;
  IF length(btrim(coalesce(p_payer_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Enter the name on the account you paid from.' USING ERRCODE = '22023';
  END IF;
  IF p_paid_on IS NULL OR p_paid_on > (now() AT TIME ZONE 'Africa/Lagos')::date + 1 OR p_paid_on < t.created_at::date - 1 THEN
    RAISE EXCEPTION 'Enter the date you sent the money.' USING ERRCODE = '22023';
  END IF;
  -- A receipt must be in the buyer's own folder.
  IF p_receipt_path IS NOT NULL AND split_part(p_receipt_path, '/', 1) <> auth.uid()::text THEN
    RAISE EXCEPTION 'That receipt is not yours.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.noc_transfer_orders SET status = 'submitted', payer_name = btrim(p_payer_name), paid_on = p_paid_on,
         receipt_path = coalesce(p_receipt_path, receipt_path), submitted_at = now(), reject_reason = NULL, updated_at = now()
   WHERE id = t.id;
  -- Tell every admin there is money to check.
  INSERT INTO public.notifications (user_id, title, body, type, link)
  SELECT u.id, 'Bank transfer to check: ' || t.reference,
         'A customer says they sent a credit top-up by bank transfer. Check the account before confirming.',
         'booking', '/admin/credits?tab=transfers'
    FROM public.users u WHERE u.role = 'admin';
  RETURN public.noc_transfer_view(t.reference);
END $$;

CREATE OR REPLACE FUNCTION public.noc_cancel_transfer(p_reference text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE t public.noc_transfer_orders;
BEGIN
  SELECT * INTO t FROM public.noc_transfer_orders WHERE reference = upper(btrim(p_reference)) FOR UPDATE;
  IF t.id IS NULL OR t.user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'That top-up was not found.' USING ERRCODE = 'P0002'; END IF;
  IF t.status NOT IN ('awaiting_transfer', 'rejected') THEN
    RAISE EXCEPTION 'Only a top-up you have not reported as paid can be cancelled.' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.noc_transfer_orders SET status = 'cancelled', updated_at = now() WHERE id = t.id;
  UPDATE public.noc_purchase_orders SET status = 'cancelled' WHERE id = t.order_id AND status = 'initiated';
  RETURN public.noc_transfer_view(t.reference);
END $$;

CREATE OR REPLACE FUNCTION public.noc_my_transfers()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'reference', t.reference, 'status', t.status, 'amount_minor', o.price_minor, 'currency', o.currency,
    'credits', o.credits + o.bonus_credits, 'created_at', t.created_at, 'reject_reason', t.reject_reason)
    ORDER BY t.created_at DESC), '[]'::jsonb)
  FROM public.noc_transfer_orders t JOIN public.noc_purchase_orders o ON o.id = t.order_id
  WHERE t.user_id = auth.uid() AND t.created_at > now() - interval '90 days';
$$;

-- ---------------------------------------------------------------------------
-- Admin review
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.noc_admin_transfers(p_filter text DEFAULT 'to_check')
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x.sort_at DESC), '[]'::jsonb) INTO r FROM (
    SELECT t.id, t.reference, t.status, t.payer_name, t.paid_on, t.receipt_path, t.submitted_at, t.created_at,
           t.reject_reason, t.received_minor, t.reviewed_at, o.price_minor AS amount_minor, o.currency, o.mode,
           o.pack_slug, o.credits + o.bonus_credits AS credits, u.email AS buyer_email, u.name AS buyer_name,
           coalesce(t.submitted_at, t.created_at) AS sort_at
      FROM public.noc_transfer_orders t
      JOIN public.noc_purchase_orders o ON o.id = t.order_id
      LEFT JOIN public.users u ON u.id = t.user_id
     WHERE CASE coalesce(p_filter, 'to_check')
             WHEN 'to_check' THEN t.status = 'submitted'
             WHEN 'waiting'  THEN t.status = 'awaiting_transfer'
             ELSE t.created_at > now() - interval '90 days' END
     LIMIT 200
  ) x;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.noc_admin_confirm_transfer(p_id uuid, p_received_minor bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE t public.noc_transfer_orders; o public.noc_purchase_orders; v_total integer; v_txn public.credit_transactions;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.noc_transfer_orders WHERE id = p_id FOR UPDATE;
  IF t.id IS NULL THEN RAISE EXCEPTION 'That top-up was not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO o FROM public.noc_purchase_orders WHERE id = t.order_id FOR UPDATE;
  IF t.status = 'confirmed' OR o.status = 'fulfilled' THEN
    RETURN jsonb_build_object('confirmed', true, 'replay', true, 'credits', o.credits + o.bonus_credits);
  END IF;
  IF t.status NOT IN ('submitted', 'awaiting_transfer', 'rejected') THEN
    RAISE EXCEPTION 'This top-up is %.', t.status USING ERRCODE = 'check_violation';
  END IF;
  -- Only the exact price. Anything else is settled with the customer first.
  IF p_received_minor IS NULL OR p_received_minor <> o.price_minor THEN
    RAISE EXCEPTION 'The amount received must be exactly the price (%). If it is different, reject it and say why.',
      o.price_minor USING ERRCODE = '22023';
  END IF;

  v_total := o.credits + o.bonus_credits;
  v_txn := public.credit_apply(
    o.user_id, 'purchase', v_total, 'pack:' || o.pack_slug, 'payment:' || o.reference,
    format('%s NOC (%s + %s bonus) — %s, bank transfer', v_total, o.credits, o.bonus_credits, o.pack_slug),
    null,
    jsonb_build_object('market', o.market, 'order_id', o.id, 'payment_reference', o.reference,
                       'provider_domain', 'live', 'verified_via', 'reconcile', 'method', 'bank_transfer',
                       'confirmed_by', auth.uid()),
    'purchased',
    jsonb_build_object('pack', o.pack_slug, 'price_minor', o.price_minor, 'currency', o.currency,
                       'credits', o.credits, 'bonus_credits', o.bonus_credits, 'face_minor_per_noc', o.minor_per_noc,
                       'effective_minor_per_noc', round(o.price_minor::numeric / v_total, 4)),
    null);

  UPDATE public.noc_purchase_orders
     SET status = 'fulfilled', paid_minor = p_received_minor, paid_currency = o.currency, provider_domain = 'live',
         verified_via = 'reconcile', credit_class = 'purchased', transaction_id = v_txn.id,
         paid_at = coalesce(paid_at, now()), fulfilled_at = now()
   WHERE id = o.id;
  UPDATE public.noc_transfer_orders
     SET status = 'confirmed', received_minor = p_received_minor, reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
   WHERE id = t.id;

  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), 'noc_transfer_confirmed', 'noc_transfer_order', t.id::text,
          jsonb_build_object('reference', o.reference, 'received_minor', p_received_minor, 'currency', o.currency, 'credits', v_total));
  INSERT INTO public.notifications (user_id, title, body, type, link)
  VALUES (o.user_id, 'Your credits are ready',
          format('We received your bank transfer for %s. %s NOC are in your wallet.', o.reference, v_total), 'booking', '/wallet');
  RETURN jsonb_build_object('confirmed', true, 'replay', false, 'credits', v_total, 'transaction_id', v_txn.id);
END $$;

CREATE OR REPLACE FUNCTION public.noc_admin_reject_transfer(p_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE t public.noc_transfer_orders;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only.' USING ERRCODE = '42501'; END IF;
  IF length(btrim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'Say why, so the customer can fix it.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO t FROM public.noc_transfer_orders WHERE id = p_id FOR UPDATE;
  IF t.id IS NULL OR t.status <> 'submitted' THEN RAISE EXCEPTION 'Only a top-up waiting to be checked can be rejected.' USING ERRCODE = 'check_violation'; END IF;
  UPDATE public.noc_transfer_orders
     SET status = 'rejected', reject_reason = btrim(p_reason), reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
   WHERE id = t.id;
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), 'noc_transfer_rejected', 'noc_transfer_order', t.id::text, jsonb_build_object('reference', t.reference, 'reason', btrim(p_reason)));
  INSERT INTO public.notifications (user_id, title, body, type, link)
  VALUES (t.user_id, 'We could not match your bank transfer',
          format('%s: %s. Open your wallet to send the details again.', t.reference, btrim(p_reason)), 'booking', '/wallet');
END $$;

-- ---------------------------------------------------------------------------
-- What the wallet's "Top up" section offers this caller
-- ---------------------------------------------------------------------------
-- Markets the caller may buy in (live for everyone, sandbox for admins), their
-- packs, and how they can pay: Paystack (card, bank, USSD) for naira, bank
-- transfer wherever NowOpen has an account in that currency. Account numbers
-- are not returned here, only the bank names.
CREATE OR REPLACE FUNCTION public.noc_topup_options()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'signed_in', auth.uid() IS NOT NULL,
    'markets', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'code', m.code, 'name', m.name, 'currency', m.currency, 'mode', m.purchase_mode,
        'paystack', m.currency = 'NGN',
        'transfer_banks', coalesce((SELECT jsonb_agg(a.provider ORDER BY a.sort_order, a.provider)
                                      FROM public.noc_receiving_accounts a
                                     WHERE a.currency = m.currency AND a.enabled AND a.archived_at IS NULL), '[]'::jsonb),
        'packs', coalesce((SELECT jsonb_agg(jsonb_build_object(
                    'slug', p.slug, 'name', p.name, 'credits', p.credits, 'bonus', p.bonus_credits,
                    'price_minor', p.price_minor, 'currency', p.currency, 'featured', p.featured) ORDER BY p.sort_order, p.price_minor)
                   FROM public.credit_packages p
                  WHERE p.active AND p.price_minor IS NOT NULL AND p.currency = m.currency
                    AND coalesce(p.market, m.code) = m.code), '[]'::jsonb)
      ) ORDER BY m.currency = 'NGN' DESC, m.code)
      FROM public.noc_markets m
      WHERE m.enabled AND auth.uid() IS NOT NULL
        AND (m.purchase_mode = 'live' OR (m.purchase_mode = 'sandbox' AND public.is_admin()))), '[]'::jsonb));
$$;

-- A dollar market for people paying into NowOpen's Grey USD account. Added
-- switched off with its packs inactive: the founder reviews the prices in
-- Packs & prices, then enables the market and records its launch approval.
INSERT INTO public.noc_markets (code, name, currency, minor_per_noc, rate_note, enabled, purchase_mode)
VALUES ('US', 'International (US dollars)', 'USD', 3, 'Proposed: 3 cents per NOC, about the naira price at N1,667 to $1. Review before enabling.', false, 'off')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.credit_packages (slug, name, description, credits, bonus_credits, price_minor, currency, market, active, featured, sort_order)
VALUES
  ('pack.usd.starter',  'Starter',  'Proposed dollar price. Review before selling.', 100,  0,    300,  'USD', 'US', false, false, 110),
  ('pack.usd.growth',   'Growth',   'Proposed dollar price. Review before selling.', 500,  50,   1200, 'USD', 'US', false, true,  120),
  ('pack.usd.pro',      'Pro',      'Proposed dollar price. Review before selling.', 1500, 200,  3000, 'USD', 'US', false, false, 130),
  ('pack.usd.business', 'Business', 'Proposed dollar price. Review before selling.', 5000, 1000, 9000, 'USD', 'US', false, false, 140)
ON CONFLICT (slug) DO NOTHING;

-- Grants: signed-in callers reach these; each checks who they are. anon never.
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.noc_start_transfer(text, text)', 'public.noc_topup_options()', 'public.noc_transfer_view(text)',
    'public.noc_submit_transfer(text, text, date, text)', 'public.noc_cancel_transfer(text)', 'public.noc_my_transfers()',
    'public.noc_admin_transfers(text)', 'public.noc_admin_confirm_transfer(uuid, bigint)', 'public.noc_admin_reject_transfer(uuid, text)',
    'public.noc_admin_save_account(uuid, text, text, text, text, text, text, text, text, text, text, boolean, integer)',
    'public.noc_admin_archive_account(uuid)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
REVOKE ALL ON FUNCTION public.noc_transfer_reference() FROM PUBLIC, anon, authenticated;
