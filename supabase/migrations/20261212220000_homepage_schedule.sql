-- NIDE Phase 5: the homepage playlist rebuilds itself.
--
-- A pg_cron job runs tick_homepage() every 5 minutes. The tick does work only
-- when a rebuild is due: no current selection yet, or the current one was last
-- checked longer ago than rules.refresh_minutes. homepage_refresh(false) then
-- expires, discovers, rescores and (only if rules.auto_select) rebuilds; the
-- build is idempotent, so an unchanged playlist just bumps checked_at.
--
-- Every tick that does work, or fails, writes one row to homepage_engine_runs,
-- so the admin page can say when the engine last ran and what went wrong.
-- Additive only: one table, two functions, one cron job.

BEGIN;

CREATE TABLE IF NOT EXISTS public.homepage_engine_runs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ran_at      timestamptz NOT NULL DEFAULT now(),
  trigger     text NOT NULL DEFAULT 'cron' CHECK (trigger = 'cron'),
  ok          boolean NOT NULL,
  result      jsonb,
  error       text,
  duration_ms int
);
CREATE INDEX IF NOT EXISTS homepage_engine_runs_ran_at ON public.homepage_engine_runs (ran_at DESC);

ALTER TABLE public.homepage_engine_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Staff read homepage engine runs" ON public.homepage_engine_runs;
CREATE POLICY "Staff read homepage engine runs" ON public.homepage_engine_runs FOR SELECT USING (public.is_staff());
REVOKE ALL ON public.homepage_engine_runs FROM anon;
GRANT SELECT ON public.homepage_engine_runs TO authenticated;

-- Is a scheduled rebuild due now? Pure read, used by the tick and the check script.
CREATE OR REPLACE FUNCTION public.homepage_refresh_due()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.homepage_selections s
     WHERE s.is_current
       AND s.checked_at > now() - make_interval(mins => greatest(5,
             coalesce((public.homepage_rules() ->> 'refresh_minutes')::int, 30)))
  );
$fn$;

CREATE OR REPLACE FUNCTION public.tick_homepage()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_start timestamptz := clock_timestamp();
  v_result jsonb;
BEGIN
  -- Only the scheduler (no signed-in user) runs this; admins use Rebuild now.
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'The homepage tick is run by the scheduler only' USING errcode = '42501';
  END IF;
  -- Two ticks never overlap; the later one simply steps aside.
  IF NOT pg_try_advisory_xact_lock(hashtext('nowopen.tick_homepage')) THEN
    RETURN jsonb_build_object('skipped', 'already running');
  END IF;
  IF NOT public.homepage_refresh_due() THEN
    RETURN jsonb_build_object('skipped', 'not due');
  END IF;

  BEGIN
    v_result := public.homepage_refresh(false);
    INSERT INTO public.homepage_engine_runs (trigger, ok, result, duration_ms)
    VALUES ('cron', true, v_result, (extract(epoch FROM clock_timestamp() - v_start) * 1000)::int);
  EXCEPTION WHEN OTHERS THEN
    -- The failed work is rolled back by the inner block; the failure is kept.
    INSERT INTO public.homepage_engine_runs (trigger, ok, error, duration_ms)
    VALUES ('cron', false, left(SQLERRM, 500), (extract(epoch FROM clock_timestamp() - v_start) * 1000)::int);
    v_result := jsonb_build_object('error', left(SQLERRM, 500));
  END;

  -- Keep the run log small: the newest 500 rows.
  DELETE FROM public.homepage_engine_runs
   WHERE id < (SELECT min(id) FROM (SELECT id FROM public.homepage_engine_runs ORDER BY id DESC LIMIT 500) k);

  RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.homepage_refresh_due() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.homepage_refresh_due() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.tick_homepage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tick_homepage() TO service_role;

DO $$ BEGIN PERFORM cron.unschedule('nowopen-homepage-refresh'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
SELECT cron.schedule('nowopen-homepage-refresh', '*/5 * * * *', $cron$select public.tick_homepage();$cron$);

COMMIT;
