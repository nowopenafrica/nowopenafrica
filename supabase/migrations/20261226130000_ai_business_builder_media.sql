-- AI Business Builder: photos and videos from links (founder, 2026-12-26).
-- Design: docs/superpowers/specs/2026-12-26-ai-business-builder-media-links-design.md
--
-- Two new materials: 'video' (a file we hold) and 'embed' (a post that plays in
-- its platform's own player). builder_approve() is still the only way onto a
-- page. The replaced functions keep their names and arguments, so the site that
-- is live before this runs keeps working after it.
--
-- Rollback:
--   DELETE FROM builder_items WHERE id in items whose image_source is a video or embed; DELETE those sources;
--   DROP TRIGGER builder_media_rule ON builder_items; DROP FUNCTION builder_media_rule(), builder_place_media(uuid,text,text);
--   re-run builder_add_source from 20261225210000, builder_undo from 20261225173500, builder_spend and builder_approve
--   from 20261225233000; restore the kind check and the bucket's types and 25 MB limit; DROP COLUMN usage_files.

BEGIN;

ALTER TABLE public.builder_sources DROP CONSTRAINT IF EXISTS builder_sources_kind_check;
ALTER TABLE public.builder_sources ADD CONSTRAINT builder_sources_kind_check
  CHECK (kind IN ('image', 'pdf_page', 'website', 'instagram', 'note', 'document', 'video', 'embed'));
ALTER TABLE public.builder_sessions ADD COLUMN IF NOT EXISTS usage_files integer NOT NULL DEFAULT 0;

UPDATE storage.buckets SET file_size_limit = 52428800, allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
 WHERE id = 'builder-materials';

CREATE OR REPLACE FUNCTION public.builder_add_source(p_session uuid, p jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_business uuid; v_id uuid; v_kind text := p ->> 'kind';
BEGIN
  SELECT business_id INTO v_business FROM public.builder_sessions WHERE id = p_session;
  PERFORM public.builder_guard(v_business);
  IF (SELECT count(*) FROM public.builder_sources WHERE session_id = p_session) >= 80 THEN
    RAISE EXCEPTION 'A business can hold 80 materials. Remove some first.';
  END IF;
  IF v_kind IN ('image', 'pdf_page') AND coalesce(p ->> 'read_path', '') NOT LIKE p_session::text || '/%' THEN
    RAISE EXCEPTION 'Bad file path';
  END IF;
  IF v_kind = 'video' AND p ->> 'storage_path' IS NULL THEN RAISE EXCEPTION 'Bad file path'; END IF;
  IF v_kind = 'embed' AND coalesce(p ->> 'url', '') !~ '^https://(www\.youtube\.com/watch\?v=|vimeo\.com/|www\.tiktok\.com/@|www\.instagram\.com/(p|reel)/|www\.facebook\.com/)[^\s"<>]+$' THEN
    RAISE EXCEPTION 'That is not a post we can play.';
  END IF;
  IF v_kind IN ('image', 'video') AND p ->> 'url' IS NOT NULL AND p ->> 'url' !~* '^https?://\S+$' THEN RAISE EXCEPTION 'That is not a web address.'; END IF;
  IF p ->> 'storage_path' IS NOT NULL AND p ->> 'storage_path' NOT LIKE p_session::text || '/%' THEN
    RAISE EXCEPTION 'Bad file path';
  END IF;
  IF v_kind = 'website' AND coalesce(p ->> 'url', '') !~* '^https?://' THEN RAISE EXCEPTION 'That is not a web address.'; END IF;
  IF v_kind = 'instagram' AND coalesce(p ->> 'url', '') !~ '^https://www\.instagram\.com/[A-Za-z0-9._]{1,30}/$' THEN RAISE EXCEPTION 'That is not an Instagram profile link.'; END IF;
  IF v_kind IN ('note', 'document') AND btrim(coalesce(p ->> 'input_text', '')) = '' THEN RAISE EXCEPTION 'There is no text in it.'; END IF;
  IF p ->> 'thumb' IS NOT NULL AND (length(p ->> 'thumb') <> 1536 OR p ->> 'thumb' !~ '^[0-9a-f]+$') THEN RAISE EXCEPTION 'Bad picture print'; END IF;

  INSERT INTO public.builder_sources (session_id, kind, label, storage_path, read_path, url, input_text, sha256, width, height, thumb, status)
  VALUES (p_session, v_kind, left(coalesce(nullif(btrim(p ->> 'label'), ''), 'Untitled'), 200),
          p ->> 'storage_path', p ->> 'read_path', p ->> 'url', left(p ->> 'input_text', 20000),
          coalesce(p ->> 'sha256', md5(coalesce(p ->> 'url', '') || coalesce(p ->> 'input_text', ''))),
          (p ->> 'width')::int, (p ->> 'height')::int, p ->> 'thumb',
          CASE WHEN v_kind IN ('video', 'embed') THEN 'read' ELSE 'waiting' END)  -- the AI cannot watch a video
  ON CONFLICT (session_id, sha256) DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id;  -- null = the same file or link is already there
END $$;

-- Unchanged except for 'file': an owner may have 100 files fetched a day.
CREATE OR REPLACE FUNCTION public.builder_spend(p_session uuid, p_kind text, p_back boolean DEFAULT false)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid; v_day date := (now() AT TIME ZONE 'Africa/Lagos')::date; v_used integer;
BEGIN
  IF p_kind NOT IN ('read', 'write', 'file') THEN RAISE EXCEPTION 'Bad kind'; END IF;
  SELECT owner_id INTO v_owner FROM public.builder_sessions WHERE id = p_session;
  IF v_owner IS NULL THEN RETURN FOUND; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('builder_spend:' || v_owner));
  IF p_back THEN
    UPDATE public.builder_sessions SET usage_reads = greatest(0, usage_reads - (p_kind = 'read')::int), usage_writes = greatest(0, usage_writes - (p_kind = 'write')::int),
           usage_files = greatest(0, usage_files - (p_kind = 'file')::int)
     WHERE id = p_session AND usage_day = v_day;
    RETURN true;
  END IF;
  SELECT coalesce(sum(CASE p_kind WHEN 'read' THEN usage_reads WHEN 'file' THEN usage_files ELSE usage_writes END), 0) INTO v_used
    FROM public.builder_sessions WHERE owner_id = v_owner AND usage_day = v_day;
  IF v_used >= (CASE p_kind WHEN 'read' THEN 20 WHEN 'file' THEN 100 ELSE 10 END) THEN RETURN false; END IF;
  UPDATE public.builder_sessions SET usage_day = v_day,
         usage_reads  = CASE WHEN usage_day = v_day THEN usage_reads  ELSE 0 END + (p_kind = 'read')::int,
         usage_writes = CASE WHEN usage_day = v_day THEN usage_writes ELSE 0 END + (p_kind = 'write')::int,
         usage_files  = CASE WHEN usage_day = v_day THEN usage_files  ELSE 0 END + (p_kind = 'file')::int
   WHERE id = p_session;
  RETURN true;
END $$;

-- A video has fewer places than a picture, whichever function puts it there.
CREATE OR REPLACE FUNCTION public.builder_media_rule()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_pics uuid[]; v_src public.builder_sources;
BEGIN
  IF NEW.kind = 'field' THEN RETURN NEW; END IF;
  v_pics := public.builder_pictures(NEW.value);
  SELECT * INTO v_src FROM public.builder_sources WHERE id = ANY (v_pics) AND session_id = NEW.session_id AND kind IN ('video', 'embed') LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF NEW.kind NOT IN ('gallery', 'cover', 'project') THEN
    RAISE EXCEPTION 'A video can go in the gallery, the portfolio or the cover. Use a still from it here.';
  END IF;
  IF v_src.kind = 'embed' AND NEW.kind <> 'gallery' AND v_src.url !~ '^https://(www\.youtube\.com|vimeo\.com)/' THEN
    RAISE EXCEPTION 'This post can only go in the gallery. YouTube and Vimeo videos can go anywhere a video can.';
  END IF;
  IF cardinality(v_pics) > 1 THEN RAISE EXCEPTION 'A video cannot be part of a picture collection.'; END IF;
  -- What approving would replace is the page's cover video, not its photo.
  IF NEW.kind = 'cover' AND (TG_OP = 'INSERT' OR OLD.kind <> 'cover' OR OLD.value ->> 'image_source' IS DISTINCT FROM NEW.value ->> 'image_source') THEN
    SELECT to_jsonb(b.cover_video_url) INTO NEW.base FROM public.businesses b JOIN public.builder_sessions s ON s.business_id = b.id WHERE s.id = NEW.session_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS builder_media_rule ON public.builder_items;
CREATE TRIGGER builder_media_rule BEFORE INSERT OR UPDATE OF kind, value ON public.builder_items FOR EACH ROW EXECUTE FUNCTION public.builder_media_rule();

-- A person says where a picture or video goes, so the AI need not look at it.
CREATE OR REPLACE FUNCTION public.builder_place_media(p_source uuid, p_kind text, p_caption text DEFAULT '')
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.builder_sources; v_id uuid; v_words text := left(btrim(coalesce(p_caption, '')), 120); v_pic jsonb;
BEGIN
  SELECT * INTO s FROM public.builder_sources WHERE id = p_source FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That material no longer exists.'; END IF;
  PERFORM public.builder_guard((SELECT business_id FROM public.builder_sessions WHERE id = s.session_id));
  IF s.kind NOT IN ('image', 'video', 'embed') THEN RAISE EXCEPTION 'Only a picture or video can be placed.'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('logo', 'cover', 'gallery', 'project', 'product', 'service') THEN RAISE EXCEPTION 'Bad place'; END IF;
  IF EXISTS (SELECT 1 FROM public.builder_items WHERE session_id = s.session_id AND status <> 'rejected' AND p_source = ANY (public.builder_pictures(value))) THEN
    RAISE EXCEPTION 'That one already has a place.';
  END IF;
  IF s.kind = 'image' THEN
    UPDATE public.builder_sources SET status = 'read', error = NULL, read_at = now(), reading = jsonb_build_object('text', '',
      'image', jsonb_build_object('role', CASE p_kind WHEN 'project' THEN 'portfolio' WHEN 'cover' THEN 'premises' WHEN 'gallery' THEN 'premises' ELSE p_kind END, 'subject', v_words, 'confidence', 1),
      'facts', '[]'::jsonb, 'services', '[]'::jsonb, 'products', '[]'::jsonb, 'projects', '[]'::jsonb, 'namesBusiness', NULL, 'dropped', '[]'::jsonb)
     WHERE id = p_source AND status <> 'read';
  END IF;
  -- Turned down here before: this is a fresh decision about the same picture.
  DELETE FROM public.builder_items WHERE session_id = s.session_id AND status = 'rejected' AND public.builder_pictures(value) = ARRAY[p_source];
  v_pic := jsonb_build_object('image_source', p_source);
  INSERT INTO public.builder_items (session_id, item_key, kind, value, origin, source_ids, confidence, edited)
  VALUES (s.session_id, 'gallery:' || p_source, 'gallery', v_pic || jsonb_build_object('caption', v_words), 'found', ARRAY[p_source], 100, true)
  RETURNING id INTO v_id;
  IF p_kind <> 'gallery' THEN
    -- One rule for taking the logo or cover's place, already written there.
    PERFORM public.builder_update_item(v_id, v_pic || CASE
      WHEN p_kind IN ('product', 'service') THEN jsonb_build_object('name', v_words, 'description', '', 'price', '')
      WHEN p_kind = 'project' THEN jsonb_build_object('title', v_words, 'summary', '')
      ELSE jsonb_build_object('caption', v_words) END, p_kind);
  END IF;
  RETURN v_id;
END $$;

-- Unchanged except for videos: a cover video has its own column, a post keeps its own address.
CREATE OR REPLACE FUNCTION public.builder_approve(p_item uuid, p_image_url text DEFAULT NULL, p_images jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  i public.builder_items; s public.builder_sessions; b public.businesses;
  v_live jsonb; v_patch jsonb; v_prev jsonb; v_ref uuid; v_name text; v_text text; v_folder text; v_more uuid[]; v_images jsonb := '[]';
  v_own boolean; v_status public.content_provenance; v_src public.builder_sources; v_film boolean := false;
BEGIN
  SELECT * INTO i FROM public.builder_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item no longer exists.'; END IF;
  SELECT * INTO s FROM public.builder_sessions WHERE id = i.session_id;
  SELECT * INTO b FROM public.builder_guard(s.business_id);
  v_own := s.owner_id IS NOT NULL;
  v_status := CASE WHEN v_own THEN 'owner_confirmed' ELSE 'source_derived' END;
  IF i.status = 'approved' THEN RETURN jsonb_build_object('ok', true); END IF;
  IF i.needs_choice THEN RAISE EXCEPTION 'Choose an option for this item first.'; END IF;

  v_folder := 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/business-images/builder/' || b.id::text || '/';
  IF i.value ->> 'image_source' IS NOT NULL THEN
    SELECT * INTO v_src FROM public.builder_sources WHERE id::text = i.value ->> 'image_source' AND session_id = s.id AND kind IN ('image', 'video', 'embed');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The picture for this item is no longer in the materials.';
    END IF;
    v_film := v_src.kind <> 'image';
    -- A post stays on its platform, at exactly the address that was reviewed.
    IF (CASE WHEN v_src.kind = 'embed' THEN p_image_url IS DISTINCT FROM v_src.url ELSE coalesce(p_image_url, '') NOT LIKE v_folder || '%' END) THEN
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
                          WHEN 'logo' THEN to_jsonb(b.logo_url) ELSE to_jsonb(CASE WHEN v_film THEN b.cover_video_url ELSE b.image_url END) END;
    IF v_live IS DISTINCT FROM i.base THEN
      UPDATE public.builder_items SET base = v_live WHERE id = p_item;
      RETURN jsonb_build_object('ok', false, 'reason', 'changed', 'current', v_live);
    END IF;

    IF i.kind = 'logo' THEN
      v_patch := jsonb_build_object('logo_url', p_image_url, 'logo_source', CASE WHEN s.supplied_by_business THEN 'business' ELSE 'unknown' END,
        'logo_source_url', NULL, 'logo_attribution', NULL, 'logo_licence', NULL);
    ELSIF i.kind = 'cover' AND v_film THEN
      v_patch := jsonb_build_object('cover_video_url', p_image_url);  -- the photo stays, as the still behind it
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
        v_patch := v_patch || jsonb_build_object('hours_source', CASE WHEN v_own THEN 'owner' ELSE 'ai_builder' END, 'hours_source_url', NULL, 'hours_last_verified', now(),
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
    -- An owner approving their own page is that confirmation.
    -- ('suggested' would be approved here and then hidden by the public policy.)
    IF i.kind = 'gallery' THEN
      INSERT INTO public.business_gallery (business_id, image_url, caption, content_status, source_type, source_name, requires_confirmation, published, reviewed_at, reviewed_by)
      VALUES (b.id, p_image_url, nullif(btrim(coalesce(i.value ->> 'caption', '')), ''), v_status, 'ai_builder', 'Business materials', NOT v_own, true, now(), auth.uid())
      RETURNING id INTO v_ref;
    ELSIF v_name = '' THEN
      RAISE EXCEPTION 'Give this item a name first.';
    ELSIF i.kind = 'service' THEN
      IF EXISTS (SELECT 1 FROM public.business_services WHERE business_id = b.id AND lower(btrim(name)) = lower(v_name)) THEN RAISE EXCEPTION '"%" is already on the page.', v_name; END IF;
      INSERT INTO public.business_services (business_id, name, description, price, image_url, content_status, source_type, source_name, requires_confirmation, published, reviewed_at, reviewed_by)
      VALUES (b.id, v_name, nullif(btrim(coalesce(i.value ->> 'description', '')), ''), nullif(btrim(coalesce(i.value ->> 'price', '')), ''), p_image_url, v_status, 'ai_builder', 'Business materials', NOT v_own, true, now(), auth.uid())
      RETURNING id INTO v_ref;
    ELSIF i.kind = 'product' THEN
      IF EXISTS (SELECT 1 FROM public.business_products WHERE business_id = b.id AND lower(btrim(name)) = lower(v_name)) THEN RAISE EXCEPTION '"%" is already on the page.', v_name; END IF;
      INSERT INTO public.business_products (business_id, name, description, price, image_url, content_status, source_type, source_name, requires_confirmation, published, reviewed_at, reviewed_by)
      VALUES (b.id, v_name, nullif(btrim(coalesce(i.value ->> 'description', '')), ''), nullif(btrim(coalesce(i.value ->> 'price', '')), ''), p_image_url, v_status, 'ai_builder', 'Business materials', NOT v_own, true, now(), auth.uid())
      RETURNING id INTO v_ref;
    ELSE
      INSERT INTO public.business_projects (business_id, title, summary, cover_url, cover_video_url, images, published)
      VALUES (b.id, v_name, nullif(btrim(coalesce(i.value ->> 'summary', '')), ''), CASE WHEN NOT v_film THEN p_image_url END, CASE WHEN v_film THEN p_image_url END, v_images, true)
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

CREATE OR REPLACE FUNCTION public.builder_undo(p_item uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.builder_items; b public.businesses; v_key text; v_restore jsonb;
BEGIN
  SELECT * INTO i FROM public.builder_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item no longer exists.'; END IF;
  SELECT * INTO b FROM public.builder_guard((SELECT business_id FROM public.builder_sessions WHERE id = i.session_id));
  IF i.status <> 'approved' THEN RETURN jsonb_build_object('ok', true); END IF;

  IF i.kind IN ('field', 'logo', 'cover') THEN
    IF i.field LIKE 'social\_links.%' THEN
      -- One key only: other links approved since must survive.
      v_key := split_part(i.field, '.', 2);
      IF (b.social_links -> v_key) IS DISTINCT FROM (i.applied -> 'social_links' -> v_key) THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'changed');
      END IF;
      v_restore := jsonb_build_object('social_links', CASE WHEN i.previous -> 'social_links' ? v_key
        THEN b.social_links || jsonb_build_object(v_key, i.previous -> 'social_links' -> v_key)
        ELSE b.social_links - v_key END);
    ELSE
      v_key := CASE i.kind WHEN 'logo' THEN 'logo_url' WHEN 'cover' THEN CASE WHEN i.applied ? 'cover_video_url' THEN 'cover_video_url' ELSE 'image_url' END ELSE i.field END;
      IF (to_jsonb(b) -> v_key) IS DISTINCT FROM (i.applied -> v_key) THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'changed');
      END IF;
      v_restore := i.previous;
    END IF;
    PERFORM public.builder_write(b.id, v_restore);
  ELSIF i.kind = 'service' THEN DELETE FROM public.business_services WHERE id = i.applied_ref AND business_id = b.id;
  ELSIF i.kind = 'product' THEN DELETE FROM public.business_products WHERE id = i.applied_ref AND business_id = b.id;
  ELSIF i.kind = 'project' THEN DELETE FROM public.business_projects WHERE id = i.applied_ref AND business_id = b.id;
  ELSE DELETE FROM public.business_gallery WHERE id = i.applied_ref AND business_id = b.id;
  END IF;

  UPDATE public.builder_items SET status = 'pending', previous = NULL, applied = NULL, applied_ref = NULL,
         reviewed_by = auth.uid(), reviewed_at = now() WHERE id = p_item;
  PERFORM public.builder_audit('builder.undo', b.id, jsonb_build_object('item', p_item, 'kind', i.kind, 'field', i.field));
  RETURN jsonb_build_object('ok', true);
END $$;

REVOKE ALL ON FUNCTION public.builder_media_rule(), public.builder_place_media(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.builder_place_media(uuid, text, text) TO authenticated;

COMMIT;
