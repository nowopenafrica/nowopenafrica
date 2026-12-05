-- Growth Engine phase 2 (5 Dec 2026): experiment register + retention gate.
--
-- 1. brand_social_content gets creative_format (what kind of creative it is), experiment_id /
--    experiment_arm (which test it belongs to) and collab_handles (Instagram Collab invitees).
-- 2. brand_social_experiments: Hypothesis -> Test -> Results -> Interpretation -> Decision -> Next.
--    The primary metric can never be views or reach alone (founder rule: "never declare an
--    experiment successful using views alone").
-- 3. Retention gate: a creative format whose Instagram reels have a median 3-second skip rate above
--    the limit (default 80%) across at least N reels (default 10) in the last 30 days cannot be
--    approved, by anyone or any script, unless the post is part of a running experiment.
-- 4. Nightly evaluation writes per-arm results; the decision stays with an admin.

-- 1 ── content columns ──────────────────────────────────────────────────────────────────────────
ALTER TABLE public.brand_social_content
  ADD COLUMN IF NOT EXISTS creative_format text,
  ADD COLUMN IF NOT EXISTS experiment_id   uuid,
  ADD COLUMN IF NOT EXISTS experiment_arm  text,
  ADD COLUMN IF NOT EXISTS collab_handles  text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.brand_social_content DROP CONSTRAINT IF EXISTS brand_social_content_collab_max;
ALTER TABLE public.brand_social_content ADD CONSTRAINT brand_social_content_collab_max
  CHECK (cardinality(collab_handles) <= 3);   -- Instagram allows 3 collaborators

/** The kind of creative, derived from pillar + variant formats. Used when nobody set one. */
CREATE OR REPLACE FUNCTION public.brand_social_derive_format(p_content uuid)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE
    WHEN c.pillar = 'spotlights' AND bool_or(v.format = 'reel') THEN 'spotlight_reel'
    WHEN c.pillar = 'spotlights' THEN 'spotlight_still'
    WHEN c.pillar = 'industries' THEN 'industry_video'
    WHEN bool_or(v.format = 'carousel') THEN 'carousel'
    WHEN bool_or(v.format = 'reel') THEN 'brand_reel'
    WHEN bool_and(v.format = 'story') THEN 'story'
    WHEN coalesce(c.media_url, '') <> '' THEN 'static_card'
    ELSE 'text'
  END
  FROM public.brand_social_content c
  LEFT JOIN public.brand_social_variants v ON v.content_id = c.id
  WHERE c.id = p_content
  GROUP BY c.id, c.pillar, c.media_url
$$;

UPDATE public.brand_social_content c SET creative_format = public.brand_social_derive_format(c.id)
WHERE c.creative_format IS NULL;

-- 2 ── experiments ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.brand_social_experiments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code               text NOT NULL UNIQUE,                 -- EXP-001
  title              text NOT NULL,
  hypothesis         text NOT NULL,
  variable           text NOT NULL,                        -- the one thing that differs between arms
  arms               jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{key:'a', label, description}]
  platform           text NOT NULL DEFAULT 'instagram' CHECK (platform IN ('instagram','facebook')),
  primary_metric     text NOT NULL CHECK (primary_metric IN
                       ('skip_rate','saves_shares_per_1k','follows_per_1k','profile_visits_per_1k','comments_per_1k','non_follower_reach')),
  guard_metric       text CHECK (guard_metric IN
                       ('skip_rate','saves_shares_per_1k','follows_per_1k','profile_visits_per_1k','comments_per_1k','non_follower_reach')),
  min_posts_per_arm  integer NOT NULL DEFAULT 10 CHECK (min_posts_per_arm BETWEEN 3 AND 200),
  starts_on          date,
  ends_on            date,
  status             text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','running','evaluating','decided','abandoned')),
  results            jsonb NOT NULL DEFAULT '{}'::jsonb,
  evaluated_at       timestamptz,
  interpretation     text,
  decision           text CHECK (decision IN ('adopt_a','adopt_b','no_difference','inconclusive','stop')),
  decision_note      text,
  decided_by         uuid,
  decided_at         timestamptz,
  next_experiment_id uuid REFERENCES public.brand_social_experiments(id) ON DELETE SET NULL,
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(arms) = 'array'),
  CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on),
  CHECK (status = 'draft' OR (starts_on IS NOT NULL AND ends_on IS NOT NULL AND jsonb_array_length(arms) >= 2)),
  CHECK (status <> 'decided' OR decision IS NOT NULL)
);

