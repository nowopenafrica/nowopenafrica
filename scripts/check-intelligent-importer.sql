-- Behaviour checks for supabase/migrations/20261219150000_intelligent_importer.sql.
--
-- ONE transaction that ALWAYS rolls back: throwaway rows use the domain
-- zz-importer-check.example and nothing is persisted. No COMMIT in this file.
-- Run through scripts/check-intelligent-importer.mjs [--dry-run].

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
                    json_build_object('role', p_role, 'sub', p_uid, 'email', 'zz-importer-check@example.invalid')::text, false);
$f$;

CREATE FUNCTION pg_temp.mk_user(p_label text, p_admin boolean) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE v uuid := gen_random_uuid(); e text := 'zz-importer-check-' || p_label || '-' || substr(md5(random()::text), 1, 6) || '@example.invalid';
BEGIN
  INSERT INTO auth.users (id, aud, role, email, created_at, updated_at) VALUES (v, 'authenticated', 'authenticated', e, now(), now());
  INSERT INTO public.users (id, email, role) VALUES (v, e, 'business') ON CONFLICT (id) DO NOTHING;
  IF p_admin THEN UPDATE public.users SET role = 'admin' WHERE id = v; END IF;
  RETURN v;
END;
$f$;

CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.id(p text) RETURNS uuid LANGUAGE sql AS $f$ SELECT id FROM ids WHERE k = p $f$;

SELECT pg_temp.act('service_role');
INSERT INTO ids VALUES ('admin', pg_temp.mk_user('admin', true)), ('user', pg_temp.mk_user('user', false));

-- 1. The arithmetic: markup, margin, fixed, minimum, cap.
DO $$
BEGIN
  ASSERT public.promote_commission_calc(500000, 'markup', 10, NULL, NULL, NULL, 2) = 50000, 'calc: markup';
  ASSERT public.promote_commission_calc(500000, 'margin', 10, NULL, NULL, NULL, 2) = 55555.56, 'calc: margin';
  ASSERT public.promote_commission_calc(500000, 'fixed', 0, 20000, NULL, NULL, 2) = 20000, 'calc: fixed';
  ASSERT public.promote_commission_calc(100000, 'markup', 10, NULL, 25000, NULL, 2) = 25000, 'calc: minimum';
  ASSERT public.promote_commission_calc(5000000, 'markup', 10, NULL, NULL, 300000, 2) = 300000, 'calc: cap';
  ASSERT public.promote_commission_calc(NULL, 'markup', 10, NULL, NULL, NULL, 2) IS NULL, 'calc: no price';
  PERFORM pg_temp.ok('commission_calc');
END $$;

-- 2. Admin only.
DO $$
DECLARE v_raised boolean := false;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('user'));
  BEGIN
    PERFORM public.importer_upsert_source('https://zz-importer-check.example/inventory', NULL);
  EXCEPTION WHEN insufficient_privilege THEN v_raised := true;
  END;
  ASSERT v_raised, 'admin_only: a non-admin created a source';
  v_raised := false;
  BEGIN
    PERFORM public.importer_overview();
  EXCEPTION WHEN insufficient_privilege THEN v_raised := true;
  END;
  ASSERT v_raised, 'admin_only: a non-admin read the overview';
  PERFORM pg_temp.ok('admin_only');
END $$;

-- 3. Source upsert is idempotent per domain; www and paths do not matter.
DO $$
DECLARE a uuid; b uuid;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  a := public.importer_upsert_source('https://www.zz-importer-check.example/inventory', 'ZZ Check Boards');
  b := public.importer_upsert_source('http://zz-importer-check.example/other', NULL);
  ASSERT a = b, 'source_upsert: same domain gave two sources';
  ASSERT (SELECT domain FROM public.importer_sources WHERE id = a) = 'zz-importer-check.example', 'source_upsert: domain';
  ASSERT (SELECT relationship FROM public.importer_sources WHERE id = a) = 'public_source', 'source_upsert: default relationship';
  INSERT INTO ids VALUES ('src', a);
  PERFORM pg_temp.ok('source_upsert');
END $$;

