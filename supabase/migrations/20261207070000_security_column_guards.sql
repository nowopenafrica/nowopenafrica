-- Security S-12 (SECURITY/RISK-REGISTER.md): UPDATE policies without WITH CHECK
-- let an owner rewrite every column on their own row. users.role/plan,
-- businesses verification and review text were already frozen by triggers.
-- This closes the remaining trust columns:
--
--   media_services: rating, review_count, is_sample
--     MediaForm only writes title/description/service_type/pricing/
--     image_url/portfolio_url. Ratings are recomputed by
--     refresh_media_service_rating (a trigger, so pg_trigger_depth() > 1),
--     which stays allowed.
--   advertisements: rights_verified_at, rights_verified_by, provenance
--     AdvertForm never writes them. Owner RPCs that set the trusted
--     nowopen.owner_write flag (placement_trust_guard's pattern) stay allowed.
--     NOTE: advertisements.status is NOT frozen; owners pick
--     pending/active/completed in AdvertForm today. Whether "active" needs
--     review is a product decision, left to the founder.
--
-- Silent reset (not an error), like guard_business_verified, so no client breaks.
-- Applies to web callers (anon/authenticated) who are not admins.
--
-- Also validates the users.role CHECK added NOT VALID on 2026-08-18
-- (0 rows outside the allowlist on 2026-12-07).
--
-- Rollback:
--   DROP TRIGGER guard_media_service_trust_columns ON public.media_services;
--   DROP TRIGGER guard_advert_rights_columns ON public.advertisements;
--   DROP FUNCTION public.guard_media_service_trust_columns();
--   DROP FUNCTION public.guard_advert_rights_columns();
--   (the validated CHECK can stay; it only asserts what is already true)

CREATE OR REPLACE FUNCTION public.guard_media_service_trust_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated')
     AND NOT public.is_admin()
     AND pg_trigger_depth() <= 1 THEN
    NEW.rating       := OLD.rating;
    NEW.review_count := OLD.review_count;
    NEW.is_sample    := OLD.is_sample;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_media_service_trust_columns ON public.media_services;
CREATE TRIGGER guard_media_service_trust_columns
  BEFORE UPDATE ON public.media_services
  FOR EACH ROW EXECUTE FUNCTION public.guard_media_service_trust_columns();

CREATE OR REPLACE FUNCTION public.guard_advert_rights_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated')
     AND NOT public.is_admin()
     AND coalesce(current_setting('nowopen.owner_write', true), '') <> 'on'
     AND pg_trigger_depth() <= 1 THEN
    NEW.rights_verified_at := OLD.rights_verified_at;
    NEW.rights_verified_by := OLD.rights_verified_by;
    NEW.provenance         := OLD.provenance;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_advert_rights_columns ON public.advertisements;
CREATE TRIGGER guard_advert_rights_columns
  BEFORE UPDATE ON public.advertisements
  FOR EACH ROW EXECUTE FUNCTION public.guard_advert_rights_columns();

-- Trigger functions are not callable over RPC, but keep the grant surface tidy.
REVOKE EXECUTE ON FUNCTION public.guard_media_service_trust_columns() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_advert_rights_columns()       FROM PUBLIC, anon, authenticated;

DO $$
DECLARE c text;
BEGIN
  SELECT conname INTO c FROM pg_constraint
   WHERE conrelid = 'public.users'::regclass AND contype = 'c' AND NOT convalidated
     AND pg_get_constraintdef(oid) ILIKE '%role%';
  IF c IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.users VALIDATE CONSTRAINT %I', c);
  END IF;
END $$;
