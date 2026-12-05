-- platform_enquiries: drop the stale kind check that blocked every 'platform' enquiry (5 Dec 2026).
--
-- Live had TWO check constraints on kind:
--   platform_enquiries_kind        kind IN ('advert','media_service','platform')   (20240723010000)
--   platform_enquiries_kind_check  kind IN ('advert','media_service')              (auto-named, from
--                                                                                   the original table)
-- The 2024 migration dropped and re-added the named one but never the auto-named one, so the
-- /platform page's "contact the NowOpen team" form failed with 23514 on every submit. The table
-- held 0 rows on 5 Dec 2026. The Africa Tour page sends its invitations and sponsor enquiries as
-- 'platform' too.
--
-- Comments in this file use -- only: Postgres block comments nest.

ALTER TABLE public.platform_enquiries DROP CONSTRAINT IF EXISTS platform_enquiries_kind_check;

-- Keep exactly one rule, the intended one.
ALTER TABLE public.platform_enquiries DROP CONSTRAINT IF EXISTS platform_enquiries_kind;
ALTER TABLE public.platform_enquiries ADD CONSTRAINT platform_enquiries_kind
  CHECK (kind IN ('advert', 'media_service', 'platform'));
