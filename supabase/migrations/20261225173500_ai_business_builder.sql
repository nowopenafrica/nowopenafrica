-- AI Business Builder, stage 1 (founder approved 2026-12-25).
-- Design: docs/superpowers/specs/2026-12-25-ai-business-builder-design.md
--
-- Private drafts, admin approval. An admin uploads a business's materials, the
-- ai-business-builder function reads them into builder_items, and the ONLY way
-- an item reaches a live profile is builder_approve(), which is admin-only and
-- refuses a claimed or claim-pending listing.
--
-- These tables are separate from business_change_proposals on purpose: that
-- table is publicly readable, and an unreviewed AI draft must not be.
--
-- Rollback:
--   DROP TABLE public.builder_items, public.builder_sources, public.builder_sessions;
--   DROP FUNCTION for each public.builder_* below;
--   DELETE FROM public.ai_task_routes WHERE task LIKE 'builder.%';
--   empty and delete the storage bucket 'builder-materials'.

BEGIN;

CREATE TABLE IF NOT EXISTS public.builder_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  -- The admin's statement that the business handed these files over. Decides
  -- whether approved images are recorded as the business's own.
  supplied_by_business boolean NOT NULL DEFAULT false,
  message text,
  -- One reader at a time, and a dead reader releases itself.
  reading_until timestamptz,
  drafted_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.builder_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.builder_sessions(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('image', 'pdf_page', 'website', 'instagram', 'note')),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 200),
  storage_path text,   -- the file as uploaded (images)
  read_path text,      -- the JPEG the model reads
  url text,
  input_text text CHECK (length(input_text) <= 20000),  -- a note, or a PDF page's own text
  sha256 text,
  width integer,
  height integer,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'read', 'failed')),
  error text,
  attempts integer NOT NULL DEFAULT 0,
  reading jsonb,       -- the grounded reading (businessBuilder.ts GroundedReading)
  model text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, sha256)
);
CREATE INDEX IF NOT EXISTS builder_sources_session ON public.builder_sources (session_id, created_at);

CREATE TABLE IF NOT EXISTS public.builder_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.builder_sessions(id) ON DELETE CASCADE,
  item_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('field', 'service', 'product', 'project', 'gallery', 'logo', 'cover')),
  field text,
  value jsonb NOT NULL,
  origin text NOT NULL CHECK (origin IN ('found', 'written')),
  source_ids uuid[] NOT NULL DEFAULT '{}',
  evidence text NOT NULL DEFAULT '',
  confidence integer NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 100),
  needs_choice boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  alternatives jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  edited boolean NOT NULL DEFAULT false,  -- an admin has touched it: re-reading leaves it alone
  typed boolean NOT NULL DEFAULT false,   -- the words are the admin's own, not the material's or the AI's
  base jsonb,          -- what the page said when the draft was made
  previous jsonb,      -- the columns approval replaced, for undo
  applied jsonb,       -- the columns approval wrote
  applied_ref uuid,    -- the row approval created
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, item_key)
);

ALTER TABLE public.builder_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.builder_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.builder_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.builder_sessions, public.builder_sources, public.builder_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.builder_sessions, public.builder_sources, public.builder_items TO authenticated;
GRANT ALL ON public.builder_sessions, public.builder_sources, public.builder_items TO service_role;

DROP POLICY IF EXISTS builder_sessions_admin_read ON public.builder_sessions;
CREATE POLICY builder_sessions_admin_read ON public.builder_sessions FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
DROP POLICY IF EXISTS builder_sources_admin_read ON public.builder_sources;
CREATE POLICY builder_sources_admin_read ON public.builder_sources FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
DROP POLICY IF EXISTS builder_items_admin_read ON public.builder_items;
CREATE POLICY builder_items_admin_read ON public.builder_items FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

-- Private materials. Paths are <session id>/<file>.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('builder-materials', 'builder-materials', false, 26214400, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS builder_materials_admin_read ON storage.objects;
CREATE POLICY builder_materials_admin_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'builder-materials' AND public.is_admin());
DROP POLICY IF EXISTS builder_materials_admin_insert ON storage.objects;
CREATE POLICY builder_materials_admin_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'builder-materials' AND public.is_admin()
    AND EXISTS (SELECT 1 FROM public.builder_sessions s WHERE s.id::text = (storage.foldername(name))[1]));
DROP POLICY IF EXISTS builder_materials_admin_delete ON storage.objects;
CREATE POLICY builder_materials_admin_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'builder-materials' AND public.is_admin());

-- ---------------------------------------------------------------------------
-- Rules shared by every function
-- ---------------------------------------------------------------------------

