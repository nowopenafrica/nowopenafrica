-- Spotlight reels: approved spotlights rendered to a 9:16 15-second MP4 and
-- handed to Brand Social as a DRAFT, with no zip and no Drive step.
--
-- The renderer runs in a signed-in admin browser (it needs the canvas, fonts
-- and WebCodecs), so these objects are built for an admin caller:
--   * spotlight_reels: one row per spotlight. project_version is the
--     spotlight's version when it was rendered (or refused), so a spotlight is
--     rendered once, and again only after it is edited and re-approved.
--   * storage: admins may write only brand/spotlight-reels/<uuid>.mp4 in the
--     public social-media bucket (Instagram must fetch a public URL).
--   * spotlight_reel_publish(): records the reel and creates the Brand Social
--     draft exactly like the Drive sync does (brand_social_media row whose
--     folder_path ends in /spotlights, facebook + instagram reel versions,
--     the bracketed caption placeholder), so the hourly spotlight-autoschedule
--     task captions and books it like any Drive reel.
--   * spotlight_reel_refuse(): the quality gate's verdict. The spotlight goes
--     back to needs_review with the reason in its approval_note and activity.
--
-- Nothing here approves, schedules or publishes a post.

CREATE TABLE IF NOT EXISTS public.spotlight_reels (
  project_id      uuid PRIMARY KEY REFERENCES public.spotlight_projects(id) ON DELETE CASCADE,
  project_version integer NOT NULL,
  status          text NOT NULL CHECK (status IN ('rendered','refused','failed')),
  reason          text,
  storage_path    text,
  storage_url     text,
  bytes           bigint,
  file_name       text,
  content_id      uuid REFERENCES public.brand_social_content(id) ON DELETE SET NULL,
  media_id        uuid REFERENCES public.brand_social_media(id) ON DELETE SET NULL,
  attempts        integer NOT NULL DEFAULT 1,
  rendered_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS spotlight_reels_status_idx ON public.spotlight_reels (status, updated_at DESC);

ALTER TABLE public.spotlight_reels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read spotlight_reels" ON public.spotlight_reels;
CREATE POLICY "Admins read spotlight_reels" ON public.spotlight_reels
  FOR SELECT TO authenticated USING (public.is_admin());
-- Writes go through the two functions below only.

-- The renderer's pseudo source, so its brand_social_media rows satisfy the
-- source_id foreign key. Inactive: the Drive sync only reads active sources.
INSERT INTO public.brand_social_media_sources (label, drive_folder_id, active, baseline_done)
VALUES ('Spotlight renderer (NowOpen, not Google Drive)', 'nowopen-spotlight-renderer', false, true)
ON CONFLICT (drive_folder_id) DO NOTHING;

-- Admin uploads of rendered reels, and nothing else in the bucket.
DROP POLICY IF EXISTS "Admins upload spotlight reels" ON storage.objects;
CREATE POLICY "Admins upload spotlight reels" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'social-media'
              AND name ~ '^brand/spotlight-reels/[0-9a-f-]{36}\.mp4$'
              AND public.is_admin());
DROP POLICY IF EXISTS "Admins replace spotlight reels" ON storage.objects;
CREATE POLICY "Admins replace spotlight reels" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'social-media' AND name ~ '^brand/spotlight-reels/[0-9a-f-]{36}\.mp4$' AND public.is_admin())
  WITH CHECK (bucket_id = 'social-media' AND name ~ '^brand/spotlight-reels/[0-9a-f-]{36}\.mp4$' AND public.is_admin());

