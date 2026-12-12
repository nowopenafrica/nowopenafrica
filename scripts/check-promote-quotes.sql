-- Behaviour checks for supabase/migrations/20261212160000_promote_quotes.sql.
--
-- ONE transaction that ALWAYS rolls back. Throwaway users, owners and
-- placements are named "zz-quote-check ...". No COMMIT in this file.
-- Run through scripts/check-promote-quotes.mjs (after the migration, or with
-- --dry-run, which runs the migration body first in this same transaction).
-- Callers are simulated by setting the JWT claims auth.uid()/auth.role() read.

BEGIN;

-- (--dry-run inserts the migration body here)

SELECT set_config('chk.passed', '', false);

CREATE FUNCTION pg_temp.ok(p_name text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('chk.passed', current_setting('chk.passed', true) || p_name || ',', false);
  RAISE NOTICE 'ok: %', p_name;
END;
$f$;

CREATE FUNCTION pg_temp.act(p_role text, p_uid uuid DEFAULT NULL) RETURNS void LANGUAGE sql AS $f$
  SELECT set_config('request.jwt.claim.role', p_role, false),
         set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false),
         set_config('request.jwt.claims',
                    json_build_object('role', p_role, 'sub', p_uid, 'email', 'zz-quote-check@example.invalid')::text, false);
$f$;

CREATE FUNCTION pg_temp.mk_user(p_label text, p_role text DEFAULT 'business') RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE v uuid := gen_random_uuid(); e text := 'zz-quote-check-' || p_label || '-' || substr(md5(random()::text), 1, 6) || '@example.invalid';
BEGIN
  INSERT INTO auth.users (id, aud, role, email, created_at, updated_at) VALUES (v, 'authenticated', 'authenticated', e, now(), now());
  INSERT INTO public.users (id, email, role) VALUES (v, e, 'business') ON CONFLICT (id) DO NOTHING;
  IF p_role = 'admin' THEN
    PERFORM pg_temp.act('service_role');
    UPDATE public.users SET role = 'admin' WHERE id = v;
  END IF;
  RETURN v;
END;
$f$;

CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.id(p text) RETURNS uuid LANGUAGE sql AS $f$ SELECT id FROM ids WHERE k = p $f$;

-- Setup as the service role: an advertiser, a stranger, an admin, an owner
-- user whose business is a verified media owner with one listed placement.
SELECT pg_temp.act('service_role');
INSERT INTO ids VALUES ('advertiser', pg_temp.mk_user('advertiser')), ('stranger', pg_temp.mk_user('stranger')),
                       ('admin', pg_temp.mk_user('admin', 'admin')), ('owner_user', pg_temp.mk_user('owner'));
SELECT pg_temp.act('service_role');
WITH b AS (INSERT INTO public.businesses (name, category, user_id) VALUES ('zz-quote-check media co', 'Advertising', pg_temp.id('owner_user')) RETURNING id)
INSERT INTO ids SELECT 'business', id FROM b;
WITH o AS (INSERT INTO public.media_owners (name, business_id, verification, verification_note)
           VALUES ('zz-quote-check owner', pg_temp.id('business'), 'verified', 'zz-quote-check docs') RETURNING id)
INSERT INTO ids SELECT 'owner', id FROM o;
WITH a AS (INSERT INTO public.advertisements (title, type, category, location, country_code, city, currency, rate_amount, rate_period,
                                              owner_id, owner_role, lifecycle, provenance)
           VALUES ('zz-quote-check Allen gantry', 'Billboard', 'Billboard', 'Lagos, Nigeria', 'NG', 'Lagos', 'NGN', 1000000, 'month',
                   pg_temp.id('owner'), 'owner', 'partner_verified', 'owner_submitted') RETURNING id)
INSERT INTO ids SELECT 'advert', id FROM a;
WITH a AS (INSERT INTO public.advertisements (title, type, category, location, currency, lifecycle)
           VALUES ('zz-quote-check ownerless', 'Billboard', 'Billboard', 'Lagos, Nigeria', 'NGN', 'imported') RETURNING id)
INSERT INTO ids SELECT 'ownerless', id FROM a;

