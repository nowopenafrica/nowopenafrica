-- Behaviour checks for the media engine migrations (20261213100000+).
-- Meant to run inside ONE transaction that ALWAYS rolls back:
--   BEGIN; [migration body for a dry run]; <this file>; ROLLBACK;
-- Throwaway rows are named "zz-media-check".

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
DECLARE v uuid := gen_random_uuid(); e text := 'zz-media-check-' || p_label || '-' || substr(md5(random()::text), 1, 6) || '@example.invalid';
BEGIN
  INSERT INTO auth.users (id, aud, role, email, created_at, updated_at) VALUES (v, 'authenticated', 'authenticated', e, now(), now());
  INSERT INTO public.users (id, email, role) VALUES (v, e, 'business') ON CONFLICT (id) DO NOTHING;
  IF p_admin THEN PERFORM pg_temp.act('service_role'); UPDATE public.users SET role = 'admin' WHERE id = v; END IF;
  RETURN v;
END;
$f$;

CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid);
GRANT ALL ON ids TO authenticated;
INSERT INTO ids VALUES ('admin', pg_temp.mk_user('admin', true)), ('user', pg_temp.mk_user('user', false));

-- Throwaway post with a Facebook variant planned 5 minutes ago (variant time),
-- while the post itself is planned for tomorrow.
INSERT INTO ids SELECT 'content', gen_random_uuid();
INSERT INTO public.brand_social_content (id, code, pillar, audience, objective, caption, status, approved_by, approved_at, planned_at)
SELECT (SELECT id FROM ids WHERE k='content'), 'zz-media-check-1', 'community', 'owners', 'engagement', 'zz media check', 'approved',
       (SELECT id FROM ids WHERE k='admin'), now(), now() + interval '1 day';
INSERT INTO ids SELECT 'variant', gen_random_uuid();
INSERT INTO public.brand_social_variants (id, content_id, channel, caption, dispatch_status, dispatch_key, planned_at)
SELECT (SELECT id FROM ids WHERE k='variant'), (SELECT id FROM ids WHERE k='content'), 'facebook', 'zz media check', 'pending',
       'zz-media-check-' || gen_random_uuid(), now() - interval '5 minutes';

-- 1. due_candidates uses the variant's own time.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.brand_social_due_candidates(now(), 120, array['facebook'], 500) r
                 WHERE (r->>'id')::uuid = (SELECT id FROM ids WHERE k='variant')) THEN
    RAISE EXCEPTION 'FAIL due_candidates ignored the variant planned_at';
  END IF;
  PERFORM pg_temp.ok('due_candidates uses variant time');
END $$;

-- 2. overdue picks it up once it is older than the grace window.
UPDATE public.brand_social_variants SET planned_at = now() - interval '3 hours' WHERE id = (SELECT id FROM ids WHERE k='variant');
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.brand_social_overdue(now(), 120, array['facebook'], 500) r
                 WHERE (r->>'id')::uuid = (SELECT id FROM ids WHERE k='variant')) THEN
    RAISE EXCEPTION 'FAIL overdue missed a 3-hour-late variant';
  END IF;
  IF EXISTS (SELECT 1 FROM public.brand_social_due_candidates(now(), 120, array['facebook'], 500) r
             WHERE (r->>'id')::uuid = (SELECT id FROM ids WHERE k='variant')) THEN
    RAISE EXCEPTION 'FAIL due_candidates returned a variant past the grace window';
  END IF;
  PERFORM pg_temp.ok('overdue past grace');
END $$;

-- 2b. A variant handed back to the planner (MISSED marker) is not swept again.
UPDATE public.brand_social_variants SET last_error = 'MISSED: waiting for the planner' WHERE id = (SELECT id FROM ids WHERE k='variant');
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.brand_social_overdue(now(), 120, array['facebook'], 500) r
             WHERE (r->>'id')::uuid = (SELECT id FROM ids WHERE k='variant')) THEN
    RAISE EXCEPTION 'FAIL overdue returned a variant already handed to the planner';
  END IF;
  PERFORM pg_temp.ok('replanned not swept again');
END $$;
UPDATE public.brand_social_variants SET last_error = NULL WHERE id = (SELECT id FROM ids WHERE k='variant');

-- 3. 'missed' is an allowed status.
UPDATE public.brand_social_variants SET dispatch_status = 'missed' WHERE id = (SELECT id FROM ids WHERE k='variant');
SELECT pg_temp.ok('missed status allowed');

