-- Growth Engine phase 1 (5 Dec 2026): the measurements the zero-engagement diagnosis rests on.
-- docs/growth-engine/DIAGNOSIS-2026-12-05.md (Documents\Claude) found that reel retention and
-- follower reach were the problem, and neither was being collected.
--
-- 1. Per post: reel retention (average watch time, total watch time, 3-second skip rate),
--    follows and profile visits a post caused.
-- 2. Per account per day: followers, reach split follower / non-follower, views, interactions,
--    accounts engaged, profile link taps. One row per platform per Lagos day.
-- Written only by brand-social-insights (service role). Admins read. Numbers are the platform's;
-- a null means the platform did not report it, never zero.

ALTER TABLE public.brand_social_post_metrics
  ADD COLUMN IF NOT EXISTS avg_watch_ms    integer,
  ADD COLUMN IF NOT EXISTS total_watch_ms  bigint,
  ADD COLUMN IF NOT EXISTS skip_rate       numeric,   -- 0..1, share of plays skipped in the first 3 seconds
  ADD COLUMN IF NOT EXISTS follows         integer,
  ADD COLUMN IF NOT EXISTS profile_visits  integer;

CREATE TABLE IF NOT EXISTS public.brand_social_account_daily (
  platform            text NOT NULL CHECK (platform IN ('facebook','instagram','threads','youtube','tiktok','x','linkedin','pinterest')),
  day                 date NOT NULL,              -- Africa/Lagos calendar day
  followers           integer,                    -- snapshot taken that day (only known for days we collected on)
  following           integer,
  media_count         integer,
  new_followers       integer,
  reach               integer,
  reach_followers     integer,
  reach_non_followers integer,
  views               integer,
  interactions        integer,
  accounts_engaged    integer,
  profile_link_taps   integer,
  source              text NOT NULL,              -- e.g. 'instagram_graph', 'facebook_graph'
  errors              jsonb NOT NULL DEFAULT '{}'::jsonb,   -- metric -> why the platform refused it
  raw                 jsonb NOT NULL DEFAULT '{}'::jsonb,
  fetched_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (platform, day)
);
CREATE INDEX IF NOT EXISTS idx_bsad_day ON public.brand_social_account_daily (day DESC);

ALTER TABLE public.brand_social_account_daily ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read brand_social_account_daily" ON public.brand_social_account_daily;
CREATE POLICY "Admins read brand_social_account_daily" ON public.brand_social_account_daily
  FOR SELECT TO authenticated USING (public.is_admin());
REVOKE INSERT, UPDATE, DELETE ON public.brand_social_account_daily FROM anon, authenticated;

-- The nightly run now also collects up to 400 posts (IG published 259 in 29 days in November).
CREATE OR REPLACE FUNCTION public.tick_brand_social_insights()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_key text; v_anon text; v_id bigint;
BEGIN
  SELECT value INTO v_key  FROM public.private_config WHERE key = 'automation_secret';
  SELECT value INTO v_anon FROM public.private_config WHERE key = 'anon_key';
  IF v_key IS NULL THEN
    RAISE NOTICE 'tick_brand_social_insights: automation_secret not configured.';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url     := 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/brand-social-insights',
    body    := '{"action":"collect","days":30,"maxPosts":400}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'Authorization', 'Bearer ' || coalesce(v_anon, ''),
                                  'x-automation-key', v_key),
    timeout_milliseconds := 150000
  ) INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.tick_brand_social_insights() FROM PUBLIC, anon, authenticated;