-- 1. Signed-in advertisers only; listed, owned placements only; sane dates.
DO $$
DECLARE v_raised boolean; r jsonb; d date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  PERFORM pg_temp.act('anon');
  v_raised := false;
  BEGIN PERFORM public.promote_request_quote(pg_temp.id('advert'), d + 20, d + 50); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'request_rules: anon requested a quote';

  PERFORM pg_temp.act('authenticated', pg_temp.id('advertiser'));
  v_raised := false;
  BEGIN PERFORM public.promote_request_quote(pg_temp.id('ownerless'), d + 20, d + 50); EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'request_rules: an ownerless placement was quoted';
  v_raised := false;
  BEGIN PERFORM public.promote_request_quote(pg_temp.id('advert'), d - 1, d + 5); EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'request_rules: a start in the past was accepted';

  r := public.promote_request_quote(pg_temp.id('advert'), d + 20, d + 50, 'Q1 launch', 'zz-quote-check Brand Ltd');
  INSERT INTO ids VALUES ('q1', (r ->> 'id')::uuid);
  ASSERT r ->> 'reference' ~ '^NOQ-[A-Z0-9]{4}-[A-Z0-9]{4}$', 'request_rules: bad reference ' || (r ->> 'reference');
  ASSERT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = pg_temp.id('owner_user') AND title LIKE 'Quote request:%'),
    'request_rules: owner not notified';
  ASSERT EXISTS (SELECT 1 FROM public.promote_quote_events WHERE quote_id = pg_temp.id('q1') AND to_status = 'requested'),
    'request_rules: no requested event';

  v_raised := false;
  BEGIN PERFORM public.promote_request_quote(pg_temp.id('advert'), d + 20, d + 50); EXCEPTION WHEN unique_violation THEN v_raised := true; END;
  ASSERT v_raised, 'request_rules: a duplicate open request was accepted';
  PERFORM pg_temp.ok('request_rules');
END $$;

-- 2. Only the owner answers; a decline needs a reason; confirming without
--    an agreement leaves the quote confirmed and unpriced.
DO $$
DECLARE v_raised boolean := false; r jsonb;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('stranger'));
  BEGIN PERFORM public.promote_owner_respond(pg_temp.id('q1'), true, 900000, NULL, NULL, false); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'owner_response: a stranger answered';

  PERFORM pg_temp.act('authenticated', pg_temp.id('owner_user'));
  v_raised := false;
  BEGIN PERFORM public.promote_owner_respond(pg_temp.id('q1'), false); EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'owner_response: decline without a reason';
  v_raised := false;
  BEGIN PERFORM public.promote_owner_respond(pg_temp.id('q1'), true, 900000); EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'owner_response: confirmed without saying whether tax is included';

  r := public.promote_owner_respond(pg_temp.id('q1'), true, 900000, 50000, 25000, false, 'Face A only');
  ASSERT r ->> 'issued' = 'false' AND r ->> 'reason' = 'no_agreement', 'owner_response: priced without an agreement ' || r::text;
  ASSERT (SELECT status FROM public.promote_quotes WHERE id = pg_temp.id('q1')) = 'confirmed', 'owner_response: not confirmed';
  PERFORM pg_temp.ok('owner_response');
END $$;

-- 3. With a reseller agreement (10%, rate not disclosed) the admin issues:
--    customer pays provider + 10% + extras; the price is then frozen.
DO $$
DECLARE r jsonb; v_raised boolean := false; d date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  INSERT INTO public.promote_provider_agreements (owner_id, model, commission_pct, disclose_provider_rate)
  VALUES (pg_temp.id('owner'), 'reseller', 10, false);
  r := public.promote_issue_quote(pg_temp.id('q1'));
  ASSERT r ->> 'issued' = 'true', 'issue_and_freeze: not issued ' || r::text;
  ASSERT (SELECT customer_total || '|' || commission_amount || '|' || commission_paid_by || '|' || valid_until
            FROM public.promote_quotes WHERE id = pg_temp.id('q1'))
         = '1065000.00|90000.00|customer|' || least(d + 7, d + 19), 'issue_and_freeze: wrong figures '
           || (SELECT customer_total || '|' || commission_amount || '|' || commission_paid_by || '|' || valid_until FROM public.promote_quotes WHERE id = pg_temp.id('q1'));
  BEGIN
    UPDATE public.promote_quotes SET customer_total = 1 WHERE id = pg_temp.id('q1');
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true;
  END;
  ASSERT v_raised, 'issue_and_freeze: an issued price was changed';
  v_raised := false;
  BEGIN
    UPDATE public.promote_quotes SET status = 'paid' WHERE id = pg_temp.id('q1');
  EXCEPTION WHEN invalid_parameter_value OR check_violation THEN v_raised := true;
  END;
  ASSERT v_raised, 'issue_and_freeze: jumped from quoted to paid';
  ASSERT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = pg_temp.id('advertiser') AND title LIKE 'Your quote is ready:%'),
    'issue_and_freeze: advertiser not told';
  PERFORM pg_temp.ok('issue_and_freeze');
