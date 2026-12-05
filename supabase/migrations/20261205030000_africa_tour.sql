-- NowOpen Africa: The Africa Tour, milestone 1 (5 Dec 2026).
--
-- The tour layer that sits on top of what already exists. Partners stay in os_partners, tasks in
-- os_work_items, public nominations in radar_candidates, ad inventory in advertisements, content in
-- brand_social_*. This migration adds only what nothing else holds:
--
--   tour_countries        the 54-country master checklist (static facts + tour status)
--   tour_country_checks   the ten clearance gates per country, each a dated, sourced record
--   tour_cities           cities inside a country (Lagos is the pilot)
--   tour_visits           business / landmark / institution visits, with consent on the row
--
-- Rules enforced in the database, not only in the UI:
--   * A country cannot be marked visa-cleared, security-cleared or production-approved unless the
--     matching gates are recorded as passed, with a check date inside the last 90 days. Entry and
--     safety conditions change; a clearance nobody re-checked is not a clearance.
--   * A passed gate needs a summary and a check date; the three gates that depend on official
--     advice (travel advisory, visa, health) also need a source URL.
--   * A visit cannot be published without recorded filming consent, and cannot be confirmed
--     without a date.
--   * Staff only (is_staff()). Nothing here is public.
--
-- Comments in this file use -- only: Postgres block comments nest.

-- 0 ── touch helper ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.tour_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

-- 1 ── countries ─────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tour_countries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  iso2        char(2) NOT NULL UNIQUE,
  iso3        char(3) NOT NULL UNIQUE,
  name        text NOT NULL UNIQUE,
  capital     text NOT NULL,
  au_region   text NOT NULL CHECK (au_region IN ('north', 'west', 'central', 'east', 'southern')),
  tour_phase  text NOT NULL CHECK (tour_phase IN ('west', 'central', 'east', 'southern', 'north', 'islands')),
  status      text NOT NULL DEFAULT 'planned' CHECK (status IN (
                'planned', 'researching', 'partner_identified', 'invitation_requested',
                'visa_cleared', 'security_cleared', 'production_approved',
                'visited', 'documentary_completed', 'network_activated', 'deferred')),
  priority    smallint CHECK (priority BETWEEN 1 AND 3),
  notes       text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- 2 ── clearance gates ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tour_country_checks (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_id   uuid NOT NULL REFERENCES public.tour_countries(id) ON DELETE CASCADE,
  gate         text NOT NULL CHECK (gate IN (
                 'travel_advisory', 'local_security', 'visa_immigration', 'health',
                 'local_transport', 'accommodation', 'production_permission',
                 'payment_readiness', 'local_partner', 'go_no_go')),
  result       text NOT NULL DEFAULT 'pending'
                 CHECK (result IN ('pending', 'passed', 'failed', 'not_applicable')),
  summary      text NOT NULL DEFAULT '',
  source_name  text NOT NULL DEFAULT '',
  source_url   text NOT NULL DEFAULT '',
  checked_at   timestamptz,
  checked_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (country_id, gate),
  -- A decided gate (anything but pending) says when it was decided and why.
  CONSTRAINT tour_check_decided_is_dated CHECK (
    result = 'pending' OR (checked_at IS NOT NULL AND length(btrim(summary)) > 0)),
  -- Official-advice gates cannot pass on say-so.
  CONSTRAINT tour_check_official_source CHECK (
    result <> 'passed'
    OR gate NOT IN ('travel_advisory', 'visa_immigration', 'health')
    OR source_url ~* '^https?://')
);

CREATE INDEX IF NOT EXISTS tour_country_checks_country_idx ON public.tour_country_checks (country_id);

