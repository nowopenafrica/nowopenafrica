-- Content Command Centre, phase 6: real post performance (30 Nov 2026).
-- brand_social_post_metrics holds what Facebook and Instagram report for each post on NowOpen's own
-- accounts, whoever posted it (our publisher, Postiz, or a person in the app). The collector
-- (edge fn brand-social-insights) writes with the service role; admins read.
-- A post is linked to the Brand Social variant it came from by caption fingerprint + time, so
-- results roll up by series, pillar and hook. Unmatched posts stay, honestly unmatched.

CREATE TABLE IF NOT EXISTS public.brand_social_post_metrics (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform         text NOT NULL CHECK (platform IN ('facebook','instagram')),
  platform_post_id text NOT NULL,
  permalink        text,
  posted_at        timestamptz NOT NULL,
  media_type       text,
  caption_head     text,
  fingerprint      text,
  reach            integer,
  views            integer,
  likes            integer,
  comments         integer,
  shares           integer,
  saves            integer,
  clicks           integer,
  insights_error   text,          -- why reach/saves etc. are missing, when Meta refused them
  raw              jsonb NOT NULL DEFAULT '{}'::jsonb,
  variant_id       uuid REFERENCES public.brand_social_variants(id) ON DELETE SET NULL,
  content_id       uuid REFERENCES public.brand_social_content(id) ON DELETE SET NULL,
  matched_at       timestamptz,
  first_seen_at    timestamptz NOT NULL DEFAULT now(),
  fetched_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, platform_post_id)
);
CREATE INDEX IF NOT EXISTS idx_bspm_posted ON public.brand_social_post_metrics (posted_at DESC);
CREATE INDEX IF NOT EXISTS idx_bspm_content ON public.brand_social_post_metrics (content_id);

ALTER TABLE public.brand_social_post_metrics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read brand_social_post_metrics" ON public.brand_social_post_metrics;
CREATE POLICY "Admins read brand_social_post_metrics" ON public.brand_social_post_metrics
  FOR SELECT TO authenticated USING (public.is_admin());

-- Same fingerprint on both sides: letters and digits only, lower case, first 60 characters.
CREATE OR REPLACE FUNCTION public.brand_social_fingerprint(t text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(left(lower(regexp_replace(coalesce(t, ''), '[^a-zA-Z0-9]+', '', 'g')), 60), '')
$$;

-- Link unmatched posts to the variant with the same channel and caption fingerprint, posted
-- within 3 days of when the variant was sent (or planned). Closest in time wins.
CREATE OR REPLACE FUNCTION public.brand_social_match_metrics()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  WITH cand AS (
    SELECT DISTINCT ON (m.id) m.id AS metric_id, v.id AS variant_id, v.content_id
    FROM public.brand_social_post_metrics m
    JOIN public.brand_social_variants v
      ON v.channel = m.platform
     AND public.brand_social_fingerprint(v.caption) = m.fingerprint
    JOIN public.brand_social_content c ON c.id = v.content_id
    WHERE m.variant_id IS NULL AND m.fingerprint IS NOT NULL
      AND abs(extract(epoch FROM (m.posted_at - coalesce(v.sent_at, c.planned_at)))) < 3 * 86400
    ORDER BY m.id, abs(extract(epoch FROM (m.posted_at - coalesce(v.sent_at, c.planned_at))))
  )
  UPDATE public.brand_social_post_metrics m
     SET variant_id = cand.variant_id, content_id = cand.content_id, matched_at = now()
    FROM cand WHERE m.id = cand.metric_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.brand_social_match_metrics() FROM PUBLIC, anon, authenticated;

-- Daily at 05:30 Lagos (04:30 UTC). Fails closed without the automation secret, like the other ticks.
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
    body    := '{"action":"collect","days":30}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'Authorization', 'Bearer ' || coalesce(v_anon, ''),
                                  'x-automation-key', v_key),
    timeout_milliseconds := 150000
  ) INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.tick_brand_social_insights() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule('nowopen-brand-social-insights')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nowopen-brand-social-insights');
SELECT cron.schedule('nowopen-brand-social-insights', '30 4 * * *',
  $cron$select public.tick_brand_social_insights();$cron$);
