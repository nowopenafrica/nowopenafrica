-- Spotlight sets: finish half-made sets before starting new spotlights.
-- The schedule alternates a video set and an image set, so a spotlight that
-- has its reel but no still (or a still that must be re-rendered) goes first.

CREATE OR REPLACE FUNCTION public.spotlight_reels_due(p_limit integer DEFAULT 15)
RETURNS TABLE (project_id uuid, project_version integer, title text, needs text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH n AS (
    SELECT p.id, p.version, p.title, p.approved_at, a.asset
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
  ORDER BY EXISTS (SELECT 1 FROM public.spotlight_reels x WHERE x.project_id = n.id AND x.status = 'rendered') DESC,
           n.approved_at NULLS LAST, n.id
  LIMIT greatest(1, least(coalesce(p_limit, 15), 50));
$$;