-- 4. Non-admin: cannot read attempts, cannot stop publishing.
INSERT INTO public.brand_social_attempts (variant_id, channel, route, outcome) SELECT id, 'facebook', 'meta_direct', 'sent' FROM ids WHERE k='variant';
SELECT pg_temp.act('authenticated', (SELECT id FROM ids WHERE k='user'));
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.brand_social_attempts) <> 0 THEN RAISE EXCEPTION 'FAIL non-admin can read attempts'; END IF;
  BEGIN
    PERFORM public.brand_social_emergency_stop(true, 'zz test');
    RAISE EXCEPTION 'FAIL non-admin could stop publishing';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.brand_social_due_candidates(now(), 120, array['facebook'], 5);
    RAISE EXCEPTION 'FAIL authenticated can call due_candidates';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.ok('non-admin refused');
END $$;
RESET ROLE;

-- 5. Admin: can stop (needs a reason), stop is logged, can resume.
SELECT pg_temp.act('authenticated', (SELECT id FROM ids WHERE k='admin'));
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    PERFORM public.brand_social_emergency_stop(true, '  ');
    RAISE EXCEPTION 'FAIL stop without a reason was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF;
  END;
  PERFORM public.brand_social_emergency_stop(true, 'zz media check');
  IF (SELECT direct_publish_enabled FROM public.brand_social_settings WHERE id) THEN RAISE EXCEPTION 'FAIL stop did not switch publishing off'; END IF;
  IF (SELECT stop_reason FROM public.brand_social_settings WHERE id) <> 'zz media check' THEN RAISE EXCEPTION 'FAIL reason not stored'; END IF;
  IF (SELECT count(*) FROM public.brand_social_attempts) < 1 THEN RAISE EXCEPTION 'FAIL admin cannot read attempts'; END IF;
  PERFORM public.brand_social_emergency_stop(false, null);
  IF NOT (SELECT direct_publish_enabled FROM public.brand_social_settings WHERE id) THEN RAISE EXCEPTION 'FAIL resume did not switch publishing on'; END IF;
  IF (SELECT count(*) FROM public.brand_social_stop_log WHERE reason = 'zz media check') <> 1 THEN RAISE EXCEPTION 'FAIL stop not logged'; END IF;
  PERFORM pg_temp.ok('admin stop and resume');
END $$;
RESET ROLE;

-- 6. Admin actions on a variant: non-admin refused; retry/reschedule/cancel work and are logged.
UPDATE public.brand_social_variants SET dispatch_status = 'missed', attempts = 3, last_error = 'MISSED: zz' WHERE id = (SELECT id FROM ids WHERE k='variant');
SELECT pg_temp.act('authenticated', (SELECT id FROM ids WHERE k='user'));
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    PERFORM public.brand_social_variant_action((SELECT id FROM ids WHERE k='variant'), 'retry');
    RAISE EXCEPTION 'FAIL non-admin could retry';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF;
  END;
  PERFORM pg_temp.ok('variant action non-admin refused');
END $$;
RESET ROLE;
SELECT pg_temp.act('authenticated', (SELECT id FROM ids WHERE k='admin'));
SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  PERFORM public.brand_social_variant_action((SELECT id FROM ids WHERE k='variant'), 'retry');
  SELECT dispatch_status, attempts, last_error, planned_at INTO r FROM public.brand_social_variants WHERE id = (SELECT id FROM ids WHERE k='variant');
  IF r.dispatch_status <> 'pending' OR r.attempts <> 0 OR r.last_error IS NOT NULL OR r.planned_at < now() - interval '1 minute' THEN
    RAISE EXCEPTION 'FAIL retry did not reset the version: %', row_to_json(r);
  END IF;
  BEGIN
    PERFORM public.brand_social_variant_action((SELECT id FROM ids WHERE k='variant'), 'reschedule', now() - interval '1 day');
    RAISE EXCEPTION 'FAIL reschedule into the past accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF;
  END;
  PERFORM public.brand_social_variant_action((SELECT id FROM ids WHERE k='variant'), 'reschedule', '2030-01-01T07:30:00Z');
  IF (SELECT planned_at FROM public.brand_social_variants WHERE id = (SELECT id FROM ids WHERE k='variant')) <> '2030-01-01T07:30:00Z'::timestamptz THEN
    RAISE EXCEPTION 'FAIL reschedule time not stored';
  END IF;
  PERFORM public.brand_social_variant_action((SELECT id FROM ids WHERE k='variant'), 'cancel');
  SELECT dispatch_status, next_attempt_at, last_error INTO r FROM public.brand_social_variants WHERE id = (SELECT id FROM ids WHERE k='variant');
  IF r.dispatch_status <> 'failed' OR r.next_attempt_at IS NOT NULL OR r.last_error NOT LIKE 'Cancelled by%' THEN
    RAISE EXCEPTION 'FAIL cancel: %', row_to_json(r);
  END IF;
  IF (SELECT count(*) FROM public.brand_social_attempts WHERE variant_id = (SELECT id FROM ids WHERE k='variant') AND trigger LIKE 'admin:%') <> 3 THEN
    RAISE EXCEPTION 'FAIL admin actions not logged';
  END IF;
  PERFORM pg_temp.ok('variant actions retry/reschedule/cancel');