-- 4. Partner status needs the recorded agreement; the agreement needs a note.
DO $$
DECLARE v_raised boolean := false; r jsonb; s public.importer_sources%ROWTYPE;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  BEGIN
    PERFORM public.importer_update_source(pg_temp.id('src'), '{"relationship":"confirmed_partner"}'::jsonb);
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true;
  END;
  ASSERT v_raised, 'agreement: partner status set without an agreement';
  v_raised := false;
  BEGIN
    PERFORM public.importer_record_agreement(pg_temp.id('src'), 'reseller', 10, 'markup', NULL, NULL, NULL, '  ');
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true;
  END;
  ASSERT v_raised, 'agreement: recorded without saying what it is';

  r := public.importer_record_agreement(pg_temp.id('src'), 'reseller', 10, 'markup', NULL, NULL, NULL,
                                        'zz check: rate card agreed by email');
  SELECT * INTO s FROM public.importer_sources WHERE id = pg_temp.id('src');
  ASSERT s.relationship = 'authorised_reseller', 'agreement: relationship ' || s.relationship;
  ASSERT s.media_owner_id = (r->>'media_owner_id')::uuid AND s.promote_source_id = (r->>'promote_source_id')::uuid, 'agreement: links';
  ASSERT (SELECT status = 'active' AND owner_id = s.media_owner_id FROM public.promote_sources WHERE id = s.promote_source_id), 'agreement: promote source';
  ASSERT EXISTS (SELECT 1 FROM public.audit_log WHERE entity_id = s.id::text AND action = 'importer_agreement_recorded'), 'agreement: not audited';
  INSERT INTO ids VALUES ('owner', s.media_owner_id), ('psrc', s.promote_source_id);
  PERFORM pg_temp.ok('agreement');
END $$;

-- 5. Jobs: off-domain links dropped, one running job per source, stop works.
DO $$
DECLARE j uuid; v_raised boolean := false;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  j := public.importer_start_job(pg_temp.id('src'), 'urls',
         ARRAY['https://zz-importer-check.example/board-1', 'https://zz-importer-check.example/board-1#top',
               'https://elsewhere.example/board-2', 'https://zz-importer-check.example/board-3'], NULL);
  ASSERT (SELECT count(*) FROM public.importer_pages WHERE job_id = j) = 2, 'jobs: pages ' ||
         (SELECT count(*) FROM public.importer_pages WHERE job_id = j);
  BEGIN
    PERFORM public.importer_start_job(pg_temp.id('src'), 'site', NULL, NULL);
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true;
  END;
  ASSERT v_raised, 'jobs: two jobs ran at once for one source';
  ASSERT (public.importer_job_progress(j)->>'pages_discovered')::int = 2, 'jobs: progress';
  INSERT INTO ids VALUES ('job', j);
  PERFORM pg_temp.ok('jobs');
END $$;

-- 6. Publish: an extracted placement draft of the agreed vendor becomes a
--    listed placement priced with the agreement (10% markup on 500,000).
DO $$
DECLARE p uuid; imp uuid; r jsonb; ad uuid; pr jsonb;
BEGIN
  SELECT id INTO p FROM public.importer_pages WHERE job_id = pg_temp.id('job') ORDER BY canonical_url LIMIT 1;
  PERFORM pg_temp.act('service_role');
  UPDATE public.importer_pages SET status = 'routed', kind = 'listing', module = 'promote', classify_basis = 'structured' WHERE id = p;
  INSERT INTO public.promote_url_imports (batch_id, url, domain, status, importer_page_id, draft)
  VALUES (pg_temp.id('job'), 'https://zz-importer-check.example/board-1', 'zz-importer-check.example', 'extracted', p,
          jsonb_build_object('external_id', 'zz-imp-1', 'title', 'zz-importer-check Board 1', 'subcategory_code', 'static_billboard',
                             'country_code', 'NG', 'city', 'Lagos', 'district', 'Lekki', 'currency', 'NGN',
                             'rate_amount', 500000, 'rate_period', 'month',
                             'source_url', 'https://zz-importer-check.example/board-1'))
  RETURNING id INTO imp;

  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  r := public.importer_publish_placements(ARRAY[imp], true);
  ASSERT (r->>'published')::int = 1, 'publish: ' || r::text;
  SELECT sr.advert_id INTO ad FROM public.promote_url_imports u JOIN public.promote_staged_records sr ON sr.id = u.staged_record_id WHERE u.id = imp;
  ASSERT (SELECT lifecycle FROM public.advertisements WHERE id = ad) = 'partner_supplied', 'publish: lifecycle';
  pr := public.promote_price(ad);
  ASSERT (pr->>'priced')::boolean AND (pr->>'commission_amount')::numeric = 50000
         AND (pr->>'media_subtotal')::numeric = 550000 AND pr->>'status' = 'verified', 'publish: price ' || pr::text;
  INSERT INTO ids VALUES ('ad', ad);
  PERFORM pg_temp.ok('publish');
