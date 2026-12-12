-- Promote 2.0, Phase 4: quotes, booking, proof of deployment, settlements.
-- Spec: docs/promote-2.0/PHASE1_ASSESSMENT.md section 6 (Phase 4); founder
-- decision 2 (2026-12-12): no payment before the media owner confirms the
-- dates and the advertiser accepts a NowOpen quote.
--
-- ADDITIVE ONLY. New tables start empty; no existing row is changed. The
-- existing owner_create_placement / owner_update_placement are not rewritten:
-- the new placement fields go through owner_set_placement_details.
--
-- The life of a quote (every step is a function; the table has no client
-- write access at all):
--
--   requested   promote_request_quote       signed-in advertiser, listed
--                                            placement with a media owner
--   confirmed   promote_owner_respond(yes)   owner confirms the dates and
--                                            states their price for them
--   declined    promote_owner_respond(no)    with a reason
--   quoted      promote_issue_quote          NowOpen's price: the owner's
--                                            amount + commission under the
--                                            agreement in force. Runs at once
--                                            when an agreement exists; else
--                                            waits for an admin to add one.
--   accepted    promote_accept_quote         advertiser, before valid_until
--   paid        promote_quote_mark_paid      service role only, from a
--                                            verified LIVE charge whose amount
--                                            and currency match the quote
--   live        promote_record_proof         owner uploads a photo of the
--                                            campaign up
--   completed   promote_complete_quote       admin or owner, after end date
--   cancelled / expired
--
-- Money rules:
--   * The quote's figures are frozen when issued (trigger). Checkout reads
--     them from here (promote_quote_for_checkout); the browser never sends
--     an amount.
--   * Test-mode charges (production still runs Paystack test keys) never
--     mark a quote paid unless PAYMENTS_GRANT_TEST_CHARGES is on; they are
--     recorded as test_payment_reference.
--   * One settlement row per paid quote: collected, commission, owed to the
--     provider. Payouts are recorded by an admin; nothing is paid out
--     automatically.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Quotes
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_quotes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference           text NOT NULL UNIQUE CHECK (reference ~ '^NOQ-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  advert_id           uuid NOT NULL REFERENCES public.advertisements(id) ON DELETE RESTRICT,
  owner_id            uuid NOT NULL REFERENCES public.media_owners(id) ON DELETE RESTRICT,
  requester_id        uuid NOT NULL,
  requester_email     text,
  requester_name      text,
  requester_company   text,
  requester_phone     text,
  brief               text CHECK (brief IS NULL OR length(brief) <= 2000),
  start_date          date NOT NULL,
  end_date            date NOT NULL,
  status              text NOT NULL DEFAULT 'requested' CHECK (status IN
                        ('requested', 'confirmed', 'declined', 'quoted', 'accepted', 'paid', 'live',
                         'completed', 'cancelled', 'expired')),
  currency            text NOT NULL,
  -- The owner's figures for exactly these dates (media only, then extras).
  provider_amount     numeric CHECK (provider_amount IS NULL OR provider_amount >= 0),
  production_amount   numeric CHECK (production_amount IS NULL OR production_amount >= 0),
  installation_amount numeric CHECK (installation_amount IS NULL OR installation_amount >= 0),
  tax_included        boolean,
  owner_note          text CHECK (owner_note IS NULL OR length(owner_note) <= 1000),
  decline_reason      text CHECK (decline_reason IS NULL OR length(decline_reason) <= 1000),
  responded_at        timestamptz,
  responded_by        uuid,
  -- NowOpen's quote, frozen at issue.
  agreement_id        uuid REFERENCES public.promote_provider_agreements(id) ON DELETE RESTRICT,
  commission_model    text CHECK (commission_model IS NULL OR commission_model IN ('reseller', 'referral')),
  commission_pct      numeric CHECK (commission_pct IS NULL OR (commission_pct >= 0 AND commission_pct <= 30)),
  commission_amount   numeric CHECK (commission_amount IS NULL OR commission_amount >= 0),
  commission_paid_by  text CHECK (commission_paid_by IS NULL OR commission_paid_by IN ('customer', 'provider')),
  customer_total      numeric CHECK (customer_total IS NULL OR customer_total > 0),
  disclose_provider   boolean,
  usd_rate            numeric,
  usd_rate_source     text,
  quoted_at           timestamptz,
  valid_until         date,
  accepted_at         timestamptz,
  paid_at             timestamptz,
  payment_reference   text UNIQUE,
  test_payment_reference text,
  proof_urls          text[],
  proof_note          text CHECK (proof_note IS NULL OR length(proof_note) <= 1000),
  live_at             timestamptz,
  completed_at        timestamptz,
  closed_reason       text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  CHECK (end_date - start_date <= 366),
  CHECK (status NOT IN ('quoted', 'accepted', 'paid', 'live', 'completed')
         OR (customer_total IS NOT NULL AND commission_model IS NOT NULL AND valid_until IS NOT NULL)),
  CHECK (status NOT IN ('paid', 'live', 'completed') OR payment_reference IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS promote_quotes_requester_idx ON public.promote_quotes (requester_id, created_at DESC);
CREATE INDEX IF NOT EXISTS promote_quotes_owner_idx ON public.promote_quotes (owner_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS promote_quotes_advert_idx ON public.promote_quotes (advert_id, start_date);

-- Every change of status, who made it and why. Append-only.
CREATE TABLE IF NOT EXISTS public.promote_quote_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id   uuid NOT NULL REFERENCES public.promote_quotes(id) ON DELETE CASCADE,
  from_status text,
  to_status  text NOT NULL,
  actor_id   uuid,
  actor_role text,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS promote_quote_events_quote_idx ON public.promote_quote_events (quote_id, created_at);
DROP TRIGGER IF EXISTS promote_quote_events_freeze ON public.promote_quote_events;
CREATE TRIGGER promote_quote_events_freeze
  BEFORE UPDATE OR DELETE ON public.promote_quote_events
  FOR EACH ROW EXECUTE FUNCTION public.promote_freeze_row();

-- Once issued, the money on a quote never changes; status moves only
-- forward along the life above.
CREATE OR REPLACE FUNCTION public.promote_quote_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  v_next jsonb := '{
    "requested": ["confirmed", "declined", "cancelled", "expired"],
    "confirmed": ["quoted", "cancelled", "expired", "declined"],
    "quoted":    ["accepted", "cancelled", "expired"],
    "accepted":  ["paid", "cancelled", "expired"],
    "paid":      ["live", "completed"],
    "live":      ["completed"]
  }'::jsonb;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NOT coalesce(v_next -> OLD.status ? NEW.status, false) THEN
    RAISE EXCEPTION 'A quote cannot go from % to %', OLD.status, NEW.status USING errcode = '22023';
  END IF;
  IF OLD.quoted_at IS NOT NULL AND (
       (NEW.provider_amount, NEW.production_amount, NEW.installation_amount, NEW.currency, NEW.commission_pct,
        NEW.commission_amount, NEW.commission_model, NEW.customer_total, NEW.agreement_id, NEW.start_date, NEW.end_date)
       IS DISTINCT FROM
       (OLD.provider_amount, OLD.production_amount, OLD.installation_amount, OLD.currency, OLD.commission_pct,
        OLD.commission_amount, OLD.commission_model, OLD.customer_total, OLD.agreement_id, OLD.start_date, OLD.end_date)) THEN
    RAISE EXCEPTION 'An issued quote''s price and dates are fixed; request a new quote instead' USING errcode = '22023';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.promote_quote_events (quote_id, from_status, to_status, actor_id, actor_role, note)
    VALUES (NEW.id, OLD.status, NEW.status, auth.uid(),
            CASE WHEN auth.role() = 'service_role' THEN 'system' WHEN public.is_admin() THEN 'admin'
                 WHEN auth.uid() = NEW.requester_id THEN 'advertiser' ELSE 'media_owner' END,
            nullif(current_setting('nowopen.quote_note', true), ''));
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$fn$;
DROP TRIGGER IF EXISTS promote_quote_guard ON public.promote_quotes;
CREATE TRIGGER promote_quote_guard BEFORE UPDATE ON public.promote_quotes
  FOR EACH ROW EXECUTE FUNCTION public.promote_quote_guard();

-- ---------------------------------------------------------------------------
-- 2. Settlements
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_settlements (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id          uuid NOT NULL UNIQUE REFERENCES public.promote_quotes(id) ON DELETE RESTRICT,
  owner_id          uuid NOT NULL REFERENCES public.media_owners(id) ON DELETE RESTRICT,
  currency          text NOT NULL,
  collected_amount  numeric NOT NULL CHECK (collected_amount >= 0),
  commission_amount numeric NOT NULL CHECK (commission_amount >= 0),
  -- What NowOpen owes the provider: collected minus commission in both
  -- models (referral: the fee is deducted at payout, as the quote states).
  owed_to_provider  numeric NOT NULL CHECK (owed_to_provider >= 0),
  status            text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid_out', 'held', 'refunded')),
  payout_reference  text,
  payout_note       text,
  paid_out_at       timestamptz,
  paid_out_by       uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'paid_out' OR payout_reference IS NOT NULL)
);
DROP TRIGGER IF EXISTS promote_settlements_audit ON public.promote_settlements;
CREATE TRIGGER promote_settlements_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.promote_settlements
  FOR EACH ROW EXECUTE FUNCTION public.promote_audit_terms();

-- ---------------------------------------------------------------------------
-- 3. Helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.promote_new_quote_reference()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = public, extensions
AS $fn$
DECLARE
  -- No 0/O/1/I: read aloud on the phone without mistakes.
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_ref text;
  v_bytes bytea;
  i int;
BEGIN
  LOOP
    v_bytes := gen_random_bytes(8);
    v_ref := 'NOQ-';
    FOR i IN 0..7 LOOP
      IF i = 4 THEN v_ref := v_ref || '-'; END IF;
      v_ref := v_ref || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.promote_quotes WHERE reference = v_ref);
  END LOOP;
  RETURN v_ref;