ALTER TABLE public.brand_social_content DROP CONSTRAINT IF EXISTS brand_social_content_experiment_fk;
ALTER TABLE public.brand_social_content ADD CONSTRAINT brand_social_content_experiment_fk
  FOREIGN KEY (experiment_id) REFERENCES public.brand_social_experiments(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_bsc_experiment ON public.brand_social_content (experiment_id) WHERE experiment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bsc_format ON public.brand_social_content (creative_format);

ALTER TABLE public.brand_social_experiments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read experiments" ON public.brand_social_experiments;
CREATE POLICY "Admins read experiments" ON public.brand_social_experiments FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "Admins write experiments" ON public.brand_social_experiments;
CREATE POLICY "Admins write experiments" ON public.brand_social_experiments FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Admins update experiments" ON public.brand_social_experiments;
CREATE POLICY "Admins update experiments" ON public.brand_social_experiments FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
REVOKE DELETE ON public.brand_social_experiments FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_brand_social_experiment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(auth.uid(), NEW.created_by);
    NEW.results := '{}'::jsonb; NEW.evaluated_at := NULL;
  ELSE
    NEW.created_by := OLD.created_by;
    -- Results are written only by the evaluator (cron, or the evaluate RPC which sets the flag).
    IF auth.uid() IS NOT NULL AND current_setting('brand_social.evaluator', true) IS DISTINCT FROM 'on' THEN NEW.results := OLD.results; NEW.evaluated_at := OLD.evaluated_at; END IF;
    -- Once running, the test design is fixed: change it and you have a different experiment.
    IF OLD.status IN ('running','evaluating','decided') AND (
         NEW.hypothesis IS DISTINCT FROM OLD.hypothesis OR NEW.variable IS DISTINCT FROM OLD.variable
      OR NEW.arms IS DISTINCT FROM OLD.arms OR NEW.primary_metric IS DISTINCT FROM OLD.primary_metric
      OR NEW.platform IS DISTINCT FROM OLD.platform) THEN
      RAISE EXCEPTION 'This experiment has started: its hypothesis, variable, arms, platform and metric are fixed. Start a new one instead.';
    END IF;
  END IF;
  IF NEW.decision IS DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN OLD.decision END) THEN
    NEW.decided_by := auth.uid(); NEW.decided_at := CASE WHEN NEW.decision IS NULL THEN NULL ELSE now() END;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_brand_social_experiment ON public.brand_social_experiments;
CREATE TRIGGER trg_guard_brand_social_experiment BEFORE INSERT OR UPDATE ON public.brand_social_experiments
  FOR EACH ROW EXECUTE FUNCTION public.guard_brand_social_experiment();

-- 3 ── retention gate ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.brand_social_settings
  ADD COLUMN IF NOT EXISTS retention_gate_enabled     boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS retention_gate_max_skip    numeric NOT NULL DEFAULT 0.8 CHECK (retention_gate_max_skip > 0 AND retention_gate_max_skip <= 1),
  ADD COLUMN IF NOT EXISTS retention_gate_min_reels   integer NOT NULL DEFAULT 10 CHECK (retention_gate_min_reels BETWEEN 3 AND 200),
  ADD COLUMN IF NOT EXISTS retention_gate_window_days integer NOT NULL DEFAULT 30 CHECK (retention_gate_window_days BETWEEN 7 AND 90);