END $$;

-- 4. Only the requester accepts; what they read hides the undisclosed rate.
DO $$
DECLARE v_raised boolean := false; m record;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('stranger'));
  BEGIN PERFORM public.promote_accept_quote(pg_temp.id('q1')); EXCEPTION WHEN no_data_found THEN v_raised := true; END;
  ASSERT v_raised, 'accept_and_read: a stranger accepted';
  ASSERT NOT EXISTS (SELECT 1 FROM public.promote_my_quotes()), 'accept_and_read: a stranger reads the quote';

  PERFORM pg_temp.act('authenticated', pg_temp.id('advertiser'));
  ASSERT public.promote_accept_quote(pg_temp.id('q1')) ->> 'status' = 'accepted', 'accept_and_read: not accepted';
  SELECT * INTO m FROM public.promote_my_quotes() WHERE id = pg_temp.id('q1');
  ASSERT m.provider_amount IS NULL, 'accept_and_read: undisclosed provider amount shown';
  ASSERT m.customer_total = 1065000 AND m.commission_amount = 90000, 'accept_and_read: totals missing';

  PERFORM pg_temp.act('authenticated', pg_temp.id('owner_user'));
  ASSERT (SELECT requester_company FROM public.promote_owner_quotes(pg_temp.id('owner')) WHERE id = pg_temp.id('q1')) = 'zz-quote-check Brand Ltd',
    'accept_and_read: owner inbox';
  PERFORM pg_temp.act('authenticated', pg_temp.id('stranger'));
  v_raised := false;
  BEGIN PERFORM * FROM public.promote_owner_quotes(pg_temp.id('owner')); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'accept_and_read: a stranger read the owner inbox';
  PERFORM pg_temp.ok('accept_and_read');
END $$;

-- 5. Checkout reads the price from the quote, for its requester only.
DO $$
DECLARE v_raised boolean := false; r jsonb;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('advertiser'));
  BEGIN PERFORM public.promote_quote_for_checkout(pg_temp.id('q1'), pg_temp.id('advertiser')); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'checkout_price: a browser read the checkout price function';
  PERFORM pg_temp.act('service_role');
  ASSERT public.promote_quote_for_checkout(pg_temp.id('q1'), pg_temp.id('stranger')) ->> 'reason' = 'not_found', 'checkout_price: another user can pay';
  r := public.promote_quote_for_checkout(pg_temp.id('q1'), pg_temp.id('advertiser'));
  ASSERT r ->> 'ok' = 'true' AND (r ->> 'amount')::numeric = 1065000 AND r ->> 'currency' = 'NGN', 'checkout_price: ' || r::text;
  PERFORM pg_temp.ok('checkout_price');
END $$;

-- 6. Paid only from a matching, live, server-priced charge; once; with a
--    settlement and the dates booked.
DO $$
DECLARE r jsonb;
BEGIN
  PERFORM pg_temp.act('service_role');
  INSERT INTO public.payment_intents (kind, item_id, item_title, currency, amount_local, email, status, provider, reference, price_source)
  VALUES ('placement_booking', pg_temp.id('q1')::text, 'zz', 'NGN', 1000, 'zz-quote-check@example.invalid', 'paid', 'paystack', 'ZZQUOTE-UNDER', 'server'),
         ('placement_booking', pg_temp.id('q1')::text, 'zz', 'NGN', 1065000, 'zz-quote-check@example.invalid', 'paid', 'paystack', 'ZZQUOTE-RIGHT', 'server');
  ASSERT public.promote_quote_mark_paid('ZZQUOTE-UNDER', 'live') ->> 'reason' = 'mismatch', 'mark_paid: an underpayment was accepted';
  r := public.promote_quote_mark_paid('ZZQUOTE-RIGHT', 'test');
  ASSERT r ->> 'reason' = 'test_money', 'mark_paid: test money accepted ' || r::text;
  ASSERT (SELECT status || '|' || test_payment_reference FROM public.promote_quotes WHERE id = pg_temp.id('q1')) = 'accepted|ZZQUOTE-RIGHT',
    'mark_paid: test payment not recorded as test';
  ASSERT public.promote_quote_mark_paid('ZZQUOTE-RIGHT', 'live') ->> 'status' = 'paid', 'mark_paid: live charge not accepted';
  ASSERT public.promote_quote_mark_paid('ZZQUOTE-RIGHT', 'live') ->> 'replay' = 'true', 'mark_paid: replay not recognised';
  ASSERT (SELECT owed_to_provider || '|' || commission_amount || '|' || status FROM public.promote_settlements WHERE quote_id = pg_temp.id('q1'))
         = '975000.00|90000.00|pending', 'mark_paid: settlement wrong';
  ASSERT (SELECT count(*) FROM public.promote_settlements WHERE quote_id = pg_temp.id('q1')) = 1, 'mark_paid: settled twice';
  ASSERT EXISTS (SELECT 1 FROM public.placement_availability WHERE advert_id = pg_temp.id('advert') AND status = 'booked'
                   AND note LIKE 'Booked through NowOpen quote NOQ-%'), 'mark_paid: dates not booked';
  PERFORM pg_temp.ok('mark_paid');