-- Which approved spotlights still need a reel: never rendered, or rendered
-- (or refused) at an older version. Failed renders are retried up to 3 times
-- per version.
CREATE OR REPLACE FUNCTION public.spotlight_reels_due(p_limit integer DEFAULT 15)
RETURNS TABLE (project_id uuid, project_version integer, title text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.version, p.title
  FROM public.spotlight_projects p
  LEFT JOIN public.spotlight_reels r ON r.project_id = p.id
  WHERE auth.role() = 'authenticated' AND public.is_admin()
    AND p.status = 'approved'
    AND (r.project_id IS NULL
         OR r.project_version < p.version
         OR (r.status = 'failed' AND r.project_version = p.version AND r.attempts < 3))
  ORDER BY (r.project_id IS NULL) DESC, p.approved_at NULLS LAST, p.id
  LIMIT greatest(1, least(coalesce(p_limit, 15), 50));
$$;

CREATE OR REPLACE FUNCTION public.spotlight_reel_publish(
  p_project_id uuid, p_version integer, p_bytes bigint, p_file_name text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_project   public.spotlight_projects%ROWTYPE;
  v_reel      public.spotlight_reels%ROWTYPE;
  v_path      text := 'brand/spotlight-reels/' || p_project_id::text || '.mp4';
  v_url       text := 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/social-media/' || v_path;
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
  IF p_file_name !~ '^nowopen-spotlight-[a-z0-9-]+-story-15s-mp4\.mp4$' THEN
    RAISE EXCEPTION 'Unexpected reel file name %', p_file_name;
  END IF;
  IF coalesce(p_bytes, 0) < 10000 THEN
    RAISE EXCEPTION 'The reel is empty (% bytes)', p_bytes;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'social-media' AND name = v_path) THEN
    RAISE EXCEPTION 'The reel was not uploaded to %', v_path;
  END IF;

  SELECT * INTO v_project FROM public.spotlight_projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No spotlight %', p_project_id; END IF;
  IF v_project.status <> 'approved' THEN
    RAISE EXCEPTION 'Spotlight % is %, not approved', p_project_id, v_project.status;
  END IF;
  IF v_project.version <> p_version THEN
    RAISE EXCEPTION 'Spotlight % changed while it rendered (version % now, % rendered)', p_project_id, v_project.version, p_version;
  END IF;

  SELECT * INTO v_reel FROM public.spotlight_reels WHERE project_id = p_project_id FOR UPDATE;
  SELECT id INTO v_source FROM public.brand_social_media_sources WHERE drive_folder_id = 'nowopen-spotlight-renderer';

  -- One Brand Social post per spotlight. A re-render after an edit replaces the
  -- file in place (same URL); it only makes a new draft if the old post is gone.
  v_content := v_reel.content_id;
  IF v_content IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.brand_social_content WHERE id = v_content) THEN
    v_content := NULL;
  END IF;

  IF v_content IS NULL THEN
    SELECT id INTO v_camp FROM public.brand_social_campaigns WHERE slug = 'always-on';
    INSERT INTO public.brand_social_content (campaign_id, pillar, audience, objective, hook, caption, media_url, status, creative_brief, evidence)
    VALUES (v_camp, 'community', 'owners', 'awareness', p_file_name, v_ph, v_url, 'draft',
            'Rendered automatically from approved Spotlight "' || v_project.title || '" (9:16, 15 s). The quality gate passed; watch it in full before approving.',
            'Spotlight Studio project ' || p_project_id || ' version ' || p_version || ', rendered ' || to_char(now() AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD HH24:MI') || ' Lagos. Caption not written yet.')
    RETURNING id, code INTO v_content, v_code;
    INSERT INTO public.brand_social_variants (content_id, channel, caption, format)
    VALUES (v_content, 'facebook', v_ph, 'reel'), (v_content, 'instagram', v_ph, 'reel');
  ELSE
    SELECT code INTO v_code FROM public.brand_social_content WHERE id = v_content;
  END IF;

  INSERT INTO public.brand_social_media (source_id, drive_file_id, name, folder_path, kind, status, storage_url, bytes, content_id, imported_at, note)
  VALUES (v_source, 'spotlight-reel:' || p_project_id, p_file_name, 'NowOpen/Spotlight renderer/spotlights', 'video', 'imported',
          v_url, p_bytes, v_content, now(), 'Rendered from Spotlight version ' || p_version)
  ON CONFLICT (drive_file_id) DO UPDATE SET
    name = EXCLUDED.name, storage_url = EXCLUDED.storage_url, bytes = EXCLUDED.bytes,
    content_id = EXCLUDED.content_id, imported_at = now(), status = 'imported', note = EXCLUDED.note
  RETURNING id INTO v_media;

  INSERT INTO public.spotlight_reels (project_id, project_version, status, reason, storage_path, storage_url, bytes, file_name, content_id, media_id, attempts, rendered_by, updated_at)
  VALUES (p_project_id, p_version, 'rendered', NULL, v_path, v_url, p_bytes, p_file_name, v_content, v_media, 1, auth.uid(), now())
  ON CONFLICT (project_id) DO UPDATE SET
    project_version = EXCLUDED.project_version, status = 'rendered', reason = NULL, storage_path = EXCLUDED.storage_path,
    storage_url = EXCLUDED.storage_url, bytes = EXCLUDED.bytes, file_name = EXCLUDED.file_name, content_id = EXCLUDED.content_id,
    media_id = EXCLUDED.media_id, attempts = 1, rendered_by = EXCLUDED.rendered_by, updated_at = now();

  INSERT INTO public.spotlight_events (project_id, action, detail)
  VALUES (p_project_id, 'reel_rendered', jsonb_build_object('version', p_version, 'bytes', p_bytes, 'content_code', v_code, 'url', v_url));

  RETURN jsonb_build_object('content_id', v_content, 'code', v_code, 'url', v_url, 'media_id', v_media);
END;
$$;

-- p_kind 'refused': the gate found something a person must fix; the spotlight
-- goes back to needs_review. p_kind 'failed': the render itself broke (network,
-- timeout); the spotlight stays approved and is retried, up to 3 times.
CREATE OR REPLACE FUNCTION public.spotlight_reel_refuse(
  p_project_id uuid, p_version integer, p_kind text, p_reason text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status text; v_version integer; v_reason text := left(coalesce(nullif(trim(p_reason), ''), 'no reason given'), 900);
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  IF p_kind NOT IN ('refused','failed') THEN RAISE EXCEPTION 'Unknown verdict %', p_kind; END IF;
  SELECT status, version INTO v_status, v_version FROM public.spotlight_projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No spotlight %', p_project_id; END IF;
  IF v_version <> p_version THEN RETURN 'changed'; END IF;

  INSERT INTO public.spotlight_events (project_id, action, detail)
  VALUES (p_project_id, 'reel_' || p_kind, jsonb_build_object('version', p_version, 'reason', v_reason));

  IF p_kind = 'refused' AND v_status = 'approved' THEN
    UPDATE public.spotlight_projects
       SET status = 'needs_review',
           approval_note = 'Reel not made: ' || v_reason
     WHERE id = p_project_id
     RETURNING version INTO v_version;   -- the touch trigger bumped it
  END IF;

  INSERT INTO public.spotlight_reels (project_id, project_version, status, reason, attempts, rendered_by, updated_at)
  VALUES (p_project_id, v_version, p_kind, v_reason, 1, auth.uid(), now())
  ON CONFLICT (project_id) DO UPDATE SET
    status = EXCLUDED.status, reason = EXCLUDED.reason, rendered_by = EXCLUDED.rendered_by, updated_at = now(),
    attempts = CASE WHEN spotlight_reels.project_version = EXCLUDED.project_version AND spotlight_reels.status = 'failed' AND EXCLUDED.status = 'failed'
                    THEN spotlight_reels.attempts + 1 ELSE 1 END,
    project_version = EXCLUDED.project_version;
  RETURN p_kind;
END;
$$;

REVOKE ALL ON FUNCTION public.spotlight_reels_due(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.spotlight_reel_publish(uuid, integer, bigint, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.spotlight_reel_refuse(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.spotlight_reels_due(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.spotlight_reel_publish(uuid, integer, bigint, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.spotlight_reel_refuse(uuid, integer, text, text) TO authenticated;
