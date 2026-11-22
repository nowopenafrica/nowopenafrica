-- Spotlight sets: every approved spotlight becomes TWO Brand Social drafts,
-- the 9:16 15-second reel (as before) and a 4:5 portrait still (JPEG), and
-- both are copied into the founder's Drive folder
-- "Launch Materials/Motion Design/spotlights" (subfolders videos and
-- portrait-images) by the Windows runner.
--
--   * spotlight_reels gets an asset column ('reel' | 'still'); one row per
--     spotlight per asset. Existing rows are reels.
--   * spotlight_reels_due() also says which assets each spotlight still needs,
--     so the 5 spotlights rendered as reels only get their still.
--   * spotlight_reel_publish() takes p_asset (default 'reel', so the live
--     client keeps working). A still is a brand_social_media image row
--     'spotlight-still:<id>' named nowopen-spotlight-<slug>-portrait.jpg in
--     the same /spotlights folder path, with facebook + instagram 'post'
--     versions.
--   * spotlight_reel_refuse() takes p_asset for 'failed'; 'refused' (the
--     gate) is about the spotlight, so it records both assets.
--   * The Drive copies must not become second drafts: a trigger marks any
--     Drive file the sync finds under spotlights/videos or
--     spotlights/portrait-images named nowopen-spotlight-* as 'skipped'.

ALTER TABLE public.spotlight_reels ADD COLUMN IF NOT EXISTS asset text NOT NULL DEFAULT 'reel';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'spotlight_reels_asset_check') THEN
    ALTER TABLE public.spotlight_reels ADD CONSTRAINT spotlight_reels_asset_check CHECK (asset IN ('reel','still'));
  END IF;
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'spotlight_reels_pkey'
             AND pg_get_constraintdef(oid) = 'PRIMARY KEY (project_id)') THEN
    ALTER TABLE public.spotlight_reels DROP CONSTRAINT spotlight_reels_pkey;
    ALTER TABLE public.spotlight_reels ADD CONSTRAINT spotlight_reels_pkey PRIMARY KEY (project_id, asset);
  END IF;
END $$;

-- Admins may also write the stills.
DROP POLICY IF EXISTS "Admins upload spotlight reels" ON storage.objects;
CREATE POLICY "Admins upload spotlight reels" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'social-media'
              AND (name ~ '^brand/spotlight-reels/[0-9a-f-]{36}\.mp4$' OR name ~ '^brand/spotlight-stills/[0-9a-f-]{36}\.jpg$')
              AND public.is_admin());
DROP POLICY IF EXISTS "Admins replace spotlight reels" ON storage.objects;
CREATE POLICY "Admins replace spotlight reels" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'social-media'
         AND (name ~ '^brand/spotlight-reels/[0-9a-f-]{36}\.mp4$' OR name ~ '^brand/spotlight-stills/[0-9a-f-]{36}\.jpg$')
         AND public.is_admin())
  WITH CHECK (bucket_id = 'social-media'
              AND (name ~ '^brand/spotlight-reels/[0-9a-f-]{36}\.mp4$' OR name ~ '^brand/spotlight-stills/[0-9a-f-]{36}\.jpg$')
              AND public.is_admin());

