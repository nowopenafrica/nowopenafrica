-- Security S-07 follow-up. 20261207040500 made discovery_campaign_status
-- security_invoker, but the view reads private_config (no client role may
-- read it, by design) and cron.job, so with invoker rights the admin
-- Discovery panel (src/components/admin/DiscoveryPanel.tsx) was refused too.
--
-- Instead: back to owner rights (so it can still report WHY a campaign is idle
-- from private_config / cron.job), with rows returned only to staff and the
-- service role. Definition otherwise unchanged; only the WHERE is added.
-- Anonymous and non-staff callers get zero rows.
--
-- Rollback: ALTER VIEW public.discovery_campaign_status SET (security_invoker = on);
--   (or re-create without the WHERE to restore the pre-2026-12-07 behaviour)

ALTER VIEW public.discovery_campaign_status SET (security_invoker = off);

CREATE OR REPLACE VIEW public.discovery_campaign_status AS
SELECT id,
    name,
    status,
    schedule_cron,
    max_records,
    daily_limit,
    records_discovered,
    last_run_at,
    COALESCE(discovery_cron_interval(schedule_cron), '06:00:00'::interval) AS run_every,
    ( SELECT max(r.finished_at) AS max
           FROM business_discovery_runs r
          WHERE r.campaign_id = c.id AND r.finished_at IS NOT NULL) AS last_finished_at,
    (( SELECT max(r.finished_at) AS max
           FROM business_discovery_runs r
          WHERE r.campaign_id = c.id AND r.finished_at IS NOT NULL)) + COALESCE(discovery_cron_interval(schedule_cron), '06:00:00'::interval) AS next_due_at,
    ( SELECT COALESCE(sum(r.records_discovered), 0::bigint) AS "coalesce"
           FROM business_discovery_runs r
          WHERE r.campaign_id = c.id AND r.finished_at >= (date_trunc('day'::text, (now() AT TIME ZONE 'Africa/Lagos'::text)) AT TIME ZONE 'Africa/Lagos'::text)) AS discovered_today,
        CASE
            WHEN NOT (EXISTS ( SELECT 1
               FROM private_config p
              WHERE p.key = 'discovery_endpoint'::text)) THEN 'Nothing is scheduled to run it: private_config.discovery_endpoint is not set.'::text
            WHEN NOT (EXISTS ( SELECT 1
               FROM private_config p
              WHERE p.key = 'automation_secret'::text)) THEN 'Nothing is scheduled to run it: private_config.automation_secret is not set.'::text
            WHEN NOT (EXISTS ( SELECT 1
               FROM cron.job j
              WHERE j.jobname = 'nowopen-discovery'::text AND j.active)) THEN 'The nowopen-discovery schedule is missing or switched off.'::text
            WHEN NOT (EXISTS ( SELECT 1
               FROM feature_flags f
              WHERE f.key = 'business_discovery_engine'::text AND f.enabled)) THEN 'The business_discovery_engine feature flag is off.'::text
            WHEN status = 'completed'::text THEN ('Finished: it reached its '::text || COALESCE(max_records::text, 'record'::text)) || '-record ceiling. Raise max_records or start another campaign.'::text
            WHEN status <> 'active'::text THEN ('Not active (status: '::text || status) || ').'::text
            WHEN start_at IS NOT NULL AND start_at > now() THEN 'Scheduled to begin later.'::text
            WHEN end_at IS NOT NULL AND end_at < now() THEN 'Past its end date.'::text
            WHEN (EXISTS ( SELECT 1
               FROM business_discovery_runs r
              WHERE r.campaign_id = c.id AND r.status = 'running'::text)) THEN 'Running now.'::text
            WHEN daily_limit IS NOT NULL AND (( SELECT COALESCE(sum(r.records_discovered), 0::bigint) AS "coalesce"
               FROM business_discovery_runs r
              WHERE r.campaign_id = c.id AND r.finished_at >= (date_trunc('day'::text, (now() AT TIME ZONE 'Africa/Lagos'::text)) AT TIME ZONE 'Africa/Lagos'::text))) >= daily_limit THEN ('Today''s limit of '::text || daily_limit) || ' is spent. It resumes tomorrow.'::text
            WHEN (( SELECT max(r.finished_at) AS max
               FROM business_discovery_runs r
              WHERE r.campaign_id = c.id)) IS NULL AND created_at > (now() - '24:00:00'::interval) THEN 'New — waiting for its first run.'::text
            WHEN COALESCE(( SELECT max(r.finished_at) AS max
               FROM business_discovery_runs r
              WHERE r.campaign_id = c.id), created_at) < (now() - GREATEST(COALESCE(discovery_cron_interval(schedule_cron), '06:00:00'::interval) * 4::double precision, '24:00:00'::interval)) THEN 'Overdue — it has been due for more than a day and has not run. Check net._http_response for the worker''s reply.'::text
            ELSE 'Waiting for its next slot.'::text
        END AS why
   FROM business_discovery_campaigns c
  WHERE public.is_staff() OR auth.role() = 'service_role';
