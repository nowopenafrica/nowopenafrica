-- AI Business Builder, stage 2: Office files, logo maker, duplicates, collections.
-- Design: docs/superpowers/specs/2026-12-25-ai-business-builder-stage-2-design.md
--
-- Builds on 20261225173500. builder_approve() is still the only way onto a page.
-- The replaced functions keep their stage 1 names, and builder_approve's new
-- argument has a default, so the stage 1 site keeps working after this runs.
--
-- Rollback: re-run the function definitions in 20261225173500 (drop
-- builder_approve(uuid,text,jsonb) first), then drop builder_pictures,
-- builder_sync_pictures, builder_use_logo, builder_keep_picture,
-- builder_make_collection and the three new builder_sources columns.

BEGIN;

ALTER TABLE public.builder_sources DROP CONSTRAINT IF EXISTS builder_sources_kind_check;
ALTER TABLE public.builder_sources ADD CONSTRAINT builder_sources_kind_check
  CHECK (kind IN ('image', 'pdf_page', 'website', 'instagram', 'note', 'document'));
ALTER TABLE public.builder_sources
  ADD COLUMN IF NOT EXISTS thumb text,                              -- 16x16 RGB as hex, for spotting the same picture twice
  ADD COLUMN IF NOT EXISTS keep_both boolean NOT NULL DEFAULT false, -- the admin says it is not a repeat
  ADD COLUMN IF NOT EXISTS derived_from uuid REFERENCES public.builder_sources(id) ON DELETE SET NULL; -- a logo cut from this

-- An item's pictures, cover first.
CREATE OR REPLACE FUNCTION public.builder_pictures(p_value jsonb)
RETURNS uuid[] LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(array_agg(x::uuid ORDER BY n), '{}') FROM (
    SELECT x, min(n) n FROM (
      SELECT p_value ->> 'image_source' x, 0::bigint n
      UNION ALL
      SELECT t.x, t.n FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p_value -> 'images') = 'array' THEN p_value -> 'images' ELSE '[]' END) WITH ORDINALITY t(x, n)
    ) a WHERE x IS NOT NULL GROUP BY x) b;
$$;