DROP FUNCTION IF EXISTS public.spotlight_reels_due(integer);
CREATE FUNCTION public.spotlight_reels_due(p_limit integer DEFAULT 15)
RETURNS TABLE (project_id uuid, project_version integer, title text, needs text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH n AS (
    SELECT p.id, p.version, p.title, p.approved_at, a.asset,
           (r.project_id IS NULL) AS never
    FROM public.spotlight_projects p
    CROSS JOIN (VALUES ('reel'), ('still')) a(asset)
    LEFT JOIN public.spotlight_reels r ON r.project_id = p.id AND r.asset = a.asset
    WHERE p.status = 'approved'
      AND (r.project_id IS NULL
           OR r.project_version < p.version
           OR (r.status = 'failed' AND r.project_version = p.version AND r.attempts < 3))
  )
  SELECT n.id, n.version, n.title, array_agg(n.asset ORDER BY n.asset)
  FROM n
  WHERE auth.role() = 'authenticated' AND public.is_admin()
  GROUP BY n.id, n.version, n.title, n.approved_at
  ORDER BY bool_or(n.never) DESC, count(*) DESC, n.approved_at NULLS LAST, n.id
  LIMIT greatest(1, least(coalesce(p_limit, 15), 50));
$$;

DROP FUNCTION IF EXISTS public.spotlight_reel_publish(uuid, integer, bigint, text);
CREATE FUNCTION public.spotlight_reel_publish(
  p_project_id uuid, p_version integer, p_bytes bigint, p_file_name text, p_asset text DEFAULT 'reel'
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_project   public.spotlight_projects%ROWTYPE;
  v_reel      public.spotlight_reels%ROWTYPE;
  v_still     boolean := p_asset = 'still';
  v_path      text;
  v_url       text;
  v_source    uuid;
  v_media     uuid;
  v_content   uuid;
  v_code      text;
  v_camp      uuid;
  v_ph        constant text := '[Write the caption for this post, then approve it]';
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  IF p_asset NOT IN ('reel','still') THEN RAISE EXCEPTION 'Unknown asset %', p_asset; END IF;
  v_path := CASE WHEN v_still THEN 'brand/spotlight-stills/' || p_project_id::text || '.jpg'
                 ELSE 'brand/spotlight-reels/' || p_project_id::text || '.mp4' END;
  v_url := 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/social-media/' || v_path;
  IF v_still AND p_file_name !~ '^nowopen-spotlight-[a-z0-9-]+-portrait\.jpg$' THEN
    RAISE EXCEPTION 'Unexpected still file name %', p_file_name;
  END IF;
  IF NOT v_still AND p_file_name !~ '^nowopen-spotlight-[a-z0-9-]+-story-15s-mp4\.mp4$' THEN
    RAISE EXCEPTION 'Unexpected reel file name %', p_file_name;
  END IF;
  IF coalesce(p_bytes, 0) < 10000 THEN
    RAISE EXCEPTION 'The file is empty (% bytes)', p_bytes;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'social-media' AND name = v_path) THEN
    RAISE EXCEPTION 'The file was not uploaded to %', v_path;
  END IF;

  SELECT * INTO v_project FROM public.spotlight_projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No spotlight %', p_project_id; END IF;
  IF v_project.status <> 'approved' THEN
    RAISE EXCEPTION 'Spotlight % is %, not approved', p_project_id, v_project.status;
  END IF;
  IF v_project.version <> p_version THEN
    RAISE EXCEPTION 'Spotlight % changed while it rendered (version % now, % rendered)', p_project_id, v_project.version, p_version;
  END IF;

  SELECT * INTO v_reel FROM public.spotlight_reels WHERE project_id = p_project_id AND asset = p_asset FOR UPDATE;
  SELECT id INTO v_source FROM public.brand_social_media_sources WHERE drive_folder_id = 'nowopen-spotlight-renderer';

  -- One Brand Social post per spotlight per asset. A re-render after an edit
  -- replaces the file in place (same URL); a new draft only if the old is gone.
  v_content := v_reel.content_id;
  IF v_content IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.brand_social_content WHERE id = v_content) THEN
    v_content := NULL;
  END IF;

  IF v_content IS NULL THEN
    SELECT id INTO v_camp FROM public.brand_social_campaigns WHERE slug = 'always-on';
    INSERT INTO public.brand_social_content (campaign_id, pillar, audience, objective, hook, caption, media_url, status, creative_brief, evidence)
    VALUES (v_camp, 'community', 'owners', 'awareness', p_file_name, v_ph, v_url, 'draft',
            'Rendered automatically from approved Spotlight "' || v_project.title || '" ('
              || CASE WHEN v_still THEN '4:5 portrait still' ELSE '9:16, 15 s' END
              || '). The quality gate passed; ' || CASE WHEN v_still THEN 'look at it' ELSE 'watch it' END || ' in full before approving.',
            'Spotlight Studio project ' || p_project_id || ' version ' || p_version || ', rendered ' || to_char(now() AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD HH24:MI') || ' Lagos. Caption not written yet.')
    RETURNING id, code INTO v_content, v_code;
    INSERT INTO public.brand_social_variants (content_id, channel, caption, format)
    SELECT v_content, ch, v_ph, CASE WHEN v_still THEN 'post' ELSE 'reel' END
    FROM (VALUES ('facebook'), ('instagram')) c(ch);
  ELSE
    SELECT code INTO v_code FROM public.brand_social_content WHERE id = v_content;
  END IF;

  INSERT INTO public.brand_social_media (source_id, drive_file_id, name, folder_path, kind, status, storage_url, bytes, content_id, imported_at, note)
  VALUES (v_source, CASE WHEN v_still THEN 'spotlight-still:' ELSE 'spotlight-reel:' END || p_project_id, p_file_name,
          'NowOpen/Spotlight renderer/spotlights', CASE WHEN v_still THEN 'image' ELSE 'video' END, 'imported',
          v_url, p_bytes, v_content, now(), 'Rendered from Spotlight version ' || p_version)
  ON CONFLICT (drive_file_id) DO UPDATE SET
    name = EXCLUDED.name, storage_url = EXCLUDED.storage_url, bytes = EXCLUDED.bytes,
    content_id = EXCLUDED.content_id, imported_at = now(), status = 'imported', note = EXCLUDED.note
  RETURNING id INTO v_media;

  INSERT INTO public.spotlight_reels (project_id, asset, project_version, status, reason, storage_path, storage_url, bytes, file_name, content_id, media_id, attempts, rendered_by, updated_at)
  VALUES (p_project_id, p_asset, p_version, 'rendered', NULL, v_path, v_url, p_bytes, p_file_name, v_content, v_media, 1, auth.uid(), now())
  ON CONFLICT (project_id, asset) DO UPDATE SET
    project_version = EXCLUDED.project_version, status = 'rendered', reason = NULL, storage_path = EXCLUDED.storage_path,
    storage_url = EXCLUDED.storage_url, bytes = EXCLUDED.bytes, file_name = EXCLUDED.file_name, content_id = EXCLUDED.content_id,
    media_id = EXCLUDED.media_id, attempts = 1, rendered_by = EXCLUDED.rendered_by, updated_at = now();

  INSERT INTO public.spotlight_events (project_id, action, detail)
  VALUES (p_project_id, CASE WHEN v_still THEN 'still_rendered' ELSE 'reel_rendered' END,
          jsonb_build_object('version', p_version, 'bytes', p_bytes, 'content_code', v_code, 'url', v_url));

  RETURN jsonb_build_object('content_id', v_content, 'code', v_code, 'url', v_url, 'media_id', v_media, 'asset', p_asset, 'file_name', p_file_name);
END;
$$;

DROP FUNCTION IF EXISTS public.spotlight_reel_refuse(uuid, integer, text, text);
CREATE FUNCTION public.spotlight_reel_refuse(
  p_project_id uuid, p_version integer, p_kind text, p_reason text, p_asset text DEFAULT 'reel'
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_status text; v_version integer;
  v_reason text := left(coalesce(nullif(trim(p_reason), ''), 'no reason given'), 900);
  v_assets text[];
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  IF p_kind NOT IN ('refused','failed') THEN RAISE EXCEPTION 'Unknown verdict %', p_kind; END IF;
  IF p_asset NOT IN ('reel','still') THEN RAISE EXCEPTION 'Unknown asset %', p_asset; END IF;
  SELECT status, version INTO v_status, v_version FROM public.spotlight_projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No spotlight %', p_project_id; END IF;
  IF v_version <> p_version THEN RETURN 'changed'; END IF;

  INSERT INTO public.spotlight_events (project_id, action, detail)
  VALUES (p_project_id, 'reel_' || p_kind, jsonb_build_object('version', p_version, 'reason', v_reason, 'asset', p_asset));

  -- A failure is about one file; a refusal is about the spotlight.
  v_assets := CASE WHEN p_kind = 'failed' THEN ARRAY[p_asset] ELSE ARRAY['reel','still'] END;
  -- A late verdict never undoes a file already rendered at this version.
  IF p_kind = 'failed' AND EXISTS (SELECT 1 FROM public.spotlight_reels
       WHERE project_id = p_project_id AND asset = p_asset AND status = 'rendered' AND project_version = p_version) THEN
    RETURN 'already_rendered';
  END IF;

  IF p_kind = 'refused' AND v_status = 'approved' THEN
    UPDATE public.spotlight_projects
       SET status = 'needs_review',
           approval_note = 'Reel not made: ' || v_reason
     WHERE id = p_project_id
     RETURNING version INTO v_version;   -- the touch trigger bumped it
  END IF;

  INSERT INTO public.spotlight_reels (project_id, asset, project_version, status, reason, attempts, rendered_by, updated_at)
  SELECT p_project_id, a, v_version, p_kind, v_reason, 1, auth.uid(), now() FROM unnest(v_assets) a
  ON CONFLICT (project_id, asset) DO UPDATE SET
    status = EXCLUDED.status, reason = EXCLUDED.reason, rendered_by = EXCLUDED.rendered_by, updated_at = now(),
    attempts = CASE WHEN spotlight_reels.project_version = EXCLUDED.project_version AND spotlight_reels.status = 'failed' AND EXCLUDED.status = 'failed'
                    THEN spotlight_reels.attempts + 1 ELSE 1 END,
    project_version = EXCLUDED.project_version;
  RETURN p_kind;
END;
$$;

REVOKE ALL ON FUNCTION public.spotlight_reels_due(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.spotlight_reel_publish(uuid, integer, bigint, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.spotlight_reel_refuse(uuid, integer, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.spotlight_reels_due(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.spotlight_reel_publish(uuid, integer, bigint, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.spotlight_reel_refuse(uuid, integer, text, text, text) TO authenticated;

-- The runner's Drive copies are not new content: the drafts already exist.
CREATE OR REPLACE FUNCTION public.brand_social_media_skip_spotlight_copies()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.drive_file_id NOT LIKE 'spotlight-%'
     AND NEW.status = 'library'
     AND NEW.name LIKE 'nowopen-spotlight-%'
     AND NEW.folder_path ~* '/spotlights/(videos|portrait-images)$' THEN
    NEW.status := 'skipped';
    NEW.note := 'Drive copy of a NowOpen-rendered spotlight; its Brand Social draft was made by the renderer.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS brand_social_media_skip_spotlight_copies ON public.brand_social_media;
CREATE TRIGGER brand_social_media_skip_spotlight_copies
  BEFORE INSERT ON public.brand_social_media
  FOR EACH ROW EXECUTE FUNCTION public.brand_social_media_skip_spotlight_copies();
