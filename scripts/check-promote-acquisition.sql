-- Behaviour checks for supabase/migrations/20261213040000_promote_acquisition.sql.
--
-- ONE transaction that ALWAYS rolls back: throwaway rows are named
-- "zz-acq-check ..." and nothing is persisted. No COMMIT in this file.
-- Run through scripts/check-promote-acquisition.mjs [--dry-run].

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
                    json_build_object('role', p_role, 'sub', p_uid, 'email', 'zz-acq-check@example.invalid')::text, false);
$f$;

CREATE FUNCTION pg_temp.mk_user(p_label text, p_admin boolean) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE v uuid := gen_random_uuid(); e text := 'zz-acq-check-' || p_label || '-' || substr(md5(random()::text), 1, 6) || '@example.invalid';
BEGIN
  INSERT INTO auth.users (id, aud, role, email, created_at, updated_at) VALUES (v, 'authenticated', 'authenticated', e, now(), now());
  INSERT INTO public.users (id, email, role) VALUES (v, e, 'business') ON CONFLICT (id) DO NOTHING;
  IF p_admin THEN UPDATE public.users SET role = 'admin' WHERE id = v; END IF;
  RETURN v;
END;
$f$;

CREATE FUNCTION pg_temp.rec(p_ext text, p_title text, p_rate numeric DEFAULT 500000, p_extra jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql AS $f$
  SELECT jsonb_build_object(
    'external_id', p_ext, 'title', 'zz-acq-check ' || p_title, 'subcategory_code', 'static_billboard',
    'country_code', 'NG', 'city', 'Lagos', 'district', 'Lekki', 'currency', 'NGN',
    'rate_amount', p_rate, 'rate_period', 'month') || p_extra;
$f$;

CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.id(p text) RETURNS uuid LANGUAGE sql AS $f$ SELECT id FROM ids WHERE k = p $f$;

SELECT pg_temp.act('service_role');
INSERT INTO ids VALUES ('admin', pg_temp.mk_user('admin', true)), ('user', pg_temp.mk_user('user', false));
WITH o AS (INSERT INTO public.media_owners (name, verification, verification_note)
           VALUES ('zz-acq-check owner', 'verified', 'zz-acq-check docs') RETURNING id)
INSERT INTO ids SELECT 'owner', id FROM o;
WITH s AS (INSERT INTO public.promote_sources (name, kind, status, owner_id)
           VALUES ('zz-acq-check supplier', 'manual', 'active', pg_temp.id('owner')) RETURNING id)
INSERT INTO ids SELECT 'src', id FROM s;
WITH s AS (INSERT INTO public.promote_sources (name, kind, status)
           VALUES ('zz-acq-check no owner', 'manual', 'awaiting_access') RETURNING id)
INSERT INTO ids SELECT 'src_noowner', id FROM s;

-- Three extracted URL imports (as the edge function would leave them).
DO $$
DECLARE v uuid;
BEGIN
  FOR n IN 1..3 LOOP
    INSERT INTO public.promote_url_imports (batch_id, url, domain, status, draft, created_at)
    VALUES (gen_random_uuid(), 'https://example.invalid/board-' || n, 'example.invalid', 'extracted',
            pg_temp.rec('url-' || n, 'Board ' || n), now() + make_interval(secs => n))
    RETURNING id INTO v;
    INSERT INTO ids VALUES ('imp' || n, v);
  END LOOP;
END $$;

-- 1. Admin-only: users cannot read imports, preview prices or send drafts.
DO $$
DECLARE v_raised boolean := false; v_n int;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('user'));
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_n FROM public.promote_url_imports;
  ASSERT v_n = 0, 'admin_only: a non-admin read url imports';
  BEGIN
    PERFORM public.promote_price_preview(1000, 'NGN');
  EXCEPTION WHEN insufficient_privilege THEN v_raised := true;
  END;
  ASSERT v_raised, 'admin_only: a non-admin previewed a price';
  v_raised := false;
  BEGIN
    PERFORM public.promote_url_imports_to_run(ARRAY[pg_temp.id('imp1')], pg_temp.id('src'));
  EXCEPTION WHEN insufficient_privilege THEN v_raised := true;
  END;
  ASSERT v_raised, 'admin_only: a non-admin staged drafts';
  RESET ROLE;
  ASSERT NOT has_function_privilege('anon', 'public.promote_acquisition_overview()', 'EXECUTE'), 'admin_only: anon can call overview';
  PERFORM pg_temp.ok('admin_only');
END $$;

