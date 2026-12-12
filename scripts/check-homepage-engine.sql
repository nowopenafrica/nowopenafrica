-- Behaviour checks for the homepage engine migrations (20261212200000, 210000, 220000, 230000).
-- ONE transaction that ALWAYS rolls back. Throwaway rows are named
-- "zz-homepage-check". Run through scripts/check-homepage-engine.mjs.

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
         set_config('request.jwt.claims', json_build_object('role', p_role, 'sub', p_uid)::text, false);
$f$;

CREATE FUNCTION pg_temp.mk_user(p_label text, p_admin boolean) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE v uuid := gen_random_uuid(); e text := 'zz-homepage-check-' || p_label || '-' || substr(md5(random()::text), 1, 6) || '@example.invalid';
BEGIN
  INSERT INTO auth.users (id, aud, role, email, created_at, updated_at) VALUES (v, 'authenticated', 'authenticated', e, now(), now());
  INSERT INTO public.users (id, email, role) VALUES (v, e, 'business') ON CONFLICT (id) DO NOTHING;
  IF p_admin THEN PERFORM pg_temp.act('service_role'); UPDATE public.users SET role = 'admin' WHERE id = v; END IF;
  RETURN v;
END;
$f$;

CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid);
CREATE FUNCTION pg_temp.id(p text) RETURNS uuid LANGUAGE sql AS $f$ SELECT id FROM ids WHERE k = p $f$;
INSERT INTO ids VALUES ('admin', pg_temp.mk_user('admin', true)), ('user', pg_temp.mk_user('user', false));

-- 1. Stock detection matches src/lib/stockImage.ts (exact host suffix, not substring).
DO $$
BEGIN
  ASSERT public.homepage_is_stock_url('https://images.pexels.com/photos/1/a.jpg'), 'stock: pexels subdomain';
  ASSERT public.homepage_is_stock_url('https://pexels.com/x.jpg'), 'stock: pexels';
  ASSERT public.homepage_is_stock_url('https://images.unsplash.com/x'), 'stock: unsplash';
  ASSERT NOT public.homepage_is_stock_url('https://pexels-interiors.ng/shop.jpg'), 'stock: a business named pexels-...';
  ASSERT NOT public.homepage_is_stock_url('/hero-background.mp4'), 'stock: our own relative asset';
  ASSERT NOT public.homepage_is_stock_url(NULL), 'stock: null';
  PERFORM pg_temp.ok('stock');
END $$;

-- 2. Only admins write; anyone can read the current playlist.
DO $$
DECLARE v_raised int := 0;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('user'));
  BEGIN PERFORM public.homepage_refresh(true); EXCEPTION WHEN insufficient_privilege THEN v_raised := v_raised + 1; END;
  BEGIN PERFORM public.homepage_save_item('{"headline":"zz-homepage-check"}'); EXCEPTION WHEN insufficient_privilege THEN v_raised := v_raised + 1; END;
  BEGIN PERFORM public.homepage_save_rules('{"playlist_size":3}'); EXCEPTION WHEN insufficient_privilege THEN v_raised := v_raised + 1; END;
  BEGIN PERFORM public.homepage_discover(); EXCEPTION WHEN insufficient_privilege THEN v_raised := v_raised + 1; END;
  ASSERT v_raised = 4, 'guard: a signed-in non-admin got through ' || (4 - v_raised) || ' time(s)';

  PERFORM pg_temp.act('anon');
  v_raised := 0;
  BEGIN PERFORM public.homepage_build_selection('anon', 'x'); EXCEPTION WHEN insufficient_privilege THEN v_raised := 1; END;
  ASSERT v_raised = 1, 'guard: anon built a selection';

  ASSERT has_function_privilege('anon', 'public.homepage_current()', 'EXECUTE'), 'guard: anon cannot read the playlist';
  ASSERT NOT has_function_privilege('anon', 'public.homepage_refresh(boolean)', 'EXECUTE'), 'guard: anon may execute refresh';
  ASSERT NOT has_table_privilege('anon', 'public.homepage_items', 'SELECT'), 'guard: anon reads items';
  ASSERT NOT has_table_privilege('authenticated', 'public.homepage_items', 'INSERT'), 'guard: users insert items';
  ASSERT NOT has_table_privilege('authenticated', 'public.homepage_selections', 'UPDATE'), 'guard: users update selections';
  PERFORM pg_temp.ok('guard');
