-- NowOpen Intelligent Discovery Engine (NIDE), Phase 2: data model, eligibility,
-- scoring and the precomputed homepage selection.
--
-- ADDITIVE ONLY. New tables and functions; nothing existing is altered or dropped.
-- Assessment: docs/nide/PHASE1_ASSESSMENT.md. Checks: scripts/check-homepage-engine.mjs.
--
-- Founder decisions 2026-12-12:
--   1. Stock photographs are never hero media (same host list as src/lib/stockImage.ts).
--   2. The engine may choose, rotate and expire approved items and claimed owners'
--      own media. Anything from an outside URL or written by AI starts pending.
--   3. A content family with nothing eligible gives its share to families that have
--      content. Nothing is padded.
--   5. Visitors read only the precomputed selection (homepage_current). The page
--      falls back to the existing hero when it is empty.
--
-- No scheduling here. Phase 5 adds the pg_cron job that calls homepage_refresh().

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.homepage_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family            text NOT NULL CHECK (family IN ('business','campaign','product','opportunity','creative','announcement','editorial')),
  source_kind       text NOT NULL CHECK (source_kind IN ('business','product','advert','template','video','external_url','manual')),
  source_id         text,
  business_id       uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
  template          text NOT NULL DEFAULT 'image_banner' CHECK (template IN
                      ('cinematic_video','image_banner','split_discovery','product_showcase',
                       'opportunity','creative_showcase','announcement','sponsored')),
  media_kind        text NOT NULL DEFAULT 'none' CHECK (media_kind IN ('image','video','embed','none')),
  media_url         text,
  poster_url        text,
  media_provider    text,
  media_meta        jsonb NOT NULL DEFAULT '{}'::jsonb,
  logo_url          text,
  headline          text NOT NULL DEFAULT '' CHECK (char_length(headline) <= 120),
  body              text CHECK (body IS NULL OR char_length(body) <= 280),
  cta_label         text CHECK (cta_label IS NULL OR char_length(cta_label) <= 32),
  cta_url           text,
  category          text,
  location          text,
  country_code      text,
  sponsored         boolean NOT NULL DEFAULT false,
  sponsor_label     text,
  origin            text NOT NULL DEFAULT 'admin' CHECK (origin IN ('engine','admin','ai_draft','external_url','business_submission')),
  status            text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paused','rejected','expired','archived')),
  auto_managed      boolean NOT NULL DEFAULT false,
  eligible          boolean NOT NULL DEFAULT false,
  ineligible_reason text,
  starts_at         timestamptz,
  ends_at           timestamptz,
  pinned_position   int CHECK (pinned_position IS NULL OR pinned_position BETWEEN 1 AND 20),
  priority          int NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 100),
  editorial_weight  int NOT NULL DEFAULT 0 CHECK (editorial_weight BETWEEN 0 AND 100),
  score             numeric NOT NULL DEFAULT 0,
  score_reasons     jsonb NOT NULL DEFAULT '{}'::jsonb,
  times_selected    int NOT NULL DEFAULT 0,
  last_selected_at  timestamptz,
  source_url        text,
  review_note       text,
  approved_by       uuid,
  approved_at       timestamptz,
  created_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
  CHECK (NOT sponsored OR nullif(btrim(sponsor_label), '') IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS homepage_items_source_uniq
  ON public.homepage_items (source_kind, source_id) WHERE source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS homepage_items_live_idx ON public.homepage_items (status, eligible, score DESC);
CREATE INDEX IF NOT EXISTS homepage_items_business_idx ON public.homepage_items (business_id);

CREATE TABLE IF NOT EXISTS public.homepage_selections (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_current  boolean NOT NULL DEFAULT false,
  item_ids    uuid[] NOT NULL DEFAULT '{}',
  entries     jsonb NOT NULL DEFAULT '[]'::jsonb,
  mix_target  jsonb NOT NULL DEFAULT '{}'::jsonb,
  mix_actual  jsonb NOT NULL DEFAULT '{}'::jsonb,
  built_by    text NOT NULL,
  reason      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  checked_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS homepage_selections_one_current
  ON public.homepage_selections (is_current) WHERE is_current;
CREATE INDEX IF NOT EXISTS homepage_selections_created_idx ON public.homepage_selections (created_at DESC);

ALTER TABLE public.homepage_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homepage_selections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read homepage items" ON public.homepage_items;
CREATE POLICY "Staff read homepage items" ON public.homepage_items FOR SELECT USING (public.is_staff());
DROP POLICY IF EXISTS "Staff read homepage selections" ON public.homepage_selections;
CREATE POLICY "Staff read homepage selections" ON public.homepage_selections FOR SELECT USING (public.is_staff());

-- Writes only through the functions below, which check the caller and audit.
REVOKE ALL ON public.homepage_items, public.homepage_selections FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.homepage_items, public.homepage_selections FROM authenticated;
GRANT SELECT ON public.homepage_items, public.homepage_selections TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Rules (site_settings key 'homepage_engine', merged over these defaults)
-- ---------------------------------------------------------------------------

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
                                  'freshness',10,'priority',15,'editorial',15,'sponsored',8,'exposure',15)
  );
