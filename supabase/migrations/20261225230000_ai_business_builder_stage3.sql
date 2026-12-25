-- AI Business Builder, stage 3: many businesses at once (founder approved 2026-12-25).
-- Design: docs/superpowers/specs/2026-12-25-ai-business-builder-stage-3-design.md
--
-- A queue on builder_sessions, worked one business at a time by the
-- ai-business-builder function (cron, every two minutes). It only ever makes
-- private drafts: builder_approve() is still the one way onto a page.
--
-- Rollback:
--   SELECT cron.unschedule('nowopen-builder-tick');
--   DROP FUNCTION tick_builder(), builder_overview(), builder_find(jsonb), builder_queue_businesses(uuid[],text),
--     builder_queue_session(uuid), builder_unqueue(uuid), builder_pause_batch(uuid,boolean),
--     builder_next_queued(integer), builder_queue_result(uuid,text,text,timestamptz,boolean), builder_daily_limit();
--   ALTER TABLE builder_sessions DROP COLUMN batch_id, queue_*; DROP TABLE builder_batches;
--   DELETE FROM private_config WHERE key = 'builder_endpoint';

BEGIN;

CREATE TABLE IF NOT EXISTS public.builder_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  paused boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.builder_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.builder_batches FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.builder_batches TO authenticated;
GRANT ALL ON public.builder_batches TO service_role;
DROP POLICY IF EXISTS builder_batches_admin_read ON public.builder_batches;
CREATE POLICY builder_batches_admin_read ON public.builder_batches FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

ALTER TABLE public.builder_sessions
  ADD COLUMN IF NOT EXISTS batch_id uuid REFERENCES public.builder_batches(id) ON DELETE SET NULL,
  -- materials = in a batch with nothing to read yet
  ADD COLUMN IF NOT EXISTS queue_state text CHECK (queue_state IN ('materials', 'queued', 'done', 'failed')),
  ADD COLUMN IF NOT EXISTS queue_note text,
  ADD COLUMN IF NOT EXISTS queue_tries integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS queued_at timestamptz,
  ADD COLUMN IF NOT EXISTS queue_next_at timestamptz,
  ADD COLUMN IF NOT EXISTS queue_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS queue_finished_at timestamptz;
CREATE INDEX IF NOT EXISTS builder_sessions_queue ON public.builder_sessions (queue_state, queued_at) WHERE queue_state IS NOT NULL;

-- Leaves part of the 40 daily writings for one-at-a-time work.
CREATE OR REPLACE FUNCTION public.builder_daily_limit() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 30 $$;

CREATE OR REPLACE FUNCTION public.builder_started_today() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM public.builder_sessions
   WHERE queue_started_at >= date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos';
$$;

-- ---------------------------------------------------------------------------
-- Choosing
-- ---------------------------------------------------------------------------

