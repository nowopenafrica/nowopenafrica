-- NIDE Phase 8: honest view and click counts for homepage slides.
--
-- The slider reports "this slide was seen" (on screen for 1.5 seconds with the
-- tab visible) and "its button was pressed" through homepage_record_stats().
-- Counts are per slide per day. What makes them hard to inflate:
--
--  - Each visitor counts once per slide per kind per day. A visitor is a
--    salted sha256 of their address (x-forwarded-for), the browser's own random
--    token and the day. Neither the address nor the token is stored; the hash
--    changes every day and the seen-table is emptied after two days.
--  - One address can add at most 300 counts a day, so rotating the browser
--    token does not help a script much, while a whole office or a mobile
--    network behind one address still counts (generously).
--  - A click counts only after a view by the same visitor that day.
--  - Only approved slides count; crawlers (by user agent) and NowOpen staff
--    are not counted. A call without an address (direct SQL) counts nothing.
--  - At most 20 events per call.
--
-- The engine's score gains an engagement part (weight 10): click-through over
-- 14 days, full marks at 5%, nothing until a slide has 50 views.
-- Additive: two tables, one new function, two replaced (defaults, score).

BEGIN;

CREATE TABLE IF NOT EXISTS public.homepage_item_stats (
  item_id uuid NOT NULL REFERENCES public.homepage_items(id) ON DELETE CASCADE,
  day     date NOT NULL,
  views   integer NOT NULL DEFAULT 0 CHECK (views >= 0),
  clicks  integer NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  PRIMARY KEY (item_id, day)
);
ALTER TABLE public.homepage_item_stats ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff read homepage item stats" ON public.homepage_item_stats;
CREATE POLICY "Staff read homepage item stats" ON public.homepage_item_stats FOR SELECT USING (public.is_staff());
REVOKE ALL ON public.homepage_item_stats FROM anon;
GRANT SELECT ON public.homepage_item_stats TO authenticated;

-- Who has been counted today. No policies: only the function below reads it.
CREATE TABLE IF NOT EXISTS public.homepage_stat_seen (
  day       date NOT NULL,
  subject   text NOT NULL,
  addr_hash text NOT NULL,
  item_id   uuid NOT NULL,
  kind      text NOT NULL CHECK (kind IN ('view', 'click')),
  PRIMARY KEY (day, subject, item_id, kind)
);
CREATE INDEX IF NOT EXISTS homepage_stat_seen_addr ON public.homepage_stat_seen (day, addr_hash);
ALTER TABLE public.homepage_stat_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.homepage_stat_seen FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.homepage_record_stats(p_events jsonb, p_visitor text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_headers json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  v_addr text := nullif(btrim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), '');
  v_ua text := coalesce(v_headers ->> 'user-agent', '');
  v_salt text;
  v_day date := (now() AT TIME ZONE 'utc')::date;
  v_subject text; v_addr_hash text;
  v_used int; v_counted int := 0; v_new int;
  e jsonb; v_id uuid; v_kind text;