$fn$;

CREATE OR REPLACE FUNCTION public.homepage_rules()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT d || coalesce(s.value, '{}'::jsonb)
         || jsonb_build_object('mix', d -> 'mix' || coalesce(s.value -> 'mix', '{}'::jsonb),
                               'weights', d -> 'weights' || coalesce(s.value -> 'weights', '{}'::jsonb))
    FROM (SELECT public.homepage_default_rules() AS d) x
    LEFT JOIN public.site_settings s ON s.key = 'homepage_engine';
$fn$;

-- ---------------------------------------------------------------------------
-- 3. Helpers: caller guard, stock detection, audit
-- ---------------------------------------------------------------------------

-- Admin, or a call with no JWT (pg_cron, service role over a direct connection).
-- auth.role(), not current_user: inside SECURITY DEFINER current_user is the owner.
CREATE OR REPLACE FUNCTION public.homepage_require_admin()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated') AND NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
END;
$fn$;

-- Same exact-host-suffix list as src/lib/stockImage.ts STOCK_HOSTS.
CREATE OR REPLACE FUNCTION public.homepage_is_stock_url(p_url text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $fn$
  SELECT CASE WHEN p_url IS NULL OR btrim(p_url) = '' THEN false ELSE
    EXISTS (
      SELECT 1 FROM unnest(ARRAY['pexels.com','unsplash.com','pixabay.com','picsum.photos',
                                 'placehold.co','via.placeholder.com']) h
       WHERE lower(substring(btrim(p_url) FROM '^[a-zA-Z][a-zA-Z0-9+.-]*://([^/?#:]+)')) = h
          OR lower(substring(btrim(p_url) FROM '^[a-zA-Z][a-zA-Z0-9+.-]*://([^/?#:]+)')) LIKE '%.' || h)
  END;
$fn$;

CREATE OR REPLACE FUNCTION public.homepage_audit(p_action text, p_entity_id text, p_detail jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), p_action, 'homepage', p_entity_id, coalesce(p_detail, '{}'::jsonb));
$fn$;

-- ---------------------------------------------------------------------------
-- 4. Eligibility: NULL means eligible, otherwise the reason it is not.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.homepage_ineligible_reason(i public.homepage_items)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  b record;
  a record;
  p record;
