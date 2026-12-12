-- Behaviour checks for supabase/migrations/20261212120000_promote_inventory_foundation.sql.
--
-- ONE transaction that ALWAYS rolls back: throwaway rows are named
-- "zz-promote-check ..." and nothing is persisted. No COMMIT in this file.
-- Run through scripts/check-promote-foundation.mjs, AFTER the migration is
-- applied (or with --dry-run, which runs the migration body first, inside
-- the same rolled-back transaction).
-- Each check ASSERTs; a pass prints "ok: <name>".

BEGIN;

-- (--dry-run inserts the migration body here)

SELECT set_config('chk.passed', '', false);

CREATE FUNCTION pg_temp.chk_advert(p_label text, p_owner uuid DEFAULT NULL, p_rate numeric DEFAULT 500000)
RETURNS uuid LANGUAGE sql AS $f$
  INSERT INTO public.advertisements (title, type, category, location, pricing, currency, rate_amount, rate_period, owner_id, owner_role, lifecycle)
  VALUES ('zz-promote-check ' || p_label, 'Billboard', 'Billboard', 'Lagos, Nigeria', 100, 'NGN', p_rate, 'month', p_owner,
          CASE WHEN p_owner IS NOT NULL THEN 'owner' END, 'partner_supplied')
  RETURNING id;
$f$;

CREATE FUNCTION pg_temp.chk_owner(p_label text)
RETURNS uuid LANGUAGE sql AS $f$
  INSERT INTO public.media_owners (name, verification, verification_note)
  VALUES ('zz-promote-check ' || p_label, 'verified', 'zz-promote-check documents')
  RETURNING id;
$f$;

CREATE FUNCTION pg_temp.ok(p_name text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('chk.passed', current_setting('chk.passed', true) || p_name || ',', false);
  RAISE NOTICE 'ok: %', p_name;
END;
$f$;

-- 1. Taxonomy seeded: 7 families, every subcategory has a family, formats empty.
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.promote_media_families) = 7, 'taxonomy_seeded: expected 7 families';
  ASSERT (SELECT count(*) FROM public.promote_media_subcategories) >= 100, 'taxonomy_seeded: expected >= 100 subcategories';
  ASSERT (SELECT count(DISTINCT family_code) FROM public.promote_media_subcategories) = 7, 'taxonomy_seeded: a family has no subcategories';
  PERFORM pg_temp.ok('taxonomy_seeded');
END $$;

-- 2. Price history: insert writes one row, a rate change a second, a title change none.
DO $$
DECLARE v uuid := pg_temp.chk_advert('history');
BEGIN
  ASSERT (SELECT count(*) FROM public.promote_price_history WHERE advert_id = v) = 1, 'price_history: insert did not record';
  UPDATE public.advertisements SET rate_amount = 600000 WHERE id = v;
  ASSERT (SELECT count(*) FROM public.promote_price_history WHERE advert_id = v) = 2, 'price_history: rate change did not record';
  UPDATE public.advertisements SET title = title || ' renamed' WHERE id = v;
  ASSERT (SELECT count(*) FROM public.promote_price_history WHERE advert_id = v) = 2, 'price_history: non-price change recorded';
  ASSERT (SELECT array_agg(rate_amount ORDER BY recorded_at, rate_amount) FROM public.promote_price_history WHERE advert_id = v)
         = ARRAY[500000, 600000]::numeric[], 'price_history: old price not kept';
  PERFORM pg_temp.ok('price_history');
END $$;

-- 3. History is append-only for web callers, even admins' sessions.
DO $$
DECLARE v uuid := pg_temp.chk_advert('freeze'); v_raised boolean := false;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000c0de"}', true);
  BEGIN
    DELETE FROM public.promote_price_history WHERE advert_id = v;
    -- RLS may simply hide the row; then nothing is deleted, which also passes.
  EXCEPTION WHEN insufficient_privilege THEN v_raised := true;
  END;
  PERFORM set_config('request.jwt.claims', '', true);
  ASSERT (SELECT count(*) FROM public.promote_price_history WHERE advert_id = v) = 1, 'history_append_only: a web caller deleted history';
  PERFORM pg_temp.ok('history_append_only');
