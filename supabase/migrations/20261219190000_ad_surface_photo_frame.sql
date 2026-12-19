-- Marked advertising surfaces: which picture space the corners are in.
--
-- Until now the editor and the preview both showed a placement photo
-- squeezed into a square with object-fit: cover, so the corners were
-- fractions of that cropped square, and the sides of every wide billboard
-- photo were cut off before anyone could mark the board.
--
-- 'photo'        corners are fractions of the WHOLE photograph (new default)
-- 'square_cover' corners are fractions of the centre-cropped square (the 9
--                rows marked before 2026-12-19); the renderer keeps showing
--                them that way, and the editor converts them when opened.

ALTER TABLE public.ad_mockup_surfaces
  ADD COLUMN IF NOT EXISTS frame text NOT NULL DEFAULT 'photo';

UPDATE public.ad_mockup_surfaces SET frame = 'square_cover'
 WHERE created_at < '2026-12-19 18:00:00+00' AND frame = 'photo';

ALTER TABLE public.ad_mockup_surfaces DROP CONSTRAINT IF EXISTS ad_mockup_surfaces_frame_check;
ALTER TABLE public.ad_mockup_surfaces
  ADD CONSTRAINT ad_mockup_surfaces_frame_check CHECK (frame IN ('photo', 'square_cover'));
