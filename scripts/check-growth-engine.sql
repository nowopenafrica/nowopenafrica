-- Growth Engine rule checks against LIVE. Everything runs inside BEGIN ... ROLLBACK.
-- Run: npx supabase db query --linked -f scripts/check-growth-engine.sql
BEGIN;
-- checks (all rolled back)
CREATE TEMP TABLE t(name text, ok boolean, detail text) ON COMMIT DROP;
DO $$
DECLARE oid1 uuid; aid uuid;
BEGIN
  -- 1 unsourced open is refused
  BEGIN INSERT INTO growth_opportunities(kind,title,organisation,availability) VALUES('funding','X','Y','open');
    INSERT INTO t VALUES('open_needs_source',false,'accepted');
  EXCEPTION WHEN check_violation THEN INSERT INTO t VALUES('open_needs_source',true,''); END;
  -- 2 sourced open accepted, event logged
  INSERT INTO growth_opportunities(kind,title,organisation,availability,source_url,source_checked_at,deadline)
    VALUES('funding','Test Grant','Test Org','open','https://example.org',now(), growth_lagos_today()-1) RETURNING id INTO oid1;
  INSERT INTO t SELECT 'created_event', count(*)=1, '' FROM growth_opportunity_events WHERE opportunity_id=oid1 AND kind='created';
  -- 3 dedupe
  BEGIN INSERT INTO growth_opportunities(kind,title,organisation) VALUES('funding','test  grant','TEST org');
    INSERT INTO t VALUES('dedupe',false,'accepted');
  EXCEPTION WHEN unique_violation THEN INSERT INTO t VALUES('dedupe',true,''); END;
  -- 4 fit score needs reasoning
  BEGIN UPDATE growth_opportunities SET fit_score=80 WHERE id=oid1; INSERT INTO t VALUES('fit_reason',false,'accepted');
  EXCEPTION WHEN check_violation THEN INSERT INTO t VALUES('fit_reason',true,''); END;
  -- 5 contacted without approval refused
  BEGIN UPDATE growth_opportunities SET stage='submitted' WHERE id=oid1; INSERT INTO t VALUES('submit_needs_approval',false,'accepted');
  EXCEPTION WHEN check_violation THEN INSERT INTO t VALUES('submit_needs_approval',true,''); END;
  -- 6 non-admin cannot approve
  INSERT INTO growth_actions(opportunity_id,kind,title) VALUES(oid1,'submit_application','Submit') RETURNING id INTO aid;
  INSERT INTO t SELECT 'requires_approval', requires_approval, '' FROM growth_actions WHERE id=aid;
  BEGIN UPDATE growth_actions SET status='approved' WHERE id=aid; INSERT INTO t VALUES('agent_cannot_approve',false,'accepted');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO t VALUES('agent_cannot_approve',true,''); END;
  -- 7 done without approval refused
  BEGIN UPDATE growth_actions SET status='done' WHERE id=aid; INSERT INTO t VALUES('done_needs_approval',false,'accepted');
  EXCEPTION WHEN check_violation THEN INSERT INTO t VALUES('done_needs_approval',true,''); END;
  -- 8 won needs outcome
  BEGIN UPDATE growth_opportunities SET stage='won' WHERE id=oid1; INSERT INTO t VALUES('won_outcome',false,'accepted');
  EXCEPTION WHEN check_violation THEN INSERT INTO t VALUES('won_outcome',true,''); END;
  -- 9 fact verify refused for non-admin
  BEGIN UPDATE growth_facts SET value='NowOpen', source='CAC', status='verified', verified_at=now(), verified_by=(select id from auth.users limit 1) WHERE key='company.legal_name';
    INSERT INTO t VALUES('fact_verify_admin_only',false,'accepted');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO t VALUES('fact_verify_admin_only',true,''); END;
  -- 10 sweep closes past deadline
  INSERT INTO t SELECT 'sweep', (growth_daily_sweep()->>'closed')::int >= 1, growth_daily_sweep()::text;
  INSERT INTO t SELECT 'closed', availability='closed', availability FROM growth_opportunities WHERE id=oid1;
  -- 11 briefing runs (as postgres: auth.role() null -> refuse expected)
  BEGIN PERFORM growth_briefing(); INSERT INTO t VALUES('briefing_guard',false,'ran without admin');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO t VALUES('briefing_guard',true,''); END;
  INSERT INTO t SELECT 'facts_seeded', count(*)=22, count(*)::text FROM growth_facts;
  INSERT INTO t SELECT 'cron', count(*)=1, '' FROM cron.job WHERE jobname='nowopen-growth-daily-sweep';
END $$;
SELECT json_agg(t) FROM t;
ROLLBACK;