END $$;

-- 4. No owner or no agreement: no customer price, no fee.
DO $$
DECLARE v uuid := pg_temp.chk_advert('no owner'); o uuid := pg_temp.chk_owner('no agreement');
        w uuid; p jsonb;
BEGIN
  p := public.promote_price(v, 1);
  ASSERT (p->>'priced')::boolean = false AND p->>'reason' = 'no_agreement', 'no_agreement: ownerless placement was priced: ' || p::text;
  w := pg_temp.chk_advert('owner no agreement', o);
  p := public.promote_price(w, 1);
  ASSERT (p->>'priced')::boolean = false AND p->>'reason' = 'no_agreement' AND p->'commission_amount' IS NULL,
    'no_agreement: owner without agreement was priced: ' || p::text;
  PERFORM pg_temp.ok('no_agreement');
END $$;

-- 5. Reseller at 7.5%: the brief's worked example, NGN 500,000.
DO $$
DECLARE o uuid := pg_temp.chk_owner('reseller'); v uuid; p jsonb;
BEGIN
  INSERT INTO public.promote_provider_agreements (owner_id, model, commission_pct, disclose_provider_rate)
  VALUES (o, 'reseller', 7.5, true);
  v := pg_temp.chk_advert('reseller', o);
  p := public.promote_price(v, 1);
  ASSERT (p->>'priced')::boolean, 'reseller: not priced: ' || p::text;
  ASSERT (p->>'provider_subtotal')::numeric = 500000, 'reseller: provider subtotal wrong: ' || p::text;
  ASSERT (p->>'commission_amount')::numeric = 37500, 'reseller: commission wrong: ' || p::text;
  ASSERT (p->>'customer_subtotal')::numeric = 537500, 'reseller: customer subtotal wrong: ' || p::text;
  ASSERT p->>'commission_paid_by' = 'customer', 'reseller: fee payer wrong';
  -- Commission exactly once: pricing twice changes nothing and the stored rate is untouched.
  p := public.promote_price(v, 1);
  ASSERT (p->>'customer_subtotal')::numeric = 537500, 'reseller: second call differed';
  ASSERT (SELECT rate_amount FROM public.advertisements WHERE id = v) = 500000, 'reseller: commission leaked into rate_amount';
  -- Three months.
  p := public.promote_price(v, 3);
  ASSERT (p->>'customer_subtotal')::numeric = 1612500, 'reseller: 3 units wrong: ' || p::text;
  PERFORM pg_temp.ok('reseller_commission_once');
END $$;

-- 6. Referral at 10%: customer pays the provider price; the provider owes the fee.
DO $$
DECLARE o uuid := pg_temp.chk_owner('referral'); v uuid; p jsonb;
BEGIN
  INSERT INTO public.promote_provider_agreements (owner_id, model, commission_pct, disclose_provider_rate)
  VALUES (o, 'referral', 10, true);
  v := pg_temp.chk_advert('referral', o);
  UPDATE public.advertisements SET production_cost_amount = 80000 WHERE id = v;
  p := public.promote_price(v, 1);
  ASSERT (p->>'commission_amount')::numeric = 50000, 'referral: commission wrong: ' || p::text;
  ASSERT (p->>'media_subtotal')::numeric = 500000, 'referral: customer was charged the fee: ' || p::text;
  -- Production is passed through, with no commission on it.
  ASSERT (p->>'customer_subtotal')::numeric = 580000, 'referral: production cost wrong: ' || p::text;
  ASSERT p->>'commission_paid_by' = 'provider', 'referral: fee payer wrong';
  PERFORM pg_temp.ok('referral_commission');
END $$;