-- Admin only, and only while nobody holds or is claiming the listing. Locks
-- the business row so a claim cannot land halfway through an approval.
CREATE OR REPLACE FUNCTION public.builder_guard(p_business uuid)
RETURNS public.businesses
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.businesses;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only' USING errcode = '42501'; END IF;
  SELECT * INTO b FROM public.businesses WHERE id = p_business FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That business no longer exists.'; END IF;
  IF b.user_id IS NOT NULL OR b.claim_status IN ('claimed', 'claim_pending') THEN
    RAISE EXCEPTION 'This listing is claimed or has a claim waiting. Only its owner can change it now.' USING errcode = '42501';
  END IF;
  RETURN b;
END $$;

CREATE OR REPLACE FUNCTION public.builder_audit(p_action text, p_business uuid, p_detail jsonb)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.audit_log (actor_id, actor_email, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()), p_action, 'business', p_business::text, p_detail);
$$;

-- The profile columns a draft may set.
CREATE OR REPLACE FUNCTION public.builder_field_allowed(p_field text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_field IN ('tagline', 'description', 'about', 'story', 'mission', 'vision', 'phone', 'whatsapp', 'email',
    'website', 'address', 'opening_hours', 'founded_year', 'service_area', 'payment_methods', 'languages',
    'core_values', 'why_us', 'faqs',
    'social_links.instagram', 'social_links.facebook', 'social_links.tiktok',
    'social_links.youtube', 'social_links.linkedin', 'social_links.x');
$$;

-- What the page says today for a draft field.
CREATE OR REPLACE FUNCTION public.builder_live_value(b public.businesses, p_field text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT nullif(CASE
    WHEN p_field LIKE 'social\_links.%' THEN b.social_links -> split_part(p_field, '.', 2)
    ELSE to_jsonb(b) -> p_field END, 'null'::jsonb);
$$;

-- Write named columns, typed by the table itself. Column names come only from
-- the functions below, never from a caller.
CREATE OR REPLACE FUNCTION public.builder_write(p_business uuid, p_patch jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_set text;
BEGIN
  SELECT string_agg(format('%1$I = r.%1$I', k), ', ') INTO v_set FROM jsonb_object_keys(p_patch) k;
  EXECUTE format('UPDATE public.businesses b SET %s, updated_at = now()
                    FROM jsonb_populate_record(NULL::public.businesses, $1) r WHERE b.id = $2', v_set)
    USING p_patch, p_business;
END $$;

-- ---------------------------------------------------------------------------
-- Session and materials
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.builder_open(p_business uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM public.builder_guard(p_business);
  INSERT INTO public.builder_sessions (business_id, created_by) VALUES (p_business, auth.uid())
  ON CONFLICT (business_id) DO UPDATE SET updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.builder_set_supplied(p_session uuid, p_supplied boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_business uuid;
BEGIN
  SELECT business_id INTO v_business FROM public.builder_sessions WHERE id = p_session;
  PERFORM public.builder_guard(v_business);
  UPDATE public.builder_sessions SET supplied_by_business = coalesce(p_supplied, false), updated_at = now() WHERE id = p_session;
  PERFORM public.builder_audit('builder.supplied', v_business, jsonb_build_object('supplied_by_business', p_supplied));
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
  IF v_kind = 'note' AND btrim(coalesce(p ->> 'input_text', '')) = '' THEN RAISE EXCEPTION 'The note is empty.'; END IF;

  INSERT INTO public.builder_sources (session_id, kind, label, storage_path, read_path, url, input_text, sha256, width, height)
  VALUES (p_session, v_kind, left(coalesce(nullif(btrim(p ->> 'label'), ''), 'Untitled'), 200),
          p ->> 'storage_path', p ->> 'read_path', p ->> 'url', left(p ->> 'input_text', 20000),
          coalesce(p ->> 'sha256', md5(coalesce(p ->> 'url', '') || coalesce(p ->> 'input_text', ''))),
          (p ->> 'width')::int, (p ->> 'height')::int)
  ON CONFLICT (session_id, sha256) DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id;  -- null = the same file or link is already there
END $$;

-- Returns the storage paths to delete. An approved item's source stays: it is
-- the record of where a published detail came from.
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
  DELETE FROM public.builder_items WHERE session_id = s.session_id AND status <> 'approved'
     AND (source_ids = ARRAY[p_source] OR value ->> 'image_source' = p_source::text);
  UPDATE public.builder_items SET source_ids = array_remove(source_ids, p_source) WHERE session_id = s.session_id;
  DELETE FROM public.builder_sources WHERE id = p_source;
  RETURN array_remove(ARRAY[s.storage_path, s.read_path], NULL);
END $$;

CREATE OR REPLACE FUNCTION public.builder_retry_source(p_source uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_business uuid;
BEGIN
  SELECT x.business_id INTO v_business FROM public.builder_sources s JOIN public.builder_sessions x ON x.id = s.session_id WHERE s.id = p_source;
  PERFORM public.builder_guard(v_business);
  UPDATE public.builder_sources SET status = 'waiting', error = NULL, attempts = 0 WHERE id = p_source AND status = 'failed';
END $$;

-- ---------------------------------------------------------------------------
-- The reader's writes (service role only)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.builder_claim_reading(p_session uuid, p_seconds integer DEFAULT 150)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.builder_sessions SET reading_until = now() + make_interval(secs => p_seconds), message = NULL
   WHERE id = p_session AND (reading_until IS NULL OR reading_until < now());
  RETURN FOUND;
END $$;

-- Replace the undecided part of the draft. Anything approved, rejected or
-- edited by the admin is kept exactly as they left it.
CREATE OR REPLACE FUNCTION public.builder_save_draft(p_session uuid, p_items jsonb, p_replace boolean)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.businesses; v_n integer;
BEGIN
  SELECT x.* INTO b FROM public.businesses x JOIN public.builder_sessions s ON s.business_id = x.id WHERE s.id = p_session;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such session'; END IF;
  IF p_replace THEN
    DELETE FROM public.builder_items WHERE session_id = p_session AND status = 'pending' AND NOT edited;
  END IF;
  INSERT INTO public.builder_items (session_id, item_key, kind, field, value, origin, source_ids, evidence, confidence, needs_choice, note, alternatives, base)
  SELECT p_session, i ->> 'item_key', i ->> 'kind', i ->> 'field', i -> 'value', i ->> 'origin',
         ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(coalesce(i -> 'source_ids', '[]')) x),
         left(coalesce(i ->> 'evidence', ''), 300), least(100, greatest(0, coalesce((i ->> 'confidence')::int, 0))),
         coalesce((i ->> 'needs_choice')::boolean, false), left(coalesce(i ->> 'note', ''), 300), coalesce(i -> 'alternatives', '[]'),
         CASE i ->> 'kind' WHEN 'field' THEN public.builder_live_value(b, i ->> 'field')
                           WHEN 'logo' THEN to_jsonb(b.logo_url) WHEN 'cover' THEN to_jsonb(b.image_url) END
    FROM jsonb_array_elements(p_items) i
   WHERE i ->> 'kind' <> 'field' OR public.builder_field_allowed(i ->> 'field')
  ON CONFLICT (session_id, item_key) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE public.builder_sessions SET drafted_at = now(), updated_at = now() WHERE id = p_session;
  RETURN v_n;
END $$;

-- ---------------------------------------------------------------------------
-- The admin's decisions
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.builder_update_item(p_item uuid, p_value jsonb, p_kind text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.builder_items; b public.businesses; v_kind text; v_alt uuid; v_typed boolean;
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
  UPDATE public.builder_items
     SET typed = typed OR v_typed,
         evidence = CASE WHEN v_alt IS NOT NULL OR v_typed THEN '' ELSE evidence END,
         source_ids = CASE WHEN v_alt IS NULL THEN source_ids
                           WHEN i.kind IN ('service', 'product') THEN ARRAY(SELECT DISTINCT unnest(source_ids || v_alt))
                           ELSE ARRAY[v_alt] END,
         value = p_value, kind = v_kind, edited = true, needs_choice = false, note = '', status = 'pending',
         item_key = CASE WHEN v_kind = i.kind THEN i.item_key
                         WHEN v_kind IN ('logo', 'cover') THEN v_kind
                         ELSE v_kind || ':' || (p_value ->> 'image_source') END,
         base = CASE v_kind WHEN 'logo' THEN to_jsonb(b.logo_url) WHEN 'cover' THEN to_jsonb(b.image_url)
                            WHEN 'field' THEN i.base END
   WHERE id = p_item;
END $$;

CREATE OR REPLACE FUNCTION public.builder_reject(p_item uuid, p_rejected boolean DEFAULT true)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.builder_items;
BEGIN
  SELECT * INTO i FROM public.builder_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item no longer exists.'; END IF;
  PERFORM public.builder_guard((SELECT business_id FROM public.builder_sessions WHERE id = i.session_id));
  IF i.status = 'approved' THEN RAISE EXCEPTION 'Undo this item first.'; END IF;
  UPDATE public.builder_items SET status = CASE WHEN p_rejected THEN 'rejected' ELSE 'pending' END,
         reviewed_by = auth.uid(), reviewed_at = now() WHERE id = p_item;
END $$;

-- Publish one item. {ok:true}, or {ok:false, reason:'changed'} when the page
-- moved since the draft: the new value is remembered, so approving again after
-- reading it goes through.
CREATE OR REPLACE FUNCTION public.builder_approve(p_item uuid, p_image_url text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  i public.builder_items; s public.builder_sessions; b public.businesses;
  v_live jsonb; v_patch jsonb; v_prev jsonb; v_ref uuid; v_name text; v_text text;
BEGIN
  SELECT * INTO i FROM public.builder_items WHERE id = p_item FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item no longer exists.'; END IF;
  SELECT * INTO s FROM public.builder_sessions WHERE id = i.session_id;
  SELECT * INTO b FROM public.builder_guard(s.business_id);
  IF i.status = 'approved' THEN RETURN jsonb_build_object('ok', true); END IF;
  IF i.needs_choice THEN RAISE EXCEPTION 'Choose an option for this item first.'; END IF;

  IF i.value ->> 'image_source' IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.builder_sources WHERE id::text = i.value ->> 'image_source' AND session_id = s.id AND kind = 'image') THEN
      RAISE EXCEPTION 'The picture for this item is no longer in the materials.';
    END IF;
    IF coalesce(p_image_url, '') NOT LIKE 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/business-images/builder/' || b.id::text || '/%' THEN
      RAISE EXCEPTION 'The picture was not published first.';
    END IF;
  ELSE
    p_image_url := NULL;
    IF i.kind IN ('logo', 'cover', 'gallery') THEN RAISE EXCEPTION 'This item has no picture.'; END IF;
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
      INSERT INTO public.business_projects (business_id, title, summary, cover_url, published)
      VALUES (b.id, v_name, nullif(btrim(coalesce(i.value ->> 'summary', '')), ''), p_image_url, true)
      RETURNING id INTO v_ref;
    END IF;
  END IF;

  UPDATE public.builder_items SET status = 'approved', previous = v_prev,
         applied = coalesce(v_patch, jsonb_build_object('image_url', p_image_url)), applied_ref = v_ref,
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
      v_key := CASE i.kind WHEN 'logo' THEN 'logo_url' WHEN 'cover' THEN 'image_url' ELSE i.field END;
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

-- ---------------------------------------------------------------------------
-- AI routes. Only the Groq Qwen model reads pictures for free (console.groq.com/
-- docs/vision, 2026-12-25), about 100 requests a day shared with every other
-- task, so picture reading stops at 60 a Lagos day.
-- ---------------------------------------------------------------------------

INSERT INTO public.ai_task_routes (task, department, description, models, max_tokens, effort, daily_budget_usd, daily_call_cap)
VALUES
  ('builder.read_image', 'business',
   'AI Business Builder: reads one flyer, photo or PDF page and copies out what it says. Values not in the picture''s own text are dropped.',
   ARRAY['anthropic/claude-haiku-5-5', 'groq/qwen/qwen3.8-27b'], 4000, 'low', 2, 60),
  ('builder.read_text', 'business',
   'AI Business Builder: copies facts out of a web page, Instagram profile, PDF text or an admin''s note. Values not in the text are dropped.',
   ARRAY['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b', 'groq/openai/gpt-oss-20b', 'groq/qwen/qwen3.8-27b'], 3500, 'low', 1, 60),
  ('builder.write_copy', 'business',
   'AI Business Builder: drafts missing profile copy from the facts found. Unsupported claims are removed; an admin approves every item.',
   ARRAY['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b', 'groq/openai/gpt-oss-20b', 'groq/qwen/qwen3.8-27b'], 3500, 'low', 1, 40)
ON CONFLICT (task) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.builder_guard(uuid), public.builder_audit(text, uuid, jsonb), public.builder_write(uuid, jsonb),
  public.builder_live_value(public.businesses, text), public.builder_field_allowed(text),
  public.builder_claim_reading(uuid, integer), public.builder_save_draft(uuid, jsonb, boolean),
  public.builder_open(uuid), public.builder_set_supplied(uuid, boolean), public.builder_add_source(uuid, jsonb),
  public.builder_remove_source(uuid), public.builder_retry_source(uuid), public.builder_update_item(uuid, jsonb, text),
  public.builder_reject(uuid, boolean), public.builder_approve(uuid, text), public.builder_undo(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.builder_open(uuid), public.builder_set_supplied(uuid, boolean), public.builder_add_source(uuid, jsonb),
  public.builder_remove_source(uuid), public.builder_retry_source(uuid), public.builder_update_item(uuid, jsonb, text),
  public.builder_reject(uuid, boolean), public.builder_approve(uuid, text), public.builder_undo(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.builder_claim_reading(uuid, integer), public.builder_save_draft(uuid, jsonb, boolean) TO service_role;

COMMIT;
