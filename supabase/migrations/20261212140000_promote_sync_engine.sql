-- Promote 2.0, Phase 3: the sync engine.
-- Spec: docs/promote-2.0/PHASE1_ASSESSMENT.md section 6 (Phase 3).
-- Builds on 20261212120000_promote_inventory_foundation.sql (sources, runs,
-- events, source records).
--
-- ADDITIVE ONLY. No existing row is changed. promote_sources keeps its six
-- rows; none is active, so after this migration the scheduler has nothing to
-- call and calls nothing.
--
-- How a sync works (every step is in this database, so it is one audited
-- path whether the records came from a scheduled feed or an admin upload):
--
--   promote_begin_run(source, trigger, idempotency_key)
--       one run per key: calling again with the same key returns the same
--       run, so a retried request never imports twice
--   promote_stage_records(run, records, full_snapshot)
--       every record is validated and written to promote_staged_records
--       with what WOULD happen (create, update, unchanged, hold, reject).
--       Nothing touches advertisements yet. Uploads stop here for review.
--   promote_apply_run(run)
--       applies the staged plan: creates (always pending_review, never
--       listed straight from a feed), updates, availability, removals.
--       Price swings over 50% are held for a person, not applied.
--   promote_fail_run(run, error)
--       backoff 5, 10, 20, 40 min ... capped at 6 h; the 5th failure is
--       dead (dead letter, kept for inspection); 3 failures in a row mark
--       the source failing
--   promote_due_sources()   what the edge function should fetch now
--   promote_stale_sweep()   daily: active sources with no success inside
--                           their freshness window become 'failing'
--   tick_promote_sync()     pg_cron every 15 min; calls the promote-sync
--                           edge function ONLY when a source is due
--
-- Trust rules kept:
--   * a source must be 'active' and linked to a media owner that is not
--     rejected before anything is applied; directory references and
--     prospects (every seeded row) can never be applied
--   * a feed never lists a placement: new rows are pending_review and an
--     admin approves them with admin_review_placement
--   * availability from a feed is method 'feed', attributed to the source's
--     media owner, and expires on the medium's freshness window like every
--     other confirmation
--   * a record missing from a full snapshot is marked removed and its
--     availability recorded as unavailable; nothing is archived or deleted
--   * secret_name must be a PROMOTE_FEED_* edge-function secret, so a source
--     row can never point the fetcher at the service key

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Small schema additions
-- ---------------------------------------------------------------------------

-- Availability may now come from a provider's own feed.
ALTER TABLE public.placement_availability DROP CONSTRAINT IF EXISTS placement_availability_method_check;
ALTER TABLE public.placement_availability ADD CONSTRAINT placement_availability_method_check
  CHECK (method IN ('portal', 'email', 'phone', 'document', 'admin', 'feed'));

-- The fetcher reads Deno.env.get(secret_name). Only PROMOTE_FEED_* names, so
-- an admin typo or a hostile row cannot make it send SUPABASE_SERVICE_ROLE_KEY
-- to a provider. Every live row has secret_name NULL.
ALTER TABLE public.promote_sources DROP CONSTRAINT IF EXISTS promote_sources_secret_name_check;
ALTER TABLE public.promote_sources ADD CONSTRAINT promote_sources_secret_name_check
  CHECK (secret_name IS NULL OR secret_name ~ '^PROMOTE_FEED_[A-Z0-9_]{2,60}$');
COMMENT ON COLUMN public.promote_sources.secret_name IS
  'Name of an edge-function secret (PROMOTE_FEED_*) holding this provider''s credential. Never the credential itself.';

-- Feed URLs must be https. Checked again by the fetcher (private hosts refused).
ALTER TABLE public.promote_sources DROP CONSTRAINT IF EXISTS promote_sources_feed_url_check;
ALTER TABLE public.promote_sources ADD CONSTRAINT promote_sources_feed_url_check
  CHECK (config ->> 'url' IS NULL OR config ->> 'url' ~ '^https://[^/\s]+');

ALTER TABLE public.promote_sync_runs ADD COLUMN IF NOT EXISTS full_snapshot boolean NOT NULL DEFAULT false;
ALTER TABLE public.promote_sync_runs ADD COLUMN IF NOT EXISTS file_name text;
ALTER TABLE public.promote_sync_runs DROP CONSTRAINT IF EXISTS promote_sync_runs_status_check;
ALTER TABLE public.promote_sync_runs ADD CONSTRAINT promote_sync_runs_status_check
  CHECK (status IN ('queued', 'running', 'staged', 'succeeded', 'failed', 'dead', 'discarded'));

-- Removal is an event the stale sweep and feeds can raise; 'held' marks a
-- change kept back for a person.
ALTER TABLE public.promote_sync_events DROP CONSTRAINT IF EXISTS promote_sync_events_kind_check;
ALTER TABLE public.promote_sync_events ADD CONSTRAINT promote_sync_events_kind_check
  CHECK (kind IN ('created', 'updated', 'price_changed', 'availability_changed', 'removed',
                  'duplicate_suspected', 'rejected_row', 'suspicious_change', 'unchanged_batch'));

