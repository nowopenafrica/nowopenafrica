-- AI Business Builder, stage 4: the owner's assistant (founder: "Build stage 4", 2026-12-25).
-- Design: docs/superpowers/specs/2026-12-25-ai-business-builder-stage-4-design.md
--
-- The same engine for the person a listing belongs to. owner_id says whose
-- workspace a session is: null = NowOpen's, for an unclaimed listing. Neither
-- side can see or change the other's, and builder_approve() is still the only
-- way onto a page.
--
-- Rollback:
--   DELETE FROM builder_sessions WHERE owner_id IS NOT NULL;
--   DROP TRIGGER builder_side ON builder_sources; DROP TRIGGER builder_side ON builder_items;
--   DROP FUNCTION builder_side(), builder_may_read(uuid), builder_spend(uuid,text,boolean), builder_start_over(uuid);
--   re-run builder_guard, builder_open and the six policies from 20261225173500, builder_approve from
--   20261225210000 and builder_overview from 20261225230000;
--   DROP INDEX builder_sessions_side; ALTER TABLE builder_sessions ADD UNIQUE (business_id), DROP COLUMN owner_id, usage_*.

BEGIN;

ALTER TABLE public.builder_sessions
  -- Deleting the account deletes the private workspace with it.
  ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS usage_day date,
  ADD COLUMN IF NOT EXISTS usage_reads integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS usage_writes integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS builder_sessions_side ON public.builder_sessions (business_id, owner_id) NULLS NOT DISTINCT;
ALTER TABLE public.builder_sessions DROP CONSTRAINT IF EXISTS builder_sessions_business_id_key;
CREATE INDEX IF NOT EXISTS builder_sessions_owner ON public.builder_sessions (owner_id) WHERE owner_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Who may see what. Materials, items and files follow the session.
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS builder_sessions_admin_read ON public.builder_sessions;
CREATE POLICY builder_sessions_admin_read ON public.builder_sessions FOR SELECT TO authenticated
  USING (owner_id IS NULL AND (SELECT public.is_admin()));
DROP POLICY IF EXISTS builder_sessions_owner_read ON public.builder_sessions;
CREATE POLICY builder_sessions_owner_read ON public.builder_sessions FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = business_id AND b.user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS builder_sources_admin_read ON public.builder_sources;
DROP POLICY IF EXISTS builder_sources_read ON public.builder_sources;
CREATE POLICY builder_sources_read ON public.builder_sources FOR SELECT TO authenticated
  USING (session_id IN (SELECT s.id FROM public.builder_sessions s));
DROP POLICY IF EXISTS builder_items_admin_read ON public.builder_items;
DROP POLICY IF EXISTS builder_items_read ON public.builder_items;
CREATE POLICY builder_items_read ON public.builder_items FOR SELECT TO authenticated
  USING (session_id IN (SELECT s.id FROM public.builder_sessions s));

DROP POLICY IF EXISTS builder_materials_admin_read ON storage.objects;
DROP POLICY IF EXISTS builder_materials_read ON storage.objects;
CREATE POLICY builder_materials_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'builder-materials' AND (storage.foldername(name))[1] IN (SELECT s.id::text FROM public.builder_sessions s));
DROP POLICY IF EXISTS builder_materials_admin_insert ON storage.objects;
DROP POLICY IF EXISTS builder_materials_insert ON storage.objects;
CREATE POLICY builder_materials_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'builder-materials' AND (storage.foldername(name))[1] IN (SELECT s.id::text FROM public.builder_sessions s));
DROP POLICY IF EXISTS builder_materials_admin_delete ON storage.objects;
DROP POLICY IF EXISTS builder_materials_delete ON storage.objects;
CREATE POLICY builder_materials_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'builder-materials' AND (storage.foldername(name))[1] IN (SELECT s.id::text FROM public.builder_sessions s));

-- ---------------------------------------------------------------------------
-- Who may change what
-- ---------------------------------------------------------------------------