-- The account name in a stored Instagram value, or null.
CREATE OR REPLACE FUNCTION public.builder_instagram(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN h ~ '^[a-z0-9._]{1,30}$' AND h !~ '^(p|reel|reels|tv|stories|explore|accounts|share)$' THEN h END
    FROM (SELECT lower(split_part(split_part(split_part(ltrim(
      regexp_replace(btrim(coalesce(p, '')), '^(https?://)?((www|m)\.)?instagram\.com/', '', 'i'), '@'), '/', 1), '?', 1), '#', 1)) h) x;
$$;

-- A website the reader may open, or null. Social platforms are not websites.
CREATE OR REPLACE FUNCTION public.builder_website(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN u ~* '^https?://[^/\s]+\.[^/\s]+(/\S*)?$'
      AND u !~* '^https?://([^/]+\.)?(instagram|facebook|fb|twitter|x|linkedin|tiktok|youtube|youtu|wa|whatsapp|t|linktr)\.(com|me|be|ee)([/?#]|$)' THEN u END
    FROM (SELECT CASE WHEN btrim(coalesce(p, '')) ~* '^https?://' THEN btrim(p) ELSE 'https://' || btrim(coalesce(p, '')) END u) x;
$$;

-- Unclaimed listings the builder has not worked on.
CREATE OR REPLACE FUNCTION public.builder_find(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_like text; v_links text := coalesce(p ->> 'links', 'any'); v_out jsonb;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only' USING errcode = '42501'; END IF;
  v_like := '%' || replace(replace(replace(btrim(coalesce(p ->> 'search', '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  WITH hits AS (
    SELECT b.id, b.name, b.category, b.location, public.builder_website(b.website) website,
           coalesce(public.builder_instagram(b.social_links ->> 'instagram'),
                    CASE WHEN b.website ~* 'instagram\.com/' THEN public.builder_instagram(b.website) END) instagram,
           array_remove(ARRAY[
             CASE WHEN btrim(coalesce(b.about, '')) = '' AND btrim(coalesce(b.description, '')) = '' THEN 'description' END,
             CASE WHEN btrim(coalesce(b.phone, '')) = '' AND btrim(coalesce(b.whatsapp, '')) = '' THEN 'phone' END,
             CASE WHEN btrim(coalesce(b.opening_hours, '')) = '' THEN 'hours' END,
             CASE WHEN btrim(coalesce(b.logo_url, '')) = '' THEN 'logo' END], NULL) missing
      FROM public.businesses b
     WHERE b.user_id IS NULL AND coalesce(b.claim_status, 'unclaimed') NOT IN ('claimed', 'claim_pending')
       AND b.is_listable IS NOT FALSE AND b.removal_requested_at IS NULL
       AND (v_like = '%%' OR b.name ILIKE v_like OR b.category ILIKE v_like OR b.location ILIKE v_like)
       AND NOT EXISTS (SELECT 1 FROM public.builder_sessions s WHERE s.business_id = b.id AND (s.queue_state IS NOT NULL OR s.drafted_at IS NOT NULL))
  ), kept AS (
    SELECT * FROM hits WHERE CASE v_links WHEN 'website' THEN website IS NOT NULL WHEN 'instagram' THEN instagram IS NOT NULL
      WHEN 'none' THEN website IS NULL AND instagram IS NULL WHEN 'all' THEN true ELSE website IS NOT NULL OR instagram IS NOT NULL END
  )
  SELECT jsonb_build_object('total', (SELECT count(*) FROM kept), 'rows', coalesce((SELECT jsonb_agg(to_jsonb(k)) FROM (
    SELECT * FROM kept ORDER BY cardinality(missing) DESC, name, id LIMIT 50 OFFSET greatest(0, coalesce((p ->> 'offset')::int, 0))) k), '[]')) INTO v_out;
  RETURN v_out;
END $$;

CREATE OR REPLACE FUNCTION public.builder_queue_businesses(p_businesses uuid[], p_name text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_batch uuid; v_id uuid; b public.businesses; s public.builder_sessions; v_site text; v_ig text;
  v_queued int := 0; v_materials int := 0; v_skipped jsonb := '[]'; v_ids uuid[];
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only' USING errcode = '42501'; END IF;
  v_ids := ARRAY(SELECT DISTINCT unnest(p_businesses));
  IF cardinality(v_ids) = 0 THEN RAISE EXCEPTION 'Choose at least one business.'; END IF;
  IF cardinality(v_ids) > 100 THEN RAISE EXCEPTION 'A batch can hold 100 businesses.'; END IF;
  INSERT INTO public.builder_batches (name, created_by) VALUES (left(coalesce(nullif(btrim(p_name), ''), 'Batch'), 120), auth.uid()) RETURNING id INTO v_batch;

  FOR b IN SELECT * FROM public.businesses WHERE id = ANY (v_ids) ORDER BY name, id FOR UPDATE LOOP
    IF b.user_id IS NOT NULL OR b.claim_status IN ('claimed', 'claim_pending') THEN
      v_skipped := v_skipped || jsonb_build_object('name', b.name, 'reason', 'claimed, or a claim is waiting'); CONTINUE;
    END IF;
    v_id := public.builder_open(b.id);
    SELECT * INTO s FROM public.builder_sessions WHERE id = v_id;
    IF s.queue_state IN ('queued', 'materials') THEN
      v_skipped := v_skipped || jsonb_build_object('name', b.name, 'reason', 'already in a batch'); CONTINUE;
    END IF;
    -- Only into a workspace nobody has filled: the admin's own choice of materials stands.
    IF NOT EXISTS (SELECT 1 FROM public.builder_sources WHERE session_id = v_id) THEN
      v_site := public.builder_website(b.website);
      v_ig := coalesce(public.builder_instagram(b.social_links ->> 'instagram'),
                       CASE WHEN b.website ~* 'instagram\.com/' THEN public.builder_instagram(b.website) END);
      IF v_site IS NOT NULL THEN
        PERFORM public.builder_add_source(v_id, jsonb_build_object('kind', 'website', 'label', regexp_replace(v_site, '^https?://(www\.)?', '', 'i'), 'url', v_site));
      END IF;
      IF v_ig IS NOT NULL THEN
        PERFORM public.builder_add_source(v_id, jsonb_build_object('kind', 'instagram', 'label', 'Instagram @' || v_ig, 'url', 'https://www.instagram.com/' || v_ig || '/'));
      END IF;
    END IF;
    IF EXISTS (SELECT 1 FROM public.builder_sources WHERE session_id = v_id AND status = 'waiting') THEN
      UPDATE public.builder_sessions SET batch_id = v_batch, queue_state = 'queued', queue_note = NULL, queue_tries = 0, queued_at = clock_timestamp(),
             queue_next_at = NULL, queue_started_at = NULL, queue_finished_at = NULL WHERE id = v_id;
      v_queued := v_queued + 1;
    ELSIF EXISTS (SELECT 1 FROM public.builder_sources WHERE session_id = v_id) THEN
      v_skipped := v_skipped || jsonb_build_object('name', b.name, 'reason', 'already read. Open it to add more');
    ELSE
      UPDATE public.builder_sessions SET batch_id = v_batch, queue_state = 'materials', queue_note = NULL, queue_tries = 0, queued_at = clock_timestamp() WHERE id = v_id;
      v_materials := v_materials + 1;
    END IF;
  END LOOP;

  IF v_queued + v_materials = 0 THEN
    DELETE FROM public.builder_batches WHERE id = v_batch;
    v_batch := NULL;
  END IF;
  RETURN jsonb_build_object('batch', v_batch, 'queued', v_queued, 'materials', v_materials, 'skipped', v_skipped);
END $$;

-- Read this one again, or for the first time once it has files.
CREATE OR REPLACE FUNCTION public.builder_queue_session(p_session uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.builder_sessions;
BEGIN
  SELECT * INTO s FROM public.builder_sessions WHERE id = p_session;
  PERFORM public.builder_guard(s.business_id);
  IF s.batch_id IS NULL THEN RAISE EXCEPTION 'This business is not in a batch.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.builder_sources WHERE session_id = p_session) THEN RAISE EXCEPTION 'Add a file or link first.'; END IF;
  UPDATE public.builder_sources SET status = 'waiting', error = NULL, attempts = 0 WHERE session_id = p_session AND status = 'failed';
  UPDATE public.builder_sessions SET queue_state = 'queued', queue_note = NULL, queue_tries = 0, queued_at = clock_timestamp(),
         queue_next_at = NULL, queue_started_at = NULL, queue_finished_at = NULL WHERE id = p_session;
END $$;

-- Out of the batch. Its materials and draft stay.
CREATE OR REPLACE FUNCTION public.builder_unqueue(p_session uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only' USING errcode = '42501'; END IF;
  UPDATE public.builder_sessions SET batch_id = NULL, queue_state = NULL, queue_note = NULL, queue_next_at = NULL WHERE id = p_session;
END $$;

CREATE OR REPLACE FUNCTION public.builder_pause_batch(p_batch uuid, p_paused boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only' USING errcode = '42501'; END IF;
  UPDATE public.builder_batches SET paused = coalesce(p_paused, true) WHERE id = p_batch;
END $$;

-- Everything the builder home page lists, newest first.
CREATE OR REPLACE FUNCTION public.builder_overview()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only' USING errcode = '42501'; END IF;
  RETURN jsonb_build_object(
    'daily_limit', public.builder_daily_limit(), 'started_today', public.builder_started_today(),
    'batches', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'paused', x.paused, 'created_at', x.created_at) ORDER BY x.created_at DESC)
      FROM public.builder_batches x WHERE EXISTS (SELECT 1 FROM public.builder_sessions s WHERE s.batch_id = x.id)), '[]'),
    'rows', coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM (
      SELECT s.id session_id, s.business_id, b.name, b.category, b.location, s.batch_id, s.queue_state state, s.queue_note note, s.queue_next_at next_at,
             (s.reading_until > now()) IS TRUE reading, s.drafted_at, s.queue_finished_at finished_at,
             (b.user_id IS NOT NULL OR coalesce(b.claim_status, '') IN ('claimed', 'claim_pending')) claimed,
             (SELECT count(*) FROM public.builder_sources x WHERE x.session_id = s.id) sources,
             (SELECT count(*) FROM public.builder_sources x WHERE x.session_id = s.id AND x.status = 'failed') failed,
             (SELECT count(*) FROM public.builder_items i WHERE i.session_id = s.id AND i.status = 'pending') pending,
             (SELECT count(*) FROM public.builder_items i WHERE i.session_id = s.id AND i.status = 'approved') approved
        FROM public.builder_sessions s JOIN public.businesses b ON b.id = s.business_id
       WHERE s.queue_state IS NOT NULL OR s.drafted_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.builder_sources x WHERE x.session_id = s.id)
       ORDER BY coalesce(s.queued_at, s.updated_at) DESC, b.name LIMIT 1000) r), '[]'));
END $$;

-- ---------------------------------------------------------------------------
-- The worker (service role and cron only)
-- ---------------------------------------------------------------------------

-- Take the next business and hold its reading lease. One at a time: the free
-- model cannot serve two readers.
CREATE OR REPLACE FUNCTION public.builder_next_queued(p_seconds integer DEFAULT 200)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.builder_sessions; b public.businesses;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('builder_queue'));
  IF EXISTS (SELECT 1 FROM public.builder_sessions WHERE queue_state = 'queued' AND reading_until > now()) THEN RETURN NULL; END IF;
  LOOP
    SELECT x.* INTO s FROM public.builder_sessions x JOIN public.builder_batches t ON t.id = x.batch_id
     WHERE x.queue_state = 'queued' AND NOT t.paused AND coalesce(x.queue_next_at, '-infinity') <= now()
       AND (x.queue_started_at IS NOT NULL OR public.builder_started_today() < public.builder_daily_limit())
     ORDER BY x.queue_started_at NULLS LAST, x.queued_at LIMIT 1 FOR UPDATE OF x SKIP LOCKED;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT * INTO b FROM public.businesses WHERE id = s.business_id;
    IF b.user_id IS NOT NULL OR b.claim_status IN ('claimed', 'claim_pending') THEN
      UPDATE public.builder_sessions SET queue_state = 'failed', queue_finished_at = now(), queue_note = 'Claimed since it was queued. Its owner looks after it now.' WHERE id = s.id;
      CONTINUE;
    END IF;
    IF s.queue_tries >= 3 THEN
      UPDATE public.builder_sessions SET queue_state = 'failed', queue_finished_at = now(), queue_note = 'Reading stopped part-way three times. Open it to see its materials.' WHERE id = s.id;
      CONTINUE;
    END IF;
    UPDATE public.builder_sessions SET reading_until = now() + make_interval(secs => p_seconds), message = NULL, queue_note = NULL,
           queue_tries = queue_tries + 1, queue_started_at = coalesce(queue_started_at, now()) WHERE id = s.id;
    RETURN jsonb_build_object('session_id', s.id, 'business_id', b.id, 'name', b.name, 'user_id', s.created_by);
  END LOOP;
END $$;

-- What happened. 'queued' = not finished; the try is given back, since waiting
-- for an allowance is not a failure. p_all holds the whole queue until then.
CREATE OR REPLACE FUNCTION public.builder_queue_result(p_session uuid, p_state text, p_note text, p_next timestamptz DEFAULT NULL, p_all boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_state NOT IN ('queued', 'done', 'failed') THEN RAISE EXCEPTION 'Bad state'; END IF;
  UPDATE public.builder_sessions SET queue_state = p_state, queue_note = left(p_note, 300), queue_next_at = p_next,
         queue_tries = CASE WHEN p_state = 'queued' THEN greatest(0, queue_tries - 1) ELSE queue_tries END,
         queue_finished_at = CASE WHEN p_state = 'queued' THEN NULL ELSE now() END
   WHERE id = p_session AND queue_state = 'queued';  -- an admin may have taken it out meanwhile
  IF p_all THEN
    UPDATE public.builder_sessions SET queue_next_at = p_next WHERE queue_state = 'queued' AND id <> p_session AND coalesce(queue_next_at, '-infinity') < p_next;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.tick_builder()
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_url text; v_key text; v_anon text; v_id bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.builder_sessions x JOIN public.builder_batches t ON t.id = x.batch_id
                  WHERE x.queue_state = 'queued' AND NOT t.paused AND coalesce(x.queue_next_at, '-infinity') <= now()
                    AND (x.queue_started_at IS NOT NULL OR public.builder_started_today() < public.builder_daily_limit())) THEN
    RETURN NULL;
  END IF;
  SELECT value INTO v_url  FROM public.private_config WHERE key = 'builder_endpoint';
  SELECT value INTO v_key  FROM public.private_config WHERE key = 'automation_secret';
  SELECT value INTO v_anon FROM public.private_config WHERE key = 'anon_key';
  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE NOTICE 'tick_builder: builder_endpoint or automation_secret not configured.';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := v_url, body := '{"action":"work"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || coalesce(v_anon, ''), 'x-automation-key', v_key),
    timeout_milliseconds := 30000) INTO v_id;
  RETURN v_id;
END $$;

INSERT INTO public.private_config (key, value)
SELECT 'builder_endpoint', replace(value, '/run-workforce', '/ai-business-builder') FROM public.private_config WHERE key = 'workforce_endpoint'
ON CONFLICT (key) DO NOTHING;

DO $cron$
BEGIN
  PERFORM cron.unschedule('nowopen-builder-tick') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nowopen-builder-tick');
  PERFORM cron.schedule('nowopen-builder-tick', '*/2 * * * *', 'SELECT public.tick_builder()');
END $cron$;

REVOKE ALL ON FUNCTION public.builder_daily_limit(), public.builder_started_today(), public.builder_instagram(text), public.builder_website(text),
  public.builder_find(jsonb), public.builder_queue_businesses(uuid[], text), public.builder_queue_session(uuid), public.builder_unqueue(uuid),
  public.builder_pause_batch(uuid, boolean), public.builder_overview(), public.builder_next_queued(integer),
  public.builder_queue_result(uuid, text, text, timestamptz, boolean), public.tick_builder() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.builder_find(jsonb), public.builder_queue_businesses(uuid[], text), public.builder_queue_session(uuid),
  public.builder_unqueue(uuid), public.builder_pause_batch(uuid, boolean), public.builder_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.builder_next_queued(integer), public.builder_queue_result(uuid, text, text, timestamptz, boolean) TO service_role;

COMMIT;