-- 3 ── cities ────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tour_cities (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_id     uuid NOT NULL REFERENCES public.tour_countries(id) ON DELETE CASCADE,
  name           text NOT NULL CHECK (length(btrim(name)) > 0),
  is_pilot       boolean NOT NULL DEFAULT false,
  status         text NOT NULL DEFAULT 'researching' CHECK (status IN (
                   'researching', 'planned', 'scheduled', 'active', 'completed', 'deferred')),
  planned_start  date,
  planned_end    date,
  notes          text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (country_id, name),
  CONSTRAINT tour_city_dates CHECK (planned_end IS NULL OR planned_start IS NULL OR planned_end >= planned_start),
  CONSTRAINT tour_city_scheduled_has_dates CHECK (
    status NOT IN ('scheduled', 'active') OR planned_start IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS tour_cities_country_idx ON public.tour_cities (country_id);

-- 4 ── visits ────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tour_visits (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id              uuid NOT NULL REFERENCES public.tour_cities(id) ON DELETE CASCADE,
  title                text NOT NULL CHECK (length(btrim(title)) > 0),
  kind                 text NOT NULL DEFAULT 'business' CHECK (kind IN (
                         'business', 'landmark', 'institution', 'creative', 'advertising', 'community', 'event')),
  -- Link to the directory when the place already has a listing; never a copy of it.
  business_id          uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  area                 text NOT NULL DEFAULT '',
  status               text NOT NULL DEFAULT 'prospect' CHECK (status IN (
                         'prospect', 'researching', 'contacted', 'confirmed',
                         'visited', 'published', 'declined', 'cancelled')),
  scheduled_at         timestamptz,
  contact_name         text NOT NULL DEFAULT '',
  filming_consent      text NOT NULL DEFAULT 'unknown'
                         CHECK (filming_consent IN ('unknown', 'requested', 'granted', 'refused')),
  listing_consent      text NOT NULL DEFAULT 'unknown'
                         CHECK (listing_consent IN ('unknown', 'requested', 'granted', 'refused')),
  consent_recorded_at  timestamptz,
  source               text NOT NULL DEFAULT '',
  notes                text NOT NULL DEFAULT '',
  created_by           uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (city_id, title),
  CONSTRAINT tour_visit_confirmed_has_date CHECK (
    status NOT IN ('confirmed', 'visited', 'published') OR scheduled_at IS NOT NULL),
  CONSTRAINT tour_visit_consent_is_dated CHECK (
    (filming_consent <> 'granted' AND listing_consent <> 'granted') OR consent_recorded_at IS NOT NULL),
  CONSTRAINT tour_visit_publish_needs_consent CHECK (
    status <> 'published' OR filming_consent = 'granted')
);

CREATE INDEX IF NOT EXISTS tour_visits_city_idx ON public.tour_visits (city_id);
CREATE INDEX IF NOT EXISTS tour_visits_business_idx ON public.tour_visits (business_id) WHERE business_id IS NOT NULL;

-- 5 ── touch triggers ────────────────────────────────────────────────────────────────────────────
DROP TRIGGER IF EXISTS trg_tour_countries_touch ON public.tour_countries;
CREATE TRIGGER trg_tour_countries_touch BEFORE UPDATE ON public.tour_countries
  FOR EACH ROW EXECUTE FUNCTION public.tour_touch_updated_at();
DROP TRIGGER IF EXISTS trg_tour_country_checks_touch ON public.tour_country_checks;
CREATE TRIGGER trg_tour_country_checks_touch BEFORE UPDATE ON public.tour_country_checks
  FOR EACH ROW EXECUTE FUNCTION public.tour_touch_updated_at();
DROP TRIGGER IF EXISTS trg_tour_cities_touch ON public.tour_cities;
CREATE TRIGGER trg_tour_cities_touch BEFORE UPDATE ON public.tour_cities
  FOR EACH ROW EXECUTE FUNCTION public.tour_touch_updated_at();
DROP TRIGGER IF EXISTS trg_tour_visits_touch ON public.tour_visits;
CREATE TRIGGER trg_tour_visits_touch BEFORE UPDATE ON public.tour_visits
  FOR EACH ROW EXECUTE FUNCTION public.tour_touch_updated_at();

-- 6 ── clearance gate on country status ──────────────────────────────────────────────────────────
-- Rank of each status along the checklist; 'deferred' sits outside it.
CREATE OR REPLACE FUNCTION public.tour_status_rank(p_status text)
RETURNS int LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_status
    WHEN 'planned' THEN 1 WHEN 'researching' THEN 2 WHEN 'partner_identified' THEN 3
    WHEN 'invitation_requested' THEN 4 WHEN 'visa_cleared' THEN 5 WHEN 'security_cleared' THEN 6
    WHEN 'production_approved' THEN 7 WHEN 'visited' THEN 8 WHEN 'documentary_completed' THEN 9
    WHEN 'network_activated' THEN 10 ELSE 0 END;
$$;

-- True when every listed gate is passed (or not_applicable) with a check inside 90 days.
CREATE OR REPLACE FUNCTION public.tour_gates_clear(p_country uuid, p_gates text[])
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT count(*) = cardinality(p_gates)
  FROM public.tour_country_checks c
  WHERE c.country_id = p_country
    AND c.gate = ANY (p_gates)
    AND c.result IN ('passed', 'not_applicable')
    AND c.checked_at >= now() - interval '90 days';
$$;

CREATE OR REPLACE FUNCTION public.tour_country_status_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  r int := public.tour_status_rank(NEW.status);
BEGIN
  -- Moving backwards, deferring, or staying put needs no fresh evidence.
  IF TG_OP = 'UPDATE' AND (NEW.status = OLD.status OR r <= public.tour_status_rank(OLD.status)) THEN
    RETURN NEW;
  END IF;
  -- A country that has already been visited keeps its later statuses; the gates applied before travel.
  IF TG_OP = 'UPDATE' AND public.tour_status_rank(OLD.status) >= 8 THEN
    RETURN NEW;
  END IF;
  IF r >= 5 AND NOT public.tour_gates_clear(NEW.id, ARRAY['visa_immigration']) THEN
    RAISE EXCEPTION 'Visa clearance needs the visa_immigration gate passed (or not applicable) and checked in the last 90 days'
      USING ERRCODE = 'check_violation';
  END IF;
  IF r >= 6 AND NOT public.tour_gates_clear(NEW.id, ARRAY['travel_advisory', 'local_security']) THEN
    RAISE EXCEPTION 'Security clearance needs travel_advisory and local_security passed and checked in the last 90 days'
      USING ERRCODE = 'check_violation';
  END IF;
  IF r >= 7 AND NOT public.tour_gates_clear(NEW.id, ARRAY[
       'travel_advisory', 'local_security', 'visa_immigration', 'health', 'local_transport',
       'accommodation', 'production_permission', 'payment_readiness', 'local_partner', 'go_no_go']) THEN
    RAISE EXCEPTION 'Production approval needs all ten gates cleared in the last 90 days, including go/no-go'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tour_country_status_guard ON public.tour_countries;
CREATE TRIGGER trg_tour_country_status_guard BEFORE INSERT OR UPDATE OF status ON public.tour_countries
  FOR EACH ROW EXECUTE FUNCTION public.tour_country_status_guard();

-- 7 ── RLS: staff only ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.tour_countries      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tour_country_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tour_cities         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tour_visits         ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tour_countries_staff ON public.tour_countries;
CREATE POLICY tour_countries_staff ON public.tour_countries
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS tour_country_checks_staff ON public.tour_country_checks;
CREATE POLICY tour_country_checks_staff ON public.tour_country_checks
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS tour_cities_staff ON public.tour_cities;
CREATE POLICY tour_cities_staff ON public.tour_cities
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
DROP POLICY IF EXISTS tour_visits_staff ON public.tour_visits;
CREATE POLICY tour_visits_staff ON public.tour_visits
  FOR ALL TO authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());

REVOKE ALL ON public.tour_countries, public.tour_country_checks, public.tour_cities, public.tour_visits FROM anon;

-- 8 ── seed: the 54 countries ────────────────────────────────────────────────────────────────────
-- Static facts only (names, ISO codes, official capital, African Union region). No entry rules,
-- safety ratings or currencies: those go in dated checks. Tour phase follows the brief: six island
-- states form their own phase; the rest follow their AU region.
INSERT INTO public.tour_countries (iso2, iso3, name, capital, au_region, tour_phase) VALUES
  ('DZ','DZA','Algeria','Algiers','north','north'),
  ('EG','EGY','Egypt','Cairo','north','north'),
  ('LY','LBY','Libya','Tripoli','north','north'),
  ('MR','MRT','Mauritania','Nouakchott','north','north'),
  ('MA','MAR','Morocco','Rabat','north','north'),
  ('TN','TUN','Tunisia','Tunis','north','north'),
  ('BJ','BEN','Benin','Porto-Novo','west','west'),
  ('BF','BFA','Burkina Faso','Ouagadougou','west','west'),
  ('CV','CPV','Cabo Verde','Praia','west','islands'),
  ('CI','CIV','Côte d''Ivoire','Yamoussoukro','west','west'),
  ('GM','GMB','The Gambia','Banjul','west','west'),
  ('GH','GHA','Ghana','Accra','west','west'),
  ('GN','GIN','Guinea','Conakry','west','west'),
  ('GW','GNB','Guinea-Bissau','Bissau','west','west'),
  ('LR','LBR','Liberia','Monrovia','west','west'),
  ('ML','MLI','Mali','Bamako','west','west'),
  ('NE','NER','Niger','Niamey','west','west'),
  ('NG','NGA','Nigeria','Abuja','west','west'),
  ('SN','SEN','Senegal','Dakar','west','west'),
  ('SL','SLE','Sierra Leone','Freetown','west','west'),
  ('TG','TGO','Togo','Lomé','west','west'),
  ('BI','BDI','Burundi','Gitega','central','central'),
  ('CM','CMR','Cameroon','Yaoundé','central','central'),
  ('CF','CAF','Central African Republic','Bangui','central','central'),
  ('TD','TCD','Chad','N''Djamena','central','central'),
  ('CG','COG','Republic of the Congo','Brazzaville','central','central'),
  ('CD','COD','Democratic Republic of the Congo','Kinshasa','central','central'),
  ('GQ','GNQ','Equatorial Guinea','Malabo','central','central'),
  ('GA','GAB','Gabon','Libreville','central','central'),
  ('ST','STP','São Tomé and Príncipe','São Tomé','central','islands'),
  ('KM','COM','Comoros','Moroni','east','islands'),
  ('DJ','DJI','Djibouti','Djibouti','east','east'),
  ('ER','ERI','Eritrea','Asmara','east','east'),
  ('ET','ETH','Ethiopia','Addis Ababa','east','east'),
  ('KE','KEN','Kenya','Nairobi','east','east'),
  ('MG','MDG','Madagascar','Antananarivo','east','islands'),
  ('MU','MUS','Mauritius','Port Louis','east','islands'),
  ('RW','RWA','Rwanda','Kigali','east','east'),
  ('SC','SYC','Seychelles','Victoria','east','islands'),
  ('SO','SOM','Somalia','Mogadishu','east','east'),
  ('SS','SSD','South Sudan','Juba','east','east'),
  ('SD','SDN','Sudan','Khartoum','east','east'),
  ('TZ','TZA','Tanzania','Dodoma','east','east'),
  ('UG','UGA','Uganda','Kampala','east','east'),
  ('AO','AGO','Angola','Luanda','southern','southern'),
  ('BW','BWA','Botswana','Gaborone','southern','southern'),
  ('SZ','SWZ','Eswatini','Mbabane','southern','southern'),
  ('LS','LSO','Lesotho','Maseru','southern','southern'),
  ('MW','MWI','Malawi','Lilongwe','southern','southern'),
  ('MZ','MOZ','Mozambique','Maputo','southern','southern'),
  ('NA','NAM','Namibia','Windhoek','southern','southern'),
  ('ZA','ZAF','South Africa','Pretoria','southern','southern'),
  ('ZM','ZMB','Zambia','Lusaka','southern','southern'),
  ('ZW','ZWE','Zimbabwe','Harare','southern','southern')
ON CONFLICT (iso2) DO NOTHING;

-- 9 ── seed: the Lagos pilot and the brief's leads ───────────────────────────────────────────────
-- Leads only. None has been contacted; published hours are not permission to film.
INSERT INTO public.tour_cities (country_id, name, is_pilot, status, notes)
SELECT id, 'Lagos', true, 'researching', 'Operational pilot: tests visits, interviews, onboarding, livestream and daily publishing before any international corridor.'
FROM public.tour_countries WHERE iso2 = 'NG'
ON CONFLICT (country_id, name) DO NOTHING;

INSERT INTO public.tour_visits (city_id, title, kind, area, source, notes, created_by)
SELECT c.id, v.title, v.kind, v.area, 'Tour brief, 5 Dec 2026',
       'Lead from the brief. Not contacted; hours, group admission and filming permission unconfirmed. ' || v.why,
       NULL
FROM public.tour_cities c
JOIN public.tour_countries k ON k.id = c.country_id AND k.iso2 = 'NG'
CROSS JOIN (VALUES
  ('AfricaWorks Lagos', 'business', 'Victoria Island', 'Workspace partnership, founder interviews.'),
  ('Impact Hub Lagos', 'business', 'Ikoyi', 'Entrepreneurship and startup community.'),
  ('National Museum Lagos', 'landmark', 'Onikan', 'Heritage and documentary storytelling.'),
  ('Freedom Park Lagos', 'landmark', 'Lagos Island', 'Culture, performances, community activation.'),
  ('Idumota Market', 'business', 'Lagos Island', 'Traders, distribution networks, informal commerce.'),
  ('MADHouse by Tikera Africa', 'creative', '','Creative entrepreneurship and youth development.'),
  ('Nike Art Gallery', 'creative', 'Lekki', 'African art and creative business.'),
  ('Lekki Conservation Centre', 'landmark', 'Lekki', 'Nature, ecotourism, conservation.')
) AS v(title, kind, area, why)
WHERE c.name = 'Lagos'
ON CONFLICT (city_id, title) DO NOTHING;