END $$;

-- 3. Rules: validated, merged over the defaults.
DO $$
DECLARE v_raised boolean := false; r jsonb;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  BEGIN PERFORM public.homepage_save_rules('{"mix":{"business":50}}');
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'rules: a mix that adds to 125 was saved';
  v_raised := false;
  BEGIN PERFORM public.homepage_save_rules('{"playlist_size":99}');
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'rules: playlist of 99 saved';

  r := public.homepage_save_rules('{"playlist_size":20,"max_per_category":20,"min_score":0,
        "mix":{"business":25,"campaign":20,"product":15,"opportunity":15,"creative":10,"announcement":10,"editorial":5}}');
  ASSERT (public.homepage_rules() ->> 'playlist_size')::int = 20, 'rules: not saved';
  ASSERT (public.homepage_rules() -> 'weights' ->> 'media')::int = 20, 'rules: default weights lost in the merge';
  PERFORM pg_temp.ok('rules');
END $$;

-- 4. Admin items start pending; stock media cannot be approved; sponsorship needs a label.
DO $$
DECLARE v_stock uuid; v_ok uuid; v_raised boolean := false; v_msg text;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  v_stock := public.homepage_save_item('{"family":"announcement","template":"image_banner","media_kind":"image",
    "media_url":"https://images.pexels.com/photos/1/a.jpg","headline":"zz-homepage-check stock"}');
  ASSERT (SELECT status FROM public.homepage_items WHERE id = v_stock) = 'pending', 'items: new item not pending';
  ASSERT (SELECT ineligible_reason FROM public.homepage_items WHERE id = v_stock) = 'stock_media', 'items: stock not flagged';
  BEGIN PERFORM public.homepage_set_status(v_stock, 'approve');
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT; END;
  ASSERT v_raised AND v_msg LIKE '%stock_media%', 'items: stock media approved';

  v_raised := false;
  BEGIN PERFORM public.homepage_save_item('{"headline":"zz-homepage-check sp","sponsored":true,"template":"announcement"}');
  EXCEPTION WHEN check_violation THEN v_raised := true; END;
  ASSERT v_raised, 'items: sponsored without a label saved';

  v_raised := false;
  BEGIN PERFORM public.homepage_save_item('{"headline":"zz-homepage-check","origin":"engine"}');
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'items: an admin call forged an engine item';

  v_ok := public.homepage_save_item('{"family":"announcement","template":"announcement","headline":"zz-homepage-check bad cta","cta_url":"javascript:alert(1)"}');
  ASSERT (SELECT ineligible_reason FROM public.homepage_items WHERE id = v_ok) = 'bad_cta', 'items: javascript: CTA accepted';
  PERFORM pg_temp.ok('items');
END $$;

