-- Promote: Inventory Acquisition Engine (URL import, partial apply, staged
-- row edits, pricing preview, overview).
-- Plan: docs/promote-2.0/ACQUISITION_ENGINE.md
--
-- ADDITIVE. No existing row changes. promote_apply_run is replaced with two
-- small changes (skip deferred rows; a run with rows still unapplied stays
-- staged); everything else it does is unchanged.
--
-- Trust rules kept:
--   * a URL import is evidence, not a placement: it becomes staged records
--     only when an admin sends it to a source linked to a media owner, and
--     applying still creates pending_review rows only
--   * extraction never writes availability, verification or bookability
--   * the provider's price is stored as given; commission is computed by
--     promote_price / promote_price_preview at read time, never stored into it

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Runs may come from URL imports; staged rows may be deferred
-- ---------------------------------------------------------------------------

ALTER TABLE public.promote_sync_runs DROP CONSTRAINT IF EXISTS promote_sync_runs_trigger_check;
ALTER TABLE public.promote_sync_runs ADD CONSTRAINT promote_sync_runs_trigger_check
  CHECK (trigger IN ('schedule', 'manual', 'upload', 'retry', 'url_import'));

-- Set only inside promote_apply_selected, for the length of one call.
ALTER TABLE public.promote_staged_records ADD COLUMN IF NOT EXISTS deferred boolean NOT NULL DEFAULT false;
ALTER TABLE public.promote_staged_records ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE public.promote_staged_records ADD COLUMN IF NOT EXISTS edited_by uuid;

-- ---------------------------------------------------------------------------
-- 2. URL imports: one row per link, with the evidence behind every field
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_url_imports (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id         uuid NOT NULL,
  url              text NOT NULL CHECK (url ~ '^https?://[^/\s]+' AND length(url) <= 2000),
  final_url        text,
  domain           text NOT NULL,
  status           text NOT NULL DEFAULT 'queued' CHECK (status IN
                     ('queued', 'fetching', 'extracted', 'blocked', 'failed', 'staged', 'rejected')),
  error            text,
  attempts         int NOT NULL DEFAULT 0,
  page_title       text,
  -- fields: {name: {value, basis: structured|quoted|inferred, evidence, confidence}},
  -- dropped: [{field, value, why}], images: [url], supplier: {...}, notes: [..]
  extraction       jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- The record the admin edits; promote_stage_records validates it again.
  draft            jsonb NOT NULL DEFAULT '{}'::jsonb,
  confidence       numeric(4,3) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  ai_provider      text,
  ai_model         text,
  ai_tokens        int,
  run_id           uuid REFERENCES public.promote_sync_runs(id) ON DELETE SET NULL,
  staged_record_id uuid REFERENCES public.promote_staged_records(id) ON DELETE SET NULL,
  created_by       uuid DEFAULT auth.uid(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  processed_at     timestamptz
);
CREATE INDEX IF NOT EXISTS promote_url_imports_batch_idx ON public.promote_url_imports (batch_id);
CREATE INDEX IF NOT EXISTS promote_url_imports_status_idx ON public.promote_url_imports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS promote_url_imports_url_idx ON public.promote_url_imports (url, created_at DESC);

DROP TRIGGER IF EXISTS promote_url_imports_touch ON public.promote_url_imports;
CREATE TRIGGER promote_url_imports_touch BEFORE UPDATE ON public.promote_url_imports
  FOR EACH ROW EXECUTE FUNCTION public.promote_touch_updated_at();

ALTER TABLE public.promote_url_imports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read promote url imports" ON public.promote_url_imports;
CREATE POLICY "Admins read promote url imports" ON public.promote_url_imports
  FOR SELECT USING (public.is_admin());
-- Writes: the promote-url-import edge function (service role) and the admin
-- functions below. No direct client writes.

-- ---------------------------------------------------------------------------
-- 3. promote_apply_run, as in 20261212140000 with two changes: deferred rows
--    are skipped, and a run with rows still unapplied stays staged.
-- ---------------------------------------------------------------------------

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
  v_left     int;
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
               WHERE run_id = p_run_id AND applied_at IS NULL AND NOT deferred ORDER BY row_number LOOP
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
     WHERE run_id = p_run_id AND outcome IS NOT NULL GROUP BY outcome) c;
  v_counts := v_counts || jsonb_build_object('removed', v_removed);

  -- Rows left out by promote_apply_selected keep the run staged for later.
  SELECT count(*) INTO v_left FROM public.promote_staged_records
   WHERE run_id = p_run_id AND applied_at IS NULL;
  IF v_left > 0 THEN
    UPDATE public.promote_sync_runs
       SET counts = v_counts || jsonb_build_object('waiting', v_left)
     WHERE id = p_run_id;
    UPDATE public.promote_sources SET last_success_at = now(), last_error = NULL, consecutive_failures = 0
     WHERE id = v_src.id;
    RETURN public.promote_run_summary(p_run_id);
  END IF;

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