-- 7. A placement rule beats the agreement; an expired agreement prices nothing.
DO $$
DECLARE o uuid := pg_temp.chk_owner('override'); v uuid; p jsonb;
BEGIN
  INSERT INTO public.promote_provider_agreements (owner_id, model, commission_pct) VALUES (o, 'reseller', 7.5);
  v := pg_temp.chk_advert('override', o);
  INSERT INTO public.promote_commission_rules (scope, advert_id, commission_pct, note) VALUES ('placement', v, 5, 'zz-promote-check');
  p := public.promote_price(v, 1);
  ASSERT (p->>'commission_pct')::numeric = 5 AND p->>'commission_source' = 'placement', 'override: placement rule ignored: ' || p::text;
  UPDATE public.promote_provider_agreements SET effective_from = DATE '2020-01-01', effective_to = DATE '2020-12-31' WHERE owner_id = o;
  p := public.promote_price(v, 1);
  ASSERT p->>'reason' = 'no_agreement', 'override: expired agreement still priced: ' || p::text;
  PERFORM pg_temp.ok('commission_precedence');
END $$;

-- 8. Disclosure and visibility for anon.
DO $$
DECLARE o uuid := pg_temp.chk_owner('disclose'); v uuid; w uuid; p jsonb; n int;
BEGIN
  INSERT INTO public.promote_provider_agreements (owner_id, model, commission_pct, disclose_provider_rate) VALUES (o, 'reseller', 7.5, false);
  v := pg_temp.chk_advert('disclose', o);
  w := pg_temp.chk_advert('archived', o);
  UPDATE public.advertisements SET lifecycle = 'archived' WHERE id = w;
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  p := public.promote_price(v, 1);
  ASSERT (p->>'priced')::boolean AND p->'provider_rate' = 'null'::jsonb AND (p->>'customer_subtotal')::numeric = 537500,
    'disclosure: anon saw an undisclosed provider rate or no total: ' || p::text;
  p := public.promote_price(w, 1);
  ASSERT p->>'reason' = 'not_listed', 'disclosure: archived placement priced for anon: ' || p::text;
  BEGIN SELECT count(*) INTO n FROM public.promote_provider_agreements; EXCEPTION WHEN insufficient_privilege THEN n := 0; END;
  ASSERT n = 0, 'disclosure: anon can read agreements';
  BEGIN SELECT count(*) INTO n FROM public.promote_commission_rules; EXCEPTION WHEN insufficient_privilege THEN n := 0; END;
  ASSERT n = 0, 'disclosure: anon can read commission rules';
  BEGIN SELECT count(*) INTO n FROM public.promote_price_history; EXCEPTION WHEN insufficient_privilege THEN n := 0; END;
  ASSERT n = 0, 'disclosure: anon can read price history';
  BEGIN SELECT count(*) INTO n FROM public.promote_sources; EXCEPTION WHEN insufficient_privilege THEN n := 0; END;
  ASSERT n = 0, 'disclosure: anon can read sources';
  ASSERT (SELECT count(*) FROM public.promote_media_subcategories) > 0, 'disclosure: anon cannot read taxonomy';
  PERFORM set_config('request.jwt.claims', '', true);
  RESET ROLE;
  PERFORM pg_temp.ok('anon_visibility');
END $$;

-- 9. Provider isolation: a signed-in stranger cannot read another owner's terms.
DO $$
DECLARE o uuid := pg_temp.chk_owner('isolated'); n int;
BEGIN
  INSERT INTO public.promote_provider_agreements (owner_id, model, commission_pct) VALUES (o, 'reseller', 7.5);
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000c0de"}', true);
  SELECT count(*) INTO n FROM public.promote_provider_agreements WHERE owner_id = o;
  PERFORM set_config('request.jwt.claims', '', true);
  RESET ROLE;
  ASSERT n = 0, 'provider_isolation: a stranger read another owner''s agreement';
  PERFORM pg_temp.ok('provider_isolation');
END $$;