-- 5. Discovery promotes claimed owners only, never stock; edits stick.
DO $$
DECLARE v_claimed uuid := gen_random_uuid(); v_unclaimed uuid := gen_random_uuid(); v_stock uuid := gen_random_uuid(); v_item uuid;
BEGIN
  PERFORM pg_temp.act('service_role');
  INSERT INTO public.businesses (id, name, category, location, image_url, claim_status, status, description)
  VALUES (v_claimed, 'zz-homepage-check claimed', 'zz-cat-a', 'Lagos, Nigeria', 'https://example.org/own.jpg', 'claimed', 'open',
          'A description long enough to count towards profile completeness in the engine scoring, honestly.'),
         (v_unclaimed, 'zz-homepage-check unclaimed', 'zz-cat-a', 'Lagos, Nigeria', 'https://example.org/u.jpg', 'unclaimed', 'open', NULL),
         (v_stock, 'zz-homepage-check stockbiz', 'zz-cat-a', 'Lagos, Nigeria', 'https://images.pexels.com/p/1.jpg', 'claimed', 'open', NULL);
  INSERT INTO ids VALUES ('biz_claimed', v_claimed), ('biz_unclaimed', v_unclaimed), ('biz_stock', v_stock);

  PERFORM public.homepage_discover();
  PERFORM public.homepage_rescore();
  SELECT id INTO v_item FROM public.homepage_items WHERE source_kind = 'business' AND source_id = v_claimed::text;
  ASSERT v_item IS NOT NULL, 'discover: claimed business missing';
  ASSERT (SELECT status = 'approved' AND eligible AND origin = 'engine' AND auto_managed FROM public.homepage_items WHERE id = v_item),
         'discover: claimed item not approved/eligible';
  ASSERT (SELECT score > 0 AND score_reasons ? 'authenticity' FROM public.homepage_items WHERE id = v_item), 'discover: not scored';
  ASSERT NOT EXISTS (SELECT 1 FROM public.homepage_items WHERE source_id IN (v_unclaimed::text, v_stock::text)),
         'discover: unclaimed or stock business promoted';
  INSERT INTO ids VALUES ('item_claimed', v_item);

  -- A video file kept in an image field is shown as a video, not a broken picture.
  INSERT INTO public.business_products (business_id, name, image_url, published)
  VALUES (v_claimed, 'zz-homepage-check clip', 'https://example.org/clip.mp4?v=1', true);
  PERFORM public.homepage_discover();
  ASSERT (SELECT media_kind || '|' || template FROM public.homepage_items
           WHERE source_kind = 'product' AND headline = 'zz-homepage-check clip') = 'video|cinematic_video',
         'discover: a video file was labelled an image';

  -- An admin edit takes the copy out of the engine's hands.
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  PERFORM public.homepage_save_item(jsonb_build_object('id', v_item, 'headline', 'zz-homepage-check edited'));
  PERFORM public.homepage_discover();
  ASSERT (SELECT headline FROM public.homepage_items WHERE id = v_item) = 'zz-homepage-check edited', 'discover: overwrote an admin edit';

  -- The owner unclaims: no longer eligible.
  PERFORM pg_temp.act('service_role');
  UPDATE public.businesses SET claim_status = 'unclaimed' WHERE id = v_claimed;
  PERFORM public.homepage_rescore();
  ASSERT (SELECT NOT eligible AND ineligible_reason = 'unclaimed' FROM public.homepage_items WHERE id = v_item), 'discover: unclaimed still eligible';
  UPDATE public.businesses SET claim_status = 'claimed' WHERE id = v_claimed;
  PERFORM public.homepage_rescore();
  PERFORM pg_temp.ok('discover');
END $$;

-- 6. Selection: per-business cap, pinned first, redistribution, idempotent, audited.
DO $$
DECLARE a1 uuid; a2 uuid; a3 uuid; dup uuid; r jsonb; r2 jsonb; v_ids uuid[]; v_audit int;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  a1 := public.homepage_save_item('{"family":"announcement","template":"announcement","headline":"zz-homepage-check A1","cta_url":"/create","editorial_weight":10}');
  a2 := public.homepage_save_item('{"family":"announcement","template":"announcement","headline":"zz-homepage-check A2","cta_url":"/promote","editorial_weight":90}');
  a3 := public.homepage_save_item('{"family":"creative","template":"image_banner","media_kind":"image","media_url":"https://example.org/c.jpg","headline":"zz-homepage-check C1"}');
  dup := public.homepage_save_item(jsonb_build_object('family','business','template','image_banner','media_kind','image',
           'media_url','https://example.org/dup.jpg','headline','zz-homepage-check same business','business_id', pg_temp.id('biz_claimed'),
           'priority', 0));
  PERFORM public.homepage_set_status(a1, 'approve');
  PERFORM public.homepage_set_status(a2, 'approve');
  PERFORM public.homepage_set_status(a3, 'approve');
  PERFORM public.homepage_set_status(dup, 'approve');
  PERFORM public.homepage_pin(a1, 1);

  SELECT count(*) INTO v_audit FROM public.audit_log WHERE entity_type = 'homepage' AND action = 'homepage_selection_published';
  r := public.homepage_refresh(true);
  SELECT item_ids INTO v_ids FROM public.homepage_selections WHERE is_current;

  ASSERT v_ids[1] = a1, 'select: pinned item not first';
  ASSERT a2 = ANY (v_ids) AND a3 = ANY (v_ids), 'select: approved items missing';
  ASSERT NOT (pg_temp.id('item_claimed') = ANY (v_ids) AND dup = ANY (v_ids)), 'select: one business shown twice';
  ASSERT (SELECT count(*) FROM public.homepage_selections WHERE is_current) = 1, 'select: not exactly one current selection';
  ASSERT (SELECT count(*) FROM public.audit_log WHERE entity_type = 'homepage' AND action = 'homepage_selection_published') = v_audit + 1,
         'select: not audited';
  -- Announcement target with 20 slots is 2; three announcement-family items would
  -- exceed it in pass 2 but the fill pass still uses spare slots honestly.
  ASSERT (r -> 'selection' ->> 'changed')::boolean, 'select: first build reported no change';

  r2 := public.homepage_build_selection('admin', 'again');
  ASSERT NOT (r2 ->> 'changed')::boolean, 'select: identical rebuild created a new selection';
  INSERT INTO ids VALUES ('a1', a1), ('a2', a2);
  PERFORM pg_temp.ok('select');