-- A listing with an owner: that owner only, and an admin is refused. Without
-- one: admins, unless a claim is waiting. Locks the business row so a claim
-- cannot land halfway through an approval.
CREATE OR REPLACE FUNCTION public.builder_guard(p_business uuid)
RETURNS public.businesses
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.businesses;
BEGIN
  SELECT * INTO b FROM public.businesses WHERE id = p_business FOR UPDATE;
  IF b.user_id = auth.uid() AND coalesce(b.claim_status, '') <> 'claim_pending' THEN RETURN b; END IF;
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Only the owner of this business can do that.' USING errcode = '42501'; END IF;
  IF b.id IS NULL THEN RAISE EXCEPTION 'That business no longer exists.'; END IF;
  IF b.user_id IS NOT NULL OR b.claim_status IN ('claimed', 'claim_pending') THEN
    RAISE EXCEPTION 'This listing is claimed or has a claim waiting. Only its owner can change it now.' USING errcode = '42501';
  END IF;
  RETURN b;
END $$;

-- The guard knows the business; this knows the workspace. An owner cannot touch
-- the draft an admin made before the claim, nor a new owner the last owner's.
-- Depth 1 = a builder_* function; deeper = a cascade from deleting a listing.
CREATE OR REPLACE FUNCTION public.builder_side()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.builder_sessions s JOIN public.businesses b ON b.id = s.business_id
     WHERE s.id = CASE WHEN TG_OP = 'DELETE' THEN OLD.session_id ELSE NEW.session_id END AND s.owner_id IS DISTINCT FROM b.user_id) THEN
    RAISE EXCEPTION 'That workspace belongs to someone else.' USING errcode = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS builder_side ON public.builder_sources;
CREATE TRIGGER builder_side BEFORE INSERT OR UPDATE OR DELETE ON public.builder_sources FOR EACH ROW EXECUTE FUNCTION public.builder_side();
DROP TRIGGER IF EXISTS builder_side ON public.builder_items;
CREATE TRIGGER builder_side BEFORE INSERT OR UPDATE OR DELETE ON public.builder_items FOR EACH ROW EXECUTE FUNCTION public.builder_side();

-- The caller's own workspace for this business. An owner's pictures are the
-- business's own, so supplied_by_business is true from the start.
CREATE OR REPLACE FUNCTION public.builder_open(p_business uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.businesses; v_id uuid;
BEGIN
  b := public.builder_guard(p_business);
  INSERT INTO public.builder_sessions (business_id, owner_id, supplied_by_business, created_by)
  VALUES (p_business, b.user_id, b.user_id IS NOT NULL, auth.uid())
  ON CONFLICT (business_id, owner_id) DO UPDATE SET updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- May the caller have the AI read this workspace? Asked by the function with
-- the caller's own sign-in. One answer for "not yours" and "does not exist".
CREATE OR REPLACE FUNCTION public.builder_may_read(p_session uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.builder_sessions s JOIN public.businesses b ON b.id = s.business_id
    WHERE s.id = p_session AND coalesce(b.claim_status, '') <> 'claim_pending' AND CASE WHEN s.owner_id IS NULL
      THEN b.user_id IS NULL AND coalesce(b.claim_status, '') <> 'claimed' AND public.is_admin()
      ELSE s.owner_id = auth.uid() AND b.user_id = auth.uid() END);
$$;

-- One reading or writing from an owner's day, across all their businesses, so
-- one account cannot use up what everybody shares. Admin work is not counted.
-- p_back returns one when the AI was too busy to answer.
CREATE OR REPLACE FUNCTION public.builder_spend(p_session uuid, p_kind text, p_back boolean DEFAULT false)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid; v_day date := (now() AT TIME ZONE 'Africa/Lagos')::date; v_used integer;
BEGIN
  IF p_kind NOT IN ('read', 'write') THEN RAISE EXCEPTION 'Bad kind'; END IF;
  SELECT owner_id INTO v_owner FROM public.builder_sessions WHERE id = p_session;
  IF v_owner IS NULL THEN RETURN FOUND; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('builder_spend:' || v_owner));
  IF p_back THEN
    UPDATE public.builder_sessions SET usage_reads = greatest(0, usage_reads - (p_kind = 'read')::int), usage_writes = greatest(0, usage_writes - (p_kind = 'write')::int)
     WHERE id = p_session AND usage_day = v_day;
    RETURN true;
  END IF;
  SELECT coalesce(sum(CASE p_kind WHEN 'read' THEN usage_reads ELSE usage_writes END), 0) INTO v_used
    FROM public.builder_sessions WHERE owner_id = v_owner AND usage_day = v_day;
  IF v_used >= (CASE p_kind WHEN 'read' THEN 20 ELSE 10 END) THEN RETURN false; END IF;
  UPDATE public.builder_sessions SET usage_day = v_day,
         usage_reads  = CASE WHEN usage_day = v_day THEN usage_reads  ELSE 0 END + (p_kind = 'read')::int,
         usage_writes = CASE WHEN usage_day = v_day THEN usage_writes ELSE 0 END + (p_kind = 'write')::int
   WHERE id = p_session;
  RETURN true;