/** Retention per creative format over the gate window (Instagram reels with a skip rate). */
CREATE OR REPLACE FUNCTION public.brand_social_format_retention()
RETURNS TABLE (creative_format text, reels integer, median_skip numeric, median_watch_ms numeric, blocked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH s AS (SELECT * FROM public.brand_social_settings LIMIT 1),
  r AS (
    SELECT c.creative_format, m.skip_rate, m.avg_watch_ms
    FROM public.brand_social_post_metrics m
    JOIN public.brand_social_content c ON c.id = m.content_id
    CROSS JOIN s
    WHERE m.platform = 'instagram' AND m.media_type = 'REEL' AND m.skip_rate IS NOT NULL
      AND c.creative_format IS NOT NULL
      AND m.posted_at > now() - make_interval(days => s.retention_gate_window_days)
  )
  SELECT r.creative_format, count(*)::int,
         round(percentile_cont(0.5) WITHIN GROUP (ORDER BY r.skip_rate)::numeric, 3),
         round(percentile_cont(0.5) WITHIN GROUP (ORDER BY r.avg_watch_ms)::numeric),
         (SELECT s.retention_gate_enabled FROM s) AND count(*) >= (SELECT s.retention_gate_min_reels FROM s)
           AND percentile_cont(0.5) WITHIN GROUP (ORDER BY r.skip_rate) > (SELECT s.retention_gate_max_skip FROM s)
  FROM r GROUP BY r.creative_format ORDER BY 3 DESC
$$;

CREATE OR REPLACE FUNCTION public.brand_social_format_retention_admin()
RETURNS TABLE (creative_format text, reels integer, median_skip numeric, median_watch_ms numeric, blocked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only'; END IF;
  RETURN QUERY SELECT * FROM public.brand_social_format_retention();
END;
$$;
REVOKE ALL ON FUNCTION public.brand_social_format_retention() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.brand_social_format_retention_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brand_social_format_retention_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.brand_social_retention_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g record; lim record;
BEGIN
  IF NEW.status <> 'approved' OR (TG_OP = 'UPDATE' AND OLD.status = 'approved') THEN RETURN NEW; END IF;
  IF NEW.creative_format IS NULL AND TG_OP = 'UPDATE' THEN NEW.creative_format := public.brand_social_derive_format(NEW.id); END IF;
  IF NEW.creative_format IS NULL THEN RETURN NEW; END IF;
  -- A post that is part of a running experiment is the test itself: it may go out.
  IF NEW.experiment_id IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.brand_social_experiments e WHERE e.id = NEW.experiment_id AND e.status = 'running') THEN
    RETURN NEW;
  END IF;
  SELECT * INTO g FROM public.brand_social_format_retention() f WHERE f.creative_format = NEW.creative_format;
  IF g.blocked THEN
    SELECT retention_gate_max_skip AS mx, retention_gate_window_days AS wd INTO lim FROM public.brand_social_settings LIMIT 1;
    RAISE EXCEPTION '%', format(
      'Retention gate: %s reels lose %s%% of viewers in the first 3 seconds (median of %s reels in the last %s days; the limit is %s%%). Change the opening, or post it as part of a running experiment.',
      initcap(regexp_replace(replace(NEW.creative_format, '_', ' '), ' reel$', '')), round(g.median_skip * 100), g.reels, lim.wd, round(lim.mx * 100))
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_retention_gate_brand_social_content ON public.brand_social_content;
CREATE TRIGGER trg_retention_gate_brand_social_content BEFORE INSERT OR UPDATE OF status ON public.brand_social_content
  FOR EACH ROW EXECUTE FUNCTION public.brand_social_retention_gate();

-- 4 ── evaluation ───────────────────────────────────────────────────────────────────────────────
/** Per-arm results for one experiment from what the platform reported. Never uses views. */
CREATE OR REPLACE FUNCTION public.brand_social_experiment_results(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH e AS (SELECT * FROM public.brand_social_experiments WHERE id = p_id),
  m AS (
    SELECT c.experiment_arm AS arm, m.*
    FROM public.brand_social_content c
    JOIN public.brand_social_post_metrics m ON m.content_id = c.id
    JOIN e ON m.platform = e.platform
    WHERE c.experiment_id = p_id AND c.experiment_arm IS NOT NULL
  ),
  a AS (
    SELECT arm,
      count(*)                                         AS posts,
      count(reach)                                     AS with_reach,
      sum(reach)                                       AS reach,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY reach) AS median_reach,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY skip_rate) FILTER (WHERE skip_rate IS NOT NULL) AS skip_rate,
      count(skip_rate)                                 AS with_skip,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY avg_watch_ms) FILTER (WHERE avg_watch_ms IS NOT NULL) AS median_watch_ms,
      sum(coalesce(saves,0) + coalesce(shares,0))      AS saves_shares,
      sum(follows)                                     AS follows,
      sum(profile_visits)                              AS profile_visits,
      sum(comments)                                    AS comments
    FROM m GROUP BY arm
  )
  SELECT jsonb_build_object(
    'arms', coalesce(jsonb_object_agg(a.arm, jsonb_build_object(
      'posts', a.posts, 'with_reach', a.with_reach, 'reach', a.reach, 'median_reach', a.median_reach,
      'skip_rate', round(a.skip_rate::numeric, 3), 'with_skip', a.with_skip, 'median_watch_ms', round(a.median_watch_ms::numeric),
      'saves_shares_per_1k', CASE WHEN a.reach > 0 THEN round(1000.0 * a.saves_shares / a.reach, 2) END,
      'follows_per_1k',       CASE WHEN a.reach > 0 AND a.follows IS NOT NULL THEN round(1000.0 * a.follows / a.reach, 2) END,
      'profile_visits_per_1k',CASE WHEN a.reach > 0 AND a.profile_visits IS NOT NULL THEN round(1000.0 * a.profile_visits / a.reach, 2) END,
      'comments_per_1k',      CASE WHEN a.reach > 0 THEN round(1000.0 * coalesce(a.comments,0) / a.reach, 2) END,
      'enough', a.posts >= (SELECT min_posts_per_arm FROM e)
    )), '{}'::jsonb),
    'computed_at', now())
  FROM a
