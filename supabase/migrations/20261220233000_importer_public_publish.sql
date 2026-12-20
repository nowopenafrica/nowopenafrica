-- Intelligent Importer: publish a vendor's placements before an agreement is
-- recorded, as honestly labelled public-source listings (founder, 2026-12-20:
-- "ensure easy verified onboarding even on agreements that are yet recorded").
--
-- What a public-source listing is, and is not:
--   * advertisements.lifecycle = 'imported', provenance = 'unverified_import',
--     no owner. placement_trust therefore labels it 'source_listed' with
--     availability 'requires_confirmation': no partner badge, no "available".
--   * A price appears only if the vendor's own page states one; it is recorded
--     as basis 'source_listed' ("Website: <domain>"), which the site shows as
--     indicative. Nothing is invented; with no price the page asks for a quote.
--   * A public listing is not permission to resell. importer_upgrade_public
--     turns them into partner_supplied only once an agreement exists
--     (importer_record_agreement), and the Review tab calls it right after.
--
-- Rollback:
--   DROP FUNCTION IF EXISTS public.importer_publish_public(uuid[]);
--   DROP FUNCTION IF EXISTS public.importer_upgrade_public(uuid);
--   (published rows: set_placement_lifecycle(id, 'archived', reason) per advert_id)
--   ALTER TABLE public.promote_url_imports DROP COLUMN IF EXISTS advert_id;
--   and restore promote_url_imports_status_check without 'published'.

ALTER TABLE public.promote_url_imports
  ADD COLUMN IF NOT EXISTS advert_id uuid REFERENCES public.advertisements(id) ON DELETE SET NULL;

ALTER TABLE public.promote_url_imports DROP CONSTRAINT IF EXISTS promote_url_imports_status_check;
ALTER TABLE public.promote_url_imports ADD CONSTRAINT promote_url_imports_status_check
  CHECK (status IN ('queued', 'fetching', 'extracted', 'blocked', 'failed', 'staged', 'rejected', 'published'));

CREATE INDEX IF NOT EXISTS idx_promote_url_imports_advert ON public.promote_url_imports (advert_id) WHERE advert_id IS NOT NULL;

COMMENT ON COLUMN public.promote_url_imports.advert_id IS
  'The placement this import became when published as a public-source listing (importer_publish_public).';