-- One picture, one place. Called after an item's pictures changed: what it
-- gained leaves the gallery, what it lost goes back there.
CREATE OR REPLACE FUNCTION public.builder_sync_pictures(p_item uuid, p_old uuid[], p_new uuid[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.builder_items; v_added uuid[]; v_lost uuid[];
BEGIN
  SELECT * INTO i FROM public.builder_items WHERE id = p_item;
  v_added := ARRAY(SELECT unnest(p_new) EXCEPT SELECT unnest(p_old));
  v_lost := ARRAY(SELECT unnest(p_old) EXCEPT SELECT unnest(p_new));
  IF i.kind = 'project' AND v_added <> '{}' THEN
    IF (SELECT count(*) FROM public.builder_sources WHERE session_id = i.session_id AND kind = 'image' AND id = ANY (v_added)) <> cardinality(v_added) THEN
      RAISE EXCEPTION 'That picture is not in the materials.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.builder_items x WHERE x.session_id = i.session_id AND x.id <> p_item AND x.status <> 'rejected'
        AND public.builder_pictures(x.value) && v_added
        AND (x.status = 'approved' OR NOT (x.kind = 'gallery' OR (x.kind = 'project' AND x.origin = 'written' AND NOT x.typed AND cardinality(public.builder_pictures(x.value)) = 1)))) THEN
      RAISE EXCEPTION 'One of those pictures is already used in another place. Take it out there first.';
    END IF;
  END IF;
  DELETE FROM public.builder_items x WHERE x.session_id = i.session_id AND x.id <> p_item AND x.status <> 'approved'
    AND public.builder_pictures(x.value) && v_added
    AND (x.kind = 'gallery' OR (x.kind = 'project' AND x.origin = 'written' AND NOT x.typed AND cardinality(public.builder_pictures(x.value)) = 1));
  IF i.kind <> 'logo' THEN  -- an old logo is not a gallery photo
    INSERT INTO public.builder_items (session_id, item_key, kind, value, origin, source_ids, edited)
    SELECT i.session_id, 'gallery:' || s.id, 'gallery', jsonb_build_object('caption', coalesce(s.reading -> 'image' ->> 'subject', ''), 'image_source', s.id), 'found', ARRAY[s.id], true
      FROM public.builder_sources s
     WHERE s.id = ANY (v_lost) AND s.session_id = i.session_id AND s.kind = 'image'
       AND NOT EXISTS (SELECT 1 FROM public.builder_items x WHERE x.session_id = i.session_id AND x.status <> 'rejected' AND s.id = ANY (public.builder_pictures(x.value)))
    ON CONFLICT (session_id, item_key) DO NOTHING;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.builder_add_source(p_session uuid, p jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_business uuid; v_id uuid; v_kind text := p ->> 'kind';
BEGIN
  SELECT business_id INTO v_business FROM public.builder_sessions WHERE id = p_session;
  PERFORM public.builder_guard(v_business);
  IF (SELECT count(*) FROM public.builder_sources WHERE session_id = p_session) >= 40 THEN
    RAISE EXCEPTION 'A business can hold 40 materials. Remove some first.';
  END IF;
  IF v_kind IN ('image', 'pdf_page') AND coalesce(p ->> 'read_path', '') NOT LIKE p_session::text || '/%' THEN
    RAISE EXCEPTION 'Bad file path';
  END IF;
  IF p ->> 'storage_path' IS NOT NULL AND p ->> 'storage_path' NOT LIKE p_session::text || '/%' THEN
    RAISE EXCEPTION 'Bad file path';
  END IF;
  IF v_kind = 'website' AND coalesce(p ->> 'url', '') !~* '^https?://' THEN RAISE EXCEPTION 'That is not a web address.'; END IF;
  IF v_kind = 'instagram' AND coalesce(p ->> 'url', '') !~ '^https://www\.instagram\.com/[A-Za-z0-9._]{1,30}/$' THEN RAISE EXCEPTION 'That is not an Instagram profile link.'; END IF;
  IF v_kind IN ('note', 'document') AND btrim(coalesce(p ->> 'input_text', '')) = '' THEN RAISE EXCEPTION 'There is no text in it.'; END IF;
  IF p ->> 'thumb' IS NOT NULL AND (length(p ->> 'thumb') <> 1536 OR p ->> 'thumb' !~ '^[0-9a-f]+$') THEN RAISE EXCEPTION 'Bad picture print'; END IF;

  INSERT INTO public.builder_sources (session_id, kind, label, storage_path, read_path, url, input_text, sha256, width, height, thumb)
  VALUES (p_session, v_kind, left(coalesce(nullif(btrim(p ->> 'label'), ''), 'Untitled'), 200),
          p ->> 'storage_path', p ->> 'read_path', p ->> 'url', left(p ->> 'input_text', 20000),
          coalesce(p ->> 'sha256', md5(coalesce(p ->> 'url', '') || coalesce(p ->> 'input_text', ''))),
          (p ->> 'width')::int, (p ->> 'height')::int, p ->> 'thumb')
  ON CONFLICT (session_id, sha256) DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id;  -- null = the same file or link is already there
END $$;

CREATE OR REPLACE FUNCTION public.builder_remove_source(p_source uuid)
RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.builder_sources; v_business uuid;
BEGIN
  SELECT * INTO s FROM public.builder_sources WHERE id = p_source;
  IF NOT FOUND THEN RETURN '{}'; END IF;
  SELECT business_id INTO v_business FROM public.builder_sessions WHERE id = s.session_id;
  PERFORM public.builder_guard(v_business);
  IF EXISTS (SELECT 1 FROM public.builder_items WHERE session_id = s.session_id AND status = 'approved' AND p_source = ANY (source_ids)) THEN
    RAISE EXCEPTION 'An approved detail came from this material. Undo that first.';
  END IF;
  -- A collection loses the picture, not its other pictures.
  UPDATE public.builder_items i SET value = i.value || jsonb_build_object('image_source', r.pics -> 0, 'images', r.pics - 0)
    FROM (SELECT x.id, (SELECT jsonb_agg(p ORDER BY n) FROM unnest(public.builder_pictures(x.value)) WITH ORDINALITY u(p, n) WHERE p <> p_source) pics
            FROM public.builder_items x WHERE x.session_id = s.session_id AND x.status <> 'approved') r
   WHERE r.id = i.id AND r.pics IS NOT NULL AND p_source = ANY (public.builder_pictures(i.value));
  DELETE FROM public.builder_items WHERE session_id = s.session_id AND status <> 'approved'
     AND (source_ids = ARRAY[p_source] OR value ->> 'image_source' = p_source::text);
  UPDATE public.builder_items SET source_ids = array_remove(source_ids, p_source) WHERE session_id = s.session_id;
  DELETE FROM public.builder_sources WHERE id = p_source;
  RETURN array_remove(ARRAY[s.storage_path, s.read_path], NULL);
END $$;

CREATE OR REPLACE FUNCTION public.builder_update_item(p_item uuid, p_value jsonb, p_kind text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.builder_items; b public.businesses; v_kind text; v_alt uuid; v_typed boolean; v_old uuid[]; v_new uuid[];
BEGIN
  SELECT * INTO i FROM public.builder_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item no longer exists.'; END IF;
  SELECT * INTO b FROM public.builder_guard((SELECT business_id FROM public.builder_sessions WHERE id = i.session_id));
  IF i.status = 'approved' THEN RAISE EXCEPTION 'Undo this item before editing it.'; END IF;
  IF jsonb_typeof(p_value) <> 'object' THEN RAISE EXCEPTION 'Bad value'; END IF;
  v_kind := coalesce(p_kind, i.kind);
  -- Only a picture can move between places; a phone number cannot become a logo.
  IF v_kind <> i.kind AND (i.kind = 'field' OR v_kind = 'field' OR i.value ->> 'image_source' IS NULL) THEN
    RAISE EXCEPTION 'Only a picture can be moved to another section.';
  END IF;
  IF v_kind <> i.kind AND v_kind IN ('logo', 'cover') AND EXISTS (
    SELECT 1 FROM public.builder_items WHERE session_id = i.session_id AND kind = v_kind AND id <> i.id AND status = 'approved') THEN
    RAISE EXCEPTION 'A % is already approved. Undo it first.', v_kind;
  END IF;
  IF v_kind <> i.kind AND v_kind IN ('logo', 'cover') THEN
    -- The picture it replaces goes to the gallery, not away.
    UPDATE public.builder_items SET kind = 'gallery', item_key = 'gallery:' || (value ->> 'image_source'), base = NULL,
           needs_choice = false, note = ''
     WHERE session_id = i.session_id AND kind = v_kind AND id <> i.id;
  END IF;
  -- Picking one of the other values found: the credit moves to where it was found.
  SELECT (a ->> 'source_id')::uuid INTO v_alt FROM jsonb_array_elements(i.alternatives) a
   WHERE v_kind = i.kind AND a -> 'value' = CASE WHEN i.kind = 'field' THEN p_value -> 'value'
     WHEN i.kind IN ('service', 'product') THEN p_value -> 'price' ELSE p_value -> 'image_source' END
     AND p_value <> i.value LIMIT 1;
  v_typed := v_alt IS NULL AND v_kind = i.kind AND p_value <> i.value;
  v_old := public.builder_pictures(i.value); v_new := public.builder_pictures(p_value);
  UPDATE public.builder_items
     SET typed = typed OR v_typed,
         evidence = CASE WHEN v_alt IS NOT NULL OR v_typed THEN '' ELSE evidence END,
         source_ids = CASE WHEN v_kind = 'project' AND v_old <> v_new
                             THEN ARRAY(SELECT unnest(source_ids) EXCEPT SELECT unnest(v_old)) || v_new
                           WHEN v_alt IS NULL THEN source_ids
                           WHEN i.kind IN ('service', 'product') THEN ARRAY(SELECT DISTINCT unnest(source_ids || v_alt))
                           ELSE ARRAY[v_alt] END,
         value = p_value, kind = v_kind, edited = true, needs_choice = false, note = '', status = 'pending',
         item_key = CASE WHEN v_kind = i.kind THEN i.item_key
                         WHEN v_kind IN ('logo', 'cover') THEN v_kind
                         ELSE v_kind || ':' || (p_value ->> 'image_source') END,
         base = CASE v_kind WHEN 'logo' THEN to_jsonb(b.logo_url) WHEN 'cover' THEN to_jsonb(b.image_url)
                            WHEN 'field' THEN i.base END
   WHERE id = p_item;
  PERFORM public.builder_sync_pictures(p_item, v_old, v_new);
END $$;

DROP FUNCTION IF EXISTS public.builder_approve(uuid, text);
CREATE OR REPLACE FUNCTION public.builder_approve(p_item uuid, p_image_url text DEFAULT NULL, p_images jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  i public.builder_items; s public.builder_sessions; b public.businesses;
  v_live jsonb; v_patch jsonb; v_prev jsonb; v_ref uuid; v_name text; v_text text; v_folder text; v_more uuid[]; v_images jsonb := '[]';
BEGIN
  SELECT * INTO i FROM public.builder_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item no longer exists.'; END IF;
  SELECT * INTO s FROM public.builder_sessions WHERE id = i.session_id;
  SELECT * INTO b FROM public.builder_guard(s.business_id);
  IF i.status = 'approved' THEN RETURN jsonb_build_object('ok', true); END IF;
  IF i.needs_choice THEN RAISE EXCEPTION 'Choose an option for this item first.'; END IF;

  v_folder := 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/business-images/builder/' || b.id::text || '/';
  IF i.value ->> 'image_source' IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.builder_sources WHERE id::text = i.value ->> 'image_source' AND session_id = s.id AND kind = 'image') THEN
      RAISE EXCEPTION 'The picture for this item is no longer in the materials.';
    END IF;
    IF coalesce(p_image_url, '') NOT LIKE v_folder || '%' THEN
      RAISE EXCEPTION 'The picture was not published first.';
    END IF;
  ELSE
    p_image_url := NULL;
    IF i.kind IN ('logo', 'cover', 'gallery') THEN RAISE EXCEPTION 'This item has no picture.'; END IF;
  END IF;

  -- The other pictures of a collection, in order, each published first.
  IF i.kind = 'project' THEN
    v_more := (public.builder_pictures(i.value))[2:];
    IF cardinality(v_more) > 0 THEN
      IF jsonb_typeof(p_images) IS DISTINCT FROM 'array' OR jsonb_array_length(p_images) <> cardinality(v_more)
         OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_images) u WHERE u NOT LIKE v_folder || '%') THEN
        RAISE EXCEPTION 'The pictures were not all published first.';
      END IF;
      IF (SELECT count(*) FROM public.builder_sources WHERE id = ANY (v_more) AND session_id = s.id AND kind = 'image') <> cardinality(v_more) THEN
        RAISE EXCEPTION 'A picture in this collection is no longer in the materials.';
      END IF;
      SELECT jsonb_agg(jsonb_build_object('url', u, 'alt', coalesce(x.reading -> 'image' ->> 'subject', '')) ORDER BY n) INTO v_images
        FROM jsonb_array_elements_text(p_images) WITH ORDINALITY q(u, n) JOIN public.builder_sources x ON x.id = v_more[n];
    END IF;
  END IF;

  IF i.kind IN ('field', 'logo', 'cover') THEN
    IF i.kind = 'field' AND NOT public.builder_field_allowed(i.field) THEN RAISE EXCEPTION 'Field % cannot be set here.', i.field; END IF;
    v_live := CASE i.kind WHEN 'field' THEN public.builder_live_value(b, i.field)
                          WHEN 'logo' THEN to_jsonb(b.logo_url) ELSE to_jsonb(b.image_url) END;
    IF v_live IS DISTINCT FROM i.base THEN
      UPDATE public.builder_items SET base = v_live WHERE id = p_item;
      RETURN jsonb_build_object('ok', false, 'reason', 'changed', 'current', v_live);
    END IF;

    IF i.kind = 'logo' THEN
      v_patch := jsonb_build_object('logo_url', p_image_url, 'logo_source', CASE WHEN s.supplied_by_business THEN 'business' ELSE 'unknown' END,
        'logo_source_url', NULL, 'logo_attribution', NULL, 'logo_licence', NULL);
    ELSIF i.kind = 'cover' THEN
      v_patch := jsonb_build_object('image_url', p_image_url, 'image_source', CASE WHEN s.supplied_by_business THEN 'business' ELSE 'unknown' END,
        'image_source_url', NULL, 'image_attribution', NULL, 'image_licence', NULL, 'cover_focal_x', NULL, 'cover_focal_y', NULL);
    ELSIF i.field LIKE 'social\_links.%' THEN
      IF coalesce(i.value ->> 'value', '') !~* '^https?://\S+$' THEN RAISE EXCEPTION 'A social link must be a full web address.'; END IF;
      v_patch := jsonb_build_object('social_links', coalesce(b.social_links, '{}') || jsonb_build_object(split_part(i.field, '.', 2), i.value ->> 'value'));
    ELSIF i.field IN ('payment_methods', 'languages', 'core_values', 'why_us', 'faqs') THEN
      IF jsonb_typeof(i.value -> 'value') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Expected a list'; END IF;
      v_patch := jsonb_build_object(i.field, i.value -> 'value');
    ELSE
      v_text := btrim(coalesce(i.value ->> 'value', ''));
      IF v_text = '' THEN RAISE EXCEPTION 'This item is empty.'; END IF;
      IF i.field = 'founded_year' AND v_text !~ '^\d{4}$' THEN RAISE EXCEPTION 'The year must be four digits.'; END IF;
      IF i.field = 'website' AND v_text !~* '^https?://\S+$' THEN RAISE EXCEPTION 'The website must be a full web address.'; END IF;
      v_patch := jsonb_build_object(i.field, v_text);
      IF i.field = 'opening_hours' THEN
        v_patch := v_patch || jsonb_build_object('hours_source', 'ai_builder', 'hours_source_url', NULL, 'hours_last_verified', now(),
          'availability_confirmation', 'timed', 'is_24_hours', v_text ~* '24\s*/\s*7|24 *hours|always open');
      END IF;
    END IF;

    SELECT jsonb_object_agg(k, to_jsonb(b) -> k) INTO v_prev FROM jsonb_object_keys(v_patch) k;
    PERFORM public.builder_write(b.id, v_patch);
    -- Read back: triggers tidy some values, and undo compares against the truth.
    SELECT jsonb_object_agg(k, to_jsonb(x) -> k) INTO v_patch
      FROM public.businesses x, jsonb_object_keys(v_patch) k WHERE x.id = b.id;
  ELSE
    v_name := btrim(coalesce(i.value ->> 'name', i.value ->> 'title', ''));
    -- source_derived: live, but the page says the business has not confirmed it.
    -- ('suggested' would be approved here and then hidden by the public policy.)
    IF i.kind = 'gallery' THEN
      INSERT INTO public.business_gallery (business_id, image_url, caption, content_status, source_type, source_name, requires_confirmation, published, reviewed_at, reviewed_by)
      VALUES (b.id, p_image_url, nullif(btrim(coalesce(i.value ->> 'caption', '')), ''), 'source_derived', 'ai_builder', 'Business materials', true, true, now(), auth.uid())
      RETURNING id INTO v_ref;
    ELSIF v_name = '' THEN
      RAISE EXCEPTION 'Give this item a name first.';
    ELSIF i.kind = 'service' THEN
      IF EXISTS (SELECT 1 FROM public.business_services WHERE business_id = b.id AND lower(btrim(name)) = lower(v_name)) THEN RAISE EXCEPTION '"%" is already on the page.', v_name; END IF;
      INSERT INTO public.business_services (business_id, name, description, price, image_url, content_status, source_type, source_name, requires_confirmation, published, reviewed_at, reviewed_by)
      VALUES (b.id, v_name, nullif(btrim(coalesce(i.value ->> 'description', '')), ''), nullif(btrim(coalesce(i.value ->> 'price', '')), ''), p_image_url, 'source_derived', 'ai_builder', 'Business materials', true, true, now(), auth.uid())
      RETURNING id INTO v_ref;
    ELSIF i.kind = 'product' THEN
      IF EXISTS (SELECT 1 FROM public.business_products WHERE business_id = b.id AND lower(btrim(name)) = lower(v_name)) THEN RAISE EXCEPTION '"%" is already on the page.', v_name; END IF;
      INSERT INTO public.business_products (business_id, name, description, price, image_url, content_status, source_type, source_name, requires_confirmation, published, reviewed_at, reviewed_by)
      VALUES (b.id, v_name, nullif(btrim(coalesce(i.value ->> 'description', '')), ''), nullif(btrim(coalesce(i.value ->> 'price', '')), ''), p_image_url, 'source_derived', 'ai_builder', 'Business materials', true, true, now(), auth.uid())
      RETURNING id INTO v_ref;
    ELSE
      INSERT INTO public.business_projects (business_id, title, summary, cover_url, images, published)
      VALUES (b.id, v_name, nullif(btrim(coalesce(i.value ->> 'summary', '')), ''), p_image_url, v_images, true)
      RETURNING id INTO v_ref;
    END IF;
  END IF;

  UPDATE public.builder_items SET status = 'approved', previous = v_prev,
         applied = coalesce(v_patch, jsonb_build_object('image_url', p_image_url, 'images', v_images)), applied_ref = v_ref,
         reviewed_by = auth.uid(), reviewed_at = now() WHERE id = p_item;
  PERFORM public.builder_audit('builder.approve', b.id, jsonb_build_object('item', p_item, 'kind', i.kind, 'field', i.field,
    'origin', i.origin, 'typed', i.typed, 'sources', to_jsonb(i.source_ids), 'previous', v_prev));
  RETURN jsonb_build_object('ok', true);
END $$;

-- A logo the admin cut from one of the materials. It is saved as a new material
-- and drafted as the logo; the picture it came from is not changed. Returns the
-- files of an earlier, undecided cut that this one replaces.
CREATE OR REPLACE FUNCTION public.builder_use_logo(p_from uuid, p jsonb)
RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.builder_sources; b public.businesses; o public.builder_items; d public.builder_sources; v_id uuid; v_gone text[] := '{}';
BEGIN
  SELECT * INTO f FROM public.builder_sources WHERE id = p_from;
  IF NOT FOUND OR f.kind NOT IN ('image', 'pdf_page') THEN RAISE EXCEPTION 'Choose a picture from the materials.'; END IF;
  SELECT * INTO b FROM public.builder_guard((SELECT business_id FROM public.builder_sessions WHERE id = f.session_id));
  IF coalesce(p ->> 'storage_path', '') NOT LIKE f.session_id::text || '/%' OR coalesce(p ->> 'read_path', '') NOT LIKE f.session_id::text || '/%' THEN
    RAISE EXCEPTION 'Bad file path';
  END IF;
  SELECT * INTO o FROM public.builder_items WHERE session_id = f.session_id AND kind = 'logo' ORDER BY (status = 'approved') DESC LIMIT 1;
  IF o.status = 'approved' THEN RAISE EXCEPTION 'A logo is already approved. Undo it first.'; END IF;
  IF o.id IS NOT NULL THEN
    DELETE FROM public.builder_items WHERE session_id = f.session_id AND kind = 'logo';
    SELECT * INTO d FROM public.builder_sources WHERE id::text = o.value ->> 'image_source' AND derived_from IS NOT NULL;
  END IF;
  INSERT INTO public.builder_sources (session_id, kind, label, storage_path, read_path, sha256, width, height, status, read_at, derived_from, reading)
  VALUES (f.session_id, 'image', left('Logo from ' || f.label, 200), p ->> 'storage_path', p ->> 'read_path', p ->> 'sha256', (p ->> 'width')::int, (p ->> 'height')::int,
    'read', now(), coalesce(f.derived_from, f.id),
    '{"text":"","image":{"role":"logo","subject":"Logo","confidence":1},"facts":[],"services":[],"products":[],"projects":[],"namesBusiness":null,"dropped":[]}')
  RETURNING id INTO v_id;
  IF d.id IS NOT NULL THEN
    DELETE FROM public.builder_sources WHERE id = d.id;
    v_gone := array_remove(ARRAY[d.storage_path, d.read_path], NULL);
  END IF;
  INSERT INTO public.builder_items (session_id, item_key, kind, value, origin, source_ids, confidence, edited, base)
  VALUES (f.session_id, 'logo', 'logo', jsonb_build_object('caption', 'Logo', 'image_source', v_id), 'found',
    ARRAY[v_id] || ARRAY(SELECT id FROM public.builder_sources WHERE id = coalesce(f.derived_from, f.id)), 100, true, to_jsonb(b.logo_url));
  RETURN v_gone;
END $$;

-- "These are not the same picture": use both.
CREATE OR REPLACE FUNCTION public.builder_keep_picture(p_source uuid, p_keep boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_session uuid;
BEGIN
  SELECT session_id INTO v_session FROM public.builder_sources WHERE id = p_source;
  PERFORM public.builder_guard((SELECT business_id FROM public.builder_sessions WHERE id = v_session));
  UPDATE public.builder_sources SET keep_both = coalesce(p_keep, false) WHERE id = p_source;
END $$;

CREATE OR REPLACE FUNCTION public.builder_make_collection(p_session uuid, p_title text, p_pictures uuid[])
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := gen_random_uuid(); v_pics uuid[];
BEGIN
  PERFORM public.builder_guard((SELECT business_id FROM public.builder_sessions WHERE id = p_session));
  IF btrim(coalesce(p_title, '')) = '' THEN RAISE EXCEPTION 'Give the collection a name.'; END IF;
  IF coalesce(cardinality(p_pictures), 0) < 2 THEN RAISE EXCEPTION 'Choose at least two pictures.'; END IF;
  INSERT INTO public.builder_items (id, session_id, item_key, kind, value, origin, source_ids, confidence, edited, typed)
  VALUES (v_id, p_session, 'project:made:' || v_id, 'project',
    jsonb_build_object('title', left(btrim(p_title), 120), 'summary', '', 'image_source', p_pictures[1], 'images', to_jsonb(p_pictures[2:])), 'found', p_pictures, 100, true, true)
  RETURNING public.builder_pictures(value) INTO v_pics;
  PERFORM public.builder_sync_pictures(v_id, '{}', v_pics);
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.builder_pictures(jsonb), public.builder_sync_pictures(uuid, uuid[], uuid[]), public.builder_approve(uuid, text, jsonb),
  public.builder_use_logo(uuid, jsonb), public.builder_keep_picture(uuid, boolean), public.builder_make_collection(uuid, text, uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.builder_approve(uuid, text, jsonb), public.builder_use_logo(uuid, jsonb),
  public.builder_keep_picture(uuid, boolean), public.builder_make_collection(uuid, text, uuid[]) TO authenticated;

COMMIT;
