-- Behaviour checks for supabase/migrations/20261212190000_promote_discovery.sql.
-- ONE transaction that ALWAYS rolls back. Throwaway rows are named
-- "zz-discovery-check". Run through scripts/check-promote-discovery.mjs.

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
DECLARE v uuid := gen_random_uuid(); e text := 'zz-discovery-check-' || p_label || '-' || substr(md5(random()::text), 1, 6) || '@example.invalid';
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

-- 1. Only the service role records; new, seen again, gone, and back.
DO $$
DECLARE r jsonb; v_raised boolean := false;
BEGIN
  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  BEGIN PERFORM public.promote_record_discovered('openstreetmap', 'zz-area', 'NG', '[]'); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'record: an admin browser call recorded sites';

  PERFORM pg_temp.act('service_role');
  r := public.promote_record_discovered('openstreetmap', 'zz-area', 'NG',
    '[{"external_id":"osm:node/9000000001","lat":6.6,"lon":3.35,"kind":"billboard","tags":{"advertising":"billboard"}},
      {"external_id":"osm:way/9000000002","lat":6.5,"lon":3.4,"kind":"billboard","name":"zz-discovery-check"}]');
  ASSERT (r ->> 'new')::int = 2 AND (r ->> 'gone')::int = 0, 'record: first fetch ' || r::text;

  r := public.promote_record_discovered('openstreetmap', 'zz-area', 'NG',
    '[{"external_id":"osm:node/9000000001","lat":6.61,"lon":3.35,"kind":"billboard"}]');
  ASSERT (r ->> 'new')::int = 0 AND (r ->> 'gone')::int = 1, 'record: second fetch ' || r::text;
  ASSERT (SELECT latitude FROM public.promote_discovered_sites WHERE external_id = 'osm:node/9000000001') = 6.61, 'record: not updated';

  r := public.promote_record_discovered('openstreetmap', 'zz-area', 'NG', '[]');
  ASSERT (r ->> 'gone')::int = 0, 'record: an empty fetch marked sites gone';
  ASSERT (SELECT gone_at IS NULL FROM public.promote_discovered_sites WHERE external_id = 'osm:node/9000000001'), 'record: empty fetch removed a site';

  r := public.promote_record_discovered('openstreetmap', 'zz-area', 'NG',
    '[{"external_id":"osm:node/9000000001","lat":6.61,"lon":3.35},{"external_id":"osm:way/9000000002","lat":6.5,"lon":3.4}]');
  ASSERT (SELECT gone_at IS NULL FROM public.promote_discovered_sites WHERE external_id = 'osm:way/9000000002'), 'record: a returning site stayed gone';
  PERFORM pg_temp.ok('record');
END $$;

-- 2. Hidden: no placement exists and nobody but admins reads the table.
DO $$
BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM public.advertisements WHERE latitude = 6.61 AND longitude = 3.35), 'hidden: a placement was created';
  ASSERT NOT has_table_privilege('anon', 'public.promote_discovered_sites', 'SELECT'), 'hidden: anon can read';
  ASSERT NOT has_table_privilege('authenticated', 'public.promote_discovered_sites', 'INSERT'), 'hidden: users can insert';
  PERFORM pg_temp.ok('hidden');
END $$;

-- RLS applies only to a non-owner role: read as "authenticated" here.
SELECT pg_temp.act('authenticated', pg_temp.id('user'));
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE IF NOT EXISTS seen_as_user AS SELECT count(*) AS n FROM public.promote_discovered_sites;
RESET ROLE;
DO $$
BEGIN
  ASSERT (SELECT n FROM seen_as_user) = 0, 'hidden: a non-admin reads discovered sites';
  PERFORM pg_temp.ok('hidden_rls');
END $$;