-- ---------------------------------------------------------------------------
-- Publish chosen drafts of ONE vendor as public-source listings.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.importer_publish_public(p_import_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  s          public.importer_sources%ROWTYPE;
  v_n_src    int;
  v_src_id   uuid;
  u          record;
  r          jsonb;
  v_country  text;
  v_cat      text;
  v_city     text;
  v_title    text;
  v_imgs     text[];
  v_id       uuid;
  v_today    date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_pub      int := 0;
  v_dup      int := 0;
  v_incomplete int := 0;
  v_ids      uuid[] := '{}';
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF p_import_ids IS NULL OR cardinality(p_import_ids) = 0 THEN
    RAISE EXCEPTION 'Choose at least one draft' USING errcode = '22023';
  END IF;

  SELECT count(DISTINCT p.source_id), min(p.source_id::text)::uuid INTO v_n_src, v_src_id
    FROM public.promote_url_imports i
    JOIN public.importer_pages p ON p.id = i.importer_page_id
   WHERE i.id = ANY (p_import_ids);
  IF v_n_src = 0 OR v_src_id IS NULL THEN
    RAISE EXCEPTION 'These drafts did not come from the Intelligent Importer' USING errcode = '22023';
  END IF;
  IF v_n_src > 1 THEN
    RAISE EXCEPTION 'Publish one vendor at a time.' USING errcode = '22023';
  END IF;
  SELECT * INTO s FROM public.importer_sources WHERE id = v_src_id;
  IF s.relationship = 'do_not_import' THEN
    RAISE EXCEPTION '% is marked do not import.', s.name USING errcode = '22023';
  END IF;

  PERFORM set_config('nowopen.price_source', 'import', true);

  FOR u IN
    SELECT i.id, i.draft, i.final_url, i.url, i.importer_page_id
      FROM public.promote_url_imports i
     WHERE i.id = ANY (p_import_ids) AND i.status = 'extracted'
     ORDER BY i.created_at, i.id
  LOOP
    r := coalesce(u.draft, '{}'::jsonb);
    v_title   := nullif(btrim(r ->> 'title'), '');
    v_city    := nullif(btrim(r ->> 'city'), '');
    v_country := upper(nullif(btrim(r ->> 'country_code'), ''));
    v_cat     := public.promote_legacy_category(r ->> 'subcategory_code');

    -- A listing a visitor can use needs a name, a place and a kind of medium.
    IF v_title IS NULL OR v_city IS NULL OR v_country IS NULL OR v_country !~ '^[A-Z]{2}$' OR v_cat IS NULL THEN
      v_incomplete := v_incomplete + 1;
      CONTINUE;
    END IF;

    -- The same page already published, or the same site already listed.
    IF EXISTS (SELECT 1 FROM public.promote_url_imports o
                WHERE o.importer_page_id = u.importer_page_id AND o.advert_id IS NOT NULL)
       OR EXISTS (SELECT 1 FROM public.advertisements a
                   WHERE lower(btrim(a.title)) = lower(v_title)
                     AND lower(btrim(coalesce(a.city, ''))) = lower(v_city)
                     AND a.lifecycle NOT IN ('rejected', 'archived')) THEN
      v_dup := v_dup + 1;
      CONTINUE;
    END IF;

    v_imgs := CASE WHEN jsonb_typeof(r -> 'image_urls') = 'array'
                   THEN ARRAY(SELECT jsonb_array_elements_text(r -> 'image_urls')) END;

    INSERT INTO public.advertisements (
      title, description, category, type, subcategory_code, location, country_code, region, city, district,
      landmark, site_address, latitude, longitude, geo_precision, dimensions, rate_amount, rate_period, currency,
      production_cost_amount, installation_cost_amount, image_url, media_urls, business_id,
      owner_id, owner_role, lifecycle, provenance, status)
    VALUES (
      v_title, nullif(btrim(r ->> 'description'), ''), v_cat, v_cat, r ->> 'subcategory_code',
      v_city || ', ' || coalesce(public.placement_country_name(v_country), v_country), v_country,
      nullif(btrim(r ->> 'region'), ''), v_city, nullif(btrim(r ->> 'district'), ''),
      nullif(btrim(r ->> 'landmark'), ''), nullif(btrim(r ->> 'site_address'), ''),
      nullif(r ->> 'latitude', '')::numeric, nullif(r ->> 'longitude', '')::numeric, nullif(r ->> 'geo_precision', ''),
      nullif(btrim(r ->> 'dimensions'), ''),
      nullif(r ->> 'rate_amount', '')::numeric, nullif(r ->> 'rate_period', ''),
      coalesce(upper(nullif(r ->> 'currency', '')), 'NGN'),
      nullif(r ->> 'production_cost_amount', '')::numeric, nullif(r ->> 'installation_cost_amount', '')::numeric,
      v_imgs[1], v_imgs, s.business_id,
      NULL, NULL, 'imported', 'unverified_import', 'open')
    RETURNING id INTO v_id;

    IF nullif(r ->> 'rate_amount', '') IS NOT NULL THEN
      INSERT INTO public.placement_field_source (advert_id, field, basis, source_label, as_of)
      VALUES (v_id, 'pricing', 'source_listed', left('Website: ' || s.domain, 120), v_today)
      ON CONFLICT (advert_id, field) DO UPDATE
        SET basis = 'source_listed', source_label = EXCLUDED.source_label, as_of = EXCLUDED.as_of;
    END IF;

    UPDATE public.promote_url_imports
       SET status = 'published', advert_id = v_id, processed_at = coalesce(processed_at, now()), updated_at = now()
     WHERE id = u.id;
    v_ids := v_ids || v_id;
    v_pub := v_pub + 1;
  END LOOP;

  PERFORM set_config('nowopen.price_source', '', true);
  PERFORM public.importer_audit('importer_published_public', v_src_id, jsonb_build_object(
    'published', v_pub, 'duplicates', v_dup, 'incomplete', v_incomplete, 'advert_ids', to_jsonb(v_ids)));
  RETURN jsonb_build_object('published', v_pub, 'duplicates', v_dup, 'incomplete', v_incomplete);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- Once the vendor's agreement is recorded: its public-source listings become
-- partner_supplied under that owner, and their prices the vendor's rate card.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.importer_upgrade_public(p_source_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  s      public.importer_sources%ROWTYPE;
  v_ad   uuid;
  v_n    int := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO s FROM public.importer_sources WHERE id = p_source_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source % does not exist', p_source_id USING errcode = 'P0002';
  END IF;
  IF s.media_owner_id IS NULL OR s.promote_source_id IS NULL THEN
    RAISE EXCEPTION 'Record the vendor''s agreement first.' USING errcode = '22023';
  END IF;

  FOR v_ad IN
    SELECT a.id FROM public.promote_url_imports i
      JOIN public.importer_pages p ON p.id = i.importer_page_id
      JOIN public.advertisements a ON a.id = i.advert_id
     WHERE p.source_id = p_source_id AND a.lifecycle = 'imported' AND a.owner_id IS NULL
  LOOP
    UPDATE public.advertisements
       SET owner_id = s.media_owner_id, owner_role = 'owner', provenance = 'partner_rate_card',
           business_id = coalesce(business_id, s.business_id)
     WHERE id = v_ad;
    PERFORM public.set_placement_lifecycle(v_ad, 'partner_supplied',
      'Vendor agreement recorded in the Intelligent Importer');
    UPDATE public.placement_field_source
       SET basis = 'partner_supplied', source_label = left('feed: ' || s.name, 120),
           as_of = (now() AT TIME ZONE 'Africa/Lagos')::date
     WHERE advert_id = v_ad AND field = 'pricing' AND basis = 'source_listed';
    v_n := v_n + 1;
  END LOOP;

  PERFORM public.importer_audit('importer_upgraded_public', p_source_id, jsonb_build_object('upgraded', v_n));
  RETURN jsonb_build_object('upgraded', v_n);
END;
$fn$;

REVOKE ALL ON FUNCTION public.importer_publish_public(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_upgrade_public(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.importer_publish_public(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importer_upgrade_public(uuid) TO authenticated;
