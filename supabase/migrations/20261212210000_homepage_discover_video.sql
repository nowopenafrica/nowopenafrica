-- NIDE: the engine labelled every discovered media URL an image. Some listings
-- keep a video file in image_url (found 2026-12-12: a product whose image_url is
-- an .mp4), which rendered as a broken picture. Discovery now sets media_kind to
-- 'video' and the cinematic template for video files, and keeps media_kind and
-- template in step when it refreshes an engine-managed item.
--
-- Function replacement only; no rows are written here. Existing engine items are
-- corrected by the next homepage_refresh().

BEGIN;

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
  SELECT 'business', 'business', b.id::text, b.id,
         CASE WHEN b.image_url ~* '\.(mp4|m4v|webm|mov|ogv)([?#]|$)' THEN 'cinematic_video' ELSE 'split_discovery' END,
         CASE WHEN b.image_url ~* '\.(mp4|m4v|webm|mov|ogv)([?#]|$)' THEN 'video' ELSE 'image' END, b.image_url, nullif(b.logo_url, ''),
         left(b.name, 120), nullif(left(btrim(coalesce(b.description, '')), 280), ''), 'View business',
         '/businesses/' || b.id, b.category, b.location, 'engine', 'approved', true, now()
    FROM public.businesses b
   WHERE b.claim_status = 'claimed' AND b.status = 'open'
     AND coalesce(b.removal_status, 'none') = 'none'
     AND nullif(btrim(b.image_url), '') IS NOT NULL
     AND NOT public.homepage_is_stock_url(b.image_url)
     AND b.image_url ~ '^https://'
  ON CONFLICT (source_kind, source_id) WHERE source_id IS NOT NULL DO UPDATE
     SET media_url = EXCLUDED.media_url, media_kind = EXCLUDED.media_kind, template = EXCLUDED.template,
         logo_url = EXCLUDED.logo_url, headline = EXCLUDED.headline,
         body = EXCLUDED.body, category = EXCLUDED.category, location = EXCLUDED.location, updated_at = now()
   WHERE h.auto_managed
     AND (h.media_url, h.media_kind, h.template, h.logo_url, h.headline, h.body, h.category, h.location)
         IS DISTINCT FROM (EXCLUDED.media_url, EXCLUDED.media_kind, EXCLUDED.template, EXCLUDED.logo_url,
                           EXCLUDED.headline, EXCLUDED.body, EXCLUDED.category, EXCLUDED.location);
  GET DIAGNOSTICS v_biz = ROW_COUNT;

  INSERT INTO public.homepage_items AS h
    (family, source_kind, source_id, business_id, template, media_kind, media_url, logo_url,
     headline, body, cta_label, cta_url, category, location, origin, status, auto_managed, approved_at)
  SELECT 'product', 'product', p.id::text, b.id,
         CASE WHEN p.image_url ~* '\.(mp4|m4v|webm|mov|ogv)([?#]|$)' THEN 'cinematic_video' ELSE 'product_showcase' END,
         CASE WHEN p.image_url ~* '\.(mp4|m4v|webm|mov|ogv)([?#]|$)' THEN 'video' ELSE 'image' END, p.image_url, nullif(b.logo_url, ''),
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
     SET media_url = EXCLUDED.media_url, media_kind = EXCLUDED.media_kind, template = EXCLUDED.template,
         headline = EXCLUDED.headline, body = EXCLUDED.body, updated_at = now()
   WHERE h.auto_managed
     AND (h.media_url, h.media_kind, h.template, h.headline, h.body)
         IS DISTINCT FROM (EXCLUDED.media_url, EXCLUDED.media_kind, EXCLUDED.template, EXCLUDED.headline, EXCLUDED.body);
  GET DIAGNOSTICS v_prod = ROW_COUNT;

  -- Placements listed by their own media owner and through moderation.
  INSERT INTO public.homepage_items AS h
    (family, source_kind, source_id, business_id, template, media_kind, media_url,
     headline, body, cta_label, cta_url, location, country_code, origin, status, auto_managed, approved_at)
  SELECT 'opportunity', 'advert', a.id::text, NULL, 'opportunity',
         CASE WHEN a.image_url ~* '\.(mp4|m4v|webm|mov|ogv)([?#]|$)' THEN 'video' ELSE 'image' END, a.image_url,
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
     SET media_url = EXCLUDED.media_url, media_kind = EXCLUDED.media_kind, template = EXCLUDED.template,
         headline = EXCLUDED.headline, body = EXCLUDED.body, updated_at = now()
   WHERE h.auto_managed
     AND (h.media_url, h.media_kind, h.template, h.headline, h.body)
         IS DISTINCT FROM (EXCLUDED.media_url, EXCLUDED.media_kind, EXCLUDED.template, EXCLUDED.headline, EXCLUDED.body);
  GET DIAGNOSTICS v_adv = ROW_COUNT;

  RETURN jsonb_build_object('businesses', v_biz, 'products', v_prod, 'placements', v_adv);
END;
$fn$;

COMMIT;