-- ---------------------------------------------------------------------------
-- 2. Staged records
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_staged_records (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id       uuid NOT NULL REFERENCES public.promote_sync_runs(id) ON DELETE CASCADE,
  row_number   int NOT NULL CHECK (row_number >= 1),
  external_id  text,
  payload      jsonb NOT NULL,
  content_hash text,
  -- What applying this record does, decided at staging time.
  plan         text NOT NULL CHECK (plan IN ('create', 'update', 'unchanged', 'hold', 'reject')),
  advert_id    uuid REFERENCES public.advertisements(id) ON DELETE SET NULL,
  reasons      text[] NOT NULL DEFAULT '{}',
  applied_at   timestamptz,
  outcome      text CHECK (outcome IS NULL OR outcome IN
                 ('created', 'updated', 'unchanged', 'held', 'rejected')),
  UNIQUE (run_id, row_number)
);
CREATE INDEX IF NOT EXISTS promote_staged_records_run_idx ON public.promote_staged_records (run_id, plan);

ALTER TABLE public.promote_staged_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read promote staged records" ON public.promote_staged_records;
CREATE POLICY "Admins read promote staged records" ON public.promote_staged_records
  FOR SELECT USING (public.is_admin());
-- Writes only through the functions below (SECURITY DEFINER).

-- ---------------------------------------------------------------------------
-- 3. Helpers
-- ---------------------------------------------------------------------------

-- Admin in the browser, or the edge function's service role. Nobody else.
CREATE OR REPLACE FUNCTION public.promote_sync_caller_ok()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  -- coalesce: a NULL would skip an IF NOT and let the caller through.
  SELECT coalesce(public.is_admin() OR auth.role() = 'service_role', false);
$fn$;

-- The legacy category the rest of the site groups by (and the freshness
-- window keys on). Precise type lives in subcategory_code; this only decides
-- the medium tab. No match -> the subcategory's own name, and the stamp
-- trigger then uses the strictest window (7 days).
CREATE OR REPLACE FUNCTION public.promote_legacy_category(p_subcategory text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $fn$
  SELECT CASE
    WHEN p_subcategory IN ('digital_led_billboard', 'indoor_digital_screen', 'shopping_centre_screen',
                           'elevator_advertising', 'venue_screen') THEN 'Digital Screen'
    WHEN p_subcategory = 'mall_advertising' THEN 'Mall Media'
    WHEN p_subcategory IN ('airport_advertising', 'airport_shuttle') THEN 'Airport'
    WHEN p_subcategory IN ('lamppost', 'street_furniture', 'bus_shelter', 'pedestrian_bridge') THEN 'Street Furniture'
    WHEN p_subcategory IN ('stadium', 'sports_venue') THEN 'Stadium'
    WHEN p_subcategory IN ('vehicle_exterior_wrap', 'vehicle_interior', 'taxi_branding', 'ride_hailing_vehicle',
                           'delivery_vehicle', 'truck', 'trailer', 'motorcycle') THEN 'Vehicle Wrap'
    ELSE (SELECT CASE f.code
                   WHEN 'outdoor' THEN 'Billboard'
                   WHEN 'transport' THEN 'Transit'
                   WHEN 'television' THEN 'Television'
                   WHEN 'radio' THEN 'Radio'
                   WHEN 'print' THEN 'Print'
                   WHEN 'digital' THEN 'Online'
                   ELSE s.name END
            FROM public.promote_media_subcategories s
            JOIN public.promote_media_families f ON f.code = s.family_code
           WHERE s.code = p_subcategory)
  END;
$fn$;

-- One record's problems, in words. Empty array = valid. Mirrors
-- validateRecord in supabase/functions/_shared/promoteFeed.ts; this one is
-- the authority.
CREATE OR REPLACE FUNCTION public.promote_record_problems(r jsonb)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $fn$
DECLARE
  p text[] := '{}';
  v_num numeric;
  k text;
  v_img text;
BEGIN
  IF r IS NULL OR jsonb_typeof(r) <> 'object' THEN
    RETURN ARRAY['not an object'];
  END IF;
  IF nullif(btrim(r ->> 'external_id'), '') IS NULL THEN p := array_append(p, ('external_id is missing')::text); END IF;
  IF nullif(btrim(r ->> 'title'), '') IS NULL THEN p := array_append(p, ('title is missing')::text); END IF;
  IF nullif(btrim(r ->> 'city'), '') IS NULL THEN p := array_append(p, ('city is missing')::text);
  ELSIF position(',' IN r ->> 'city') > 0 THEN p := array_append(p, ('city must be the city on its own')::text);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.promote_media_subcategories s
                  WHERE s.code = r ->> 'subcategory_code' AND s.active) THEN
    p := array_append(p, (('unknown subcategory_code ' || coalesce(r ->> 'subcategory_code', '(blank)')))::text);
  END IF;
  IF public.placement_country_name(upper(coalesce(r ->> 'country_code', ''))) IS NULL THEN
    p := array_append(p, (('country not listed yet: ' || coalesce(r ->> 'country_code', '(blank)')))::text);
  END IF;
  IF r ? 'currency' AND NOT EXISTS (SELECT 1 FROM public.promote_currencies c WHERE c.code = upper(r ->> 'currency')) THEN
    p := array_append(p, (('unknown currency ' || coalesce(r ->> 'currency', '')))::text);
  END IF;
  IF (r ->> 'rate_amount') IS NOT NULL AND nullif(r ->> 'rate_period', '') IS NULL THEN
    p := array_append(p, ('rate_amount needs rate_period')::text);
  END IF;
  IF (r ->> 'rate_period') IS NOT NULL
     AND (r ->> 'rate_period') NOT IN ('day', 'week', 'month', 'spot', 'insertion', 'campaign') THEN
    p := array_append(p, (('unknown rate_period ' || (r ->> 'rate_period')))::text);
  END IF;
  FOREACH k IN ARRAY ARRAY['rate_amount', 'production_cost_amount', 'installation_cost_amount'] LOOP
    IF (r ->> k) IS NOT NULL THEN
      BEGIN
        v_num := (r ->> k)::numeric;
        IF v_num < 0 THEN p := array_append(p, ((k || ' is negative'))::text); END IF;
      EXCEPTION WHEN others THEN
        p := array_append(p, ((k || ' is not a number'))::text);
      END;
    END IF;
  END LOOP;
  IF ((r ->> 'latitude') IS NULL) <> ((r ->> 'longitude') IS NULL) THEN
    p := array_append(p, ('latitude and longitude come together')::text);
  ELSIF (r ->> 'latitude') IS NOT NULL THEN
    BEGIN
      IF abs((r ->> 'latitude')::numeric) > 90 OR abs((r ->> 'longitude')::numeric) > 180 THEN
        p := array_append(p, ('coordinates out of range')::text);
      END IF;
      IF coalesce(r ->> 'geo_precision', '') NOT IN ('exact', 'street', 'district', 'city') THEN
        p := array_append(p, ('coordinates need geo_precision (exact, street, district or city)')::text);
      END IF;
    EXCEPTION WHEN others THEN
      p := array_append(p, ('coordinates are not numbers')::text);
    END;
  END IF;
  IF jsonb_typeof(r -> 'image_urls') = 'array' THEN
    FOR v_img IN SELECT jsonb_array_elements_text(r -> 'image_urls') LOOP
      IF v_img !~ '^https://' THEN p := array_append(p, ('image URLs must be https')::text);
      ELSIF public.is_stock_image_url(v_img) THEN p := array_append(p, ('stock photo: a photo of the actual site is required')::text);
      END IF;
    END LOOP;
  END IF;
  IF r -> 'availability' IS NOT NULL AND jsonb_typeof(r -> 'availability') = 'object'
     AND coalesce(r -> 'availability' ->> 'status', '') NOT IN ('available', 'booked', 'unavailable', 'maintenance') THEN
    p := array_append(p, ('availability.status must be available, booked, unavailable or maintenance')::text);
  END IF;
  RETURN p;