BEGIN
  IF btrim(i.headline) = '' THEN RETURN 'no_headline'; END IF;
  IF i.ends_at IS NOT NULL AND i.ends_at <= now() THEN RETURN 'ended'; END IF;
  IF i.media_kind = 'none' AND i.template <> 'announcement' THEN RETURN 'no_media'; END IF;
  IF i.media_kind <> 'none' AND nullif(btrim(i.media_url), '') IS NULL THEN RETURN 'no_media'; END IF;
  IF public.homepage_is_stock_url(i.media_url) OR public.homepage_is_stock_url(i.poster_url) THEN
    RETURN 'stock_media';
  END IF;
  IF i.media_url IS NOT NULL AND i.media_url !~ '^(https://|/)' THEN RETURN 'insecure_media'; END IF;
  IF i.poster_url IS NOT NULL AND i.poster_url !~ '^(https://|/)' THEN RETURN 'insecure_media'; END IF;
  IF i.cta_url IS NOT NULL AND i.cta_url !~ '^(https://|/[^/])' THEN RETURN 'bad_cta'; END IF;
  IF i.sponsored AND nullif(btrim(i.sponsor_label), '') IS NULL THEN RETURN 'sponsor_unlabelled'; END IF;

  IF i.business_id IS NOT NULL THEN
    SELECT status, removal_status, lifecycle_status, claim_status INTO b
      FROM public.businesses WHERE id = i.business_id;
    IF NOT FOUND OR b.status <> 'open' OR coalesce(b.removal_status, 'none') <> 'none'
       OR coalesce(b.lifecycle_status, 'active') <> 'active' THEN
      RETURN 'business_unavailable';
    END IF;
    -- The engine only promotes listings an owner has confirmed.
    IF i.origin = 'engine' AND coalesce(b.claim_status, '') <> 'claimed' THEN RETURN 'unclaimed'; END IF;
  END IF;

  IF i.source_kind = 'product' THEN
    SELECT published INTO p FROM public.business_products WHERE id::text = i.source_id;
    IF NOT FOUND OR p.published IS NOT TRUE THEN RETURN 'product_unavailable'; END IF;
  END IF;

  IF i.source_kind = 'advert' THEN
    SELECT lifecycle, owner_id INTO a FROM public.advertisements WHERE id::text = i.source_id;
    IF NOT FOUND OR a.lifecycle IN ('rejected','archived','pending_review','discovered','draft')
       OR a.owner_id IS NULL THEN
      RETURN 'placement_unavailable';
    END IF;
  END IF;

  RETURN NULL;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Scoring: every component 0..1 times its configurable weight; exposure subtracts.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.homepage_compute_score(i public.homepage_items, p_weights jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  b record;
  c jsonb;
  w jsonb := coalesce(p_weights, public.homepage_default_rules() -> 'weights');
  v_media numeric; v_auth numeric; v_ver numeric; v_comp numeric; v_fresh numeric;
  v_exposure numeric; v_age numeric; v_total numeric := 0; k text;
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

  c := jsonb_build_object(
    'media', round(v_media, 3), 'authenticity', round(v_auth, 3), 'verification', round(v_ver, 3),
    'completeness', round(v_comp, 3), 'freshness', round(v_fresh, 3),
    'priority', round(i.priority::numeric / 100, 3), 'editorial', round(i.editorial_weight::numeric / 100, 3),
    'sponsored', CASE WHEN i.sponsored THEN 1 ELSE 0 END, 'exposure', round(v_exposure, 3));

  FOR k IN SELECT jsonb_object_keys(c) LOOP
    IF k = 'exposure' THEN
      v_total := v_total - (c ->> k)::numeric * coalesce((w ->> k)::numeric, 0);
    ELSE
      v_total := v_total + (c ->> k)::numeric * coalesce((w ->> k)::numeric, 0);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('score', round(v_total, 2),
                            'reasons', c || jsonb_build_object('engagement', 'not yet measured'));
END;
$fn$;

-- Recompute eligibility and score for every live-ish item. Returns how many changed.
CREATE OR REPLACE FUNCTION public.homepage_rescore()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_w jsonb := public.homepage_rules() -> 'weights';
  v_n int;
BEGIN
  PERFORM public.homepage_require_admin();
  WITH calc AS (
    SELECT i.id, public.homepage_ineligible_reason(i) AS why, public.homepage_compute_score(i, v_w) AS s
      FROM public.homepage_items i
     WHERE i.status IN ('pending','approved','paused')
  )
  UPDATE public.homepage_items h
     SET eligible = (calc.why IS NULL),
         ineligible_reason = calc.why,
         score = (calc.s ->> 'score')::numeric,
         score_reasons = calc.s -> 'reasons'
    FROM calc
   WHERE h.id = calc.id
     AND (h.eligible IS DISTINCT FROM (calc.why IS NULL)
          OR h.ineligible_reason IS DISTINCT FROM calc.why
          OR h.score IS DISTINCT FROM (calc.s ->> 'score')::numeric
          OR h.score_reasons IS DISTINCT FROM calc.s -> 'reasons');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. Discovery: candidates from real platform data. Never sponsored, never stock.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.homepage_discover()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_biz int; v_prod int; v_adv int;
BEGIN
  PERFORM public.homepage_require_admin();

  -- Claimed businesses with their own (non-stock) cover image: the owner's media,
  -- so approved without review (decision 2). Admin edits switch auto_managed off,
  -- after which the engine never overwrites the copy.
  INSERT INTO public.homepage_items AS h
    (family, source_kind, source_id, business_id, template, media_kind, media_url, logo_url,
     headline, body, cta_label, cta_url, category, location, origin, status, auto_managed, approved_at)
  SELECT 'business', 'business', b.id::text, b.id, 'split_discovery', 'image', b.image_url, nullif(b.logo_url, ''),
         left(b.name, 120), nullif(left(btrim(coalesce(b.description, '')), 280), ''), 'View business',
         '/businesses/' || b.id, b.category, b.location, 'engine', 'approved', true, now()
    FROM public.businesses b
   WHERE b.claim_status = 'claimed' AND b.status = 'open'
     AND coalesce(b.removal_status, 'none') = 'none'
     AND nullif(btrim(b.image_url), '') IS NOT NULL
     AND NOT public.homepage_is_stock_url(b.image_url)
     AND b.image_url ~ '^https://'
  ON CONFLICT (source_kind, source_id) WHERE source_id IS NOT NULL DO UPDATE
     SET media_url = EXCLUDED.media_url, logo_url = EXCLUDED.logo_url, headline = EXCLUDED.headline,
         body = EXCLUDED.body, category = EXCLUDED.category, location = EXCLUDED.location, updated_at = now()
   WHERE h.auto_managed
     AND (h.media_url, h.logo_url, h.headline, h.body, h.category, h.location)
         IS DISTINCT FROM (EXCLUDED.media_url, EXCLUDED.logo_url, EXCLUDED.headline, EXCLUDED.body,
                           EXCLUDED.category, EXCLUDED.location);
  GET DIAGNOSTICS v_biz = ROW_COUNT;

  INSERT INTO public.homepage_items AS h
    (family, source_kind, source_id, business_id, template, media_kind, media_url, logo_url,
     headline, body, cta_label, cta_url, category, location, origin, status, auto_managed, approved_at)
  SELECT 'product', 'product', p.id::text, b.id, 'product_showcase', 'image', p.image_url, nullif(b.logo_url, ''),
         left(p.name, 120), left(b.name, 280), 'See it', '/businesses/' || b.id,
         b.category, b.location, 'engine', 'approved', true, now()
    FROM public.business_products p
    JOIN public.businesses b ON b.id = p.business_id
   WHERE b.claim_status = 'claimed' AND b.status = 'open'
     AND coalesce(b.removal_status, 'none') = 'none'
     AND p.published IS TRUE
     AND nullif(btrim(p.name), '') IS NOT NULL
     AND nullif(btrim(p.image_url), '') IS NOT NULL
     AND NOT public.homepage_is_stock_url(p.image_url)
     AND p.image_url ~ '^https://'
  ON CONFLICT (source_kind, source_id) WHERE source_id IS NOT NULL DO UPDATE
     SET media_url = EXCLUDED.media_url, headline = EXCLUDED.headline, body = EXCLUDED.body, updated_at = now()
   WHERE h.auto_managed
     AND (h.media_url, h.headline, h.body) IS DISTINCT FROM (EXCLUDED.media_url, EXCLUDED.headline, EXCLUDED.body);
  GET DIAGNOSTICS v_prod = ROW_COUNT;

  -- Placements listed by their own media owner and through moderation.
  INSERT INTO public.homepage_items AS h
    (family, source_kind, source_id, business_id, template, media_kind, media_url,
     headline, body, cta_label, cta_url, location, country_code, origin, status, auto_managed, approved_at)
  SELECT 'opportunity', 'advert', a.id::text, NULL, 'opportunity', 'image', a.image_url,
         left(a.title, 120), left(coalesce(a.location, ''), 280), 'Request a quote', '/adverts/' || a.id,
         a.location, a.country_code, 'engine', 'approved', true, now()
    FROM public.advertisements a
   WHERE a.owner_id IS NOT NULL
     AND a.lifecycle NOT IN ('rejected','archived','pending_review','discovered','draft')
     AND nullif(btrim(a.title), '') IS NOT NULL
     AND nullif(btrim(a.image_url), '') IS NOT NULL
     AND NOT public.homepage_is_stock_url(a.image_url)
     AND a.image_url ~ '^https://'
  ON CONFLICT (source_kind, source_id) WHERE source_id IS NOT NULL DO UPDATE
     SET media_url = EXCLUDED.media_url, headline = EXCLUDED.headline, body = EXCLUDED.body, updated_at = now()
   WHERE h.auto_managed
     AND (h.media_url, h.headline, h.body) IS DISTINCT FROM (EXCLUDED.media_url, EXCLUDED.headline, EXCLUDED.body);
  GET DIAGNOSTICS v_adv = ROW_COUNT;

  RETURN jsonb_build_object('businesses', v_biz, 'products', v_prod, 'placements', v_adv);
END;
$fn$;

-- Approved or paused items past their end date become expired.
CREATE OR REPLACE FUNCTION public.homepage_expire()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_ids uuid[];
BEGIN
  PERFORM public.homepage_require_admin();
  WITH e AS (
    UPDATE public.homepage_items SET status = 'expired', eligible = false, ineligible_reason = 'ended', updated_at = now()
     WHERE status IN ('approved','paused','pending') AND ends_at IS NOT NULL AND ends_at <= now()
    RETURNING id)
  SELECT coalesce(array_agg(id), '{}') INTO v_ids FROM e;
  IF cardinality(v_ids) > 0 THEN
    PERFORM public.homepage_audit('homepage_expired', NULL, jsonb_build_object('items', to_jsonb(v_ids)));
  END IF;
  RETURN cardinality(v_ids);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. Selection: pinned first, then each family up to its share, then the rest by
--    score, under per-business, per-category and sponsored caps. Families with
--    nothing eligible simply leave their slots to the others.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.homepage_build_selection(p_built_by text, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  r jsonb := public.homepage_rules();
  n int := greatest(1, least(20, coalesce((r ->> 'playlist_size')::int, 8)));
  v_min numeric := coalesce((r ->> 'min_score')::numeric, 0);
  v_cap_biz int := greatest(1, coalesce((r ->> 'max_per_business')::int, 1));
  v_cap_cat int := greatest(1, coalesce((r ->> 'max_per_category')::int, 2));
  v_cap_spon int := floor(n * least(1, greatest(0, coalesce((r ->> 'max_sponsored_share')::numeric, 0.3))));
  v_mix jsonb := r -> 'mix';
  v_target jsonb := '{}'::jsonb;
  v_picked uuid[] := '{}';
  v_pick jsonb := '[]'::jsonb;
  v_bc jsonb := '{}'::jsonb; v_cc jsonb := '{}'::jsonb; v_fc jsonb := '{}'::jsonb;
  v_spon int := 0;
  f text; t int; c record; v_ok boolean;
  v_ordered jsonb; v_ids uuid[]; v_actual jsonb; v_cur public.homepage_selections%ROWTYPE; v_new uuid;
  pass int;
BEGIN
  PERFORM public.homepage_require_admin();

  FOR f IN SELECT jsonb_object_keys(v_mix) LOOP
    v_target := v_target || jsonb_build_object(f, floor(n * coalesce((v_mix ->> f)::numeric, 0) / 100 + 0.5)::int);
  END LOOP;

  -- pass 1: pinned; pass 2: each family to its target; pass 3: fill by score.
  FOR pass IN 1..3 LOOP
    FOR c IN
      SELECT i.id, i.family, i.business_id, lower(coalesce(i.category, '')) AS cat, i.score, i.sponsored, i.pinned_position
        FROM public.homepage_items i
       WHERE i.status = 'approved' AND i.eligible
         AND (i.starts_at IS NULL OR i.starts_at <= now())
         AND (i.ends_at IS NULL OR i.ends_at > now())
         AND (i.score >= v_min OR i.pinned_position IS NOT NULL)
         AND (pass <> 1 OR i.pinned_position IS NOT NULL)
       ORDER BY CASE WHEN pass = 1 THEN i.pinned_position END NULLS LAST, i.score DESC, i.created_at, i.id
    LOOP
      EXIT WHEN cardinality(v_picked) >= n;
      CONTINUE WHEN c.id = ANY (v_picked);
      v_ok := true;
      IF pass > 1 THEN
        IF c.business_id IS NOT NULL AND coalesce((v_bc ->> c.business_id::text)::int, 0) >= v_cap_biz THEN v_ok := false; END IF;
        IF c.cat <> '' AND coalesce((v_cc ->> c.cat)::int, 0) >= v_cap_cat THEN v_ok := false; END IF;
        IF c.sponsored AND v_spon >= v_cap_spon THEN v_ok := false; END IF;
        IF pass = 2 AND coalesce((v_fc ->> c.family)::int, 0) >= coalesce((v_target ->> c.family)::int, 0) THEN v_ok := false; END IF;
      END IF;
      CONTINUE WHEN NOT v_ok;

      v_picked := v_picked || c.id;
      v_pick := v_pick || jsonb_build_object('item_id', c.id, 'family', c.family, 'score', c.score,
        'pinned', c.pinned_position,
        'why', CASE pass WHEN 1 THEN 'pinned' WHEN 2 THEN 'family share' ELSE 'filled by score' END);
      IF c.business_id IS NOT NULL THEN
        v_bc := v_bc || jsonb_build_object(c.business_id::text, coalesce((v_bc ->> c.business_id::text)::int, 0) + 1);
      END IF;
      IF c.cat <> '' THEN v_cc := v_cc || jsonb_build_object(c.cat, coalesce((v_cc ->> c.cat)::int, 0) + 1); END IF;
      v_fc := v_fc || jsonb_build_object(c.family, coalesce((v_fc ->> c.family)::int, 0) + 1);
      IF c.sponsored THEN v_spon := v_spon + 1; END IF;
    END LOOP;
  END LOOP;

  -- Order: pinned at their positions; the rest interleaved by family so two slides
  -- of the same kind rarely sit together (round robin, strongest family first).
  WITH e AS (
    SELECT x, (x ->> 'pinned')::int AS pin, x ->> 'family' AS fam, (x ->> 'score')::numeric AS sc
      FROM jsonb_array_elements(v_pick) x),
  ranked AS (
    SELECT x, pin, row_number() OVER (PARTITION BY fam ORDER BY sc DESC) AS rn,
           max(sc) OVER (PARTITION BY fam) AS famtop
      FROM e WHERE pin IS NULL),
  unpinned AS (
    SELECT x, row_number() OVER (ORDER BY rn, famtop DESC, x ->> 'item_id') AS seq FROM ranked),
  slots AS (
    SELECT x, pin::numeric - 0.5 AS k FROM e WHERE pin IS NOT NULL
    UNION ALL
    SELECT x, seq::numeric FROM unpinned)
  SELECT coalesce(jsonb_agg(x ORDER BY k), '[]'::jsonb) INTO v_ordered FROM slots;

  SELECT coalesce(array_agg((x ->> 'item_id')::uuid ORDER BY ord), '{}')
    INTO v_ids FROM jsonb_array_elements(v_ordered) WITH ORDINALITY AS t(x, ord);
  v_actual := v_fc;

  SELECT * INTO v_cur FROM public.homepage_selections WHERE is_current FOR UPDATE;
  IF FOUND AND v_cur.item_ids = v_ids THEN
    UPDATE public.homepage_selections SET checked_at = now() WHERE id = v_cur.id;
    RETURN jsonb_build_object('changed', false, 'selection_id', v_cur.id, 'items', cardinality(v_ids));
  END IF;

  UPDATE public.homepage_selections SET is_current = false WHERE is_current;
  INSERT INTO public.homepage_selections (is_current, item_ids, entries, mix_target, mix_actual, built_by, reason)
  VALUES (true, v_ids, v_ordered, v_target, v_actual, coalesce(p_built_by, 'unknown'), p_reason)
  RETURNING id INTO v_new;

  UPDATE public.homepage_items SET times_selected = times_selected + 1, last_selected_at = now()
   WHERE id = ANY (v_ids);

  PERFORM public.homepage_audit('homepage_selection_published', v_new::text,
    jsonb_build_object('built_by', p_built_by, 'reason', p_reason, 'items', v_ordered,
                       'mix_target', v_target, 'mix_actual', v_actual));
  RETURN jsonb_build_object('changed', true, 'selection_id', v_new, 'items', cardinality(v_ids),
                            'mix_target', v_target, 'mix_actual', v_actual);
END;
$fn$;

-- One full cycle: expire, discover, rescore, select. Idempotent.
-- p_force = true rebuilds even when auto_select is off (the admin "Rebuild now").
CREATE OR REPLACE FUNCTION public.homepage_refresh(p_force boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_exp int; v_disc jsonb; v_res int; v_sel jsonb := NULL;
  v_by text := CASE WHEN auth.uid() IS NULL THEN 'cron' ELSE 'admin' END;
BEGIN
  PERFORM public.homepage_require_admin();
  v_exp := public.homepage_expire();
  v_disc := public.homepage_discover();
  v_res := public.homepage_rescore();
  IF p_force OR coalesce((public.homepage_rules() ->> 'auto_select')::boolean, true) THEN
    v_sel := public.homepage_build_selection(v_by, CASE WHEN p_force THEN 'manual rebuild' ELSE 'scheduled refresh' END);
  END IF;
  RETURN jsonb_build_object('expired', v_exp, 'discovered', v_disc, 'rescored', v_res, 'selection', v_sel);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 8. Public read: the current playlist, re-filtered at read time so an item that
--    ended or was paused since the last build never shows.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.homepage_current()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT jsonb_build_object(
    'selection_id', s.id,
    'built_at', s.created_at,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', i.id, 'family', i.family, 'template', i.template,
               'media_kind', i.media_kind, 'media_url', i.media_url, 'poster_url', i.poster_url,
               'media_provider', i.media_provider, 'aspect', i.media_meta ->> 'aspect',
               'logo_url', i.logo_url, 'headline', i.headline, 'body', i.body,
               'cta_label', i.cta_label, 'cta_url', i.cta_url, 'location', i.location,
               'sponsored', i.sponsored, 'sponsor_label', CASE WHEN i.sponsored THEN i.sponsor_label END)
             ORDER BY t.ord)
        FROM unnest(s.item_ids) WITH ORDINALITY AS t(item_id, ord)
        JOIN public.homepage_items i ON i.id = t.item_id
       WHERE i.status = 'approved' AND i.eligible
         AND (i.starts_at IS NULL OR i.starts_at <= now())
         AND (i.ends_at IS NULL OR i.ends_at > now())), '[]'::jsonb))
    FROM public.homepage_selections s WHERE s.is_current
  UNION ALL
  SELECT jsonb_build_object('selection_id', NULL, 'built_at', NULL, 'items', '[]'::jsonb)
   WHERE NOT EXISTS (SELECT 1 FROM public.homepage_selections WHERE is_current)
  LIMIT 1;