END $$;

-- 7. The public read re-filters: a paused or ended item disappears without a rebuild.
DO $$
DECLARE c jsonb;
BEGIN
  PERFORM pg_temp.act('anon');
  c := public.homepage_current();
  ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(c -> 'items') x WHERE x ->> 'id' = pg_temp.id('a2')::text), 'current: approved item not served';
  ASSERT (c -> 'items' -> 0 ->> 'id') = pg_temp.id('a1')::text, 'current: order not kept';
  ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(c -> 'items') x WHERE x ? 'score' OR x ? 'review_note'), 'current: internal fields leaked';

  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  PERFORM public.homepage_set_status(pg_temp.id('a2'), 'pause', 'zz-homepage-check');
  PERFORM public.homepage_save_item(jsonb_build_object('id', pg_temp.id('a1'), 'ends_at', (now() - interval '1 minute')::text));

  PERFORM pg_temp.act('anon');
  c := public.homepage_current();
  ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(c -> 'items') x WHERE x ->> 'id' IN (pg_temp.id('a1')::text, pg_temp.id('a2')::text)),
         'current: paused or ended item still served';

  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  ASSERT public.homepage_expire() >= 1, 'expire: ended item not expired';
  ASSERT (SELECT status FROM public.homepage_items WHERE id = pg_temp.id('a1')) = 'expired', 'expire: wrong status';
  PERFORM pg_temp.ok('current');
END $$;

-- 8. RLS: a signed-in non-admin sees no items or selections.
SELECT pg_temp.act('authenticated', pg_temp.id('user'));
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE IF NOT EXISTS seen_as_user AS
  SELECT (SELECT count(*) FROM public.homepage_items) AS items, (SELECT count(*) FROM public.homepage_selections) AS sels;
RESET ROLE;
DO $$
BEGIN
  ASSERT (SELECT items FROM seen_as_user) = 0 AND (SELECT sels FROM seen_as_user) = 0, 'rls: a non-admin reads homepage tables';
  PERFORM pg_temp.ok('rls');
END $$;

