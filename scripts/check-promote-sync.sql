-- Behaviour checks for supabase/migrations/20261212140000_promote_sync_engine.sql.
--
-- ONE transaction that ALWAYS rolls back: throwaway rows are named
-- "zz-sync-check ..." and nothing is persisted. No COMMIT in this file.
-- Run through scripts/check-promote-sync.mjs, after the migration is applied
-- (or with --dry-run, which runs the migration body first inside this same
-- rolled-back transaction). Each check ASSERTs; a pass prints "ok: <name>".
--
-- The sync functions accept admins and the service role only. These checks
-- act as the service role (as the promote-sync edge function does) by
-- setting the JWT role claim for this transaction.

BEGIN;

-- (--dry-run inserts the migration body here)

SELECT set_config('chk.passed', '', false);

CREATE FUNCTION pg_temp.as_role(p_role text) RETURNS void LANGUAGE sql AS $f$
  SELECT set_config('request.jwt.claim.role', p_role, false),
         set_config('request.jwt.claims', json_build_object('role', p_role)::text, false);
$f$;

CREATE FUNCTION pg_temp.ok(p_name text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('chk.passed', current_setting('chk.passed', true) || p_name || ',', false);
  RAISE NOTICE 'ok: %', p_name;
END;
$f$;

CREATE FUNCTION pg_temp.rec(p_ext text, p_title text, p_rate numeric DEFAULT 400000, p_extra jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql AS $f$
  SELECT jsonb_build_object(
    'external_id', p_ext, 'title', 'zz-sync-check ' || p_title, 'subcategory_code', 'static_billboard',
    'country_code', 'NG', 'city', 'Lagos', 'district', 'Ikeja', 'currency', 'NGN',
    'rate_amount', p_rate, 'rate_period', 'month',
    'availability', jsonb_build_object('status', 'available')) || p_extra;
$f$;

SELECT pg_temp.as_role('service_role');

-- Throwaway owner and sources, shared by the checks below.
CREATE TEMP TABLE chk_ids (k text PRIMARY KEY, id uuid);
WITH o AS (
  INSERT INTO public.media_owners (name, verification, verification_note)
  VALUES ('zz-sync-check owner', 'verified', 'zz-sync-check documents') RETURNING id)
INSERT INTO chk_ids SELECT 'owner', id FROM o;
WITH s AS (
  INSERT INTO public.promote_sources (name, kind, status, owner_id, freshness_days)
  VALUES ('zz-sync-check upload', 'partner_upload', 'active', (SELECT id FROM chk_ids WHERE k = 'owner'), 30)
  RETURNING id)
INSERT INTO chk_ids SELECT 'src', id FROM s;

CREATE FUNCTION pg_temp.id(p_k text) RETURNS uuid LANGUAGE sql AS $f$ SELECT id FROM chk_ids WHERE k = p_k $f$;

-- 1. Nobody but an admin or the service role can run a sync.
DO $$
DECLARE v_raised boolean := false;
BEGIN
  PERFORM pg_temp.as_role('anon');
  BEGIN
    PERFORM public.promote_begin_run(pg_temp.id('src'), 'manual', 'zz-sync-check anon');
  EXCEPTION WHEN insufficient_privilege THEN v_raised := true;
  END;
  ASSERT v_raised, 'caller_gate: anon began a run';
  v_raised := false;
  PERFORM pg_temp.as_role('authenticated');
  BEGIN
    PERFORM public.promote_begin_run(pg_temp.id('src'), 'manual', 'zz-sync-check user');
  EXCEPTION WHEN insufficient_privilege THEN v_raised := true;
  END;
  ASSERT v_raised, 'caller_gate: a signed-in non-admin began a run';
  PERFORM pg_temp.as_role('service_role');
  PERFORM pg_temp.ok('caller_gate');
END $$;

-- 2. Prospects and directory references can never be synced.
DO $$
DECLARE v_raised boolean; v_name text;
BEGIN
  FOREACH v_name IN ARRAY ARRAY['VacantBoards', 'LASAA practitioner and structure directory'] LOOP
    v_raised := false;
    BEGIN
      PERFORM public.promote_begin_run((SELECT id FROM public.promote_sources WHERE name = v_name), 'manual', 'zz-sync-check ' || v_name);
    EXCEPTION WHEN insufficient_privilege THEN v_raised := true;
    END;
    ASSERT v_raised, 'prospects_refused: a run began for ' || v_name;
  END LOOP;
  PERFORM pg_temp.ok('prospects_refused');
END $$;

-- 3. The scheduler calls nothing while no feed source is due (the state the
--    migration leaves), and both cron jobs exist.
DO $$
BEGIN
  ASSERT public.tick_promote_sync() IS NULL, 'tick_noop: the tick made a call with nothing due';
  ASSERT (SELECT count(*) FROM cron.job WHERE jobname IN ('nowopen-promote-sync', 'nowopen-promote-stale-sweep')) = 2,
    'tick_noop: cron jobs missing';
  ASSERT EXISTS (SELECT 1 FROM public.private_config WHERE key = 'promote_sync_endpoint' AND value LIKE 'https://%/functions/v1/promote-sync'),
    'tick_noop: promote_sync_endpoint not configured';
  PERFORM pg_temp.ok('tick_noop');
END $$;

-- 4. Same idempotency key, same run.
DO $$
DECLARE a uuid; b uuid;
BEGIN
  a := public.promote_begin_run(pg_temp.id('src'), 'upload', 'zz-sync-check idem', 'file.csv');
  b := public.promote_begin_run(pg_temp.id('src'), 'upload', 'zz-sync-check idem', 'file.csv');
  ASSERT a = b, 'idempotent_begin: a repeated key made a second run';
  PERFORM public.promote_discard_run(a);
  ASSERT (SELECT status FROM public.promote_sync_runs WHERE id = a) = 'discarded', 'idempotent_begin: discard failed';
  PERFORM pg_temp.ok('idempotent_begin');
END $$;

-- 5. Staging plans every row and touches no placement.
DO $$
DECLARE v_run uuid; v_before bigint := (SELECT count(*) FROM public.advertisements); s jsonb;
BEGIN
  v_run := public.promote_begin_run(pg_temp.id('src'), 'upload', 'zz-sync-check run1', 'rates.csv');
  INSERT INTO chk_ids VALUES ('run1', v_run);
  s := public.promote_stage_records(v_run, jsonb_build_array(
    pg_temp.rec('A1', 'Allen Avenue gantry'),
    pg_temp.rec('A2', 'Ikeja roundabout', 300000, '{"subcategory_code": "not_a_type"}'),
    pg_temp.rec('A1', 'Allen Avenue gantry again'),
    pg_temp.rec('A3', 'Stock photo site', 300000, '{"image_urls": ["https://images.unsplash.com/photo-1"]}'),
    pg_temp.rec('A4', 'Obalende panel', 250000, '{"latitude": 6.45, "longitude": 3.39}')
  ), true);
  ASSERT (SELECT count(*) FROM public.advertisements) = v_before, 'stage_plans: staging changed advertisements';
  ASSERT s ->> 'status' = 'staged', 'stage_plans: run not staged';
  ASSERT (SELECT array_agg(plan ORDER BY row_number) FROM public.promote_staged_records WHERE run_id = v_run)
         = ARRAY['create', 'reject', 'reject', 'reject', 'reject'], 'stage_plans: wrong plans '
           || (SELECT array_agg(plan ORDER BY row_number) FROM public.promote_staged_records WHERE run_id = v_run)::text;
  ASSERT (SELECT reasons[1] FROM public.promote_staged_records WHERE run_id = v_run AND row_number = 2) LIKE 'unknown subcategory_code%',
    'stage_plans: no reason for the unknown type';
  ASSERT (SELECT array_to_string(reasons, ' ') FROM public.promote_staged_records WHERE run_id = v_run AND row_number = 3) LIKE '%appears twice%',
    'stage_plans: duplicate external id not caught';
  ASSERT (SELECT array_to_string(reasons, ' ') FROM public.promote_staged_records WHERE run_id = v_run AND row_number = 4) LIKE '%stock photo%',
    'stage_plans: stock photo not caught';
  ASSERT (SELECT array_to_string(reasons, ' ') FROM public.promote_staged_records WHERE run_id = v_run AND row_number = 5) LIKE '%geo_precision%',
    'stage_plans: coordinates without precision accepted';
  PERFORM pg_temp.ok('stage_plans');
END $$;

-- 6. Applying creates a placement for review, never a listing, with every
--    trust record attached; applying again does nothing.
DO $$
DECLARE v_run uuid := pg_temp.id('run1'); v_ad uuid; v_count bigint;
BEGIN
  PERFORM public.promote_apply_run(v_run);
  SELECT advert_id INTO v_ad FROM public.promote_source_records WHERE source_id = pg_temp.id('src') AND external_id = 'A1';
  INSERT INTO chk_ids VALUES ('adA1', v_ad);
  ASSERT v_ad IS NOT NULL, 'apply_creates_for_review: no placement created';
  ASSERT (SELECT lifecycle FROM public.advertisements WHERE id = v_ad) = 'pending_review', 'apply_creates_for_review: not pending_review';
  ASSERT (SELECT owner_id FROM public.advertisements WHERE id = v_ad) = pg_temp.id('owner'), 'apply_creates_for_review: owner not linked';
  ASSERT (SELECT provenance::text FROM public.advertisements WHERE id = v_ad) = 'partner_rate_card', 'apply_creates_for_review: provenance';
  ASSERT (SELECT category FROM public.advertisements WHERE id = v_ad) = 'Billboard', 'apply_creates_for_review: legacy category';
  ASSERT (SELECT basis || '|' || source_label FROM public.placement_field_source WHERE advert_id = v_ad AND field = 'pricing')
         = 'partner_supplied|feed: zz-sync-check upload', 'apply_creates_for_review: pricing source';
  ASSERT (SELECT source || '|' || sync_run_id FROM public.promote_price_history WHERE advert_id = v_ad) = 'sync|' || v_run,
    'apply_creates_for_review: price history not attributed to the run';
  ASSERT (SELECT method || '|' || confirmed_by_owner FROM public.placement_availability WHERE advert_id = v_ad)
         = 'feed|' || pg_temp.id('owner'), 'apply_creates_for_review: availability not from the feed owner';
  ASSERT (SELECT count(*) FROM public.promote_sync_events WHERE run_id = v_run AND kind = 'rejected_row') = 4,
    'apply_creates_for_review: rejected rows not logged';
  ASSERT (SELECT status FROM public.promote_sync_runs WHERE id = v_run) = 'succeeded', 'apply_creates_for_review: run not succeeded';
  ASSERT (SELECT last_success_at IS NOT NULL FROM public.promote_sources WHERE id = pg_temp.id('src')), 'apply_creates_for_review: source not stamped';
  ASSERT NOT EXISTS (SELECT 1 FROM public.placement_trust WHERE advert_id = v_ad), 'apply_creates_for_review: pending row is public';

  v_count := (SELECT count(*) FROM public.advertisements);
  PERFORM public.promote_apply_run(v_run);
  ASSERT (SELECT count(*) FROM public.advertisements) = v_count, 'apply_creates_for_review: second apply created rows';
  PERFORM pg_temp.ok('apply_creates_for_review');
END $$;

-- 7. Re-sending the same record is unchanged; a 10% price move updates and
--    is remembered; a 3x move is held and not applied.
DO $$
DECLARE v_run uuid; v_ad uuid := pg_temp.id('adA1');
BEGIN
  v_run := public.promote_begin_run(pg_temp.id('src'), 'upload', 'zz-sync-check run2');
  PERFORM public.promote_stage_records(v_run, jsonb_build_array(pg_temp.rec('A1', 'Allen Avenue gantry')), false);
  ASSERT (SELECT plan FROM public.promote_staged_records WHERE run_id = v_run) = 'unchanged', 'price_rules: resend not unchanged';
  PERFORM public.promote_apply_run(v_run);

  v_run := public.promote_begin_run(pg_temp.id('src'), 'upload', 'zz-sync-check run3');
  PERFORM public.promote_stage_records(v_run, jsonb_build_array(pg_temp.rec('A1', 'Allen Avenue gantry', 440000)), false);
  ASSERT (SELECT plan FROM public.promote_staged_records WHERE run_id = v_run) = 'update', 'price_rules: 10% move not an update';
  PERFORM public.promote_apply_run(v_run);
  ASSERT (SELECT rate_amount FROM public.advertisements WHERE id = v_ad) = 440000, 'price_rules: update not applied';
  ASSERT EXISTS (SELECT 1 FROM public.promote_sync_events WHERE run_id = v_run AND kind = 'price_changed'), 'price_rules: no price_changed event';
  ASSERT (SELECT count(*) FROM public.promote_price_history WHERE advert_id = v_ad) = 2, 'price_rules: history not kept';

  v_run := public.promote_begin_run(pg_temp.id('src'), 'upload', 'zz-sync-check run4');
  PERFORM public.promote_stage_records(v_run, jsonb_build_array(pg_temp.rec('A1', 'Allen Avenue gantry', 1320000)), false);
  ASSERT (SELECT plan FROM public.promote_staged_records WHERE run_id = v_run) = 'hold', 'price_rules: 3x move not held';
  PERFORM public.promote_apply_run(v_run);
  ASSERT (SELECT rate_amount FROM public.advertisements WHERE id = v_ad) = 440000, 'price_rules: held price was applied';
  ASSERT EXISTS (SELECT 1 FROM public.promote_sync_events WHERE run_id = v_run AND kind = 'suspicious_change'), 'price_rules: no suspicious_change event';
  PERFORM pg_temp.ok('price_rules');
END $$;

-- 8. A second source sending the same site is held as a duplicate.
DO $$
DECLARE v_src uuid; v_run uuid; v_before bigint := (SELECT count(*) FROM public.advertisements);
BEGIN
  INSERT INTO public.promote_sources (name, kind, status, owner_id)
  VALUES ('zz-sync-check second', 'partner_upload', 'active', pg_temp.id('owner')) RETURNING id INTO v_src;
  v_run := public.promote_begin_run(v_src, 'upload', 'zz-sync-check dup');
  PERFORM public.promote_stage_records(v_run, jsonb_build_array(pg_temp.rec('X9', 'ALLEN avenue Gantry!')), false);
  ASSERT (SELECT plan || '|' || advert_id FROM public.promote_staged_records WHERE run_id = v_run) = 'hold|' || pg_temp.id('adA1'),
    'duplicate_held: same title in the same city not held';
  PERFORM public.promote_apply_run(v_run);
  ASSERT (SELECT count(*) FROM public.advertisements) = v_before, 'duplicate_held: a duplicate placement was created';
  ASSERT EXISTS (SELECT 1 FROM public.promote_sync_events WHERE run_id = v_run AND kind = 'duplicate_suspected'), 'duplicate_held: no event';
  PERFORM pg_temp.ok('duplicate_held');
END $$;

-- 9. A full snapshot without A1 marks it removed and unavailable; nothing is
--    archived or deleted.
DO $$
DECLARE v_run uuid; v_ad uuid := pg_temp.id('adA1');
BEGIN
  v_run := public.promote_begin_run(pg_temp.id('src'), 'upload', 'zz-sync-check snapshot');
  PERFORM public.promote_stage_records(v_run, jsonb_build_array(pg_temp.rec('B1', 'Lekki tollgate unipole')), true);
  PERFORM public.promote_apply_run(v_run);
  ASSERT (SELECT removed_at IS NOT NULL FROM public.promote_source_records WHERE source_id = pg_temp.id('src') AND external_id = 'A1'),
    'snapshot_removal: A1 not marked removed';
  -- One transaction: every row shares now(), so look for the removal row itself.
  ASSERT EXISTS (SELECT 1 FROM public.placement_availability WHERE advert_id = v_ad AND status = 'unavailable'
                  AND method = 'feed' AND note = 'No longer in zz-sync-check upload feed'),
    'snapshot_removal: A1 not recorded unavailable';
  ASSERT (SELECT lifecycle FROM public.advertisements WHERE id = v_ad) = 'pending_review', 'snapshot_removal: A1 lifecycle changed';
  ASSERT (SELECT (counts ->> 'removed')::int FROM public.promote_sync_runs WHERE id = v_run) = 1, 'snapshot_removal: count';
  PERFORM pg_temp.ok('snapshot_removal');
END $$;

-- 10. Nothing is applied from a paused source or one with no owner.
DO $$
DECLARE v_src uuid; v_run uuid; v_raised boolean := false;
BEGIN
  INSERT INTO public.promote_sources (name, kind, status) VALUES ('zz-sync-check ownerless', 'partner_upload', 'active') RETURNING id INTO v_src;
  v_run := public.promote_begin_run(v_src, 'upload', 'zz-sync-check ownerless');
  PERFORM public.promote_stage_records(v_run, jsonb_build_array(pg_temp.rec('C1', 'Ownerless site')), false);
  BEGIN PERFORM public.promote_apply_run(v_run); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'gates_on_apply: applied from a source with no owner';

  v_raised := false;
  UPDATE public.promote_sources SET status = 'paused', owner_id = pg_temp.id('owner') WHERE id = v_src;
  BEGIN PERFORM public.promote_apply_run(v_run); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'gates_on_apply: applied from a paused source';
  PERFORM pg_temp.ok('gates_on_apply');
END $$;

-- 11. Failures back off, retries keep the ledger, the 5th failure is dead
--     and three in a row mark the source failing.
DO $$
DECLARE v_src uuid; v_run uuid; i int;
BEGIN
  INSERT INTO public.promote_sources (name, kind, status, owner_id, schedule_minutes, config)
  VALUES ('zz-sync-check feed', 'json_feed', 'active', pg_temp.id('owner'), 60, '{"url": "https://feed.example.org/inventory.json"}')
  RETURNING id INTO v_src;
  ASSERT EXISTS (SELECT 1 FROM public.promote_due_sources() d WHERE d.source_id = v_src AND d.retry_run_id IS NULL),
    'backoff_dead_letter: scheduled feed not due';
  v_run := public.promote_begin_run(v_src, 'schedule', 'zz-sync-check feed 1');
  ASSERT NOT EXISTS (SELECT 1 FROM public.promote_due_sources() d WHERE d.source_id = v_src AND d.retry_run_id IS NULL),
    'backoff_dead_letter: a started feed is still due (would stack runs)';
  PERFORM public.promote_fail_run(v_run, 'HTTP 503');
  ASSERT (SELECT status FROM public.promote_sync_runs WHERE id = v_run) = 'failed', 'backoff_dead_letter: not failed';
  ASSERT (SELECT next_retry_at BETWEEN now() + interval '4 minutes' AND now() + interval '6 minutes'
            FROM public.promote_sync_runs WHERE id = v_run), 'backoff_dead_letter: first retry not ~5 min';
  FOR i IN 2..5 LOOP
    v_run := public.promote_retry_run(v_run);
    ASSERT (SELECT attempt FROM public.promote_sync_runs WHERE id = v_run) = i, 'backoff_dead_letter: attempt not ' || i;
    PERFORM public.promote_fail_run(v_run, 'HTTP 503');
  END LOOP;
  ASSERT (SELECT status FROM public.promote_sync_runs WHERE id = v_run) = 'dead', 'backoff_dead_letter: 5th failure not dead';
  ASSERT (SELECT count(*) FROM public.promote_sync_runs WHERE source_id = v_src) = 5, 'backoff_dead_letter: attempts not all kept';
  ASSERT (SELECT status || '|' || consecutive_failures FROM public.promote_sources WHERE id = v_src) = 'failing|5',
    'backoff_dead_letter: source not failing';
  PERFORM pg_temp.ok('backoff_dead_letter');
END $$;

-- 12. A source can only name a PROMOTE_FEED_* secret and an https feed.
DO $$
DECLARE v_raised boolean := false;
BEGIN
  BEGIN
    UPDATE public.promote_sources SET secret_name = 'SUPABASE_SERVICE_ROLE_KEY' WHERE id = pg_temp.id('src');
  EXCEPTION WHEN check_violation THEN v_raised := true;
  END;
  ASSERT v_raised, 'secret_and_url_rules: service key name accepted';
  v_raised := false;
  BEGIN
    UPDATE public.promote_sources SET config = '{"url": "http://feed.example.org/x"}' WHERE id = pg_temp.id('src');
  EXCEPTION WHEN check_violation THEN v_raised := true;
  END;
  ASSERT v_raised, 'secret_and_url_rules: plain http feed accepted';
  UPDATE public.promote_sources SET secret_name = 'PROMOTE_FEED_ACME' WHERE id = pg_temp.id('src');
  PERFORM pg_temp.ok('secret_and_url_rules');
END $$;

-- 13. The daily sweep marks an active source with no recent success failing.
DO $$
DECLARE s jsonb;
BEGIN
  UPDATE public.promote_sources SET last_success_at = now() - interval '40 days', freshness_days = 30, status = 'active'
   WHERE id = pg_temp.id('src');
  s := public.promote_stale_sweep();
  ASSERT s -> 'marked_failing' ? 'zz-sync-check upload', 'stale_sweep: stale source not reported';
  ASSERT (SELECT status FROM public.promote_sources WHERE id = pg_temp.id('src')) = 'failing', 'stale_sweep: not failing';
  PERFORM pg_temp.ok('stale_sweep');
END $$;

-- 14. Staged records are admin-only reading.
DO $$
BEGIN
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.promote_staged_records'::regclass), 'staged_rls: RLS off';
  ASSERT NOT has_table_privilege('anon', 'public.promote_staged_records', 'SELECT'), 'staged_rls: anon can read';
  ASSERT NOT has_function_privilege('anon', 'public.promote_apply_run(uuid)', 'EXECUTE'), 'staged_rls: anon can apply';
  ASSERT NOT has_function_privilege('authenticated', 'public.tick_promote_sync()', 'EXECUTE'), 'staged_rls: users can tick';
  PERFORM pg_temp.ok('staged_rls');
END $$;

SELECT string_agg(name, ', ') AS checks_passed, count(*) AS n_passed
  FROM unnest(string_to_array(rtrim(current_setting('chk.passed'), ','), ',')) AS name;

ROLLBACK;