END;
$fn$;

-- Same-site or same-name placements already on file, other than p_except.
CREATE OR REPLACE FUNCTION public.promote_find_duplicate(r jsonb, p_except uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT a.id
    FROM public.advertisements a
   WHERE a.lifecycle NOT IN ('rejected', 'archived')
     AND a.id IS DISTINCT FROM p_except
     AND (
       ((r ->> 'latitude') IS NOT NULL AND a.latitude IS NOT NULL
        AND a.subcategory_code IS NOT DISTINCT FROM (r ->> 'subcategory_code')
        AND abs(a.latitude - (r ->> 'latitude')::numeric) < 0.0003
        AND abs(a.longitude - (r ->> 'longitude')::numeric) < 0.0003
        AND 6371000 * 2 * asin(sqrt(
              power(sin(radians(((r ->> 'latitude')::numeric - a.latitude)::float8) / 2), 2) +
              cos(radians(a.latitude::float8)) * cos(radians((r ->> 'latitude')::float8)) *
              power(sin(radians(((r ->> 'longitude')::numeric - a.longitude)::float8) / 2), 2))) <= 30)
       OR (regexp_replace(lower(a.title), '[^a-z0-9]+', '', 'g') = regexp_replace(lower(r ->> 'title'), '[^a-z0-9]+', '', 'g')
           AND lower(coalesce(a.city, split_part(a.location, ',', 1))) = lower(btrim(r ->> 'city'))
           AND a.country_code IS NOT DISTINCT FROM upper(r ->> 'country_code'))
     )
   LIMIT 1;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. Begin, stage, apply, fail
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.promote_begin_run(
  p_source_id uuid, p_trigger text, p_idempotency_key text, p_file_name text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_run uuid;
  v_src public.promote_sources%ROWTYPE;
BEGIN
  IF NOT public.promote_sync_caller_ok() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF nullif(btrim(p_idempotency_key), '') IS NULL THEN
    RAISE EXCEPTION 'An idempotency key is required' USING errcode = '22023';
  END IF;

  SELECT id INTO v_run FROM public.promote_sync_runs WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN v_run;  -- the same request again: same run, nothing new
  END IF;

  SELECT * INTO v_src FROM public.promote_sources WHERE id = p_source_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source % does not exist', p_source_id USING errcode = 'P0002';
  END IF;
  IF v_src.kind IN ('unknown', 'directory_reference') THEN
    RAISE EXCEPTION '% has no connector NowOpen may use (%). %', v_src.name, v_src.kind,
      coalesce(v_src.access_requirements, '') USING errcode = '42501';
  END IF;

  INSERT INTO public.promote_sync_runs (source_id, trigger, status, idempotency_key, started_at, file_name)
  VALUES (p_source_id, p_trigger, 'running', p_idempotency_key, now(), nullif(btrim(p_file_name), ''))
  RETURNING id INTO v_run;
  -- The next scheduled fetch is counted from this start, applied or not, so
  -- a run left staged for review does not trigger a new one every tick.
  UPDATE public.promote_sources SET next_run_at = now() + make_interval(mins => schedule_minutes)
   WHERE id = p_source_id AND schedule_minutes IS NOT NULL;
  RETURN v_run;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_stage_records(p_run_id uuid, p_records jsonb, p_full_snapshot boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_run    public.promote_sync_runs%ROWTYPE;
  v_rec    jsonb;
  v_n      int := 0;
  v_ext    text;
  v_hash   text;
  v_known  public.promote_source_records%ROWTYPE;
  v_probs  text[];
  v_plan   text;
  v_advert uuid;
  v_dup    uuid;
  v_old    numeric;
  v_new    numeric;
  v_seen   text[] := '{}';
BEGIN
  IF NOT public.promote_sync_caller_ok() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO v_run FROM public.promote_sync_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Run % does not exist', p_run_id USING errcode = 'P0002';
  END IF;
  IF v_run.status <> 'running' THEN
    -- Idempotent: a run already staged is returned as it is.
    RETURN public.promote_run_summary(p_run_id);
  END IF;
  IF p_records IS NULL OR jsonb_typeof(p_records) <> 'array' THEN
    RAISE EXCEPTION 'Records must be a JSON array' USING errcode = '22023';
  END IF;
  IF jsonb_array_length(p_records) > 5000 THEN
    RAISE EXCEPTION 'At most 5000 records per run (got %). Split the file.', jsonb_array_length(p_records)
      USING errcode = '22023';
  END IF;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(p_records) LOOP
    v_n := v_n + 1;
    v_ext := nullif(btrim(v_rec ->> 'external_id'), '');
    v_probs := public.promote_record_problems(v_rec);
    v_advert := NULL;
    v_hash := md5(v_rec::text);

    IF v_ext IS NOT NULL AND v_ext = ANY (v_seen) THEN
      v_probs := array_append(v_probs, (('external_id ' || v_ext || ' appears twice in this file'))::text);
    END IF;
    IF v_ext IS NOT NULL THEN v_seen := array_append(v_seen, (v_ext)::text); END IF;

    IF cardinality(v_probs) > 0 THEN
      v_plan := 'reject';
    ELSE
      SELECT * INTO v_known FROM public.promote_source_records
       WHERE source_id = v_run.source_id AND external_id = v_ext;
      IF FOUND AND v_known.advert_id IS NOT NULL THEN
        v_advert := v_known.advert_id;
        IF v_known.content_hash = v_hash AND v_known.removed_at IS NULL THEN
          v_plan := 'unchanged';
        ELSE
          v_plan := 'update';
          -- A price that moves by more than half is held for a person.
          SELECT a.rate_amount INTO v_old FROM public.advertisements a WHERE a.id = v_advert;
          v_new := nullif(v_rec ->> 'rate_amount', '')::numeric;
          IF v_old IS NOT NULL AND v_old > 0 AND v_new IS NOT NULL AND abs(v_new - v_old) / v_old > 0.5 THEN
            v_plan := 'hold';
            v_probs := array_append(v_probs, (format('price moves from %s to %s (more than 50%%): confirm with the provider', v_old, v_new))::text);
          END IF;
        END IF;
      ELSE
        v_dup := public.promote_find_duplicate(v_rec, NULL);
        IF v_dup IS NOT NULL THEN
          v_plan := 'hold';
          v_advert := v_dup;
          v_probs := array_append(v_probs, ('looks like a placement already on NowOpen (same site or same name in this city): merge or reject by hand')::text);
        ELSE
          v_plan := 'create';
        END IF;
      END IF;
    END IF;

    INSERT INTO public.promote_staged_records (run_id, row_number, external_id, payload, content_hash, plan, advert_id, reasons)
    VALUES (p_run_id, v_n, v_ext, v_rec, v_hash, v_plan, v_advert, v_probs);
  END LOOP;

  UPDATE public.promote_sync_runs
     SET status = 'staged', full_snapshot = coalesce(p_full_snapshot, false),
         counts = (SELECT coalesce(jsonb_object_agg(plan, n), '{}'::jsonb) FROM (
                     SELECT plan, count(*) AS n FROM public.promote_staged_records
                      WHERE run_id = p_run_id GROUP BY plan) c)
   WHERE id = p_run_id;

  RETURN public.promote_run_summary(p_run_id);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_run_summary(p_run_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT jsonb_build_object(
    'run_id', r.id, 'status', r.status, 'attempt', r.attempt, 'full_snapshot', r.full_snapshot,
    'counts', r.counts, 'error', r.error, 'next_retry_at', r.next_retry_at)
    FROM public.promote_sync_runs r
   WHERE r.id = p_run_id
     AND public.promote_sync_caller_ok();
$fn$;

CREATE OR REPLACE FUNCTION public.promote_apply_run(p_run_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_run      public.promote_sync_runs%ROWTYPE;
  v_src      public.promote_sources%ROWTYPE;
  v_owner    public.media_owners%ROWTYPE;
  v_st       public.promote_staged_records%ROWTYPE;
  r          jsonb;
  v_id       uuid;
  v_country  text;
  v_cat      text;
  v_role     text;
  v_imgs     text[];
  v_before   public.advertisements%ROWTYPE;
  v_latest   text;
  v_today    date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_label    text;
  v_counts   jsonb := '{}'::jsonb;
  v_removed  int := 0;
  v_rec      record;
BEGIN
  IF NOT public.promote_sync_caller_ok() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO v_run FROM public.promote_sync_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Run % does not exist', p_run_id USING errcode = 'P0002';
  END IF;
  IF v_run.status = 'succeeded' THEN
    RETURN public.promote_run_summary(p_run_id);  -- applied already: nothing twice
  END IF;
  IF v_run.status <> 'staged' THEN
    RAISE EXCEPTION 'Only a staged run can be applied (this one is %)', v_run.status USING errcode = '22023';
  END IF;

  SELECT * INTO v_src FROM public.promote_sources WHERE id = v_run.source_id FOR UPDATE;
  IF v_src.status <> 'active' THEN
    RAISE EXCEPTION '% is %, not active: nothing from it is applied', v_src.name, v_src.status USING errcode = '42501';
  END IF;
  IF v_src.owner_id IS NULL THEN
    RAISE EXCEPTION '% is not linked to a media owner: link the owner before applying', v_src.name USING errcode = '42501';
  END IF;
  SELECT * INTO v_owner FROM public.media_owners WHERE id = v_src.owner_id;
  IF NOT FOUND OR v_owner.verification = 'rejected' THEN
    RAISE EXCEPTION 'The media owner linked to % is missing or was rejected', v_src.name USING errcode = '42501';
  END IF;

  v_role  := CASE WHEN v_src.config ->> 'owner_role' = 'authorised_representative'
                  THEN 'authorised_representative' ELSE 'owner' END;
  v_label := left('feed: ' || v_src.name, 120);

  -- The price history trigger records these as sync changes of this run.
  PERFORM set_config('nowopen.price_source', 'sync', true);
  PERFORM set_config('nowopen.sync_run', p_run_id::text, true);

  FOR v_st IN SELECT * FROM public.promote_staged_records
               WHERE run_id = p_run_id AND applied_at IS NULL ORDER BY row_number LOOP
    r := v_st.payload;

    IF v_st.plan = 'reject' THEN
      INSERT INTO public.promote_sync_events (run_id, kind, detail)
      VALUES (p_run_id, 'rejected_row', jsonb_build_object('row', v_st.row_number, 'external_id', v_st.external_id, 'reasons', v_st.reasons));
      UPDATE public.promote_staged_records SET applied_at = now(), outcome = 'rejected' WHERE id = v_st.id;
      CONTINUE;
    END IF;

    IF v_st.plan = 'hold' THEN
      INSERT INTO public.promote_sync_events (run_id, advert_id, kind, detail)
      VALUES (p_run_id, v_st.advert_id,
              CASE WHEN EXISTS (SELECT 1 FROM public.promote_source_records sr
                                 WHERE sr.source_id = v_src.id AND sr.external_id = v_st.external_id)
                   THEN 'suspicious_change' ELSE 'duplicate_suspected' END,
              jsonb_build_object('row', v_st.row_number, 'external_id', v_st.external_id, 'reasons', v_st.reasons));
      UPDATE public.promote_staged_records SET applied_at = now(), outcome = 'held' WHERE id = v_st.id;
      CONTINUE;
    END IF;

    IF v_st.plan = 'unchanged' THEN
      UPDATE public.promote_source_records SET last_seen_at = now()
       WHERE source_id = v_src.id AND external_id = v_st.external_id;
      UPDATE public.promote_staged_records SET applied_at = now(), outcome = 'unchanged' WHERE id = v_st.id;
      CONTINUE;
    END IF;

    v_country := upper(r ->> 'country_code');
    v_cat     := public.promote_legacy_category(r ->> 'subcategory_code');
    v_imgs    := CASE WHEN jsonb_typeof(r -> 'image_urls') = 'array'
                      THEN ARRAY(SELECT jsonb_array_elements_text(r -> 'image_urls')) END;

    IF v_st.plan = 'create' THEN
      INSERT INTO public.advertisements (
        title, description, category, type, subcategory_code, location, country_code, region, city, district,
        landmark, site_address, latitude, longitude, geo_precision, dimensions, rate_amount, rate_period, currency,
        production_cost_amount, installation_cost_amount, image_url, media_urls, business_id,
        owner_id, owner_role, lifecycle, provenance)
      VALUES (
        btrim(r ->> 'title'), nullif(btrim(r ->> 'description'), ''), v_cat, v_cat, r ->> 'subcategory_code',
        btrim(r ->> 'city') || ', ' || public.placement_country_name(v_country), v_country,
        nullif(btrim(r ->> 'region'), ''), btrim(r ->> 'city'), nullif(btrim(r ->> 'district'), ''),
        nullif(btrim(r ->> 'landmark'), ''), nullif(btrim(r ->> 'site_address'), ''),
        nullif(r ->> 'latitude', '')::numeric, nullif(r ->> 'longitude', '')::numeric, nullif(r ->> 'geo_precision', ''),
        nullif(btrim(r ->> 'dimensions'), ''),
        nullif(r ->> 'rate_amount', '')::numeric, nullif(r ->> 'rate_period', ''),
        coalesce(upper(nullif(r ->> 'currency', '')), 'NGN'),
        nullif(r ->> 'production_cost_amount', '')::numeric, nullif(r ->> 'installation_cost_amount', '')::numeric,
        v_imgs[1], v_imgs, v_owner.business_id,
        v_owner.id, v_role, 'pending_review', 'partner_rate_card')
      RETURNING id INTO v_id;

      INSERT INTO public.promote_source_records (source_id, external_id, advert_id, content_hash)
      VALUES (v_src.id, v_st.external_id, v_id, v_st.content_hash)
      ON CONFLICT (source_id, external_id) DO UPDATE
        SET advert_id = EXCLUDED.advert_id, content_hash = EXCLUDED.content_hash,
            last_seen_at = now(), removed_at = NULL;

      INSERT INTO public.promote_sync_events (run_id, advert_id, kind, detail)
      VALUES (p_run_id, v_id, 'created', jsonb_build_object('row', v_st.row_number, 'external_id', v_st.external_id));
      UPDATE public.promote_staged_records SET applied_at = now(), outcome = 'created', advert_id = v_id WHERE id = v_st.id;
    ELSE
      v_id := v_st.advert_id;
      SELECT * INTO v_before FROM public.advertisements WHERE id = v_id FOR UPDATE;
      IF NOT FOUND OR v_before.owner_id IS DISTINCT FROM v_owner.id THEN
        -- The row moved to another owner since staging: never overwrite it.
        INSERT INTO public.promote_sync_events (run_id, advert_id, kind, detail)
        VALUES (p_run_id, v_id, 'suspicious_change',
                jsonb_build_object('row', v_st.row_number, 'external_id', v_st.external_id,
                                   'reasons', ARRAY['placement is no longer linked to this source''s media owner']));
        UPDATE public.promote_staged_records SET applied_at = now(), outcome = 'held' WHERE id = v_st.id;
        CONTINUE;
      END IF;

      UPDATE public.advertisements SET
        title = btrim(r ->> 'title'),
        description = nullif(btrim(r ->> 'description'), ''),
        category = v_cat, type = v_cat, subcategory_code = r ->> 'subcategory_code',
        location = btrim(r ->> 'city') || ', ' || public.placement_country_name(v_country),
        country_code = v_country, region = nullif(btrim(r ->> 'region'), ''), city = btrim(r ->> 'city'),
        district = nullif(btrim(r ->> 'district'), ''), landmark = nullif(btrim(r ->> 'landmark'), ''),
        site_address = nullif(btrim(r ->> 'site_address'), ''),
        latitude = nullif(r ->> 'latitude', '')::numeric, longitude = nullif(r ->> 'longitude', '')::numeric,
        geo_precision = nullif(r ->> 'geo_precision', ''),
        dimensions = nullif(btrim(r ->> 'dimensions'), ''),
        rate_amount = nullif(r ->> 'rate_amount', '')::numeric, rate_period = nullif(r ->> 'rate_period', ''),
        currency = coalesce(upper(nullif(r ->> 'currency', '')), v_before.currency),
        production_cost_amount = nullif(r ->> 'production_cost_amount', '')::numeric,
        installation_cost_amount = nullif(r ->> 'installation_cost_amount', '')::numeric,
        image_url = coalesce(v_imgs[1], v_before.image_url),
        media_urls = coalesce(v_imgs, v_before.media_urls),
        updated_at = now()
      WHERE id = v_id;

      UPDATE public.promote_source_records
         SET content_hash = v_st.content_hash, last_seen_at = now(), removed_at = NULL
       WHERE source_id = v_src.id AND external_id = v_st.external_id;

      INSERT INTO public.promote_sync_events (run_id, advert_id, kind, detail)
      VALUES (p_run_id, v_id,
              CASE WHEN (v_before.rate_amount, v_before.rate_period, v_before.currency)
                        IS DISTINCT FROM (nullif(r ->> 'rate_amount', '')::numeric, nullif(r ->> 'rate_period', ''),
                                          coalesce(upper(nullif(r ->> 'currency', '')), v_before.currency))
                   THEN 'price_changed' ELSE 'updated' END,
              jsonb_build_object('row', v_st.row_number, 'external_id', v_st.external_id,
                                 'rate_before', v_before.rate_amount, 'rate_after', nullif(r ->> 'rate_amount', '')::numeric));
      UPDATE public.promote_staged_records SET applied_at = now(), outcome = 'updated' WHERE id = v_st.id;
    END IF;

    -- Pricing source: the provider's own rate card, dated today.
    IF nullif(r ->> 'rate_amount', '') IS NOT NULL THEN
      INSERT INTO public.placement_field_source (advert_id, field, basis, source_label, as_of)
      VALUES (v_id, 'pricing', 'partner_supplied', v_label, v_today)
      ON CONFLICT (advert_id, field) DO UPDATE
        SET basis = 'partner_supplied', source_label = EXCLUDED.source_label, as_of = EXCLUDED.as_of;
    END IF;

    -- Availability, only when the provider said something and it changed.
    IF jsonb_typeof(r -> 'availability') = 'object' THEN
      SELECT pa.status INTO v_latest FROM public.placement_availability pa
       WHERE pa.advert_id = v_id ORDER BY pa.confirmed_at DESC, pa.created_at DESC LIMIT 1;
      INSERT INTO public.placement_availability
        (advert_id, status, period_from, period_to, confirmed_by_owner, method, note)
      VALUES (v_id, r -> 'availability' ->> 'status',
              nullif(r -> 'availability' ->> 'from', '')::date, nullif(r -> 'availability' ->> 'to', '')::date,
              v_owner.id, 'feed', v_label);
      IF v_latest IS DISTINCT FROM (r -> 'availability' ->> 'status') THEN
        INSERT INTO public.promote_sync_events (run_id, advert_id, kind, detail)
        VALUES (p_run_id, v_id, 'availability_changed',
                jsonb_build_object('from', v_latest, 'to', r -> 'availability' ->> 'status'));
      END IF;
    END IF;
  END LOOP;

  -- A full snapshot that no longer lists a record: removed, recorded as
  -- unavailable, never archived or deleted (a person decides that).
  IF v_run.full_snapshot THEN
    FOR v_rec IN
      SELECT sr.id, sr.advert_id, sr.external_id
        FROM public.promote_source_records sr
       WHERE sr.source_id = v_src.id AND sr.removed_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM public.promote_staged_records st
                          WHERE st.run_id = p_run_id AND st.external_id = sr.external_id)
    LOOP
      UPDATE public.promote_source_records SET removed_at = now() WHERE id = v_rec.id;
      IF v_rec.advert_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM public.advertisements a WHERE a.id = v_rec.advert_id AND a.owner_id = v_owner.id) THEN
        INSERT INTO public.placement_availability (advert_id, status, confirmed_by_owner, method, note)
        VALUES (v_rec.advert_id, 'unavailable', v_owner.id, 'feed', left('No longer in ' || v_src.name || ' feed', 200));
      END IF;
      INSERT INTO public.promote_sync_events (run_id, advert_id, kind, detail)
      VALUES (p_run_id, v_rec.advert_id, 'removed', jsonb_build_object('external_id', v_rec.external_id));
      v_removed := v_removed + 1;
    END LOOP;
  END IF;

  PERFORM set_config('nowopen.price_source', '', true);
  PERFORM set_config('nowopen.sync_run', '', true);

  SELECT coalesce(jsonb_object_agg(outcome, n), '{}'::jsonb) INTO v_counts FROM (
    SELECT outcome, count(*) AS n FROM public.promote_staged_records
     WHERE run_id = p_run_id GROUP BY outcome) c;
  v_counts := v_counts || jsonb_build_object('removed', v_removed);

  UPDATE public.promote_sync_runs
     SET status = 'succeeded', counts = v_counts, finished_at = now(), error = NULL, next_retry_at = NULL
   WHERE id = p_run_id;
  UPDATE public.promote_sources
     SET last_success_at = now(), last_error = NULL, consecutive_failures = 0,
         next_run_at = CASE WHEN schedule_minutes IS NOT NULL
                            THEN now() + make_interval(mins => schedule_minutes) END
   WHERE id = v_src.id;

  RETURN public.promote_run_summary(p_run_id);
END;
$fn$;

-- Throw away a staged upload an admin decided not to apply.
CREATE OR REPLACE FUNCTION public.promote_discard_run(p_run_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT public.promote_sync_caller_ok() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  UPDATE public.promote_sync_runs SET status = 'discarded', finished_at = now()
   WHERE id = p_run_id AND status IN ('running', 'staged');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only a running or staged run can be discarded' USING errcode = '22023';
  END IF;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_fail_run(p_run_id uuid, p_error text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_run public.promote_sync_runs%ROWTYPE;
  v_dead boolean;
BEGIN
  IF NOT public.promote_sync_caller_ok() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO v_run FROM public.promote_sync_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Run % does not exist', p_run_id USING errcode = 'P0002';
  END IF;
  IF v_run.status IN ('succeeded', 'dead', 'discarded') THEN
    RETURN public.promote_run_summary(p_run_id);
  END IF;

  v_dead := v_run.attempt >= 5;
  UPDATE public.promote_sync_runs
     SET status = CASE WHEN v_dead THEN 'dead' ELSE 'failed' END,
         error = left(coalesce(p_error, 'unknown error'), 2000),
         finished_at = now(),
         next_retry_at = CASE WHEN v_dead THEN NULL
                              ELSE now() + least(make_interval(mins => 5 * power(2, v_run.attempt - 1)::int),
                                                 interval '6 hours') END
   WHERE id = p_run_id;

  UPDATE public.promote_sources
     SET consecutive_failures = consecutive_failures + 1,
         last_error = left(coalesce(p_error, 'unknown error'), 2000),
         status = CASE WHEN status = 'active' AND consecutive_failures + 1 >= 3 THEN 'failing' ELSE status END
   WHERE id = v_run.source_id;

  RETURN public.promote_run_summary(p_run_id);
END;
$fn$;

-- A failed run due for another try becomes a new attempt with its own key,
-- so the ledger keeps every attempt.
CREATE OR REPLACE FUNCTION public.promote_retry_run(p_run_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_run public.promote_sync_runs%ROWTYPE;
  v_new uuid;
BEGIN
  IF NOT public.promote_sync_caller_ok() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO v_run FROM public.promote_sync_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND OR v_run.status <> 'failed' THEN
    RAISE EXCEPTION 'Only a failed run can be retried' USING errcode = '22023';
  END IF;
  INSERT INTO public.promote_sync_runs (source_id, trigger, status, attempt, idempotency_key, started_at)
  VALUES (v_run.source_id, 'retry', 'running', v_run.attempt + 1,
          v_run.idempotency_key || ':attempt' || (v_run.attempt + 1), now())
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id INTO v_new;
  -- The old run is closed so it is not picked up again.
  UPDATE public.promote_sync_runs SET next_retry_at = NULL WHERE id = p_run_id;
  IF v_new IS NULL THEN
    SELECT id INTO v_new FROM public.promote_sync_runs
     WHERE idempotency_key = v_run.idempotency_key || ':attempt' || (v_run.attempt + 1);
  END IF;
  RETURN v_new;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Scheduling
-- ---------------------------------------------------------------------------

-- What the fetcher should do now: sources due by schedule, and failed runs
-- due for a retry. Pulled feeds only; uploads are never scheduled.
CREATE OR REPLACE FUNCTION public.promote_due_sources()
RETURNS TABLE (source_id uuid, retry_run_id uuid, kind text, config jsonb, secret_name text, rate_limit_per_min int)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT s.id, NULL::uuid, s.kind, s.config, s.secret_name, s.rate_limit_per_min
    FROM public.promote_sources s
   WHERE public.promote_sync_caller_ok()
     AND s.status = 'active'
     AND s.kind IN ('json_feed', 'xml_feed', 'partner_api')
     AND s.schedule_minutes IS NOT NULL
     AND (s.next_run_at IS NULL OR s.next_run_at <= now())
     AND NOT EXISTS (SELECT 1 FROM public.promote_sync_runs r
                      WHERE r.source_id = s.id AND r.status IN ('running', 'failed')
                        AND (r.status = 'running' AND r.started_at > now() - interval '30 minutes'
                             OR r.status = 'failed' AND r.next_retry_at IS NOT NULL))
  UNION ALL
  SELECT s.id, r.id, s.kind, s.config, s.secret_name, s.rate_limit_per_min
    FROM public.promote_sync_runs r
    JOIN public.promote_sources s ON s.id = r.source_id
   WHERE public.promote_sync_caller_ok()
     AND r.status = 'failed' AND r.next_retry_at <= now()
     AND s.status IN ('active', 'failing')
     AND s.kind IN ('json_feed', 'xml_feed', 'partner_api');
$fn$;

-- Daily: an active source that has not succeeded inside its freshness window
-- is failing, so the Integration Centre says so instead of looking healthy.
-- Placement-level staleness needs no sweep: every availability row expires
-- on its own valid_until and placement_trust reads that.
CREATE OR REPLACE FUNCTION public.promote_stale_sweep()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_names text[];
BEGIN
  -- session_user, not current_user: inside SECURITY DEFINER current_user is
  -- always the owner. pg_cron runs as postgres.
  IF NOT public.promote_sync_caller_ok() AND session_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  WITH stale AS (
    UPDATE public.promote_sources s
       SET status = 'failing',
           last_error = format('No successful sync since %s (freshness window %s days)',
                               coalesce(to_char(s.last_success_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD HH24:MI'), 'it was activated'),
                               coalesce(s.freshness_days, 7))
     WHERE s.status = 'active'
       AND s.kind IN ('json_feed', 'xml_feed', 'partner_api', 'partner_upload')
       AND coalesce(s.last_success_at, s.updated_at) < now() - make_interval(days => coalesce(s.freshness_days, 7))
    RETURNING s.name)
  SELECT coalesce(array_agg(name), '{}') INTO v_names FROM stale;
  RETURN jsonb_build_object('marked_failing', to_jsonb(v_names), 'swept_at', now());
END;
$fn$;

-- pg_cron tick: one HTTP call to promote-sync only when something is due.
-- With no active feed source (the state after this migration) it returns
-- NULL and calls nothing.
CREATE OR REPLACE FUNCTION public.tick_promote_sync()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE v_url text; v_key text; v_anon text; v_id bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.promote_sources s
     WHERE s.status IN ('active', 'failing') AND s.kind IN ('json_feed', 'xml_feed', 'partner_api')
       AND ((s.status = 'active' AND s.schedule_minutes IS NOT NULL AND (s.next_run_at IS NULL OR s.next_run_at <= now()))
            OR EXISTS (SELECT 1 FROM public.promote_sync_runs r
                        WHERE r.source_id = s.id AND r.status = 'failed' AND r.next_retry_at <= now()))
  ) THEN
    RETURN NULL;
  END IF;

  SELECT value INTO v_url  FROM public.private_config WHERE key = 'promote_sync_endpoint';
  SELECT value INTO v_key  FROM public.private_config WHERE key = 'automation_secret';
  SELECT value INTO v_anon FROM public.private_config WHERE key = 'anon_key';
  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE NOTICE 'tick_promote_sync: promote_sync_endpoint or automation_secret not configured.';
    RETURN NULL;
  END IF;

  SELECT net.http_post(
    url     := v_url,
    body    := '{"mode":"due"}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(v_anon, ''),
      'x-automation-key', v_key),
    timeout_milliseconds := 55000
  ) INTO v_id;
  RETURN v_id;
END;
$fn$;

-- The edge function's address, alongside the workforce endpoint. Not a secret.
INSERT INTO public.private_config (key, value)
SELECT 'promote_sync_endpoint', replace(value, '/run-workforce', '/promote-sync')
  FROM public.private_config WHERE key = 'workforce_endpoint'
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 6. Grants
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.promote_sync_caller_ok() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_record_problems(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_find_duplicate(jsonb, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_begin_run(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_stage_records(uuid, jsonb, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_run_summary(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_apply_run(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_discard_run(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_fail_run(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_retry_run(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_due_sources() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_stale_sweep() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tick_promote_sync() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.promote_sync_caller_ok() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_record_problems(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_begin_run(uuid, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_stage_records(uuid, jsonb, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_run_summary(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_apply_run(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_discard_run(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_fail_run(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_retry_run(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_due_sources() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_stale_sweep() TO authenticated, service_role;
REVOKE ALL ON public.promote_staged_records FROM anon;
GRANT SELECT ON public.promote_staged_records TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. pg_cron
-- ---------------------------------------------------------------------------

DO $$ BEGIN PERFORM cron.unschedule('nowopen-promote-sync'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('nowopen-promote-sync', '*/15 * * * *', $cron$select public.tick_promote_sync();$cron$);

DO $$ BEGIN PERFORM cron.unschedule('nowopen-promote-stale-sweep'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('nowopen-promote-stale-sweep', '40 4 * * *', $cron$select public.promote_stale_sweep();$cron$);

COMMIT;