$fn$;

-- ---------------------------------------------------------------------------
-- 9. Admin: save an item, change its status, pin it, save the rules.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.homepage_save_item(p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_origin text := coalesce(nullif(p ->> 'origin', ''), 'admin');
  v_old public.homepage_items%ROWTYPE;
BEGIN
  PERFORM public.homepage_require_admin();
  IF v_origin NOT IN ('admin','ai_draft','external_url') THEN
    RAISE EXCEPTION 'Origin % cannot be saved here', v_origin USING errcode = '22023';
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.homepage_items
      (family, source_kind, source_id, business_id, template, media_kind, media_url, poster_url, media_provider,
       media_meta, logo_url, headline, body, cta_label, cta_url, category, location, country_code,
       sponsored, sponsor_label, origin, status, starts_at, ends_at, priority, editorial_weight, source_url, created_by)
    VALUES
      (coalesce(p ->> 'family', 'announcement'), coalesce(p ->> 'source_kind', 'manual'), nullif(p ->> 'source_id', ''),
       nullif(p ->> 'business_id', '')::uuid, coalesce(p ->> 'template', 'image_banner'),
       coalesce(p ->> 'media_kind', 'none'), nullif(p ->> 'media_url', ''), nullif(p ->> 'poster_url', ''),
       nullif(p ->> 'media_provider', ''), coalesce(p -> 'media_meta', '{}'::jsonb), nullif(p ->> 'logo_url', ''),
       btrim(coalesce(p ->> 'headline', '')), nullif(p ->> 'body', ''), nullif(p ->> 'cta_label', ''),
       nullif(p ->> 'cta_url', ''), nullif(p ->> 'category', ''), nullif(p ->> 'location', ''),
       nullif(p ->> 'country_code', ''), coalesce((p ->> 'sponsored')::boolean, false), nullif(p ->> 'sponsor_label', ''),
       v_origin, 'pending', nullif(p ->> 'starts_at', '')::timestamptz, nullif(p ->> 'ends_at', '')::timestamptz,
       coalesce((p ->> 'priority')::int, 0), coalesce((p ->> 'editorial_weight')::int, 0),
       nullif(p ->> 'source_url', ''), auth.uid())
    RETURNING id INTO v_id;
    PERFORM public.homepage_audit('homepage_item_created', v_id::text, p);
  ELSE
    SELECT * INTO v_old FROM public.homepage_items WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No such homepage item' USING errcode = 'P0002'; END IF;
    UPDATE public.homepage_items SET
      family = coalesce(p ->> 'family', family),
      template = coalesce(p ->> 'template', template),
      media_kind = coalesce(p ->> 'media_kind', media_kind),
      media_url = CASE WHEN p ? 'media_url' THEN nullif(p ->> 'media_url', '') ELSE media_url END,
      poster_url = CASE WHEN p ? 'poster_url' THEN nullif(p ->> 'poster_url', '') ELSE poster_url END,
      media_provider = CASE WHEN p ? 'media_provider' THEN nullif(p ->> 'media_provider', '') ELSE media_provider END,
      media_meta = coalesce(p -> 'media_meta', media_meta),
      logo_url = CASE WHEN p ? 'logo_url' THEN nullif(p ->> 'logo_url', '') ELSE logo_url END,
      headline = coalesce(btrim(p ->> 'headline'), headline),
      body = CASE WHEN p ? 'body' THEN nullif(p ->> 'body', '') ELSE body END,
      cta_label = CASE WHEN p ? 'cta_label' THEN nullif(p ->> 'cta_label', '') ELSE cta_label END,
      cta_url = CASE WHEN p ? 'cta_url' THEN nullif(p ->> 'cta_url', '') ELSE cta_url END,
      category = CASE WHEN p ? 'category' THEN nullif(p ->> 'category', '') ELSE category END,
      location = CASE WHEN p ? 'location' THEN nullif(p ->> 'location', '') ELSE location END,
      sponsored = coalesce((p ->> 'sponsored')::boolean, sponsored),
      sponsor_label = CASE WHEN p ? 'sponsor_label' THEN nullif(p ->> 'sponsor_label', '') ELSE sponsor_label END,
      starts_at = CASE WHEN p ? 'starts_at' THEN nullif(p ->> 'starts_at', '')::timestamptz ELSE starts_at END,
      ends_at = CASE WHEN p ? 'ends_at' THEN nullif(p ->> 'ends_at', '')::timestamptz ELSE ends_at END,
      priority = coalesce((p ->> 'priority')::int, priority),
      editorial_weight = coalesce((p ->> 'editorial_weight')::int, editorial_weight),
      -- An admin edit takes the copy out of the engine's hands for good.
      auto_managed = false,
      updated_at = now()
     WHERE id = v_id;
    -- Turning on sponsorship, or rewriting an approved item, sends it back to review.
    IF v_old.status = 'approved' AND (coalesce((p ->> 'sponsored')::boolean, v_old.sponsored) AND NOT v_old.sponsored) THEN
      UPDATE public.homepage_items SET status = 'pending', approved_by = NULL, approved_at = NULL WHERE id = v_id;
    END IF;
    PERFORM public.homepage_audit('homepage_item_edited', v_id::text, p);
  END IF;

  UPDATE public.homepage_items h
     SET ineligible_reason = public.homepage_ineligible_reason(h),
         eligible = public.homepage_ineligible_reason(h) IS NULL
   WHERE h.id = v_id;
  RETURN v_id;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.homepage_set_status(p_id uuid, p_action text, p_note text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  i public.homepage_items%ROWTYPE;
  v_why text;
  v_new text;
BEGIN
  PERFORM public.homepage_require_admin();
  SELECT * INTO i FROM public.homepage_items WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such homepage item' USING errcode = 'P0002'; END IF;

  v_new := CASE p_action
    WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected' WHEN 'pause' THEN 'paused'
    WHEN 'resume' THEN 'approved' WHEN 'expire' THEN 'expired' WHEN 'archive' THEN 'archived'
    ELSE NULL END;
  IF v_new IS NULL THEN RAISE EXCEPTION 'Unknown action %', p_action USING errcode = '22023'; END IF;

  IF v_new = 'approved' THEN
    IF i.status NOT IN ('pending','paused','approved') THEN
      RAISE EXCEPTION 'A % item cannot be approved', i.status USING errcode = '22023';
    END IF;
    v_why := public.homepage_ineligible_reason(i);
    IF v_why IS NOT NULL THEN
      RAISE EXCEPTION 'Not eligible: %', v_why USING errcode = '22023';
    END IF;
  END IF;

  UPDATE public.homepage_items SET
    status = v_new,
    review_note = coalesce(p_note, review_note),
    approved_by = CASE WHEN v_new = 'approved' THEN coalesce(auth.uid(), approved_by) ELSE approved_by END,
    approved_at = CASE WHEN v_new = 'approved' AND i.status <> 'approved' THEN now() ELSE approved_at END,
    eligible = CASE WHEN v_new = 'approved' THEN true ELSE eligible END,
    ineligible_reason = CASE WHEN v_new = 'approved' THEN NULL ELSE ineligible_reason END,
    pinned_position = CASE WHEN v_new IN ('rejected','expired','archived') THEN NULL ELSE pinned_position END,
    updated_at = now()
   WHERE id = p_id;

  PERFORM public.homepage_audit('homepage_item_' || p_action, p_id::text,
    jsonb_build_object('from', i.status, 'to', v_new, 'note', p_note));
  RETURN v_new;
END;
$fn$;

-- Pin to a position (1 = first slide), or NULL to unpin. "Feature now" is pin 1
-- followed by homepage_refresh(true).
CREATE OR REPLACE FUNCTION public.homepage_pin(p_id uuid, p_position int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  PERFORM public.homepage_require_admin();
  IF p_position IS NOT NULL AND (p_position < 1 OR p_position > 20) THEN
    RAISE EXCEPTION 'Position must be 1 to 20' USING errcode = '22023';
  END IF;
  IF p_position IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.homepage_items WHERE id = p_id AND status = 'approved') THEN
    RAISE EXCEPTION 'Only an approved item can be pinned' USING errcode = '22023';
  END IF;
  -- One item per position: whoever held it is unpinned.
  IF p_position IS NOT NULL THEN
    UPDATE public.homepage_items SET pinned_position = NULL, updated_at = now()
     WHERE pinned_position = p_position AND id <> p_id;
  END IF;
  UPDATE public.homepage_items SET pinned_position = p_position, updated_at = now() WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such homepage item' USING errcode = 'P0002'; END IF;
  PERFORM public.homepage_audit('homepage_item_pinned', p_id::text, jsonb_build_object('position', p_position));
END;
$fn$;

CREATE OR REPLACE FUNCTION public.homepage_save_rules(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_merged jsonb;
  v_sum numeric := 0;
  k text;
BEGIN
  PERFORM public.homepage_require_admin();
  IF jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'Rules must be an object' USING errcode = '22023'; END IF;

  v_merged := public.homepage_rules() || (p - 'mix' - 'weights')
    || jsonb_build_object('mix', public.homepage_rules() -> 'mix' || coalesce(p -> 'mix', '{}'::jsonb),
                          'weights', public.homepage_rules() -> 'weights' || coalesce(p -> 'weights', '{}'::jsonb));

  FOR k IN SELECT jsonb_object_keys(v_merged -> 'mix') LOOP
    IF k NOT IN ('business','campaign','product','opportunity','creative','announcement','editorial') THEN
      RAISE EXCEPTION 'Unknown family %', k USING errcode = '22023';
    END IF;
    IF (v_merged -> 'mix' ->> k)::numeric < 0 THEN RAISE EXCEPTION 'Mix shares cannot be negative' USING errcode = '22023'; END IF;
    v_sum := v_sum + (v_merged -> 'mix' ->> k)::numeric;
  END LOOP;
  IF v_sum <> 100 THEN RAISE EXCEPTION 'Mix shares must add up to 100 (got %)', v_sum USING errcode = '22023'; END IF;

  FOR k IN SELECT jsonb_object_keys(v_merged -> 'weights') LOOP
    IF (v_merged -> 'weights' ->> k)::numeric NOT BETWEEN 0 AND 100 THEN
      RAISE EXCEPTION 'Weight % must be 0 to 100', k USING errcode = '22023';
    END IF;
  END LOOP;

  IF (v_merged ->> 'playlist_size')::int NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Playlist size must be 1 to 20' USING errcode = '22023'; END IF;
  IF (v_merged ->> 'refresh_minutes')::int NOT BETWEEN 15 AND 1440 THEN RAISE EXCEPTION 'Refresh must be 15 to 1440 minutes' USING errcode = '22023'; END IF;
  IF (v_merged ->> 'max_per_business')::int < 1 OR (v_merged ->> 'max_per_category')::int < 1 THEN
    RAISE EXCEPTION 'Caps must be at least 1' USING errcode = '22023';
  END IF;
  IF (v_merged ->> 'max_sponsored_share')::numeric NOT BETWEEN 0 AND 1 THEN
    RAISE EXCEPTION 'Sponsored share must be 0 to 1' USING errcode = '22023';
  END IF;
  PERFORM (v_merged ->> 'auto_select')::boolean;
  PERFORM (v_merged ->> 'min_score')::numeric;

  INSERT INTO public.site_settings (key, value, updated_at, updated_by)
  VALUES ('homepage_engine', v_merged, now(), auth.uid())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = auth.uid();
  PERFORM public.homepage_audit('homepage_rules_saved', NULL, v_merged);
  RETURN v_merged;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 10. Grants
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.homepage_rules() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.homepage_rules() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.homepage_require_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.homepage_audit(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.homepage_ineligible_reason(public.homepage_items) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.homepage_ineligible_reason(public.homepage_items) TO authenticated;
REVOKE ALL ON FUNCTION public.homepage_compute_score(public.homepage_items, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.homepage_compute_score(public.homepage_items, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.homepage_rescore() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.homepage_discover() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.homepage_expire() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.homepage_build_selection(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.homepage_refresh(boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.homepage_save_item(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.homepage_set_status(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.homepage_pin(uuid, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.homepage_save_rules(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.homepage_rescore(), public.homepage_discover(), public.homepage_expire(),
  public.homepage_build_selection(text, text), public.homepage_refresh(boolean), public.homepage_save_item(jsonb),
  public.homepage_set_status(uuid, text, text), public.homepage_pin(uuid, int), public.homepage_save_rules(jsonb)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.homepage_current() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.homepage_current() TO anon, authenticated, service_role;

COMMIT;
