-- Database security posture check. READ-ONLY: selects from catalogues only.
-- Run:  node %APPDATA%/npm/node_modules/supabase/dist/supabase.js db query --linked -o json < scripts/security/db-posture.sql
-- (from the linked repo). Every key should be 0 / empty except where noted.
-- See SECURITY/SECURITY-TEST-PLAN.md for what each check means.

WITH
-- Functions meant to be callable by anyone (bearer-token or public reads).
-- Adding a name here is a security decision: say why in the PR.
public_rpc(name) AS (VALUES
  ('accept_create_order'), ('campaign_stats'), ('claimreach_unsubscribe'),
  ('create_order_can_upload'), ('create_order_status'), ('credit_cost_of'),
  ('find_business_matches'), ('founding_qualifies'), ('prospect_by_slug'),
  ('search_business_suggestions'), ('spotlight_share_kit'), ('visible_review_summary')
)
SELECT json_build_object(
  'tables_without_rls', (
    SELECT coalesce(json_agg(c.relname), '[]') FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p') AND NOT c.relrowsecurity),

  'definer_without_search_path', (
    SELECT coalesce(json_agg(p.proname), '[]') FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
      AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) c WHERE c LIKE 'search_path=%')),

  -- SECURITY DEFINER, callable by anon, no visible caller check, not allowlisted.
  'unguarded_anon_definer', (
    SELECT coalesce(json_agg(p.proname ORDER BY p.proname), '[]') FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
      AND p.prorettype <> 'trigger'::regtype
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
      AND p.prosrc !~* '(is_admin|is_staff|is_editor|is_curator|auth\.role|service_role|auth\.uid|request\.jwt|has_business_role|is_business_member)'
      AND p.proname NOT IN (SELECT name FROM public_rpc)),

  'anon_readable_definer_views', (
    SELECT coalesce(json_agg(c.relname), '[]') FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'v'
      AND has_table_privilege('anon', c.oid, 'SELECT')
      AND NOT coalesce((SELECT bool_or(o IN ('security_invoker=true','security_invoker=on')) FROM unnest(c.reloptions) o), false)
      -- media_owners_public / placement_trust: public by design.
      -- discovery_campaign_status: owner rights on purpose (reads private_config),
      -- rows limited by WHERE is_staff() OR service_role (20261207080000).
      AND c.relname NOT IN ('media_owners_public', 'placement_trust', 'discovery_campaign_status')),

  'anon_write_policies_without_rate_limit', (
    SELECT coalesce(json_agg(DISTINCT pol.tablename), '[]') FROM pg_policies pol
    WHERE pol.schemaname = 'public' AND pol.cmd = 'INSERT'
      AND (pol.roles @> '{anon}' OR pol.roles @> '{public}')
      AND NOT EXISTS (
        SELECT 1 FROM pg_trigger t JOIN pg_proc f ON f.oid = t.tgfoid
        WHERE t.tgrelid = format('public.%I', pol.tablename)::regclass
          AND f.prosrc ~* 'check_rate_limit|enforce_public_write_limit')
      -- Deliberately unthrottled (2026-09-14): payments, analytics, stream chat.
      AND pol.tablename NOT IN ('payment_intents', 'analytics_events', 'stream_chat_messages')),

  'storage_bucket_open_write', (
    SELECT coalesce(json_agg(DISTINCT policyname), '[]') FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd IN ('INSERT','DELETE','UPDATE')
      AND coalesce(with_check, qual) ~ '^\(?bucket_id = ''[a-z-]+''::text\)?$'),

  'public_buckets_without_mime_limit', (
    SELECT coalesce(json_agg(id), '[]') FROM storage.buckets WHERE public AND allowed_mime_types IS NULL),

  'admins_without_mfa', (
    SELECT count(*) FROM public.users u
    WHERE u.role = 'admin'
      AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = u.id AND f.status = 'verified')),

  'update_policies_without_with_check', (
    SELECT coalesce(json_agg(tablename || ':' || policyname), '[]') FROM pg_policies
    WHERE schemaname = 'public' AND cmd IN ('UPDATE','ALL') AND with_check IS NULL
      AND qual !~* 'is_admin|is_staff|service_role'
      -- Accepted: sensitive columns on these tables are frozen by BEFORE UPDATE
      -- guard triggers (users: role/plan; businesses: verification + claimed
      -- edits; business_reviews: guard_review_update; media_services and
      -- advertisements: 20261207070000). A NEW table here needs the same review.
      AND tablename NOT IN ('users', 'businesses', 'business_reviews', 'media_services', 'advertisements')),

  -- Informational, not a failure.
  'info_admin_count', (SELECT count(*) FROM public.users WHERE role = 'admin')
) AS posture;