BEGIN
  IF jsonb_typeof(p_events) <> 'array' OR jsonb_array_length(p_events) = 0 THEN RETURN 0; END IF;
  IF jsonb_array_length(p_events) > 20 THEN
    RAISE EXCEPTION 'At most 20 events per call' USING errcode = '22023';
  END IF;
  -- Nothing to count: no address to tell visitors apart, a crawler, or our own staff.
  IF v_addr IS NULL THEN RETURN 0; END IF;
  IF v_ua ~* '(bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|curl|wget|python|httpclient)' THEN RETURN 0; END IF;
  IF auth.uid() IS NOT NULL AND coalesce(public.is_staff(), false) THEN RETURN 0; END IF;

  SELECT value INTO v_salt FROM public.private_config WHERE key = 'rate_limit_salt';
  IF v_salt IS NULL THEN RETURN 0; END IF;
  v_addr_hash := encode(extensions.digest(v_addr || '|' || v_salt || '|' || v_day::text, 'sha256'), 'hex');
  v_subject := encode(extensions.digest(v_addr || '|' || left(coalesce(p_visitor, ''), 64) || '|' || v_salt || '|' || v_day::text, 'sha256'), 'hex');

  SELECT count(*) INTO v_used FROM public.homepage_stat_seen WHERE day = v_day AND addr_hash = v_addr_hash;

  FOR e IN SELECT * FROM jsonb_array_elements(p_events) LOOP
    EXIT WHEN v_used >= 300;
    BEGIN
      v_id := (e ->> 'id')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      CONTINUE;
    END;
    v_kind := e ->> 'kind';
    CONTINUE WHEN v_kind NOT IN ('view', 'click') OR v_id IS NULL;
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.homepage_items WHERE id = v_id AND status = 'approved');
    CONTINUE WHEN v_kind = 'click' AND NOT EXISTS (
      SELECT 1 FROM public.homepage_stat_seen
       WHERE day = v_day AND subject = v_subject AND item_id = v_id AND kind = 'view');

    INSERT INTO public.homepage_stat_seen (day, subject, addr_hash, item_id, kind)
    VALUES (v_day, v_subject, v_addr_hash, v_id, v_kind)
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_new = ROW_COUNT;
    CONTINUE WHEN v_new = 0;

    INSERT INTO public.homepage_item_stats (item_id, day, views, clicks)
    VALUES (v_id, v_day, CASE WHEN v_kind = 'view' THEN 1 ELSE 0 END, CASE WHEN v_kind = 'click' THEN 1 ELSE 0 END)
    ON CONFLICT (item_id, day) DO UPDATE SET
      views = public.homepage_item_stats.views + EXCLUDED.views,
      clicks = public.homepage_item_stats.clicks + EXCLUDED.clicks;
    v_counted := v_counted + 1;
    v_used := v_used + 1;
  END LOOP;

  RETURN v_counted;