-- 10. Duplicates: same title in the same city is a candidate; same site within 30 m is too.
DO $$
DECLARE a uuid := pg_temp.chk_advert('dup site one'); b uuid := pg_temp.chk_advert('dup site one');
        c uuid := pg_temp.chk_advert('geo a'); d uuid := pg_temp.chk_advert('geo b'); e uuid := pg_temp.chk_advert('geo far');
BEGIN
  UPDATE public.advertisements SET subcategory_code = 'static_billboard', geo_precision = 'exact', latitude = 6.428100, longitude = 3.421900 WHERE id = c;
  UPDATE public.advertisements SET subcategory_code = 'static_billboard', geo_precision = 'exact', latitude = 6.428200, longitude = 3.421950 WHERE id = d;
  UPDATE public.advertisements SET subcategory_code = 'static_billboard', geo_precision = 'exact', latitude = 6.440000, longitude = 3.421900 WHERE id = e;
  ASSERT EXISTS (SELECT 1 FROM public.promote_duplicate_candidates WHERE least(advert_id, other_advert_id) = least(a, b) AND greatest(advert_id, other_advert_id) = greatest(a, b)),
    'duplicates: same title and city not flagged';
  ASSERT EXISTS (SELECT 1 FROM public.promote_duplicate_candidates WHERE reason = 'same_site' AND least(advert_id, other_advert_id) = least(c, d) AND greatest(advert_id, other_advert_id) = greatest(c, d)),
    'duplicates: same site not flagged';
  ASSERT NOT EXISTS (SELECT 1 FROM public.promote_duplicate_candidates WHERE e IN (advert_id, other_advert_id) AND reason = 'same_site'),
    'duplicates: a site 1.3 km away was flagged';
  PERFORM pg_temp.ok('duplicate_candidates');
END $$;

-- 11. Map pins need real coordinates; source records cannot duplicate.
DO $$
DECLARE v uuid := pg_temp.chk_advert('geo rule'); s uuid; v_raised boolean := false;
BEGIN
  BEGIN
    UPDATE public.advertisements SET geo_precision = 'exact' WHERE id = v;
  EXCEPTION WHEN check_violation THEN v_raised := true;
  END;
  ASSERT v_raised, 'geo_and_source_rules: exact precision allowed without coordinates';

  INSERT INTO public.promote_sources (name, kind, status) VALUES ('zz-promote-check source', 'partner_upload', 'active') RETURNING id INTO s;
  INSERT INTO public.promote_source_records (source_id, external_id, advert_id) VALUES (s, 'BB-001', v);
  v_raised := false;
  BEGIN
    INSERT INTO public.promote_source_records (source_id, external_id) VALUES (s, 'BB-001');
  EXCEPTION WHEN unique_violation THEN v_raised := true;
  END;
  ASSERT v_raised, 'geo_and_source_rules: the same external id was imported twice';

  v_raised := false;
  BEGIN
    INSERT INTO public.promote_sources (name, kind, status) VALUES ('zz-promote-check reference', 'directory_reference', 'active');
  EXCEPTION WHEN check_violation THEN v_raised := true;
  END;
  ASSERT v_raised, 'geo_and_source_rules: a directory reference was made an active connector';
  PERFORM pg_temp.ok('geo_and_source_rules');
END $$;

-- 12. Named providers are prospects, never active.
DO $$
BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM public.promote_sources WHERE name IN
    ('VacantBoards','Alternative Adverts','JCDecaux Africa','LASAA practitioner and structure directory','OHMSA members','OOH Central')
    AND status NOT IN ('awaiting_access','directory_reference')), 'named_sources: a named provider is marked active';
  ASSERT (SELECT commission_pct FROM public.promote_commission_rules WHERE scope = 'default') = 7.5, 'named_sources: default commission is not 7.5';
  PERFORM pg_temp.ok('named_sources_and_default_rate');
END $$;

SELECT string_agg(name, ', ') AS checks_passed, count(*) AS n_passed
  FROM unnest(string_to_array(rtrim(current_setting('chk.passed'), ','), ',')) AS name;

ROLLBACK;
