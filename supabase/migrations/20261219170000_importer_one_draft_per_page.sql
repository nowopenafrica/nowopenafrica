-- Intelligent Importer: one Promote draft per importer page.
-- First real import (xlbillboardsng.com, 2026-12-19) queued 7 pages twice when
-- a worker pass died between queuing the draft and marking the page routed.
-- Keep, per page, the draft furthest along (staged > extracted > other), then
-- the oldest; drop the rest unless they were already staged into a run.

WITH ranked AS (
  SELECT id, importer_page_id,
         row_number() OVER (
           PARTITION BY importer_page_id
           ORDER BY (run_id IS NOT NULL) DESC, (status = 'extracted') DESC, created_at, id
         ) AS rn
    FROM public.promote_url_imports
   WHERE importer_page_id IS NOT NULL
),
dupes AS (
  SELECT r.id FROM ranked r
    JOIN public.promote_url_imports u ON u.id = r.id
   WHERE r.rn > 1 AND u.run_id IS NULL
)
DELETE FROM public.promote_url_imports WHERE id IN (SELECT id FROM dupes);

-- Point each page at its surviving draft.
UPDATE public.importer_pages p
   SET promote_import_id = u.id
  FROM public.promote_url_imports u
 WHERE u.importer_page_id = p.id
   AND p.promote_import_id IS DISTINCT FROM u.id;

CREATE UNIQUE INDEX IF NOT EXISTS promote_url_imports_importer_page_uniq
  ON public.promote_url_imports (importer_page_id)
  WHERE importer_page_id IS NOT NULL;