END;
$fn$;

-- The people who act for a media owner: its business's owner and active members.
CREATE OR REPLACE FUNCTION public.promote_owner_user_ids(p_owner_id uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT DISTINCT u FROM (
    SELECT nullif(b.user_id::text, '')::uuid AS u
      FROM public.media_owners o JOIN public.businesses b ON b.id = o.business_id
     WHERE o.id = p_owner_id
    UNION
    SELECT m.user_id
      FROM public.media_owners o JOIN public.business_members m ON m.business_id = o.business_id
     WHERE o.id = p_owner_id AND m.status = 'active'
  ) s WHERE u IS NOT NULL;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_notify(p_users uuid[], p_title text, p_body text, p_link text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $fn$
  INSERT INTO public.notifications (user_id, title, body, type, link)
  SELECT u, left(p_title, 200), left(p_body, 1000), 'booking', p_link FROM unnest(p_users) AS u WHERE u IS NOT NULL;
$fn$;

-- Commission terms in force for a placement: the same precedence as
-- promote_price (placement rule, then promotion rule, then the agreement).
CREATE OR REPLACE FUNCTION public.promote_commission_terms(p_advert_id uuid, p_on date DEFAULT CURRENT_DATE)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  a   public.advertisements%ROWTYPE;
  ag  public.promote_provider_agreements%ROWTYPE;
  v_pct numeric;
  v_src text;
BEGIN
  SELECT * INTO a FROM public.advertisements WHERE id = p_advert_id;
  IF NOT FOUND OR a.owner_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_owner');
  END IF;
  SELECT * INTO ag FROM public.promote_provider_agreements
   WHERE owner_id = a.owner_id AND effective_from <= p_on AND (effective_to IS NULL OR effective_to >= p_on)
   ORDER BY effective_from DESC, created_at DESC LIMIT 1;
  IF ag.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_agreement');
  END IF;
  SELECT r.commission_pct, r.scope INTO v_pct, v_src
    FROM public.promote_commission_rules r
   WHERE r.effective_from <= p_on AND (r.effective_to IS NULL OR r.effective_to >= p_on)
     AND r.advert_id = a.id AND r.scope IN ('placement', 'promotion')
   ORDER BY CASE r.scope WHEN 'placement' THEN 0 ELSE 1 END, r.effective_from DESC, r.created_at DESC
   LIMIT 1;
  IF v_pct IS NULL THEN v_pct := ag.commission_pct; v_src := 'agreement'; END IF;
  RETURN jsonb_build_object('ok', true, 'agreement_id', ag.id, 'model', ag.model, 'pct', v_pct, 'source', v_src,
                            'disclose', ag.disclose_provider_rate);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. The steps
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.promote_request_quote(
  p_advert_id uuid, p_start date, p_end date, p_brief text DEFAULT NULL,
  p_company text DEFAULT NULL, p_phone text DEFAULT NULL, p_name text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  a      public.advertisements%ROWTYPE;
  v_uid  uuid := auth.uid();
  v_id   uuid;
  v_ref  text;
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to request a quote, so the media owner''s answer reaches you' USING errcode = '42501';
  END IF;
  SELECT * INTO a FROM public.advertisements WHERE id = p_advert_id;
  IF NOT FOUND OR a.lifecycle IN ('rejected', 'archived', 'pending_review') THEN
    RAISE EXCEPTION 'This placement is not listed' USING errcode = 'P0002';
  END IF;
  IF a.owner_id IS NULL THEN
    RAISE EXCEPTION 'This placement''s media owner is not on NowOpen yet, so it cannot be quoted. Send an enquiry instead.'
      USING errcode = '22023';
  END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN
    RAISE EXCEPTION 'Choose a start date and an end date on or after it' USING errcode = '22023';
  END IF;
  IF p_start < v_today THEN
    RAISE EXCEPTION 'The start date has passed' USING errcode = '22023';
  END IF;
  IF p_end - p_start > 366 THEN
    RAISE EXCEPTION 'A quote covers at most a year' USING errcode = '22023';
  END IF;
  IF (SELECT count(*) FROM public.promote_quotes
       WHERE requester_id = v_uid AND created_at > now() - interval '24 hours') >= 20 THEN
    RAISE EXCEPTION 'You have requested 20 quotes today. Try again tomorrow, or contact NowOpen.' USING errcode = '54000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.promote_quotes
              WHERE requester_id = v_uid AND advert_id = p_advert_id AND start_date = p_start AND end_date = p_end
                AND status IN ('requested', 'confirmed', 'quoted', 'accepted')) THEN
    RAISE EXCEPTION 'You already have an open quote for these dates on this placement' USING errcode = '23505';
  END IF;

  v_ref := public.promote_new_quote_reference();
  INSERT INTO public.promote_quotes (reference, advert_id, owner_id, requester_id, requester_email, requester_name,
                                     requester_company, requester_phone, brief, start_date, end_date, currency)
  VALUES (v_ref, a.id, a.owner_id, v_uid, auth.jwt() ->> 'email', left(nullif(btrim(p_name), ''), 120),
          left(nullif(btrim(p_company), ''), 160), left(nullif(btrim(p_phone), ''), 40), nullif(btrim(p_brief), ''),
          p_start, p_end, a.currency)
  RETURNING id INTO v_id;

  INSERT INTO public.promote_quote_events (quote_id, from_status, to_status, actor_id, actor_role)
  VALUES (v_id, NULL, 'requested', v_uid, 'advertiser');

  PERFORM public.promote_notify(
    ARRAY(SELECT public.promote_owner_user_ids(a.owner_id)),
    'Quote request: ' || a.title,
    format('Someone wants %s from %s to %s. Confirm the dates and your price, or decline.',
           a.title, to_char(p_start, 'DD Mon YYYY'), to_char(p_end, 'DD Mon YYYY')),
    '/dashboard?tab=media-owner&quote=' || v_ref);

  RETURN jsonb_build_object('id', v_id, 'reference', v_ref, 'status', 'requested');
END;
$fn$;

-- NowOpen's price for a confirmed quote. Internal and admin.
CREATE OR REPLACE FUNCTION public.promote_issue_quote(p_quote_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  q      public.promote_quotes%ROWTYPE;
  t      jsonb;
  v_minor int;
  v_fee  numeric;
  v_media numeric;
  v_total numeric;
  v_extras numeric;
  v_fx   public.promote_fx_snapshots%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_title text;
BEGIN
  IF NOT coalesce(public.is_admin() OR auth.role() = 'service_role'
                  OR current_setting('nowopen.quote_internal', true) = 'on', false) THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO q FROM public.promote_quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quote % does not exist', p_quote_id USING errcode = 'P0002'; END IF;
  IF q.status = 'quoted' THEN
    RETURN jsonb_build_object('issued', true, 'status', 'quoted');
  END IF;
  IF q.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Only a quote the media owner confirmed can be issued (this one is %)', q.status USING errcode = '22023';
  END IF;

  t := public.promote_commission_terms(q.advert_id, v_today);
  IF NOT (t ->> 'ok')::boolean THEN
    RETURN jsonb_build_object('issued', false, 'status', 'confirmed', 'reason', t ->> 'reason');
  END IF;
  SELECT minor_units INTO v_minor FROM public.promote_currencies WHERE code = q.currency;
  IF v_minor IS NULL THEN
    RETURN jsonb_build_object('issued', false, 'status', 'confirmed', 'reason', 'unknown_currency');
  END IF;

  v_fee    := round(q.provider_amount * (t ->> 'pct')::numeric / 100, v_minor);
  v_media  := CASE t ->> 'model' WHEN 'reseller' THEN q.provider_amount + v_fee ELSE q.provider_amount END;
  v_extras := coalesce(q.production_amount, 0) + coalesce(q.installation_amount, 0);
  v_total  := round(v_media + v_extras, v_minor);
  IF v_total <= 0 THEN
    RETURN jsonb_build_object('issued', false, 'status', 'confirmed', 'reason', 'zero_total');
  END IF;

  -- The exchange rate on file today, so later reports convert at the rate of
  -- the day the price was given. None on file: left empty, never guessed.
  SELECT * INTO v_fx FROM public.promote_fx_snapshots
   WHERE base = 'USD' AND quote = q.currency ORDER BY fetched_at DESC LIMIT 1;

  UPDATE public.promote_quotes SET
    status = 'quoted', agreement_id = (t ->> 'agreement_id')::uuid, commission_model = t ->> 'model',
    commission_pct = (t ->> 'pct')::numeric, commission_amount = v_fee,
    commission_paid_by = CASE t ->> 'model' WHEN 'reseller' THEN 'customer' ELSE 'provider' END,
    customer_total = v_total, disclose_provider = (t ->> 'disclose')::boolean,
    usd_rate = CASE WHEN v_fx.fetched_at > now() - interval '7 days' THEN v_fx.rate END,
    usd_rate_source = CASE WHEN v_fx.fetched_at > now() - interval '7 days' THEN v_fx.source END,
    quoted_at = now(),
    -- Seven days to accept, and never past the day before the campaign starts.
    valid_until = least(v_today + 7, greatest(q.start_date - 1, v_today))
  WHERE id = q.id;

  SELECT title INTO v_title FROM public.advertisements WHERE id = q.advert_id;
  PERFORM public.promote_notify(ARRAY[q.requester_id], 'Your quote is ready: ' || v_title,
    format('%s %s for %s to %s. Accept it to book.', q.currency, to_char(v_total, 'FM999,999,999,990.00'),
           to_char(q.start_date, 'DD Mon'), to_char(q.end_date, 'DD Mon YYYY')),
    '/promote/quotes/' || q.reference);

  RETURN jsonb_build_object('issued', true, 'status', 'quoted', 'customer_total', v_total);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_owner_respond(
  p_quote_id uuid, p_confirm boolean, p_provider_amount numeric DEFAULT NULL,
  p_production numeric DEFAULT NULL, p_installation numeric DEFAULT NULL,
  p_tax_included boolean DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  q public.promote_quotes%ROWTYPE;
  v_issue jsonb;
  v_title text;
BEGIN
  SELECT * INTO q FROM public.promote_quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quote % does not exist', p_quote_id USING errcode = 'P0002'; END IF;
  IF NOT coalesce(public.is_admin() OR public.is_media_owner_member(q.owner_id), false) THEN
    RAISE EXCEPTION 'Only the media owner can answer this request' USING errcode = '42501';
  END IF;
  IF q.status <> 'requested' THEN
    RAISE EXCEPTION 'This request was already answered (%)', q.status USING errcode = '22023';
  END IF;
  SELECT title INTO v_title FROM public.advertisements WHERE id = q.advert_id;

  IF NOT p_confirm THEN
    IF nullif(btrim(p_note), '') IS NULL THEN
      RAISE EXCEPTION 'Say why, so the advertiser can choose other dates or another site' USING errcode = '22023';
    END IF;
    UPDATE public.promote_quotes SET status = 'declined', decline_reason = btrim(p_note),
           responded_at = now(), responded_by = auth.uid()
     WHERE id = q.id;
    PERFORM public.promote_notify(ARRAY[q.requester_id], 'Not available: ' || v_title,
      'The media owner cannot take these dates: ' || btrim(p_note), '/promote/quotes/' || q.reference);
    RETURN jsonb_build_object('status', 'declined');
  END IF;

  IF p_provider_amount IS NULL OR p_provider_amount <= 0 THEN
    RAISE EXCEPTION 'Enter your price for these dates (media only)' USING errcode = '22023';
  END IF;
  IF p_tax_included IS NULL THEN
    RAISE EXCEPTION 'Say whether your price includes tax' USING errcode = '22023';
  END IF;
  IF coalesce(p_production, 0) < 0 OR coalesce(p_installation, 0) < 0 THEN
    RAISE EXCEPTION 'Costs cannot be negative' USING errcode = '22023';
  END IF;

  UPDATE public.promote_quotes SET status = 'confirmed', provider_amount = p_provider_amount,
         production_amount = p_production, installation_amount = p_installation, tax_included = p_tax_included,
         owner_note = nullif(btrim(p_note), ''), responded_at = now(), responded_by = auth.uid()
   WHERE id = q.id;

  PERFORM set_config('nowopen.quote_internal', 'on', true);
  v_issue := public.promote_issue_quote(q.id);
  PERFORM set_config('nowopen.quote_internal', '', true);

  IF NOT (v_issue ->> 'issued')::boolean THEN
    -- Confirmed, but NowOpen cannot price it yet (no agreement in force):
    -- tell the admins; the advertiser hears when the quote is issued.
    PERFORM public.promote_notify(
      ARRAY(SELECT u.id FROM public.users u WHERE u.role = 'admin'),
      'Quote waiting for terms: ' || v_title,
      format('The media owner confirmed %s but has no commission agreement in force (%s). Add one, then issue the quote.',
             q.reference, v_issue ->> 'reason'),
      '/admin/promote/integrations?tab=quotes');
  END IF;
  RETURN v_issue;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_accept_quote(p_quote_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  q public.promote_quotes%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  SELECT * INTO q FROM public.promote_quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND OR q.requester_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Quote not found' USING errcode = 'P0002';
  END IF;
  IF q.status = 'accepted' THEN RETURN jsonb_build_object('status', 'accepted'); END IF;
  IF q.status <> 'quoted' THEN
    RAISE EXCEPTION 'This quote cannot be accepted (%)', q.status USING errcode = '22023';
  END IF;
  IF q.valid_until < v_today THEN
    UPDATE public.promote_quotes SET status = 'expired', closed_reason = 'not accepted in time' WHERE id = q.id;
    RETURN jsonb_build_object('status', 'expired');
  END IF;
  UPDATE public.promote_quotes SET status = 'accepted', accepted_at = now() WHERE id = q.id;
  RETURN jsonb_build_object('status', 'accepted');
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_cancel_quote(p_quote_id uuid, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  q public.promote_quotes%ROWTYPE;
BEGIN
  SELECT * INTO q FROM public.promote_quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND OR NOT (q.requester_id = auth.uid() OR coalesce(public.is_admin(), false)) THEN
    RAISE EXCEPTION 'Quote not found' USING errcode = 'P0002';
  END IF;
  IF q.status NOT IN ('requested', 'confirmed', 'quoted', 'accepted') THEN
    RAISE EXCEPTION 'A % quote cannot be cancelled here; contact NowOpen', q.status USING errcode = '22023';
  END IF;
  UPDATE public.promote_quotes SET status = 'cancelled', closed_reason = left(nullif(btrim(p_reason), ''), 500)
   WHERE id = q.id;
  PERFORM public.promote_notify(ARRAY(SELECT public.promote_owner_user_ids(q.owner_id)),
    'Quote request withdrawn', q.reference || ' was cancelled by the advertiser.', '/dashboard?tab=media-owner');
  RETURN jsonb_build_object('status', 'cancelled');
END;
$fn$;

-- What checkout charges. Service role only: payment-checkout calls it with
-- the caller's verified user id. Nothing here trusts the browser.
CREATE OR REPLACE FUNCTION public.promote_quote_for_checkout(p_quote_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  q public.promote_quotes%ROWTYPE;
  v_title text;
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Not allowed' USING errcode = '42501';
  END IF;
  SELECT * INTO q FROM public.promote_quotes WHERE id = p_quote_id;
  IF NOT FOUND OR p_user_id IS NULL OR q.requester_id <> p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  IF q.status <> 'accepted' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'status_' || q.status);
  END IF;
  IF q.valid_until < v_today THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;
  SELECT title INTO v_title FROM public.advertisements WHERE id = q.advert_id;
  RETURN jsonb_build_object('ok', true, 'quote_id', q.id, 'reference', q.reference, 'currency', q.currency,
    'amount', q.customer_total, 'usd_rate', q.usd_rate,
    'title', left(v_title, 120) || ' (' || to_char(q.start_date, 'DD Mon') || ' to ' || to_char(q.end_date, 'DD Mon YYYY') || ')');
END;
$fn$;

-- After a verified charge. Service role only, and only against the payment
-- intent the checkout wrote for this quote: amount and currency must match
-- the quote, and the money must be live (unless test grants are switched on).
CREATE OR REPLACE FUNCTION public.promote_quote_mark_paid(p_reference text, p_domain text, p_allow_test boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  pi  record;
  q   public.promote_quotes%ROWTYPE;
  v_title text;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Not allowed' USING errcode = '42501';
  END IF;
  SELECT reference, kind, item_id, status, amount_local, currency, price_source INTO pi
    FROM public.payment_intents WHERE reference = p_reference;
  IF NOT FOUND OR pi.kind <> 'placement_booking' THEN
    RETURN jsonb_build_object('paid', false, 'reason', 'not_a_quote_payment');
  END IF;
  IF pi.status <> 'paid' OR pi.price_source IS DISTINCT FROM 'server' THEN
    RETURN jsonb_build_object('paid', false, 'reason', 'intent_not_paid');
  END IF;
  SELECT * INTO q FROM public.promote_quotes WHERE id::text = pi.item_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('paid', false, 'reason', 'no_quote'); END IF;
  IF q.payment_reference = p_reference THEN
    RETURN jsonb_build_object('paid', true, 'replay', true, 'status', q.status);
  END IF;
  IF pi.currency <> q.currency OR abs(pi.amount_local - q.customer_total) > 0.01 THEN
    RETURN jsonb_build_object('paid', false, 'reason', 'mismatch',
      'detail', format('charged %s %s, quote %s %s', pi.currency, pi.amount_local, q.currency, q.customer_total));
  END IF;
  IF p_domain IS DISTINCT FROM 'live' AND NOT coalesce(p_allow_test, false) THEN
    UPDATE public.promote_quotes SET test_payment_reference = p_reference WHERE id = q.id;
    RETURN jsonb_build_object('paid', false, 'reason', 'test_money');
  END IF;
  IF q.status <> 'accepted' THEN
    -- Paid after it expired or was cancelled: keep the money visible to an admin.
    INSERT INTO public.promote_quote_events (quote_id, from_status, to_status, actor_role, note)
    VALUES (q.id, q.status, q.status, 'system', 'Payment ' || p_reference || ' arrived while the quote was ' || q.status || ': refund or reinstate by hand');
    RETURN jsonb_build_object('paid', false, 'reason', 'status_' || q.status);
  END IF;

  UPDATE public.promote_quotes SET status = 'paid', paid_at = now(), payment_reference = p_reference WHERE id = q.id;

  INSERT INTO public.promote_settlements (quote_id, owner_id, currency, collected_amount, commission_amount, owed_to_provider)
  VALUES (q.id, q.owner_id, q.currency, q.customer_total, q.commission_amount, greatest(q.customer_total - q.commission_amount, 0));

  -- The dates are now booked, on the owner's own confirmation.
  -- (Only while the placement still belongs to that owner: the stamp trigger
  -- refuses a confirmation from anyone else.)
  INSERT INTO public.placement_availability (advert_id, status, period_from, period_to, confirmed_by_owner, method, note)
  SELECT q.advert_id, 'booked', q.start_date, q.end_date, q.owner_id, 'portal', 'Booked through NowOpen quote ' || q.reference
   WHERE EXISTS (SELECT 1 FROM public.advertisements WHERE id = q.advert_id AND owner_id = q.owner_id);

  SELECT title INTO v_title FROM public.advertisements WHERE id = q.advert_id;
  PERFORM public.promote_notify(ARRAY(SELECT public.promote_owner_user_ids(q.owner_id)), 'Booked and paid: ' || v_title,
    format('%s is paid for %s to %s. Send the artwork brief and upload a photo when it is up.',
           q.reference, to_char(q.start_date, 'DD Mon'), to_char(q.end_date, 'DD Mon YYYY')),
    '/dashboard?tab=media-owner&quote=' || q.reference);
  PERFORM public.promote_notify(ARRAY[q.requester_id], 'Booking confirmed: ' || v_title,
    'Payment received. The media owner will share proof when your campaign is up.', '/promote/quotes/' || q.reference);
  RETURN jsonb_build_object('paid', true, 'status', 'paid');
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_record_proof(p_quote_id uuid, p_urls text[], p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  q public.promote_quotes%ROWTYPE;
  v_title text;
BEGIN
  SELECT * INTO q FROM public.promote_quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quote % does not exist', p_quote_id USING errcode = 'P0002'; END IF;
  IF NOT coalesce(public.is_admin() OR public.is_media_owner_member(q.owner_id), false) THEN
    RAISE EXCEPTION 'Only the media owner can add proof' USING errcode = '42501';
  END IF;
  IF q.status NOT IN ('paid', 'live') THEN
    RAISE EXCEPTION 'Proof is added once the booking is paid (this one is %)', q.status USING errcode = '22023';
  END IF;
  IF p_urls IS NULL OR cardinality(p_urls) = 0 OR cardinality(p_urls) > 10 THEN
    RAISE EXCEPTION 'Add between one and ten photos' USING errcode = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_urls) u WHERE u !~ '^https://' OR public.is_stock_image_url(u)) THEN
    RAISE EXCEPTION 'Proof must be your own photos of the campaign on site' USING errcode = '22023';
  END IF;
  UPDATE public.promote_quotes SET status = 'live', proof_urls = p_urls, proof_note = nullif(btrim(p_note), ''),
         live_at = coalesce(live_at, now())
   WHERE id = q.id;
  SELECT title INTO v_title FROM public.advertisements WHERE id = q.advert_id;
  PERFORM public.promote_notify(ARRAY[q.requester_id], 'Your campaign is up: ' || v_title,
    'The media owner shared photos of your campaign on site.', '/promote/quotes/' || q.reference);
  RETURN jsonb_build_object('status', 'live');
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_complete_quote(p_quote_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  q public.promote_quotes%ROWTYPE;
BEGIN
  SELECT * INTO q FROM public.promote_quotes WHERE id = p_quote_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Quote % does not exist', p_quote_id USING errcode = 'P0002'; END IF;
  IF NOT coalesce(public.is_admin() OR public.is_media_owner_member(q.owner_id), false) THEN
    RAISE EXCEPTION 'Only the media owner or NowOpen can complete a booking' USING errcode = '42501';
  END IF;
  IF q.status NOT IN ('paid', 'live') THEN
    RAISE EXCEPTION 'Only a paid booking can be completed (this one is %)', q.status USING errcode = '22023';
  END IF;
  IF q.end_date >= (now() AT TIME ZONE 'Africa/Lagos')::date AND NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'The campaign runs until %', to_char(q.end_date, 'DD Mon YYYY') USING errcode = '22023';
  END IF;
  UPDATE public.promote_quotes SET status = 'completed', completed_at = now() WHERE id = q.id;
  RETURN jsonb_build_object('status', 'completed');
END;
$fn$;

-- Daily: requests unanswered for 7 days, quotes not accepted in time, and
-- accepted quotes not paid by the day before the start, expire.
CREATE OR REPLACE FUNCTION public.promote_expire_quotes()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_n int;
BEGIN
  IF NOT coalesce(public.is_admin() OR auth.role() = 'service_role', false)
     AND session_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  PERFORM set_config('nowopen.quote_note', 'expired by the daily sweep', true);
  WITH x AS (
    UPDATE public.promote_quotes SET status = 'expired',
           closed_reason = CASE status WHEN 'requested' THEN 'no answer from the media owner within 7 days'
                                       WHEN 'confirmed' THEN 'not priced before the start date'
                                       ELSE 'not accepted or paid in time' END
     WHERE (status = 'requested' AND (created_at < now() - interval '7 days' OR start_date < v_today))
        OR (status = 'confirmed' AND start_date < v_today)
        OR (status IN ('quoted', 'accepted') AND valid_until < v_today)
    RETURNING 1)
  SELECT count(*) INTO v_n FROM x;
  PERFORM set_config('nowopen.quote_note', '', true);
  RETURN jsonb_build_object('expired', v_n);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Reading quotes (no table access for advertisers or owners)
-- ---------------------------------------------------------------------------

-- The advertiser's own quotes. The provider's figures only where the
-- agreement discloses them.
CREATE OR REPLACE FUNCTION public.promote_my_quotes(p_reference text DEFAULT NULL)
RETURNS TABLE (
  id uuid, reference text, status text, advert_id uuid, advert_title text, advert_image text, advert_location text,
  start_date date, end_date date, currency text, customer_total numeric, provider_amount numeric,
  production_amount numeric, installation_amount numeric, tax_included boolean, commission_model text,
  commission_pct numeric, commission_amount numeric, commission_paid_by text, owner_note text, decline_reason text,
  valid_until date, proof_urls text[], proof_note text, closed_reason text, test_payment boolean,
  created_at timestamptz, quoted_at timestamptz, paid_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT q.id, q.reference, q.status, q.advert_id, a.title, a.image_url, a.location,
         q.start_date, q.end_date, q.currency, q.customer_total,
         CASE WHEN q.disclose_provider THEN q.provider_amount END,
         q.production_amount, q.installation_amount, q.tax_included, q.commission_model,
         CASE WHEN q.disclose_provider OR q.commission_model = 'reseller' THEN q.commission_pct END,
         CASE WHEN q.disclose_provider OR q.commission_model = 'reseller' THEN q.commission_amount END,
         q.commission_paid_by, q.owner_note, q.decline_reason, q.valid_until, q.proof_urls, q.proof_note,
         q.closed_reason, q.test_payment_reference IS NOT NULL, q.created_at, q.quoted_at, q.paid_at
    FROM public.promote_quotes q
    JOIN public.advertisements a ON a.id = q.advert_id
   WHERE q.requester_id = auth.uid()
     AND (p_reference IS NULL OR q.reference = p_reference)
   ORDER BY q.created_at DESC
   LIMIT 200;
$fn$;

-- A media owner's inbox. The advertiser's company and brief, not their
-- contact details (NowOpen relays messages and payment).
CREATE OR REPLACE FUNCTION public.promote_owner_quotes(p_owner_id uuid)
RETURNS TABLE (
  id uuid, reference text, status text, advert_id uuid, advert_title text, start_date date, end_date date,
  requester_company text, brief text, currency text, provider_amount numeric, production_amount numeric,
  installation_amount numeric, tax_included boolean, commission_model text, commission_pct numeric,
  commission_amount numeric, customer_total numeric, owner_note text, decline_reason text, valid_until date,
  proof_urls text[], created_at timestamptz, paid_at timestamptz, settlement_status text, owed_to_provider numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT coalesce(public.is_admin() OR public.is_media_owner_member(p_owner_id), false) THEN
    RAISE EXCEPTION 'Only this media owner''s members can read its quotes' USING errcode = '42501';
  END IF;
  RETURN QUERY
  SELECT q.id, q.reference, q.status, q.advert_id, a.title, q.start_date, q.end_date,
         coalesce(q.requester_company, 'An advertiser on NowOpen'), q.brief, q.currency, q.provider_amount,
         q.production_amount, q.installation_amount, q.tax_included, q.commission_model, q.commission_pct,
         q.commission_amount, q.customer_total, q.owner_note, q.decline_reason, q.valid_until, q.proof_urls,
         q.created_at, q.paid_at, s.status, s.owed_to_provider
    FROM public.promote_quotes q
    JOIN public.advertisements a ON a.id = q.advert_id
    LEFT JOIN public.promote_settlements s ON s.quote_id = q.id
   WHERE q.owner_id = p_owner_id
   ORDER BY CASE q.status WHEN 'requested' THEN 0 WHEN 'paid' THEN 1 ELSE 2 END, q.created_at DESC
   LIMIT 300;
END;
$fn$;

-- Admin: record a payout against a settlement.
CREATE OR REPLACE FUNCTION public.promote_record_payout(p_settlement_id uuid, p_reference text, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF nullif(btrim(p_reference), '') IS NULL THEN
    RAISE EXCEPTION 'Enter the transfer reference' USING errcode = '22023';
  END IF;
  UPDATE public.promote_settlements
     SET status = 'paid_out', payout_reference = btrim(p_reference), payout_note = nullif(btrim(p_note), ''),
         paid_out_at = now(), paid_out_by = auth.uid(), updated_at = now()
   WHERE id = p_settlement_id AND status IN ('pending', 'held');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only a pending or held settlement can be paid out' USING errcode = '22023';
  END IF;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. Provider placement details (taxonomy, map position, structured costs)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.owner_set_placement_details(p_advert_id uuid, p jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_allowed text[] := ARRAY['subcategory_code', 'latitude', 'longitude', 'geo_precision', 'region', 'district',
                            'landmark', 'production_cost_amount', 'installation_cost_amount'];
  v_bad  text[];
  v_old  public.advertisements%ROWTYPE;
  v_lat  numeric;
  v_lng  numeric;
  v_prec text;
BEGIN
  SELECT * INTO v_old FROM public.advertisements WHERE id = p_advert_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Placement % does not exist', p_advert_id USING errcode = 'P0002'; END IF;
  IF v_old.owner_id IS NULL THEN
    RAISE EXCEPTION 'This placement has no owner yet; claim it first' USING errcode = '42501';
  END IF;
  IF NOT coalesce(public.is_admin() OR public.is_media_owner_member(v_old.owner_id), false) THEN
    RAISE EXCEPTION 'Only a member of this placement''s owner can edit it' USING errcode = '42501';
  END IF;
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN
    RAISE EXCEPTION 'Placement details are required' USING errcode = '22023';
  END IF;
  SELECT array_agg(k ORDER BY k) INTO v_bad FROM jsonb_object_keys(p) AS k WHERE NOT (k = ANY (v_allowed));
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'These fields cannot be changed here: %', array_to_string(v_bad, ', ') USING errcode = '42501';
  END IF;
  IF p ? 'subcategory_code' AND nullif(p ->> 'subcategory_code', '') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.promote_media_subcategories WHERE code = p ->> 'subcategory_code' AND active) THEN
    RAISE EXCEPTION 'Choose a placement type from the list' USING errcode = '22023';
  END IF;

  v_lat  := CASE WHEN p ? 'latitude' THEN nullif(p ->> 'latitude', '')::numeric ELSE v_old.latitude END;
  v_lng  := CASE WHEN p ? 'longitude' THEN nullif(p ->> 'longitude', '')::numeric ELSE v_old.longitude END;
  v_prec := CASE WHEN p ? 'geo_precision' THEN nullif(p ->> 'geo_precision', '') ELSE v_old.geo_precision END;
  IF (v_lat IS NULL) <> (v_lng IS NULL) THEN
    RAISE EXCEPTION 'Enter both latitude and longitude, or neither' USING errcode = '22023';
  END IF;
  IF v_lat IS NULL THEN v_prec := NULL;
  ELSIF v_prec IS NULL THEN
    RAISE EXCEPTION 'Say how exact the map position is' USING errcode = '22023';
  END IF;

  UPDATE public.advertisements SET
    subcategory_code = CASE WHEN p ? 'subcategory_code' THEN nullif(p ->> 'subcategory_code', '') ELSE subcategory_code END,
    latitude = v_lat, longitude = v_lng, geo_precision = v_prec,
    region   = CASE WHEN p ? 'region' THEN nullif(btrim(p ->> 'region'), '') ELSE region END,
    district = CASE WHEN p ? 'district' THEN nullif(btrim(p ->> 'district'), '') ELSE district END,
    landmark = CASE WHEN p ? 'landmark' THEN nullif(btrim(p ->> 'landmark'), '') ELSE landmark END,
    production_cost_amount = CASE WHEN p ? 'production_cost_amount' THEN nullif(p ->> 'production_cost_amount', '')::numeric ELSE production_cost_amount END,
    installation_cost_amount = CASE WHEN p ? 'installation_cost_amount' THEN nullif(p ->> 'installation_cost_amount', '')::numeric ELSE installation_cost_amount END,
    city = coalesce(city, nullif(btrim(split_part(location, ',', 1)), '')),
    updated_at = now()
  WHERE id = p_advert_id;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. RLS and grants
-- ---------------------------------------------------------------------------

ALTER TABLE public.promote_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_quote_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_settlements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read promote quotes" ON public.promote_quotes;
CREATE POLICY "Admins read promote quotes" ON public.promote_quotes FOR SELECT USING (public.is_admin());
DROP POLICY IF EXISTS "Admins read promote quote events" ON public.promote_quote_events;
CREATE POLICY "Admins read promote quote events" ON public.promote_quote_events FOR SELECT USING (public.is_admin());
DROP POLICY IF EXISTS "Admins read promote settlements" ON public.promote_settlements;
CREATE POLICY "Admins read promote settlements" ON public.promote_settlements FOR SELECT USING (public.is_admin());

REVOKE ALL ON public.promote_quotes, public.promote_quote_events, public.promote_settlements FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.promote_quotes, public.promote_quote_events, public.promote_settlements FROM authenticated;
GRANT SELECT ON public.promote_quotes, public.promote_quote_events, public.promote_settlements TO authenticated;

REVOKE ALL ON FUNCTION public.promote_new_quote_reference() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_owner_user_ids(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_notify(uuid[], text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_commission_terms(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_quote_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_request_quote(uuid, date, date, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_issue_quote(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_owner_respond(uuid, boolean, numeric, numeric, numeric, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_accept_quote(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_cancel_quote(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_quote_for_checkout(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_quote_mark_paid(text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_record_proof(uuid, text[], text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_complete_quote(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_expire_quotes() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_my_quotes(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_owner_quotes(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_record_payout(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.owner_set_placement_details(uuid, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.promote_request_quote(uuid, date, date, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_issue_quote(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_owner_respond(uuid, boolean, numeric, numeric, numeric, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_accept_quote(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_cancel_quote(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_quote_for_checkout(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.promote_quote_mark_paid(text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.promote_record_proof(uuid, text[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_complete_quote(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_expire_quotes() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_my_quotes(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_owner_quotes(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_record_payout(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_set_placement_details(uuid, jsonb) TO authenticated;

DO $$ BEGIN PERFORM cron.unschedule('nowopen-promote-expire-quotes'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('nowopen-promote-expire-quotes', '10 0 * * *', $cron$select public.promote_expire_quotes();$cron$);

COMMIT;