END $$;
RESET ROLE;

-- 7. Slots (20261213120000): unique per channel+time; non-admin cannot read; seeded switched off.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.brand_social_slots WHERE active AND time_lagos IN ('01:00','03:00')) THEN
    RAISE EXCEPTION 'FAIL seeded slots must start switched off';
  END IF;
  BEGIN
    INSERT INTO public.brand_social_slots (channel, time_lagos, formats) VALUES ('facebook', '01:00', '{post}');
    RAISE EXCEPTION 'FAIL duplicate slot accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.brand_social_slots (channel, time_lagos, formats) VALUES ('facebook', '25:00', '{post}');
    RAISE EXCEPTION 'FAIL bad time accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  PERFORM pg_temp.ok('slots unique and time checked');
END $$;
SELECT pg_temp.act('authenticated', (SELECT id FROM ids WHERE k='user'));
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF (SELECT count(*) FROM public.brand_social_slots) <> 0 THEN RAISE EXCEPTION 'FAIL non-admin can read slots'; END IF;
  BEGIN
    PERFORM public.brand_social_recycle('facebook', 1, 30);
    RAISE EXCEPTION 'FAIL authenticated can recycle';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.ok('slots and recycle refused to non-admin');
END $$;
RESET ROLE;

-- 8. Recycle: a sent evergreen post from 40 days ago is copied once, approved, pending, no time.
SELECT pg_temp.act('service_role');
INSERT INTO ids SELECT 'old', gen_random_uuid();
INSERT INTO public.brand_social_content (id, code, pillar, audience, objective, caption, status, approved_by, approved_at, planned_at, evergreen)
SELECT (SELECT id FROM ids WHERE k='old'), 'zz-media-check-old', 'education', 'owners', 'engagement', 'zz media check evergreen', 'approved',
       (SELECT id FROM ids WHERE k='admin'), now() - interval '41 days', now() - interval '40 days', true;
SELECT set_config('brand_social.trusted', 'on', true);
INSERT INTO public.brand_social_variants (content_id, channel, caption, format, dispatch_status, published_at)
SELECT (SELECT id FROM ids WHERE k='old'), 'facebook', 'zz media check evergreen', 'post', 'sent', now() - interval '40 days';
SELECT set_config('brand_social.trusted', 'off', true);
DO $$ DECLARE n int; c record; BEGIN
  -- Only our row is old enough among rows named zz; count copies of it alone.
  PERFORM public.brand_social_recycle('facebook', 500, 30);
  SELECT * INTO c FROM public.brand_social_content WHERE recycled_from = (SELECT id FROM ids WHERE k='old');
  IF c.id IS NULL THEN RAISE EXCEPTION 'FAIL evergreen post not recycled'; END IF;
  IF c.status <> 'approved' OR c.code <> 'zz-media-check-old-R1' OR c.approved_by IS DISTINCT FROM (SELECT id FROM ids WHERE k='admin') OR c.planned_at IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL recycled copy wrong: %', row_to_json(c);
  END IF;
  IF (SELECT count(*) FROM public.brand_social_variants v WHERE v.content_id = c.id AND v.channel = 'facebook' AND v.dispatch_status = 'pending' AND v.planned_at IS NULL) <> 1 THEN
    RAISE EXCEPTION 'FAIL recycled variant not pending on facebook only';
  END IF;
  PERFORM public.brand_social_recycle('facebook', 500, 30);
  SELECT count(*) INTO n FROM public.brand_social_content WHERE recycled_from = (SELECT id FROM ids WHERE k='old');
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL recycled twice while a copy waits (% copies)', n; END IF;
  PERFORM pg_temp.ok('recycle copies once');
END $$;

SELECT current_setting('chk.passed') AS passed;
