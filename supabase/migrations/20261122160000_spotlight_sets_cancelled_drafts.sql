-- Spotlight sets: a cancelled or rejected draft is gone.
--
-- spotlight_reel_publish() reused a spotlight's earlier Brand Social post on a
-- re-render. When that post had been cancelled (the gate pulled NOA-SOC-0561
-- and 0563 after frame review) the fresh file would have landed in a post
-- that can never go out. Cancelled or rejected posts now count as gone, so
-- the re-render makes a new draft.
--
-- Also retires the KADIJU still (NOA-SOC-0568): its only picture is an
-- Instagram video whose poster frame is black, so its still is a black box.

CREATE OR REPLACE FUNCTION public.spotlight_reel_publish(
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
  -- replaces the file in place (same URL); a new draft only if the old one is gone, cancelled or rejected.
  v_content := v_reel.content_id;
  IF v_content IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.brand_social_content
                                          WHERE id = v_content AND status NOT IN ('cancelled','rejected')) THEN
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


UPDATE public.brand_social_content SET status = 'cancelled',
  evidence = evidence || ' Cancelled: the still showed a black frame (the business has only a video whose cover frame is black).'
WHERE code = 'NOA-SOC-0568' AND status = 'draft';
UPDATE public.spotlight_reels SET status = 'failed', attempts = 3,
  reason = 'no usable photo: the only picture is a video whose cover frame is black', updated_at = now()
WHERE project_id = '20fbeed1-e633-4124-bd5a-a8650a682472' AND asset = 'still';
