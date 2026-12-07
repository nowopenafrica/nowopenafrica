-- Adverts go live only after NowOpen reviews them (founder decision 2026-12-07,
-- SECURITY/RISK-REGISTER.md S-12 follow-up).
--
-- Before: an owner picked pending / active / completed in AdvertForm, and
-- 'active' is what public placement surfaces show (src/lib/promote/mix.ts).
-- So an owner could publish an unreviewed advert, or swap the content of an
-- approved one.
--
-- Rules, for web callers (anon/authenticated) who are not admins:
--   1. INSERT with status 'active'      -> stored as 'pending'.
--   2. UPDATE into 'active' from any other status -> stays at the old status.
--   3. UPDATE of an advert that IS active, changing what the public sees
--      (title, copy, images, price, place, size, category, business)
--      -> back to 'pending' for re-review.
--   Owners can still move their own advert to 'pending' or 'completed'.
-- Admins (Admin -> Adverts, AdminAdvertEditor) approve by setting 'active'.
--
-- Not affected:
--   - partner-portal placements (owner_create_placement / owner_update_placement)
--     never set status (default 'open') and have their own lifecycle review;
--     calls carrying the trusted nowopen.owner_write flag are skipped anyway.
--   - service_role, cron, nested triggers (pg_trigger_depth() > 1).
--   - existing rows: all 97 are imported platform inventory (user_id NULL);
--     0 owner-created adverts on 2026-12-07.
--
-- Silent reset, not an error, like the other column guards: the form keeps
-- working and tells the owner it is awaiting review.
--
-- Rollback:
--   DROP TRIGGER guard_advert_status_review ON public.advertisements;
--   DROP FUNCTION public.guard_advert_status_review();

CREATE OR REPLACE FUNCTION public.guard_advert_status_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), '') NOT IN ('anon', 'authenticated')
     OR public.is_admin()
     OR coalesce(current_setting('nowopen.owner_write', true), '') = 'on'
     OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'active' THEN
      NEW.status := 'pending';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.status = 'active' AND OLD.status IS DISTINCT FROM 'active' THEN
    NEW.status := OLD.status;
  ELSIF OLD.status = 'active' AND NEW.status = 'active' AND (
        NEW.title           IS DISTINCT FROM OLD.title
     OR NEW.description     IS DISTINCT FROM OLD.description
     OR NEW.image_url       IS DISTINCT FROM OLD.image_url
     OR NEW.media_urls      IS DISTINCT FROM OLD.media_urls
     OR NEW.pricing         IS DISTINCT FROM OLD.pricing
     OR NEW.price_per_day   IS DISTINCT FROM OLD.price_per_day
     OR NEW.rate_amount     IS DISTINCT FROM OLD.rate_amount
     OR NEW.rate_period     IS DISTINCT FROM OLD.rate_period
     OR NEW.currency        IS DISTINCT FROM OLD.currency
     OR NEW.location        IS DISTINCT FROM OLD.location
     OR NEW.site_address    IS DISTINCT FROM OLD.site_address
     OR NEW.dimensions      IS DISTINCT FROM OLD.dimensions
     OR NEW.size_spec       IS DISTINCT FROM OLD.size_spec
     OR NEW.category        IS DISTINCT FROM OLD.category
     OR NEW.type            IS DISTINCT FROM OLD.type
     OR NEW.business_id     IS DISTINCT FROM OLD.business_id
  ) THEN
    NEW.status := 'pending';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guard_advert_status_review() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_advert_status_review ON public.advertisements;
CREATE TRIGGER guard_advert_status_review
  BEFORE INSERT OR UPDATE ON public.advertisements
  FOR EACH ROW EXECUTE FUNCTION public.guard_advert_status_review();
