-- Spotlight reels: a late verdict must not undo a finished reel.
--
-- Two renderers (two admin tabs) can work on the same spotlight. On
-- 2026-11-22 a stalled background tab timed out on Tiffany Amber and Legit.ng
-- Hausa after another tab had already rendered and published them, and its
-- 'failed' verdict overwrote 'rendered'. A verdict for a version that already
-- has a rendered reel is now recorded in the activity log only.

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

  IF EXISTS (SELECT 1 FROM public.spotlight_reels
             WHERE project_id = p_project_id AND status = 'rendered' AND project_version = p_version) THEN
    RETURN 'already_rendered';
  END IF;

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

REVOKE ALL ON FUNCTION public.spotlight_reel_refuse(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.spotlight_reel_refuse(uuid, integer, text, text) TO authenticated;

-- Repair the two rows the race overwrote: their reel and draft exist.
UPDATE public.spotlight_reels x
   SET status = 'rendered', reason = NULL, attempts = 1, updated_at = now()
  FROM public.spotlight_projects p
 WHERE p.id = x.project_id AND x.status = 'failed' AND x.content_id IS NOT NULL
   AND x.storage_url IS NOT NULL AND x.project_version = p.version AND p.status = 'approved';