END;
$fn$;
REVOKE ALL ON FUNCTION public.homepage_record_stats(jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.homepage_record_stats(jsonb, text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.homepage_default_rules()
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $fn$
  SELECT jsonb_build_object(
    'auto_select', true,
    'playlist_size', 8,
    'refresh_minutes', 30,
    'min_score', 20,
    'max_per_business', 1,
    'max_per_category', 2,
    'max_sponsored_share', 0.3,
    'mix', jsonb_build_object('business',25,'campaign',20,'product',15,'opportunity',15,
                              'creative',10,'announcement',10,'editorial',5),
    'weights', jsonb_build_object('media',20,'authenticity',15,'verification',10,'completeness',10,
                                  'freshness',10,'priority',15,'editorial',15,'sponsored',8,'exposure',15,'engagement',10)
  );
$fn$;

CREATE OR REPLACE FUNCTION public.homepage_compute_score(i public.homepage_items, p_weights jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  b record;
  c jsonb;
  w jsonb := coalesce(p_weights, public.homepage_default_rules() -> 'weights');
  v_media numeric; v_auth numeric; v_ver numeric; v_comp numeric; v_fresh numeric;
  v_exposure numeric; v_age numeric; v_total numeric := 0; k text;
  v_views bigint; v_clicks bigint; v_engage jsonb;
BEGIN
  -- Always assigned (all NULL when there is no business), so b.* is safe to read below.
  SELECT bz.claim_status, bz.verification_tier, bz.image_source::text AS image_source, bz.logo_url,
         bz.description, bz.phone, bz.website, bz.updated_at
    INTO b FROM (SELECT 1) one LEFT JOIN public.businesses bz ON bz.id = i.business_id;

  v_media := CASE i.media_kind WHEN 'video' THEN 1 WHEN 'embed' THEN 0.9 WHEN 'image' THEN 0.7 ELSE 0 END
           + CASE WHEN i.poster_url IS NOT NULL AND i.media_kind IN ('video','embed') THEN 0.1 ELSE 0 END;
  v_media := least(v_media, 1);

  v_auth := CASE
    WHEN b.image_source = 'owner' THEN 1
    WHEN i.origin = 'admin' THEN 1
    WHEN i.origin = 'engine' AND b.claim_status = 'claimed' THEN 0.9
    WHEN i.origin = 'business_submission' THEN 0.8
    WHEN i.origin IN ('ai_draft','external_url') THEN 0.6
    ELSE 0.4 END;

  v_ver := CASE
    WHEN b.verification_tier IN ('platinum','gold') THEN 1
    WHEN b.verification_tier = 'silver' THEN 0.7
    WHEN b.claim_status = 'claimed' THEN 0.5
    WHEN i.business_id IS NULL AND i.origin = 'admin' THEN 0.5
    ELSE 0 END;

  IF i.business_id IS NOT NULL THEN
    v_comp := ((CASE WHEN nullif(b.logo_url, '') IS NOT NULL THEN 1 ELSE 0 END)
             + (CASE WHEN char_length(coalesce(b.description, '')) >= 80 THEN 1 ELSE 0 END)
             + (CASE WHEN nullif(b.phone, '') IS NOT NULL THEN 1 ELSE 0 END)
             + (CASE WHEN nullif(b.website, '') IS NOT NULL THEN 1 ELSE 0 END))::numeric / 4;
  ELSE
    v_comp := ((CASE WHEN nullif(i.body, '') IS NOT NULL THEN 1 ELSE 0 END)
             + (CASE WHEN nullif(i.logo_url, '') IS NOT NULL THEN 1 ELSE 0 END)
             + (CASE WHEN nullif(i.cta_url, '') IS NOT NULL THEN 1 ELSE 0 END))::numeric / 3;
  END IF;

  v_age := extract(epoch FROM now() - greatest(i.created_at, coalesce(b.updated_at, i.created_at))) / 86400;
  v_fresh := greatest(0, 1 - v_age / 60);

  v_exposure := least(1, i.times_selected::numeric / 20
                + CASE WHEN i.last_selected_at > now() - interval '6 hours' THEN 0.5 ELSE 0 END);

  -- Engagement: click-through over the last 14 days, from homepage_item_stats.
  -- Below 50 views it says so and adds nothing: a slide shown to a handful of
  -- people has no rate yet, and a guess would reward luck. 5% earns the full weight.
  SELECT coalesce(sum(st.views), 0), coalesce(sum(st.clicks), 0) INTO v_views, v_clicks
    FROM public.homepage_item_stats st
   WHERE st.item_id = i.id AND st.day > (now() AT TIME ZONE 'utc')::date - 14;

  c := jsonb_build_object(
    'media', round(v_media, 3), 'authenticity', round(v_auth, 3), 'verification', round(v_ver, 3),
    'completeness', round(v_comp, 3), 'freshness', round(v_fresh, 3),
    'priority', round(i.priority::numeric / 100, 3), 'editorial', round(i.editorial_weight::numeric / 100, 3),
    'sponsored', CASE WHEN i.sponsored THEN 1 ELSE 0 END, 'exposure', round(v_exposure, 3));
  IF v_views >= 50 THEN
    c := c || jsonb_build_object('engagement', round(least(1, (v_clicks::numeric / v_views) / 0.05), 3));
    v_engage := NULL;
  ELSE
    v_engage := jsonb_build_object('engagement', format('not enough views yet (%s of 50)', v_views));
  END IF;

  FOR k IN SELECT jsonb_object_keys(c) LOOP
    IF k = 'exposure' THEN
      v_total := v_total - (c ->> k)::numeric * coalesce((w ->> k)::numeric, 0);
    ELSE
      v_total := v_total + (c ->> k)::numeric * coalesce((w ->> k)::numeric, 0);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('score', round(v_total, 2), 'reasons', c || coalesce(v_engage, '{}'::jsonb));
END;
$fn$;

-- Seen-rows only matter for today's de-duplication; keep two days at most.
CREATE OR REPLACE FUNCTION public.homepage_prune_stat_seen()
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  WITH d AS (DELETE FROM public.homepage_stat_seen WHERE day < (now() AT TIME ZONE 'utc')::date - 1 RETURNING 1)
  SELECT count(*)::int FROM d;
$fn$;
REVOKE ALL ON FUNCTION public.homepage_prune_stat_seen() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.homepage_prune_stat_seen() TO service_role;

DO $$ BEGIN PERFORM cron.unschedule('nowopen-homepage-stat-prune'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('nowopen-homepage-stat-prune', '25 2 * * *', $cron$select public.homepage_prune_stat_seen();$cron$);

COMMIT;
