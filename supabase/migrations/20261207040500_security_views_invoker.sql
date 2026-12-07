-- Security S-07 (SECURITY/RISK-REGISTER.md): three internal views ran as their
-- owner, so anyone with the anon key read past RLS: conflicting candidate
-- values for listings, discovery campaign internals, and AI spend by model.
--
-- security_invoker makes each view apply the caller's RLS on its base tables:
--   business_field_conflicts  -> business_evidence (public for listable
--                                businesses, staff for all) + businesses
--   discovery_campaign_status -> business_discovery_campaigns/runs (staff)
--   enrichment_token_usage    -> business_enrichment_jobs (admin)
-- Readers: ConflictsTab + DiscoveryPanel (staff, authenticated) and
-- enrich-business (service_role, bypasses RLS). All keep their access.
--
-- Rollback: ALTER VIEW public.<name> SET (security_invoker = off);

ALTER VIEW public.business_field_conflicts  SET (security_invoker = on);
ALTER VIEW public.discovery_campaign_status SET (security_invoker = on);
ALTER VIEW public.enrichment_token_usage    SET (security_invoker = on);