$$;
REVOKE ALL ON FUNCTION public.brand_social_experiment_results(uuid) FROM PUBLIC, anon, authenticated;

/** Nightly: refresh results of running/evaluating experiments; a running one past ends_on moves to evaluating. */
CREATE OR REPLACE FUNCTION public.brand_social_evaluate_experiments(p_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n integer := 0; lagos_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only'; END IF;
  FOR r IN SELECT id, status, ends_on FROM public.brand_social_experiments
           WHERE (p_id IS NULL AND status IN ('running','evaluating')) OR id = p_id LOOP
    PERFORM set_config('brand_social.evaluator', 'on', true);
    UPDATE public.brand_social_experiments SET
      results = public.brand_social_experiment_results(r.id),
      evaluated_at = now(),
      status = CASE WHEN r.status = 'running' AND r.ends_on < lagos_today THEN 'evaluating' ELSE r.status END
    WHERE id = r.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.brand_social_evaluate_experiments(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brand_social_evaluate_experiments(uuid) TO authenticated;

/** Admin: put posts (by NOA-SOC code) into an experiment arm. Approved posts keep their approval. */
CREATE OR REPLACE FUNCTION public.brand_social_assign_arm(p_experiment uuid, p_arm text, p_codes text[], p_collab_from_caption boolean DEFAULT false)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e record; n integer;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only'; END IF;
  SELECT * INTO e FROM public.brand_social_experiments WHERE id = p_experiment;
  IF e IS NULL THEN RAISE EXCEPTION 'No such experiment'; END IF;
  IF e.status IN ('decided','abandoned') THEN RAISE EXCEPTION 'This experiment is closed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(e.arms) x WHERE x->>'key' = p_arm) THEN
    RAISE EXCEPTION 'Arm "%" is not one of this experiment''s arms', p_arm;
  END IF;
  PERFORM set_config('brand_social.trusted', 'on', true);
  UPDATE public.brand_social_content c SET experiment_id = p_experiment, experiment_arm = p_arm,
    collab_handles = CASE WHEN p_collab_from_caption
      -- The @handle sits in the variant captions ("NowOpen Spotlight: Name (@handle)"), max 3.
      THEN coalesce((SELECT (array_agg(DISTINCT lower(h[1])))[1:3]
                     FROM public.brand_social_variants v,
                          regexp_matches(v.caption, 'NowOpen Spotlight:[^(]*\(@([A-Za-z0-9._]{1,30})\)', 'g') h
                     WHERE v.content_id = c.id), '{}')
      ELSE c.collab_handles END
  WHERE c.code = ANY(p_codes) AND c.status NOT IN ('sending','sent');
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.brand_social_assign_arm(uuid, text, text[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brand_social_assign_arm(uuid, text, text[], boolean) TO authenticated;

SELECT cron.unschedule('nowopen-brand-social-experiments')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nowopen-brand-social-experiments');
SELECT cron.schedule('nowopen-brand-social-experiments', '45 5 * * *',
  $cron$select public.brand_social_evaluate_experiments();$cron$);