-- ---------------------------------------------------------------------------
-- 4. Apply part of a run
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.promote_apply_selected(p_run_id uuid, p_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_run public.promote_sync_runs%ROWTYPE;
  v_out jsonb;
BEGIN
  IF NOT public.promote_sync_caller_ok() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO v_run FROM public.promote_sync_runs WHERE id = p_run_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Run % does not exist', p_run_id USING errcode = 'P0002';
  END IF;
  IF v_run.full_snapshot THEN
    -- Part of a full inventory would mark everything left out as removed.
    RAISE EXCEPTION 'A full-inventory run is applied whole or discarded, not in parts' USING errcode = '22023';
  END IF;
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
    RAISE EXCEPTION 'Choose at least one row' USING errcode = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.promote_staged_records
                  WHERE run_id = p_run_id AND applied_at IS NULL AND id = ANY (p_ids)) THEN
    RAISE EXCEPTION 'None of the chosen rows is waiting in this run' USING errcode = '22023';
  END IF;

  UPDATE public.promote_staged_records SET deferred = NOT (id = ANY (p_ids))
   WHERE run_id = p_run_id AND applied_at IS NULL;
  v_out := public.promote_apply_run(p_run_id);
  UPDATE public.promote_staged_records SET deferred = false
   WHERE run_id = p_run_id AND deferred;
  RETURN v_out;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Edit one staged row: validated and planned again, exactly as staging does
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.promote_plan_record(p_source_id uuid, p_rec jsonb)
RETURNS TABLE (plan text, advert_id uuid, reasons text[])
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_probs text[];
  v_known public.promote_source_records%ROWTYPE;
  v_ext   text := nullif(btrim(p_rec ->> 'external_id'), '');
  v_hash  text := md5(p_rec::text);
  v_old   numeric;
  v_new   numeric;
  v_dup   uuid;