END $$;

-- 7. Margin agreement and placement override: the newest agreement wins; a
--    placement rule beats it.
DO $$
DECLARE pr jsonb;
BEGIN
  -- One transaction shares now(): backdate the first agreement so "newest" is unambiguous.
  PERFORM pg_temp.act('service_role');
  UPDATE public.promote_provider_agreements SET effective_from = CURRENT_DATE - 1 WHERE owner_id = pg_temp.id('owner');
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  INSERT INTO public.promote_provider_agreements (owner_id, model, commission_pct, pricing_kind, note, effective_from)
  VALUES (pg_temp.id('owner'), 'reseller', 10, 'margin', 'zz check margin', CURRENT_DATE);
  pr := public.promote_price(pg_temp.id('ad'));
  ASSERT (pr->>'commission_amount')::numeric = 55555.56 AND pr->>'pricing_kind' = 'margin', 'margin: ' || pr::text;
  INSERT INTO public.promote_commission_rules (scope, advert_id, commission_pct, pricing_kind, fixed_fee, note)
  VALUES ('placement', pg_temp.id('ad'), 0, 'fixed', 20000, 'zz check fixed');
  pr := public.promote_price(pg_temp.id('ad'));
  ASSERT (pr->>'commission_amount')::numeric = 20000 AND pr->>'commission_source' = 'placement', 'fixed override: ' || pr::text;
  PERFORM pg_temp.ok('pricing_kinds');
END $$;

-- 8. Routing override and services.
DO $$
DECLARE p uuid; v_raised boolean := false; v_biz uuid; v_svc uuid;
BEGIN
  SELECT id INTO p FROM public.importer_pages WHERE job_id = pg_temp.id('job') AND promote_import_id IS NULL
   AND id NOT IN (SELECT importer_page_id FROM public.promote_url_imports WHERE importer_page_id IS NOT NULL) LIMIT 1;
  PERFORM pg_temp.act('service_role');
  UPDATE public.importer_pages SET status = 'fetched', needs_choice = true,
         service_draft = '{"name":"zz check design service","price":"From NGN 50,000"}' WHERE id = p;
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  ASSERT public.importer_set_route(ARRAY[p], 'service', 'graphic_design') = 1, 'route: count';
  ASSERT (SELECT module = 'service' AND NOT needs_choice AND classify_basis = 'admin' FROM public.importer_pages WHERE id = p), 'route: fields';
  BEGIN
    PERFORM public.importer_approve_service(p, NULL);
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true;
  END;
  ASSERT v_raised, 'service: approved with no linked business';
  SELECT id INTO v_biz FROM public.businesses ORDER BY created_at LIMIT 1;
  PERFORM public.importer_update_source(pg_temp.id('src'), jsonb_build_object('business_id', v_biz));
  v_svc := public.importer_approve_service(p, NULL);
  ASSERT (SELECT business_id = v_biz AND name = 'zz check design service' FROM public.business_services WHERE id = v_svc), 'service: row';
  ASSERT public.importer_approve_service(p, NULL) = v_svc, 'service: approved twice';
  PERFORM pg_temp.ok('route_and_services');
END $$;

-- 9. Overview and stop.
DO $$
DECLARE r jsonb;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  r := public.importer_overview();
  ASSERT r ? 'potential' AND r ? 'earned' AND (r->>'published_placements')::int >= 1, 'overview: ' || r::text;
  ASSERT (r->'sources'->>'authorised_reseller')::int >= 1, 'overview: sources';
  PERFORM public.importer_stop_job(pg_temp.id('job'));
  ASSERT (SELECT status FROM public.importer_jobs WHERE id = pg_temp.id('job')) = 'stopped', 'stop: job';
  ASSERT NOT EXISTS (SELECT 1 FROM public.importer_pages WHERE job_id = pg_temp.id('job') AND status IN ('queued', 'fetching')), 'stop: pages';
  PERFORM pg_temp.ok('overview_and_stop');
END $$;

SELECT string_agg(name, ', ') AS checks_passed, count(*) AS n_passed
  FROM unnest(string_to_array(rtrim(current_setting('chk.passed'), ','), ',')) AS name;

ROLLBACK;