-- 2. A public listing is not permission: drafts cannot go to a source with no media owner.
DO $$
DECLARE v_raised boolean := false;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  BEGIN
    PERFORM public.promote_url_imports_to_run(ARRAY[pg_temp.id('imp1')], pg_temp.id('src_noowner'));
  EXCEPTION WHEN insufficient_privilege THEN v_raised := true;
  END;
  ASSERT v_raised, 'needs_supplier: drafts staged on a source with no media owner';
  ASSERT (SELECT status FROM public.promote_url_imports WHERE id = pg_temp.id('imp1')) = 'extracted', 'needs_supplier: status changed';
  PERFORM pg_temp.ok('needs_supplier');
END $$;

-- 3. Drafts become one staged run, linked row by row; sending again is idempotent.
DO $$
DECLARE r jsonb; r2 jsonb; v_run uuid;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  r := public.promote_url_imports_to_run(ARRAY[pg_temp.id('imp1'), pg_temp.id('imp2'), pg_temp.id('imp3')], pg_temp.id('src'));
  v_run := (r ->> 'run_id')::uuid;
  ASSERT r ->> 'status' = 'staged', 'to_run: run not staged ' || r::text;
  ASSERT (r -> 'counts' ->> 'create')::int = 3, 'to_run: expected 3 creates ' || r::text;
  ASSERT (SELECT trigger FROM public.promote_sync_runs WHERE id = v_run) = 'url_import', 'to_run: trigger';
  ASSERT (SELECT count(*) FROM public.promote_url_imports u JOIN public.promote_staged_records s ON s.id = u.staged_record_id
           WHERE u.status = 'staged' AND u.run_id = v_run AND s.external_id = u.draft ->> 'external_id') = 3, 'to_run: links wrong';
  INSERT INTO ids VALUES ('run', v_run);
  PERFORM pg_temp.ok('to_run');
END $$;

-- 4. Editing a staged row re-validates and re-plans it; a bad edit becomes reject.
DO $$
DECLARE v_st uuid; r jsonb;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  SELECT id INTO v_st FROM public.promote_staged_records WHERE run_id = pg_temp.id('run') AND external_id = 'url-2';
  r := public.promote_edit_staged_record(v_st, pg_temp.rec('url-2', 'Board 2', 500000, '{"city": ""}'));
  ASSERT r ->> 'plan' = 'reject', 'edit: missing city not rejected ' || r::text;
  r := public.promote_edit_staged_record(v_st, pg_temp.rec('url-2', 'Board 2 renamed', 650000));
  ASSERT r ->> 'plan' = 'create', 'edit: fixed row not create ' || r::text;
  ASSERT (SELECT payload ->> 'rate_amount' FROM public.promote_staged_records WHERE id = v_st) = '650000', 'edit: payload not saved';
  ASSERT EXISTS (SELECT 1 FROM public.audit_log WHERE entity_type = 'promote_staged_records' AND entity_id = v_st::text), 'edit: not audited';
  r := public.promote_edit_staged_record(v_st, pg_temp.rec('url-1', 'Board 2 renamed'));
  ASSERT r ->> 'plan' = 'reject', 'edit: duplicate external_id in run accepted';
  PERFORM public.promote_edit_staged_record(v_st, pg_temp.rec('url-2', 'Board 2 renamed', 650000));
  PERFORM pg_temp.ok('edit_staged');
END $$;

-- 5. Apply part of a run: chosen rows become pending_review, the rest wait; then the rest.
DO $$
DECLARE v1 uuid; v2 uuid; v3 uuid; r jsonb;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  SELECT id INTO v1 FROM public.promote_staged_records WHERE run_id = pg_temp.id('run') AND external_id = 'url-1';
  SELECT id INTO v2 FROM public.promote_staged_records WHERE run_id = pg_temp.id('run') AND external_id = 'url-2';
  SELECT id INTO v3 FROM public.promote_staged_records WHERE run_id = pg_temp.id('run') AND external_id = 'url-3';
  r := public.promote_apply_selected(pg_temp.id('run'), ARRAY[v1, v2]);
  ASSERT r ->> 'status' = 'staged', 'partial: run should stay staged ' || r::text;
  ASSERT (r -> 'counts' ->> 'waiting')::int = 1, 'partial: waiting count ' || r::text;
  ASSERT (SELECT count(*) FROM public.advertisements WHERE title LIKE 'zz-acq-check Board%' AND lifecycle = 'pending_review') = 2,
    'partial: expected 2 pending_review placements';
  ASSERT (SELECT applied_at IS NULL AND NOT deferred FROM public.promote_staged_records WHERE id = v3), 'partial: row 3 touched';
  ASSERT (SELECT rate_amount FROM public.advertisements WHERE title = 'zz-acq-check Board 2 renamed') = 650000, 'partial: provider price changed';
  r := public.promote_apply_selected(pg_temp.id('run'), ARRAY[v3]);
  ASSERT r ->> 'status' = 'succeeded', 'partial: run should finish ' || r::text;
  ASSERT (SELECT count(*) FROM public.advertisements WHERE title LIKE 'zz-acq-check Board%') = 3, 'partial: expected 3 placements';
  PERFORM pg_temp.ok('partial_apply');