-- 9. Schedule (20261212220000): the cron job exists, only the scheduler can tick,
--    a tick does nothing until a rebuild is due, and a due tick rebuilds and logs.
DO $$
DECLARE r jsonb; n_before bigint; refused boolean := false;
BEGIN
  ASSERT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nowopen-homepage-refresh' AND schedule = '*/5 * * * *'
                   AND command ILIKE '%tick_homepage()%' AND active), 'schedule: cron job missing';

  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  BEGIN PERFORM public.tick_homepage(); EXCEPTION WHEN insufficient_privilege THEN refused := true; END;
  ASSERT refused, 'schedule: a signed-in user could run the tick';

  PERFORM pg_temp.act('service_role');
  SELECT count(*) INTO n_before FROM public.homepage_engine_runs;
  UPDATE public.homepage_selections SET checked_at = now() WHERE is_current;
  r := public.tick_homepage();
  ASSERT r ->> 'skipped' = 'not due', 'schedule: ran before it was due: ' || r::text;
  ASSERT (SELECT count(*) FROM public.homepage_engine_runs) = n_before, 'schedule: a skipped tick was logged';

  UPDATE public.homepage_selections SET checked_at = now() - interval '2 hours' WHERE is_current;
  ASSERT public.homepage_refresh_due(), 'schedule: not due after 2 hours';
  r := public.tick_homepage();
  ASSERT r ? 'selection' AND r -> 'selection' IS NOT NULL AND jsonb_typeof(r -> 'selection') = 'object', 'schedule: due tick did not rebuild: ' || r::text;
  ASSERT (SELECT ok FROM public.homepage_engine_runs ORDER BY id DESC LIMIT 1), 'schedule: run not logged as ok';
  ASSERT NOT public.homepage_refresh_due(), 'schedule: still due right after a tick';
  PERFORM pg_temp.ok('schedule');
END $$;

SELECT pg_temp.act('authenticated', pg_temp.id('user'));
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE runs_seen_as_user AS SELECT (SELECT count(*) FROM public.homepage_engine_runs) AS n;
RESET ROLE;
DO $$
BEGIN
  ASSERT (SELECT n FROM runs_seen_as_user) = 0, 'schedule: a non-admin reads the run log';
  PERFORM pg_temp.ok('schedule-rls');
END $$;

-- 10. Stats (20261212230000): counted once per visitor per day, clicks need a
--     view, crawlers / staff / unidentified callers / unapproved slides count
--     nothing, one address is capped, and engagement enters the score.
DO $$
DECLARE s1 uuid; n int; refused boolean := false; v_salt text; v_hash text; r jsonb;
  hdr text := '{"x-forwarded-for":"203.0.113.9, 10.0.0.1","user-agent":"Mozilla/5.0 (Linux; Android 14)"}';
