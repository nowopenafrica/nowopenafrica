-- Media engine monitor: every 15 minutes, whether publishing is on or stopped
-- (a stop is exactly when the founder still wants the daily summary).
CREATE OR REPLACE FUNCTION public.tick_brand_social_monitor()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_key text; v_anon text; v_id bigint;
BEGIN
  SELECT value INTO v_key  FROM public.private_config WHERE key = 'automation_secret';
  SELECT value INTO v_anon FROM public.private_config WHERE key = 'anon_key';
  IF v_key IS NULL THEN
    RAISE NOTICE 'tick_brand_social_monitor: automation_secret not configured.';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url     := 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/brand-social-monitor',
    body    := '{"action":"tick"}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(v_anon, ''),
      'x-automation-key', v_key
    ),
    timeout_milliseconds := 55000
  ) INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.tick_brand_social_monitor() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule('nowopen-brand-social-monitor')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nowopen-brand-social-monitor');
SELECT cron.schedule('nowopen-brand-social-monitor', '*/15 * * * *',
  $cron$select public.tick_brand_social_monitor();$cron$);