-- 3. Admin lists one (ownerless, discovered, credited, cannot be quoted) and dismisses another.
DO $$
DECLARE v_ad uuid; v_raised boolean := false; s1 uuid; s2 uuid;
BEGIN
  SELECT id INTO s1 FROM public.promote_discovered_sites WHERE external_id = 'osm:node/9000000001';
  SELECT id INTO s2 FROM public.promote_discovered_sites WHERE external_id = 'osm:way/9000000002';
  PERFORM pg_temp.act('authenticated', pg_temp.id('user'));
  BEGIN PERFORM public.promote_list_discovered(s1, 'x', 'Lagos', 'NGN'); EXCEPTION WHEN insufficient_privilege THEN v_raised := true; END;
  ASSERT v_raised, 'list: a non-admin listed a site';

  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  v_ad := public.promote_list_discovered(s1, 'zz-discovery-check gantry, Ikeja', 'Lagos, Nigeria', 'NGN');
  ASSERT (SELECT lifecycle || '|' || provenance || '|' || (owner_id IS NULL) || '|' || geo_precision FROM public.advertisements WHERE id = v_ad)
         = 'discovered|unverified_import|true|exact', 'list: wrong placement';
  ASSERT (SELECT description LIKE '%OpenStreetMap contributors%' FROM public.advertisements WHERE id = v_ad), 'list: no credit';
  ASSERT (SELECT status FROM public.promote_discovered_sites WHERE id = s1) = 'listed', 'list: site not marked';

  PERFORM pg_temp.act('authenticated', pg_temp.id('user'));
  v_raised := false;
  BEGIN PERFORM public.promote_request_quote(v_ad, (now() AT TIME ZONE 'Africa/Lagos')::date + 10, (now() AT TIME ZONE 'Africa/Lagos')::date + 20);
  EXCEPTION WHEN invalid_parameter_value THEN v_raised := true; END;
  ASSERT v_raised, 'list: an ownerless discovered site was quoted';

  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  PERFORM public.promote_dismiss_discovered(s2, 'zz duplicate');
  ASSERT (SELECT status FROM public.promote_discovered_sites WHERE id = s2) = 'dismissed', 'list: not dismissed';
  PERFORM pg_temp.ok('list_and_dismiss');
END $$;

-- 4. Prospects: an advertising business becomes a prospect once; admin-owned and media owners are skipped.
DO $$
DECLARE r jsonb; b_user uuid; b_admin uuid;
BEGIN
  PERFORM pg_temp.act('service_role');
  INSERT INTO public.businesses (name, category, location, user_id)
  VALUES ('zz-discovery-check Outdoor Advertising Ltd', 'Advertising', 'Lagos', pg_temp.id('user')) RETURNING id INTO b_user;
  INSERT INTO public.businesses (name, category, location, user_id)
  VALUES ('zz-discovery-check Billboards (admin)', 'Advertising', 'Lagos', pg_temp.id('admin')) RETURNING id INTO b_admin;

  PERFORM pg_temp.act('authenticated', pg_temp.id('admin'));
  r := public.promote_discover_prospects();
  ASSERT EXISTS (SELECT 1 FROM public.promote_sources WHERE business_id = b_user AND status = 'awaiting_access' AND kind = 'unknown'
                   AND (config ->> 'prospect')::boolean), 'prospects: business not added';
  ASSERT NOT EXISTS (SELECT 1 FROM public.promote_sources WHERE business_id = b_admin), 'prospects: an admin-owned business was added';
  ASSERT (public.promote_discover_prospects() ->> 'added')::int = 0, 'prospects: added twice';
  PERFORM pg_temp.act('authenticated', pg_temp.id('user'));
  BEGIN
    PERFORM public.promote_discover_prospects();
    ASSERT false, 'prospects: a non-admin ran the sweep';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.ok('prospects');
END $$;

-- 5. Scheduled and locked down.
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM cron.job WHERE jobname IN ('nowopen-promote-discover', 'nowopen-promote-prospects')) = 2, 'schedule: jobs missing';
  ASSERT NOT has_function_privilege('authenticated', 'public.promote_record_discovered(text, text, text, jsonb)', 'EXECUTE'), 'schedule: users can record';
  ASSERT NOT has_function_privilege('anon', 'public.promote_discover_prospects()', 'EXECUTE'), 'schedule: anon can sweep';
  ASSERT EXISTS (SELECT 1 FROM public.private_config WHERE key = 'promote_discover_endpoint' AND value LIKE '%/promote-discover'), 'schedule: endpoint not configured';
  PERFORM pg_temp.ok('schedule');
END $$;

SELECT string_agg(name, ', ') AS checks_passed, count(*) AS n_passed
  FROM unnest(string_to_array(rtrim(current_setting('chk.passed'), ','), ',')) AS name;

ROLLBACK;
