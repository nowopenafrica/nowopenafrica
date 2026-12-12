-- Promote 2.0: automatic discovery from real data (founder request 2026-12-12,
-- "automatic add new sources and placements from real data", option "Build
-- both, hidden").
--
-- ADDITIVE ONLY. New table starts empty; promote_sources gains one nullable
-- column; no existing row changes.
--
-- 1. Discovered sites (hidden). A weekly job (promote-discover edge function)
--    reads advertising structures mapped in OpenStreetMap (ODbL 1.0, credit
--    "© OpenStreetMap contributors") for the launch areas and records them
--    here. This table is admin-only: nothing here is a placement, nothing is
--    public, and nothing implies NowOpen may sell the site. An admin can
--    dismiss a site, or list it as an ownerless placement (lifecycle
--    'discovered', provenance 'unverified_import'), which can only be
--    enquired about, never quoted, until its media owner claims it.
--
-- 2. Prospect sources. A weekly sweep adds businesses in NowOpen's own
--    directory that look like outdoor-advertising companies to
--    promote_sources as prospects (kind 'unknown', status 'awaiting_access'):
--    people to invite to become media owners. No inventory is created.
--    Matching is deliberately narrow (advertising, billboard, outdoor,
--    signage, out-of-home); "media" alone is too broad (news outlets).
--    Businesses owned by NowOpen admins are skipped.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Discovered sites
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_discovered_sites (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source        text NOT NULL CHECK (source IN ('openstreetmap')),
  external_id   text NOT NULL CHECK (external_id ~ '^osm:(node|way|relation)/[0-9]+$'),
  area          text NOT NULL,
  country_code  text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  latitude      numeric(9,6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude     numeric(9,6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  site_kind     text,
  name          text,
  operator      text,
  tags          jsonb NOT NULL DEFAULT '{}'::jsonb,
  licence       text NOT NULL DEFAULT 'ODbL 1.0, © OpenStreetMap contributors',
  status        text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'dismissed', 'listed')),
  advert_id     uuid REFERENCES public.advertisements(id) ON DELETE SET NULL,
  note          text,
  reviewed_by   uuid,
  reviewed_at   timestamptz,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  gone_at       timestamptz,
  UNIQUE (source, external_id),
  CHECK (status <> 'listed' OR advert_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS promote_discovered_sites_area_idx ON public.promote_discovered_sites (area, status);

ALTER TABLE public.promote_discovered_sites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read discovered sites" ON public.promote_discovered_sites;
CREATE POLICY "Admins read discovered sites" ON public.promote_discovered_sites FOR SELECT USING (public.is_admin());
REVOKE ALL ON public.promote_discovered_sites FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.promote_discovered_sites FROM authenticated;
GRANT SELECT ON public.promote_discovered_sites TO authenticated;

-- Records one area's sites from one completed fetch. Service role only (the
-- edge function). A site missing from a complete fetch is marked gone, never
-- deleted; one that reappears is un-gone. An empty fetch marks nothing gone
-- (an outage must not look like every billboard coming down).
CREATE OR REPLACE FUNCTION public.promote_record_discovered(p_source text, p_area text, p_country text, p_records jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_new int := 0;
  v_gone int := 0;
  v_inserted boolean;
  r jsonb;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Not allowed' USING errcode = '42501';
  END IF;
  IF jsonb_typeof(p_records) <> 'array' THEN
    RAISE EXCEPTION 'records must be an array' USING errcode = '22023';
  END IF;
  IF jsonb_array_length(p_records) > 5000 THEN
    RAISE EXCEPTION 'At most 5000 sites per area' USING errcode = '22023';
  END IF;

  FOR r IN SELECT * FROM jsonb_array_elements(p_records) LOOP
    INSERT INTO public.promote_discovered_sites AS d
      (source, external_id, area, country_code, latitude, longitude, site_kind, name, operator, tags)
    VALUES (p_source, r ->> 'external_id', p_area, p_country, (r ->> 'lat')::numeric, (r ->> 'lon')::numeric,
            left(nullif(r ->> 'kind', ''), 60), left(nullif(r ->> 'name', ''), 200), left(nullif(r ->> 'operator', ''), 200),
            coalesce(r -> 'tags', '{}'::jsonb))
    ON CONFLICT (source, external_id) DO UPDATE SET
      latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, site_kind = EXCLUDED.site_kind,
      name = EXCLUDED.name, operator = EXCLUDED.operator, tags = EXCLUDED.tags,
      last_seen_at = now(), gone_at = NULL
    RETURNING (xmax = 0) INTO v_inserted;
    IF v_inserted THEN v_new := v_new + 1; END IF;
  END LOOP;

  IF jsonb_array_length(p_records) > 0 THEN
    WITH g AS (
      UPDATE public.promote_discovered_sites SET gone_at = now()
       WHERE source = p_source AND area = p_area AND gone_at IS NULL
         AND NOT (external_id IN (SELECT e ->> 'external_id' FROM jsonb_array_elements(p_records) e))
      RETURNING 1)
    SELECT count(*) INTO v_gone FROM g;
  END IF;

  RETURN jsonb_build_object('area', p_area, 'fetched', jsonb_array_length(p_records), 'new', v_new, 'gone', v_gone);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_dismiss_discovered(p_site_id uuid, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  UPDATE public.promote_discovered_sites
     SET status = 'dismissed', note = left(nullif(btrim(p_note), ''), 500), reviewed_by = auth.uid(), reviewed_at = now()
   WHERE id = p_site_id AND status = 'new';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only a new site can be dismissed' USING errcode = '22023';
  END IF;
END;
$fn$;

-- Admin: list a discovered site as an ownerless placement. It shows with its
-- map position and "not offered by its owner"; it can be enquired about and
-- claimed, never quoted (promote_request_quote needs an owner).
CREATE OR REPLACE FUNCTION public.promote_list_discovered(p_site_id uuid, p_title text, p_location text, p_currency text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  s public.promote_discovered_sites%ROWTYPE;
  v_id uuid;
  v_type text;
BEGIN
  IF NOT coalesce(public.is_admin(), false) THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO s FROM public.promote_discovered_sites WHERE id = p_site_id FOR UPDATE;
  IF NOT FOUND OR s.status <> 'new' THEN
    RAISE EXCEPTION 'Only a new discovered site can be listed' USING errcode = '22023';
  END IF;
  IF s.gone_at IS NOT NULL THEN
    RAISE EXCEPTION 'This site is no longer on the map' USING errcode = '22023';
  END IF;
  IF nullif(btrim(p_title), '') IS NULL OR nullif(btrim(p_location), '') IS NULL THEN
    RAISE EXCEPTION 'Give the placement a title and a location' USING errcode = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.promote_currencies WHERE code = p_currency) THEN
    RAISE EXCEPTION 'Unknown currency %', p_currency USING errcode = '22023';
  END IF;
  v_type := CASE s.site_kind WHEN 'billboard' THEN 'Billboard' WHEN 'screen' THEN 'Digital Screen'
                             WHEN 'column' THEN 'Advertising Column' WHEN 'poster_box' THEN 'Poster Site'
                             ELSE 'Billboard' END;

  INSERT INTO public.advertisements (title, type, category, location, country_code, city, currency, lifecycle, provenance,
                                     latitude, longitude, geo_precision, description)
  VALUES (left(btrim(p_title), 200), v_type, v_type, left(btrim(p_location), 200), s.country_code,
          nullif(btrim(split_part(p_location, ',', 1)), ''), p_currency, 'discovered', 'unverified_import',
          s.latitude, s.longitude, 'exact',
          'Mapped in OpenStreetMap (© OpenStreetMap contributors, ODbL). Its media owner has not listed it on NowOpen: size, price and availability are not known.')
  RETURNING id INTO v_id;

  UPDATE public.promote_discovered_sites
     SET status = 'listed', advert_id = v_id, reviewed_by = auth.uid(), reviewed_at = now()
   WHERE id = s.id;
  RETURN v_id;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 2. Prospect sources from NowOpen's own directory
-- ---------------------------------------------------------------------------

ALTER TABLE public.promote_sources
  ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS promote_sources_business_uniq ON public.promote_sources (business_id) WHERE business_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.promote_discover_prospects()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_n int;
BEGIN
  -- pg_cron runs as postgres with no request claims; any API caller has claims.
  IF NOT coalesce(public.is_admin() OR auth.role() = 'service_role', false)
     AND NOT (session_user IN ('postgres', 'supabase_admin') AND coalesce(auth.role(), '') = '') THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  WITH c AS (
    SELECT b.id, btrim(b.name) AS name, nullif(btrim(b.website), '') AS website, b.category, b.location
      FROM public.businesses b
     WHERE nullif(btrim(b.name), '') IS NOT NULL
       AND (b.category ILIKE ANY (ARRAY['%advertis%', '%billboard%', '%outdoor%', '%signage%'])
            OR b.name ILIKE ANY (ARRAY['%billboard%', '%outdoor advert%', '%outdoor media%', '%out-of-home%', '%out of home%',
                                        '%signage%', '%advertising%', '%ad placement%']))
       AND NOT EXISTS (SELECT 1 FROM public.media_owners o WHERE o.business_id = b.id)
       AND NOT EXISTS (SELECT 1 FROM public.promote_sources s WHERE s.business_id = b.id)
       AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id::text = b.user_id::text AND u.role = 'admin')
  ), ins AS (
    INSERT INTO public.promote_sources (name, kind, status, access_requirements, website, business_id, config)
    SELECT c.name, 'unknown', 'awaiting_access',
           'Prospect found in the NowOpen directory (' || coalesce(c.category, 'no category') || coalesce(', ' || c.location, '')
             || '). Not a partner: invite them to turn on Media owner mode and list their own placements.',
           CASE WHEN c.website ~ '^https://[^/\s]+' THEN c.website END, c.id,
           jsonb_build_object('prospect', true, 'found_by', 'promote_discover_prospects', 'found_at', now())
      FROM c
    ON CONFLICT DO NOTHING
    RETURNING 1)
  SELECT count(*) INTO v_n FROM ins;
  RETURN jsonb_build_object('added', v_n);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. Schedule
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.tick_promote_discover()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE v_url text; v_key text; v_anon text; v_id bigint;
BEGIN
  SELECT value INTO v_url  FROM public.private_config WHERE key = 'promote_discover_endpoint';
  SELECT value INTO v_key  FROM public.private_config WHERE key = 'automation_secret';
  SELECT value INTO v_anon FROM public.private_config WHERE key = 'anon_key';
  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE NOTICE 'tick_promote_discover: promote_discover_endpoint or automation_secret not configured.';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := v_url, body := '{"mode":"osm"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || coalesce(v_anon, ''),
                                  'x-automation-key', v_key),
    timeout_milliseconds := 55000) INTO v_id;
  RETURN v_id;
END;
$fn$;

INSERT INTO public.private_config (key, value, updated_at)
SELECT 'promote_discover_endpoint', replace(value, '/promote-sync', '/promote-discover'), now()
  FROM public.private_config WHERE key = 'promote_sync_endpoint'
ON CONFLICT (key) DO NOTHING;

REVOKE ALL ON FUNCTION public.promote_record_discovered(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promote_record_discovered(text, text, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.promote_dismiss_discovered(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_dismiss_discovered(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.promote_list_discovered(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_list_discovered(uuid, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.promote_discover_prospects() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_discover_prospects() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.tick_promote_discover() FROM PUBLIC, anon, authenticated;

DO $$ BEGIN PERFORM cron.unschedule('nowopen-promote-discover'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
DO $$ BEGIN PERFORM cron.unschedule('nowopen-promote-prospects'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('nowopen-promote-discover', '20 3 * * 1', $cron$select public.tick_promote_discover();$cron$);
SELECT cron.schedule('nowopen-promote-prospects', '35 3 * * 1', $cron$select public.promote_discover_prospects();$cron$);

COMMIT;
