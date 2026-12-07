-- Security S-01 (SECURITY/RISK-REGISTER.md): internal SECURITY DEFINER
-- functions that check no caller were executable by anon and authenticated
-- through PostgREST (/rest/v1/rpc/<name>). The worst one, _apply_proposal_write,
-- wrote any proposal (whatever its status) onto a listing.
--
-- Every real caller is unaffected:
--   - edge functions enrich-business, run-workforce, social-auth: service_role
--   - pg_cron: postgres
--   - other SECURITY DEFINER functions (apply_business_change_proposal,
--     radar_publish_candidate, workforce_facts_for, referral triggers): run as owner
-- No browser code calls any of them.
--
-- Rollback: GRANT EXECUTE ON FUNCTION <same signature> TO anon, authenticated;
-- Verify:   scripts/security/db-posture.sql -> unguarded_anon_definer = 0 rows

DO $$
DECLARE
  f text;
  fns text[] := ARRAY[
    'public._apply_proposal_write(uuid)',
    'public.auto_apply_due_proposals(uuid)',
    'public.claim_next_enrichment_job()',
    'public.finish_enrichment_job(uuid, text, jsonb, text)',
    'public.record_publish_evidence(uuid, public.radar_candidates, text)',
    'public.record_scheduled_run(text, text, text, jsonb, jsonb, text, integer)',
    'public.activate_referral(uuid, text)',
    'public._workforce_facts_base(text)',
    'public.workforce_facts_for(text)',
    'public.workforce_due(timestamp with time zone)',
    'public.sweep_rate_limit_buckets()',
    'public.prune_social_auth_pending()',
    'public.credit_admin_adjust(uuid, integer, text)'
  ];
BEGIN
  FOREACH f IN ARRAY fns LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