END $$;

-- An owner comes back months later: decided items would block new wording for
-- the same field, so the draft is cleared. The page is not touched; what was
-- approved stays in audit_log. Returns the files to delete.
CREATE OR REPLACE FUNCTION public.builder_start_over(p_session uuid)
RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.builder_sessions; v_files text[];
BEGIN
  SELECT * INTO s FROM public.builder_sessions WHERE id = p_session FOR UPDATE;
  PERFORM public.builder_guard(s.business_id);
  -- An admin's draft is the record of where an unconfirmed detail came from.
  IF s.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'That workspace belongs to someone else.' USING errcode = '42501'; END IF;
  IF s.reading_until > now() THEN RAISE EXCEPTION 'Wait until the reading has finished.'; END IF;
  SELECT coalesce(array_agg(f), '{}') INTO v_files FROM (
    SELECT DISTINCT unnest(ARRAY[storage_path, read_path]) f FROM public.builder_sources WHERE session_id = p_session) x WHERE f IS NOT NULL;
  DELETE FROM public.builder_items WHERE session_id = p_session;
  DELETE FROM public.builder_sources WHERE session_id = p_session;
  UPDATE public.builder_sessions SET message = NULL, reading_until = NULL, drafted_at = NULL, updated_at = now() WHERE id = p_session;
  PERFORM public.builder_audit('builder.start_over', s.business_id, '{}');
  RETURN v_files;
END $$;

-- ---------------------------------------------------------------------------
-- Approval, unchanged except that an owner's approval confirms the detail
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.builder_approve(p_item uuid, p_image_url text DEFAULT NULL, p_images jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  i public.builder_items; s public.builder_sessions; b public.businesses;
  v_live jsonb; v_patch jsonb; v_prev jsonb; v_ref uuid; v_name text; v_text text; v_folder text; v_more uuid[]; v_images jsonb := '[]';
  v_own boolean; v_status public.content_provenance;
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

-- The admin's home page lists NowOpen's own workspaces only.
CREATE OR REPLACE FUNCTION public.builder_overview()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only' USING errcode = '42501'; END IF;
  RETURN jsonb_build_object(
    'daily_limit', public.builder_daily_limit(), 'started_today', public.builder_started_today(),
    'batches', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'paused', x.paused, 'created_at', x.created_at) ORDER BY x.created_at DESC)
      FROM public.builder_batches x WHERE EXISTS (SELECT 1 FROM public.builder_sessions s WHERE s.batch_id = x.id)), '[]'),
    'rows', coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM (
      SELECT s.id session_id, s.business_id, b.name, b.category, b.location, s.batch_id, s.queue_state state, s.queue_note note, s.queue_next_at next_at,
             (s.reading_until > now()) IS TRUE reading, s.drafted_at, s.queue_finished_at finished_at,
             (b.user_id IS NOT NULL OR coalesce(b.claim_status, '') IN ('claimed', 'claim_pending')) claimed,
             (SELECT count(*) FROM public.builder_sources x WHERE x.session_id = s.id) sources,
             (SELECT count(*) FROM public.builder_sources x WHERE x.session_id = s.id AND x.status = 'failed') failed,
             (SELECT count(*) FROM public.builder_items i WHERE i.session_id = s.id AND i.status = 'pending') pending,
             (SELECT count(*) FROM public.builder_items i WHERE i.session_id = s.id AND i.status = 'approved') approved
        FROM public.builder_sessions s JOIN public.businesses b ON b.id = s.business_id
       WHERE s.owner_id IS NULL AND (s.queue_state IS NOT NULL OR s.drafted_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.builder_sources x WHERE x.session_id = s.id))
       ORDER BY coalesce(s.queued_at, s.updated_at) DESC, b.name LIMIT 1000) r), '[]'));
END $$;

REVOKE ALL ON FUNCTION public.builder_side(), public.builder_may_read(uuid), public.builder_spend(uuid, text, boolean), public.builder_start_over(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.builder_may_read(uuid), public.builder_start_over(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.builder_spend(uuid, text, boolean) TO service_role;

COMMIT;