END $$;

-- 6. A full-inventory run cannot be applied in parts.
DO $$
DECLARE v_run uuid; v_raised boolean := false; v_id uuid;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  v_run := public.promote_begin_run(pg_temp.id('src'), 'upload', 'zz-acq-check full');
  PERFORM public.promote_stage_records(v_run, jsonb_build_array(pg_temp.rec('full-1', 'Full 1')), true);
  SELECT id INTO v_id FROM public.promote_staged_records WHERE run_id = v_run;
  BEGIN
    PERFORM public.promote_apply_selected(v_run, ARRAY[v_id]);
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true;
  END;
  ASSERT v_raised, 'full_snapshot_whole: partial apply of a full inventory allowed';
  PERFORM pg_temp.ok('full_snapshot_whole');
END $$;

-- 7. Pricing preview: platform suggestion without an agreement, agreement terms with one.
DO $$
DECLARE r jsonb;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  r := public.promote_price_preview(500000, 'NGN', 'static_billboard', pg_temp.id('owner'));
  ASSERT (r ->> 'priced')::boolean = false AND r ->> 'reason' = 'no_agreement', 'preview: priced without agreement ' || r::text;
  ASSERT r ->> 'commission_source' = 'platform_suggested', 'preview: source ' || r::text;
  ASSERT (r ->> 'provider_subtotal')::numeric = 500000, 'preview: provider subtotal changed';
  ASSERT (r ->> 'commission_amount')::numeric = round(500000 * (r ->> 'commission_pct')::numeric / 100, 2), 'preview: fee arithmetic';
  INSERT INTO public.promote_provider_agreements (owner_id, model, commission_pct, note)
  VALUES (pg_temp.id('owner'), 'reseller', 10, 'zz-acq-check');
  r := public.promote_price_preview(500000, 'NGN', 'static_billboard', pg_temp.id('owner'));
  ASSERT (r ->> 'priced')::boolean AND r ->> 'commission_source' = 'agreement', 'preview: agreement not used ' || r::text;
  ASSERT (r ->> 'commission_amount')::numeric = 50000 AND (r ->> 'customer_subtotal')::numeric = 550000,
    'preview: 10% of 500,000 should give 550,000 ' || r::text;
  r := public.promote_price_preview(500000, 'XXX');
  ASSERT r ->> 'reason' = 'unknown_currency', 'preview: unknown currency priced';
  PERFORM pg_temp.ok('price_preview');
END $$;

-- 8. Draft edits and rejects only while waiting; overview answers.
DO $$
DECLARE v_raised boolean := false; v_new uuid; r jsonb;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  BEGIN
    PERFORM public.promote_url_import_save(pg_temp.id('imp1'), '{"title": "x"}'::jsonb);
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true;
  END;
  ASSERT v_raised, 'draft_rules: a staged import was edited';
  PERFORM pg_temp.act('service_role');
  INSERT INTO public.promote_url_imports (batch_id, url, domain, status, draft)
  VALUES (gen_random_uuid(), 'https://example.invalid/other', 'example.invalid', 'extracted', '{}') RETURNING id INTO v_new;
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  PERFORM public.promote_url_import_save(v_new, pg_temp.rec('url-9', 'Board 9'));
  ASSERT (SELECT draft ->> 'external_id' FROM public.promote_url_imports WHERE id = v_new) = 'url-9', 'draft_rules: save lost';
  ASSERT public.promote_url_import_reject(ARRAY[v_new, pg_temp.id('imp1')]) = 1, 'draft_rules: reject touched a staged import';
  r := public.promote_acquisition_overview();
  ASSERT r ? 'placements' AND r ? 'url_imports' AND (r -> 'url_imports' ->> 'rejected')::int >= 1, 'draft_rules: overview ' || r::text;
  PERFORM pg_temp.ok('draft_rules');
END $$;

SELECT string_agg(name, ', ') AS checks_passed, count(*) AS n_passed
  FROM unnest(string_to_array(rtrim(current_setting('chk.passed'), ','), ',')) AS name;

ROLLBACK;