END $$;

-- 7. Proof from the owner's own photos moves it live; completion waits for
--    the end date unless an admin closes it; no going back.
DO $$
DECLARE v_raised boolean := false;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('stranger'));
  BEGIN PERFORM public.promote_record_proof(pg_temp.id('q1'), ARRAY['https://cdn.example.org/up.jpg']); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'proof_and_close: a stranger added proof';
  PERFORM pg_temp.act('authenticated', pg_temp.id('owner_user'));
  v_raised := false;
  BEGIN PERFORM public.promote_record_proof(pg_temp.id('q1'), ARRAY['https://images.unsplash.com/photo-1']); EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'proof_and_close: a stock photo was accepted as proof';
  ASSERT public.promote_record_proof(pg_temp.id('q1'), ARRAY['https://cdn.example.org/up.jpg'], 'Up on day one') ->> 'status' = 'live',
    'proof_and_close: not live';
  v_raised := false;
  BEGIN PERFORM public.promote_complete_quote(pg_temp.id('q1')); EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'proof_and_close: owner completed before the end date';
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  ASSERT public.promote_complete_quote(pg_temp.id('q1')) ->> 'status' = 'completed', 'proof_and_close: admin could not complete';
  PERFORM pg_temp.act('service_role');
  v_raised := false;
  BEGIN UPDATE public.promote_quotes SET status = 'requested' WHERE id = pg_temp.id('q1'); EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'proof_and_close: a completed quote went back';
  ASSERT (SELECT array_agg(to_status ORDER BY created_at, to_status) FROM public.promote_quote_events WHERE quote_id = pg_temp.id('q1'))
         @> ARRAY['requested', 'confirmed', 'quoted', 'accepted', 'paid', 'live', 'completed'], 'proof_and_close: events missing';
  PERFORM pg_temp.ok('proof_and_close');
END $$;

-- 8. Referral: the customer pays the provider's price; the provider owes the
--    fee, deducted from what NowOpen passes on.
DO $$
DECLARE v_owner uuid; v_biz uuid; v_ad uuid; v_q uuid; d date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  PERFORM pg_temp.act('service_role');
  INSERT INTO public.businesses (name, category, user_id) VALUES ('zz-quote-check screens co', 'Advertising', pg_temp.id('owner_user'))
  RETURNING id INTO v_biz;
  INSERT INTO public.media_owners (name, business_id, verification, verification_note)
  VALUES ('zz-quote-check referral owner', v_biz, 'verified', 'zz') RETURNING id INTO v_owner;
  INSERT INTO public.advertisements (title, type, category, location, country_code, currency, rate_amount, rate_period, owner_id, owner_role, lifecycle)
  VALUES ('zz-quote-check Lekki screen', 'Digital Screen', 'Digital Screen', 'Lagos, Nigeria', 'NG', 'NGN', 500000, 'week', v_owner, 'owner', 'partner_verified')
  RETURNING id INTO v_ad;
  INSERT INTO public.promote_provider_agreements (owner_id, model, commission_pct, disclose_provider_rate) VALUES (v_owner, 'referral', 8, true);

  PERFORM pg_temp.act('authenticated', pg_temp.id('advertiser'));
  v_q := (public.promote_request_quote(v_ad, d + 10, d + 16) ->> 'id')::uuid;
  PERFORM pg_temp.act('authenticated', pg_temp.id('owner_user'));
  ASSERT public.promote_owner_respond(v_q, true, 500000, NULL, NULL, true) ->> 'issued' = 'true', 'referral: not issued at once';
  ASSERT (SELECT customer_total || '|' || commission_amount || '|' || commission_paid_by FROM public.promote_quotes WHERE id = v_q)
         = '500000.00|40000.00|provider', 'referral: wrong figures';
  PERFORM pg_temp.act('authenticated', pg_temp.id('advertiser'));
  ASSERT (SELECT provider_amount FROM public.promote_my_quotes() WHERE id = v_q) = 500000, 'referral: disclosed rate hidden';
  PERFORM pg_temp.ok('referral');