BEGIN
  v_probs := public.promote_record_problems(p_rec);
  IF cardinality(v_probs) > 0 THEN
    RETURN QUERY SELECT 'reject'::text, NULL::uuid, v_probs; RETURN;
  END IF;
  SELECT * INTO v_known FROM public.promote_source_records
   WHERE source_id = p_source_id AND external_id = v_ext;
  IF FOUND AND v_known.advert_id IS NOT NULL THEN
    IF v_known.content_hash = v_hash AND v_known.removed_at IS NULL THEN
      RETURN QUERY SELECT 'unchanged'::text, v_known.advert_id, v_probs; RETURN;
    END IF;
    SELECT a.rate_amount INTO v_old FROM public.advertisements a WHERE a.id = v_known.advert_id;
    v_new := nullif(p_rec ->> 'rate_amount', '')::numeric;
    IF v_old IS NOT NULL AND v_old > 0 AND v_new IS NOT NULL AND abs(v_new - v_old) / v_old > 0.5 THEN
      RETURN QUERY SELECT 'hold'::text, v_known.advert_id,
        array_append(v_probs, (format('price moves from %s to %s (more than 50%%): confirm with the provider', v_old, v_new))::text);
      RETURN;
    END IF;
    RETURN QUERY SELECT 'update'::text, v_known.advert_id, v_probs; RETURN;
  END IF;
  v_dup := public.promote_find_duplicate(p_rec, NULL);
  IF v_dup IS NOT NULL THEN
    RETURN QUERY SELECT 'hold'::text, v_dup,
      array_append(v_probs, ('looks like a placement already on NowOpen (same site or same name in this city): merge or reject by hand')::text);
    RETURN;
  END IF;
  RETURN QUERY SELECT 'create'::text, NULL::uuid, v_probs;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_edit_staged_record(p_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_st   public.promote_staged_records%ROWTYPE;
  v_run  public.promote_sync_runs%ROWTYPE;
  v_ext  text;
  v_plan record;
  v_reasons text[];
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'The record must be a JSON object' USING errcode = '22023';
  END IF;
  SELECT * INTO v_st FROM public.promote_staged_records WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staged row % does not exist', p_id USING errcode = 'P0002';
  END IF;
  SELECT * INTO v_run FROM public.promote_sync_runs WHERE id = v_st.run_id;
  IF v_run.status <> 'staged' OR v_st.applied_at IS NOT NULL THEN
    RAISE EXCEPTION 'Only a row still waiting in a staged run can be edited' USING errcode = '22023';
  END IF;

  v_ext := nullif(btrim(p_payload ->> 'external_id'), '');
  SELECT * INTO v_plan FROM public.promote_plan_record(v_run.source_id, p_payload);
  v_reasons := v_plan.reasons;
  IF v_ext IS NOT NULL AND EXISTS (SELECT 1 FROM public.promote_staged_records s
                                    WHERE s.run_id = v_st.run_id AND s.id <> v_st.id AND s.external_id = v_ext) THEN
    v_reasons := array_append(v_reasons, (('external_id ' || v_ext || ' appears twice in this file'))::text);
    v_plan.plan := 'reject';
  END IF;

  UPDATE public.promote_staged_records
     SET payload = p_payload, external_id = v_ext, content_hash = md5(p_payload::text),
         plan = v_plan.plan, advert_id = v_plan.advert_id, reasons = v_reasons,
         edited_at = now(), edited_by = auth.uid()
   WHERE id = p_id;

  UPDATE public.promote_sync_runs
     SET counts = (SELECT coalesce(jsonb_object_agg(plan, n), '{}'::jsonb) FROM (
                     SELECT plan, count(*) AS n FROM public.promote_staged_records
                      WHERE run_id = v_st.run_id GROUP BY plan) c)
   WHERE id = v_st.run_id;

  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), 'edit', 'promote_staged_records', p_id::text,
          jsonb_build_object('before', v_st.payload, 'after', p_payload));

  RETURN jsonb_build_object('id', p_id, 'plan', v_plan.plan, 'advert_id', v_plan.advert_id, 'reasons', to_jsonb(v_reasons));
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. URL imports: admin edits, rejects, and sends drafts to a source
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.promote_url_import_save(p_id uuid, p_draft jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF p_draft IS NULL OR jsonb_typeof(p_draft) <> 'object' THEN
    RAISE EXCEPTION 'The draft must be a JSON object' USING errcode = '22023';
  END IF;
  UPDATE public.promote_url_imports SET draft = p_draft
   WHERE id = p_id AND status = 'extracted';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an extracted import that has not been staged can be edited' USING errcode = '22023';
  END IF;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.promote_url_import_reject(p_ids uuid[])
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_n int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  UPDATE public.promote_url_imports SET status = 'rejected'
   WHERE id = ANY (p_ids) AND status IN ('extracted', 'blocked', 'failed');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$fn$;

-- Drafts -> one staged run on the chosen source. The same set of imports
-- sent to the same source again returns the same run (idempotency key).
CREATE OR REPLACE FUNCTION public.promote_url_imports_to_run(p_ids uuid[], p_source_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_src     public.promote_sources%ROWTYPE;
  v_key     text;
  v_run     uuid;
  v_records jsonb;
  v_ids     uuid[];
  v_summary jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO v_src FROM public.promote_sources WHERE id = p_source_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source % does not exist', p_source_id USING errcode = 'P0002';
  END IF;
  IF v_src.owner_id IS NULL THEN
    RAISE EXCEPTION '% is not linked to a media owner. A public listing is not permission to resell: link the supplier (and agree terms) first.', v_src.name
      USING errcode = '42501';
  END IF;

  SELECT array_agg(id ORDER BY created_at, id) INTO v_ids
    FROM public.promote_url_imports WHERE id = ANY (p_ids) AND status = 'extracted';
  IF v_ids IS NULL THEN
    RAISE EXCEPTION 'None of the chosen imports is extracted and waiting' USING errcode = '22023';
  END IF;

  v_key := 'url:' || p_source_id::text || ':' || md5(array_to_string(v_ids, ','));
  v_run := public.promote_begin_run(p_source_id, 'url_import', v_key, left('URL import, ' || cardinality(v_ids) || ' links', 200));

  SELECT jsonb_agg(u.draft ORDER BY u.created_at, u.id) INTO v_records
    FROM public.promote_url_imports u WHERE u.id = ANY (v_ids);
  v_summary := public.promote_stage_records(v_run, v_records, false);

  -- Link each import to its staged row (same order as staged).
  UPDATE public.promote_url_imports u
     SET status = 'staged', run_id = v_run, staged_record_id = s.id
    FROM (SELECT id AS imp, row_number() OVER (ORDER BY created_at, id) AS rn
            FROM public.promote_url_imports WHERE id = ANY (v_ids)) o
    JOIN public.promote_staged_records s ON s.run_id = v_run AND s.row_number = o.rn
   WHERE u.id = o.imp;

  RETURN v_summary;
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. Pricing preview: the same rules promote_price uses, for a price that is
--    not saved yet. Read-only.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.promote_price_preview(
  p_amount numeric, p_currency text, p_subcategory text DEFAULT NULL, p_owner_id uuid DEFAULT NULL,
  p_units numeric DEFAULT 1, p_production numeric DEFAULT NULL, p_installation numeric DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  ag         public.promote_provider_agreements%ROWTYPE;
  v_minor    int;
  v_provider numeric;
  v_extras   numeric;
  v_pct      numeric;
  v_source   text;
  v_fee      numeric;
  v_media    numeric;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF p_amount IS NULL OR p_amount < 0 THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'no_rate');
  END IF;
  SELECT minor_units INTO v_minor FROM public.promote_currencies WHERE code = upper(coalesce(p_currency, ''));
  IF v_minor IS NULL THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'unknown_currency', 'currency', p_currency);
  END IF;
  IF p_units IS NULL OR p_units <= 0 THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'bad_units');
  END IF;

  v_provider := round(p_amount * p_units, v_minor);
  v_extras   := round(coalesce(p_production, 0) + coalesce(p_installation, 0), v_minor);

  IF p_owner_id IS NOT NULL THEN
    SELECT * INTO ag FROM public.promote_provider_agreements
     WHERE owner_id = p_owner_id AND effective_from <= CURRENT_DATE
       AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
     ORDER BY effective_from DESC, created_at DESC LIMIT 1;
  END IF;

  IF ag.id IS NOT NULL THEN
    v_pct := ag.commission_pct; v_source := 'agreement';
  ELSE
    v_pct := public.promote_platform_rate(p_subcategory); v_source := 'platform_suggested';
  END IF;
  v_pct := coalesce(v_pct, 0);
  v_fee := round(v_provider * v_pct / 100, v_minor);
  -- No agreement: show the reseller arithmetic as a suggestion only.
  v_media := CASE WHEN coalesce(ag.model, 'reseller') = 'reseller' THEN v_provider + v_fee ELSE v_provider END;

  RETURN jsonb_build_object(
    'priced', ag.id IS NOT NULL,
    'reason', CASE WHEN ag.id IS NULL THEN 'no_agreement' END,
    'currency', upper(p_currency),
    'units', p_units,
    'model', ag.model,
    'provider_subtotal', v_provider,
    'commission_pct', v_pct,
    'commission_source', v_source,
    'commission_amount', v_fee,
    'commission_paid_by', CASE WHEN ag.model = 'referral' THEN 'provider' ELSE 'customer' END,
    'media_subtotal', v_media,
    'extras', v_extras,
    'customer_subtotal', v_media + v_extras,
    'taxes_note', 'Applicable taxes are stated on the quote.');
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 8. Overview numbers for the acquisition dashboard
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.promote_acquisition_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  RETURN jsonb_build_object(
    'placements', (SELECT coalesce(jsonb_object_agg(lifecycle, n), '{}'::jsonb)
                     FROM (SELECT lifecycle, count(*) AS n FROM public.advertisements GROUP BY lifecycle) x),
    'countries', (SELECT count(DISTINCT country_code) FROM public.advertisements
                   WHERE lifecycle NOT IN ('archived', 'rejected') AND country_code IS NOT NULL),
    'cities', (SELECT count(DISTINCT lower(city)) FROM public.advertisements
                WHERE lifecycle NOT IN ('archived', 'rejected') AND city IS NOT NULL),
    'media_owners', (SELECT coalesce(jsonb_object_agg(verification, n), '{}'::jsonb)
                       FROM (SELECT verification, count(*) AS n FROM public.media_owners GROUP BY verification) x),
    'agreements_in_force', (SELECT count(*) FROM public.promote_provider_agreements
                             WHERE effective_from <= CURRENT_DATE AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)),
    'sources', (SELECT coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                  FROM (SELECT status, count(*) AS n FROM public.promote_sources GROUP BY status) x),
    'url_imports', (SELECT coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                      FROM (SELECT status, count(*) AS n FROM public.promote_url_imports GROUP BY status) x),
    'staged_rows_waiting', (SELECT count(*) FROM public.promote_staged_records s
                              JOIN public.promote_sync_runs r ON r.id = s.run_id
                             WHERE r.status = 'staged' AND s.applied_at IS NULL),
    'available_now', (SELECT count(DISTINCT pa.advert_id) FROM public.placement_availability pa
                        JOIN public.advertisements a ON a.id = pa.advert_id
                       WHERE a.lifecycle IN ('partner_supplied', 'partner_verified')
                         AND pa.status = 'available' AND pa.valid_until > now()
                         AND NOT EXISTS (SELECT 1 FROM public.placement_availability p2
                                          WHERE p2.advert_id = pa.advert_id
                                            AND (p2.confirmed_at, p2.created_at) > (pa.confirmed_at, pa.created_at))));
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 9. Grants
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.promote_apply_selected(uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_plan_record(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_edit_staged_record(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_url_import_save(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_url_import_reject(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_url_imports_to_run(uuid[], uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_price_preview(numeric, text, text, uuid, numeric, numeric, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.promote_acquisition_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_apply_selected(uuid, uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.promote_plan_record(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.promote_edit_staged_record(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_url_import_save(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_url_import_reject(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_url_imports_to_run(uuid[], uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_price_preview(numeric, text, text, uuid, numeric, numeric, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_acquisition_overview() TO authenticated;
GRANT SELECT ON public.promote_url_imports TO authenticated;
GRANT ALL ON public.promote_url_imports TO service_role;

COMMIT;