BEGIN
  ASSERT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nowopen-homepage-stat-prune' AND active), 'stats: prune job missing';
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  s1 := public.homepage_save_item(jsonb_build_object('family', 'announcement', 'template', 'announcement',
          'headline', 'zz-homepage-check stats', 'media_kind', 'none'));
  PERFORM public.homepage_set_status(s1, 'approve', 'zz-homepage-check');

  PERFORM pg_temp.act('anon');
  PERFORM set_config('request.headers', hdr, false);
  n := public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'click')), 'visitor-1');
  ASSERT n = 0, 'stats: click counted without a view';
  n := public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'view'), jsonb_build_object('id', s1, 'kind', 'view')), 'visitor-1');
  ASSERT n = 1, 'stats: duplicate view in one call counted twice (' || n || ')';
  n := public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'view')), 'visitor-1');
  ASSERT n = 0, 'stats: same visitor counted twice in a day';
  n := public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'click')), 'visitor-1');
  ASSERT n = 1, 'stats: click after view not counted';
  n := public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'view'), jsonb_build_object('id', 'not-a-uuid', 'kind', 'view'), jsonb_build_object('id', s1, 'kind', 'like')), 'visitor-2');
  ASSERT n = 1, 'stats: second visitor, or junk handling, wrong (' || n || ')';
  ASSERT (SELECT views FROM public.homepage_item_stats WHERE item_id = s1) = 2
     AND (SELECT clicks FROM public.homepage_item_stats WHERE item_id = s1) = 1, 'stats: totals wrong';
  ASSERT NOT EXISTS (SELECT 1 FROM public.homepage_stat_seen WHERE subject LIKE '%203.0.113%' OR addr_hash LIKE '%203.0.113%'), 'stats: raw address stored';

  PERFORM set_config('request.headers', '{"x-forwarded-for":"203.0.113.9","user-agent":"Googlebot/2.1"}', false);
  ASSERT public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'view')), 'visitor-3') = 0, 'stats: crawler counted';
  PERFORM set_config('request.headers', '{"user-agent":"Mozilla/5.0"}', false);
  ASSERT public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'view')), 'visitor-3') = 0, 'stats: caller without an address counted';
  PERFORM set_config('request.headers', hdr, false);
  BEGIN
    PERFORM public.homepage_record_stats((SELECT jsonb_agg(jsonb_build_object('id', s1, 'kind', 'view')) FROM generate_series(1, 21)), 'visitor-3');
  EXCEPTION WHEN invalid_parameter_value THEN refused := true; END;
  ASSERT refused, 'stats: more than 20 events accepted';

  -- One address is capped at 300 counts a day, whatever token it sends.
  PERFORM pg_temp.act('service_role');
  SELECT value INTO v_salt FROM public.private_config WHERE key = 'rate_limit_salt';
  v_hash := encode(extensions.digest('203.0.113.9' || '|' || v_salt || '|' || ((now() AT TIME ZONE 'utc')::date)::text, 'sha256'), 'hex');
  INSERT INTO public.homepage_stat_seen (day, subject, addr_hash, item_id, kind)
  SELECT (now() AT TIME ZONE 'utc')::date, 'zz-filler-' || g, v_hash, gen_random_uuid(), 'view' FROM generate_series(1, 300) g;
  PERFORM pg_temp.act('anon');
  ASSERT public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'view')), 'visitor-4') = 0, 'stats: address cap not applied';

  -- Staff browsing does not count.
  PERFORM set_config('request.headers', '{"x-forwarded-for":"198.51.100.7","user-agent":"Mozilla/5.0"}', false);
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  ASSERT public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'view')), 'visitor-5') = 0, 'stats: staff view counted';

  -- A paused slide stops counting.
  PERFORM public.homepage_set_status(s1, 'pause', 'zz-homepage-check');
  PERFORM pg_temp.act('anon');
  ASSERT public.homepage_record_stats(jsonb_build_array(jsonb_build_object('id', s1, 'kind', 'view')), 'visitor-6') = 0, 'stats: paused slide counted';

  -- Engagement in the score: nothing below 50 views, full marks at 5% click-through.
  PERFORM pg_temp.act('service_role');
  r := public.homepage_compute_score((SELECT i FROM public.homepage_items i WHERE id = s1), NULL);
  ASSERT r -> 'reasons' ->> 'engagement' = 'not enough views yet (2 of 50)', 'stats: low-view engagement wrong: ' || (r -> 'reasons')::text;
  UPDATE public.homepage_item_stats SET views = 200, clicks = 10 WHERE item_id = s1;
  r := public.homepage_compute_score((SELECT i FROM public.homepage_items i WHERE id = s1), NULL);
  ASSERT (r -> 'reasons' ->> 'engagement')::numeric = 1, 'stats: 5% did not earn full engagement: ' || (r -> 'reasons')::text;
  ASSERT (public.homepage_rules() -> 'weights' ->> 'engagement')::numeric = 10, 'stats: engagement weight missing';
  PERFORM set_config('request.headers', '', false);
  INSERT INTO ids VALUES ('s1', s1);
  PERFORM pg_temp.ok('stats');
END $$;

SELECT pg_temp.act('authenticated', pg_temp.id('user'));
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE stats_seen_as_user AS SELECT (SELECT count(*) FROM public.homepage_item_stats) AS n;
RESET ROLE;
SELECT pg_temp.act('anon');
SET LOCAL ROLE anon;
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN PERFORM 1 FROM public.homepage_stat_seen LIMIT 1; EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  PERFORM set_config('chk.seen_denied', denied::text, false);
END $$;
RESET ROLE;
DO $$
BEGIN
  ASSERT (SELECT n FROM stats_seen_as_user) = 0, 'stats: a non-admin reads slide stats';
  ASSERT current_setting('chk.seen_denied') = 'true', 'stats: anon can read the seen table';
  PERFORM pg_temp.ok('stats-rls');
END $$;

SELECT string_agg(name, ', ') AS checks_passed, count(*) AS n_passed
  FROM unnest(string_to_array(rtrim(current_setting('chk.passed'), ','), ',')) AS name;

ROLLBACK;