END $$;

-- 9. The daily sweep expires requests nobody answered within 7 days.
DO $$
DECLARE v_q uuid; d date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('advertiser'));
  v_q := (public.promote_request_quote(pg_temp.id('advert'), d + 60, d + 90) ->> 'id')::uuid;
  PERFORM pg_temp.act('service_role');
  UPDATE public.promote_quotes SET created_at = now() - interval '8 days' WHERE id = v_q;
  ASSERT (public.promote_expire_quotes() ->> 'expired')::int >= 1, 'expiry: nothing expired';
  ASSERT (SELECT status FROM public.promote_quotes WHERE id = v_q) = 'expired', 'expiry: stale request still open';
  PERFORM pg_temp.ok('expiry');
END $$;

-- 10. Owner placement details: type, map position with precision, costs.
DO $$
DECLARE v_raised boolean := false;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('stranger'));
  BEGIN PERFORM public.owner_set_placement_details(pg_temp.id('advert'), '{"district": "Ikeja"}'); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'placement_details: a stranger edited';
  PERFORM pg_temp.act('authenticated', pg_temp.id('owner_user'));
  v_raised := false;
  BEGIN PERFORM public.owner_set_placement_details(pg_temp.id('advert'), '{"latitude": 6.6, "longitude": 3.35}'); EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'placement_details: coordinates without precision';
  v_raised := false;
  BEGIN PERFORM public.owner_set_placement_details(pg_temp.id('advert'), '{"lifecycle": "partner_verified"}'); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'placement_details: a field outside the list was accepted';
  PERFORM public.owner_set_placement_details(pg_temp.id('advert'),
    '{"subcategory_code": "gantry_billboard", "latitude": 6.6018, "longitude": 3.3515, "geo_precision": "exact", "district": "Ikeja", "production_cost_amount": 120000}');
  ASSERT (SELECT subcategory_code || '|' || geo_precision || '|' || district || '|' || production_cost_amount
            FROM public.advertisements WHERE id = pg_temp.id('advert')) = 'gantry_billboard|exact|Ikeja|120000',
    'placement_details: not saved';
  ASSERT EXISTS (SELECT 1 FROM public.promote_price_history WHERE advert_id = pg_temp.id('advert') AND production_cost_amount = 120000),
    'placement_details: cost change not in price history';
  PERFORM pg_temp.ok('placement_details');
END $$;

-- 11. Nothing for anonymous visitors; no direct writes for anyone.
DO $$
BEGIN
  ASSERT NOT has_table_privilege('anon', 'public.promote_quotes', 'SELECT'), 'lockdown: anon can select quotes';
  ASSERT NOT has_table_privilege('authenticated', 'public.promote_quotes', 'UPDATE'), 'lockdown: users can update quotes';
  ASSERT NOT has_table_privilege('authenticated', 'public.promote_settlements', 'INSERT'), 'lockdown: users can insert settlements';
  ASSERT NOT has_function_privilege('anon', 'public.promote_request_quote(uuid, date, date, text, text, text, text)', 'EXECUTE'), 'lockdown: anon can request';
  ASSERT NOT has_function_privilege('authenticated', 'public.promote_quote_mark_paid(text, text, boolean)', 'EXECUTE'), 'lockdown: users can mark paid';
  ASSERT (SELECT count(*) FROM cron.job WHERE jobname = 'nowopen-promote-expire-quotes') = 1, 'lockdown: expiry job missing';
  PERFORM pg_temp.ok('lockdown');
END $$;

SELECT string_agg(name, ', ') AS checks_passed, count(*) AS n_passed
  FROM unnest(string_to_array(rtrim(current_setting('chk.passed'), ','), ',')) AS name;

ROLLBACK;
