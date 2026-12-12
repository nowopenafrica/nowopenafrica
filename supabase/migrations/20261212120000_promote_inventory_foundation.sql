-- Promote 2.0, Phase 2: inventory foundation.
-- Spec: docs/promote-2.0/PHASE1_ASSESSMENT.md (founder decisions 12-12:
-- quote first; 7.5% default commission, reseller or referral per agreement;
-- provider rate disclosed per agreement; Lagos and Abuja first).
--
-- ADDITIVE ONLY. No existing column is dropped, renamed or rewritten, and no
-- row of advertisements is changed. New tables start empty except reference
-- data (taxonomy families and subcategories, currencies, one default
-- commission rule, and source records for the providers named in the brief,
-- every one of them 'awaiting_access' or 'directory_reference').
--
--   promote_media_families / promote_media_subcategories / promote_media_formats
--                              taxonomy; formats start EMPTY (no invented specs)
--   advertisements           + subcategory_code, format_id, latitude, longitude,
--                              geo_precision, region, city, district, landmark,
--                              production_cost_amount, installation_cost_amount;
--                              rate_period also allows spot/insertion/campaign
--   promote_currencies         the 12 currencies of the brief
--   promote_fx_snapshots       exchange rates as fetched, never edited
--   promote_price_history      append-only, written by trigger on every rate change
--   promote_provider_agreements  commission terms per media owner (reseller|referral)
--   promote_commission_rules   default / category / placement / promotion overrides
--   promote_price()            THE pricing function: provider rate, commission
--                              (once), customer subtotal. Nothing else prices.
--   promote_sources / promote_sync_runs / promote_sync_events / promote_source_records
--                              connector registry and sync ledger; UNIQUE
--                              (source_id, external_id) makes re-imports update
--   promote_duplicate_candidates  view: same subcategory within 30 m, or same
--                              normalised title in the same city
--
-- Commission rule (decision 3): a placement is priced for a customer only
-- when its media owner has an agreement in force. Without one,
-- promote_price returns priced=false, reason='no_agreement', and no fee.
-- Referral: the customer pays the provider subtotal; the commission is owed
-- by the provider and shown as such. Reseller: customer subtotal = provider
-- subtotal + commission. Commission is on the media rate only, never on
-- production or installation, and is never written back into rate_amount.
-- Taxes are not computed here: they are stated on the quote (Phase 4).

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Taxonomy
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_media_families (
  code         text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]*$'),
  name         text NOT NULL,
  medium_group text NOT NULL CHECK (medium_group IN ('outdoor', 'transit', 'digital', 'broadcast', 'print', 'online')),
  physical     boolean NOT NULL,
  sort         int NOT NULL DEFAULT 0
);
COMMENT ON TABLE public.promote_media_families IS
  'Promote taxonomy level 1. medium_group joins placement_freshness, so the family decides how long an availability confirmation stays in date.';

CREATE TABLE IF NOT EXISTS public.promote_media_subcategories (
  code        text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]*$'),
  family_code text NOT NULL REFERENCES public.promote_media_families(code) ON UPDATE CASCADE,
  name        text NOT NULL,
  sort        int NOT NULL DEFAULT 0,
  active      boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS promote_media_subcategories_family_idx ON public.promote_media_subcategories (family_code, sort);

CREATE TABLE IF NOT EXISTS public.promote_media_formats (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subcategory_code text NOT NULL REFERENCES public.promote_media_subcategories(code) ON UPDATE CASCADE,
  name             text NOT NULL,
  -- What a spec looks like for this format: width/height/unit, resolution,
  -- duration, file types. Filled by an admin or a provider, never invented.
  spec             jsonb NOT NULL DEFAULT '{}'::jsonb,
  pricing_models   text[] NOT NULL DEFAULT '{}',
  spec_status      text NOT NULL DEFAULT 'confirm_with_supplier'
                   CHECK (spec_status IN ('confirm_with_supplier', 'provider_supplied', 'verified')),
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subcategory_code, name)
);

INSERT INTO public.promote_media_families (code, name, medium_group, physical, sort) VALUES
  ('outdoor',   'Outdoor (OOH)',               'outdoor',   true,  10),
  ('transport', 'Transport',                   'transit',   true,  20),
  ('television','Television',                  'broadcast', false, 30),
  ('radio',     'Radio',                       'broadcast', false, 40),
  ('print',     'Print',                       'print',     false, 50),
  ('digital',   'Digital and online',          'online',    false, 60),
  ('event',     'Events and venues',           'outdoor',   true,  70)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.promote_media_subcategories (code, family_code, name, sort) VALUES
  -- A. Outdoor
  ('static_billboard','outdoor','Static billboard',1),
  ('digital_led_billboard','outdoor','Digital LED billboard',2),
  ('unipole_billboard','outdoor','Unipole billboard',3),
  ('gantry_billboard','outdoor','Gantry billboard',4),
  ('mega_billboard','outdoor','Mega billboard',5),
  ('portrait_billboard','outdoor','Portrait billboard',6),
  ('wall_mounted_billboard','outdoor','Wall-mounted billboard',7),
  ('rooftop_billboard','outdoor','Rooftop billboard',8),
  ('bridge_panel','outdoor','Bridge panel',9),
  ('roadside_panel','outdoor','Roadside panel',10),
  ('lamppost','outdoor','Lamppost advertising',11),
  ('street_furniture','outdoor','Street furniture',12),
  ('bus_shelter','outdoor','Bus shelter',13),
  ('pedestrian_bridge','outdoor','Pedestrian bridge',14),
  ('mural','outdoor','Mural',15),
  ('building_wrap','outdoor','Building wrap',16),
  ('building_facade','outdoor','Building facade',17),
  ('mall_advertising','outdoor','Mall advertising',18),
  ('airport_advertising','outdoor','Airport advertising',19),
  ('petrol_station','outdoor','Petrol station advertising',20),
  ('indoor_digital_screen','outdoor','Indoor digital screen',21),
  ('shopping_centre_screen','outdoor','Shopping centre screen',22),
  ('elevator_advertising','outdoor','Elevator advertising',23),
  ('transit_terminal','outdoor','Transit terminal advertising',24),
  -- B. Transport
  ('brt_bus','transport','BRT bus',1),
  ('public_bus','transport','Public bus',2),
  ('commercial_bus','transport','Commercial bus',3),
  ('taxi_branding','transport','Taxi branding',4),
  ('ride_hailing_vehicle','transport','Ride-hailing vehicle',5),
  ('delivery_vehicle','transport','Delivery vehicle',6),
  ('truck','transport','Truck',7),
  ('trailer','transport','Trailer',8),
  ('motorcycle','transport','Motorcycle',9),
  ('train','transport','Train',10),
  ('railway_station','transport','Railway station',11),
  ('metro','transport','Metro',12),
  ('ferry','transport','Ferry',13),
  ('airport_shuttle','transport','Airport shuttle',14),
  ('vehicle_interior','transport','Vehicle interior',15),
  ('vehicle_exterior_wrap','transport','Vehicle exterior wrap',16),
  -- C. Television
  ('tv_national','television','National TV station',1),
  ('tv_regional','television','Regional TV station',2),
  ('tv_local','television','Local TV station',3),
  ('tv_satellite','television','Satellite TV',4),
  ('tv_cable','television','Cable television',5),
  ('tv_international','television','International TV network',6),
  ('tv_programme_sponsorship','television','Programme sponsorship',7),
  ('tv_commercial_spot','television','Television commercial spot',8),
  ('tv_news_sponsorship','television','News sponsorship',9),
  ('tv_sports_sponsorship','television','Sports sponsorship',10),
  ('tv_product_placement','television','Product placement',11),
  ('tv_branded_programming','television','Branded programming',12),
  -- D. Radio
  ('radio_national','radio','National radio',1),
  ('radio_regional','radio','Regional radio',2),
  ('radio_community','radio','Community radio',3),
  ('radio_commercial','radio','Commercial radio',4),
  ('radio_jingle','radio','Radio jingle',5),
  ('radio_presenter_mention','radio','Live presenter mention',6),
  ('radio_programme_sponsorship','radio','Programme sponsorship',7),
  ('radio_interview','radio','Radio interview',8),
  ('radio_sponsored_segment','radio','Sponsored segment',9),
  -- E. Print
  ('newspaper_national','print','National newspaper',1),
  ('newspaper_regional','print','Regional newspaper',2),
  ('newspaper_local','print','Local newspaper',3),
  ('magazine','print','Magazine advertisement',4),
  ('print_full_page','print','Full-page advertisement',5),
  ('print_half_page','print','Half-page advertisement',6),
  ('print_quarter_page','print','Quarter-page advertisement',7),
  ('print_classified','print','Classified advertisement',8),
  ('print_insert','print','Newspaper insert',9),
  ('print_editorial_sponsorship','print','Editorial sponsorship',10),
  ('print_special_feature','print','Special publication feature',11),
  -- F. Digital and online
  ('website_banner','digital','Website banner',1),
  ('homepage_takeover','digital','Homepage takeover',2),
  ('display_advertising','digital','Display advertising',3),
  ('native_advertising','digital','Native advertising',4),
  ('programmatic','digital','Programmatic advertising',5),
  ('newsletter','digital','Newsletter advertising',6),
  ('email_sponsorship','digital','Email sponsorship',7),
  ('online_publication','digital','Online publication',8),
  ('sponsored_article','digital','Sponsored article',9),
  ('search_advertising','digital','Search advertising',10),
  ('social_media_advertising','digital','Social media advertising',11),
  ('influencer_placement','digital','Influencer placement',12),
  ('video_advertising','digital','Video advertising',13),
  ('youtube_inventory','digital','YouTube advertising inventory',14),
  ('podcast_sponsorship','digital','Podcast sponsorship',15),
  ('streaming_advertising','digital','Streaming advertising',16),
  ('mobile_app_advertising','digital','Mobile application advertising',17),
  ('in_app_advertising','digital','In-app advertising',18),
  -- G. Events and venues
  ('concert','event','Concert',1),
  ('conference','event','Conference',2),
  ('exhibition','event','Exhibition',3),
  ('trade_fair','event','Trade fair',4),
  ('sports_venue','event','Sports venue',5),
  ('stadium','event','Stadium advertising',6),
  ('event_backdrop','event','Event backdrop',7),
  ('entrance_branding','event','Entrance branding',8),
  ('stage_branding','event','Stage branding',9),
  ('exhibition_booth','event','Exhibition booth',10),
  ('venue_screen','event','Venue screen',11),
  ('event_sponsorship','event','Event sponsorship',12)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Placement columns: taxonomy, real location, extra costs
-- ---------------------------------------------------------------------------

ALTER TABLE public.advertisements
  ADD COLUMN IF NOT EXISTS subcategory_code text REFERENCES public.promote_media_subcategories(code) ON UPDATE CASCADE,
  ADD COLUMN IF NOT EXISTS format_id uuid REFERENCES public.promote_media_formats(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS latitude numeric(9,6),
  ADD COLUMN IF NOT EXISTS longitude numeric(9,6),
  ADD COLUMN IF NOT EXISTS geo_precision text,
  ADD COLUMN IF NOT EXISTS region text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS district text,
  ADD COLUMN IF NOT EXISTS landmark text,
  ADD COLUMN IF NOT EXISTS production_cost_amount numeric,
  ADD COLUMN IF NOT EXISTS installation_cost_amount numeric;

ALTER TABLE public.advertisements DROP CONSTRAINT IF EXISTS advertisements_geo_check;
ALTER TABLE public.advertisements ADD CONSTRAINT advertisements_geo_check CHECK (
  (latitude IS NULL) = (longitude IS NULL)
  AND (latitude IS NULL OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
  AND (geo_precision IS NULL OR geo_precision IN ('exact', 'street', 'district', 'city'))
  -- A map pin is a claim: 'exact' needs coordinates, and coordinates need a precision.
  AND (geo_precision IS DISTINCT FROM 'exact' OR latitude IS NOT NULL)
  AND (latitude IS NULL OR geo_precision IS NOT NULL)
);

ALTER TABLE public.advertisements DROP CONSTRAINT IF EXISTS advertisements_extra_costs_nonnegative;
ALTER TABLE public.advertisements ADD CONSTRAINT advertisements_extra_costs_nonnegative CHECK (
  (production_cost_amount IS NULL OR production_cost_amount >= 0)
  AND (installation_cost_amount IS NULL OR installation_cost_amount >= 0)
);

-- Broadcast and print are not sold by the day.
ALTER TABLE public.advertisements DROP CONSTRAINT IF EXISTS advertisements_rate_period_check;
ALTER TABLE public.advertisements ADD CONSTRAINT advertisements_rate_period_check
  CHECK (rate_period IS NULL OR rate_period IN ('day', 'week', 'month', 'spot', 'insertion', 'campaign'));

CREATE INDEX IF NOT EXISTS advertisements_subcategory_idx ON public.advertisements (subcategory_code);
CREATE INDEX IF NOT EXISTS advertisements_geo_idx ON public.advertisements (latitude, longitude) WHERE latitude IS NOT NULL;
CREATE INDEX IF NOT EXISTS advertisements_country_city_idx ON public.advertisements (country_code, lower(city));

COMMENT ON COLUMN public.advertisements.geo_precision IS
  'exact = surveyed site coordinates (map pin allowed); street/district/city = approximate (no pin). Never generated.';
COMMENT ON COLUMN public.advertisements.rate_amount IS
  'The provider''s official rate in advertisements.currency per rate_period. Never includes NowOpen commission: promote_price() adds that at read time.';

-- ---------------------------------------------------------------------------
-- 3. Currencies and exchange-rate snapshots
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_currencies (
  code        text PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$'),
  name        text NOT NULL,
  minor_units int NOT NULL CHECK (minor_units BETWEEN 0 AND 3)
);
INSERT INTO public.promote_currencies (code, name, minor_units) VALUES
  ('NGN','Nigerian naira',2), ('GHS','Ghanaian cedi',2), ('KES','Kenyan shilling',2),
  ('ZAR','South African rand',2), ('UGX','Ugandan shilling',0), ('TZS','Tanzanian shilling',2),
  ('RWF','Rwandan franc',0), ('EGP','Egyptian pound',2), ('XOF','West African CFA franc',0),
  ('XAF','Central African CFA franc',0), ('USD','US dollar',2), ('EUR','Euro',2)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.promote_fx_snapshots (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  base       text NOT NULL REFERENCES public.promote_currencies(code),
  quote      text NOT NULL REFERENCES public.promote_currencies(code),
  rate       numeric NOT NULL CHECK (rate > 0),
  source     text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  CHECK (base <> quote)
);
CREATE INDEX IF NOT EXISTS promote_fx_snapshots_pair_idx ON public.promote_fx_snapshots (base, quote, fetched_at DESC);

-- ---------------------------------------------------------------------------
-- 4. Price history (append-only)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_price_history (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advert_id                uuid NOT NULL REFERENCES public.advertisements(id) ON DELETE CASCADE,
  rate_amount              numeric,
  currency                 text NOT NULL,
  rate_period              text,
  production_cost_amount   numeric,
  installation_cost_amount numeric,
  -- Who changed it: the sync engine sets nowopen.price_source / nowopen.sync_run.
  source                   text NOT NULL DEFAULT 'manual'
                           CHECK (source IN ('manual', 'owner', 'admin', 'sync', 'import')),
  sync_run_id              uuid,
  recorded_by              uuid,
  recorded_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS promote_price_history_advert_idx ON public.promote_price_history (advert_id, recorded_at DESC);

CREATE OR REPLACE FUNCTION public.promote_record_price()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_source text := nullif(current_setting('nowopen.price_source', true), '');
  v_run    text := nullif(current_setting('nowopen.sync_run', true), '');
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.rate_amount IS NOT DISTINCT FROM OLD.rate_amount
     AND NEW.currency IS NOT DISTINCT FROM OLD.currency
     AND NEW.rate_period IS NOT DISTINCT FROM OLD.rate_period
     AND NEW.production_cost_amount IS NOT DISTINCT FROM OLD.production_cost_amount
     AND NEW.installation_cost_amount IS NOT DISTINCT FROM OLD.installation_cost_amount THEN
    RETURN NULL;
  END IF;
  -- A row with no structured rate at all has no price to remember.
  IF TG_OP = 'INSERT' AND NEW.rate_amount IS NULL
     AND NEW.production_cost_amount IS NULL AND NEW.installation_cost_amount IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.promote_price_history
    (advert_id, rate_amount, currency, rate_period, production_cost_amount, installation_cost_amount,
     source, sync_run_id, recorded_by)
  VALUES
    (NEW.id, NEW.rate_amount, NEW.currency, NEW.rate_period, NEW.production_cost_amount, NEW.installation_cost_amount,
     CASE WHEN v_source IN ('manual', 'owner', 'admin', 'sync', 'import') THEN v_source
          WHEN public.is_admin() THEN 'admin'
          WHEN auth.uid() IS NOT NULL THEN 'owner'
          ELSE 'manual' END,
     CASE WHEN v_run ~ '^[0-9a-f-]{36}$' THEN v_run::uuid END,
     auth.uid());
  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS promote_record_price ON public.advertisements;
CREATE TRIGGER promote_record_price
  AFTER INSERT OR UPDATE ON public.advertisements
  FOR EACH ROW EXECUTE FUNCTION public.promote_record_price();

-- History is never edited: not even by an admin from the web.
CREATE OR REPLACE FUNCTION public.promote_freeze_row()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF coalesce(auth.role(), '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING errcode = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$fn$;

DROP TRIGGER IF EXISTS promote_price_history_freeze ON public.promote_price_history;
CREATE TRIGGER promote_price_history_freeze
  BEFORE UPDATE OR DELETE ON public.promote_price_history
  FOR EACH ROW EXECUTE FUNCTION public.promote_freeze_row();

-- ---------------------------------------------------------------------------
-- 5. Agreements and commission
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_provider_agreements (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id               uuid NOT NULL REFERENCES public.media_owners(id) ON DELETE CASCADE,
  model                  text NOT NULL CHECK (model IN ('reseller', 'referral')),
  commission_pct         numeric(5,2) NOT NULL CHECK (commission_pct >= 0 AND commission_pct <= 30),
  -- Decision 4: whether the provider's own rate may be shown to customers.
  disclose_provider_rate boolean NOT NULL DEFAULT false,
  effective_from         date NOT NULL DEFAULT CURRENT_DATE,
  effective_to           date,
  signed_document_path   text,
  note                   text,
  created_by             uuid DEFAULT auth.uid(),
  created_at             timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX IF NOT EXISTS promote_provider_agreements_owner_idx
  ON public.promote_provider_agreements (owner_id, effective_from DESC);

CREATE TABLE IF NOT EXISTS public.promote_commission_rules (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope            text NOT NULL CHECK (scope IN ('default', 'family', 'subcategory', 'placement', 'promotion')),
  family_code      text REFERENCES public.promote_media_families(code),
  subcategory_code text REFERENCES public.promote_media_subcategories(code),
  advert_id        uuid REFERENCES public.advertisements(id) ON DELETE CASCADE,
  commission_pct   numeric(5,2) NOT NULL CHECK (commission_pct >= 0 AND commission_pct <= 30),
  effective_from   date NOT NULL DEFAULT CURRENT_DATE,
  effective_to     date,
  note             text,
  created_by       uuid DEFAULT auth.uid(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CHECK (
    (scope = 'default'     AND family_code IS NULL AND subcategory_code IS NULL AND advert_id IS NULL) OR
    (scope = 'family'      AND family_code IS NOT NULL AND subcategory_code IS NULL AND advert_id IS NULL) OR
    (scope = 'subcategory' AND subcategory_code IS NOT NULL AND family_code IS NULL AND advert_id IS NULL) OR
    (scope IN ('placement', 'promotion') AND advert_id IS NOT NULL AND family_code IS NULL AND subcategory_code IS NULL)
  )
);

INSERT INTO public.promote_commission_rules (scope, commission_pct, effective_from, note)
SELECT 'default', 7.5, DATE '2026-12-12', 'Founder decision 2026-12-12: default platform commission 7.5%.'
WHERE NOT EXISTS (SELECT 1 FROM public.promote_commission_rules WHERE scope = 'default');

-- Changes to money terms are audited.
CREATE OR REPLACE FUNCTION public.promote_audit_terms()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), lower(TG_OP), TG_TABLE_NAME,
          coalesce(NEW.id, OLD.id)::text,
          jsonb_build_object('old', CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
                             'new', CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END));
  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS promote_provider_agreements_audit ON public.promote_provider_agreements;
CREATE TRIGGER promote_provider_agreements_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.promote_provider_agreements
  FOR EACH ROW EXECUTE FUNCTION public.promote_audit_terms();
DROP TRIGGER IF EXISTS promote_commission_rules_audit ON public.promote_commission_rules;
CREATE TRIGGER promote_commission_rules_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.promote_commission_rules
  FOR EACH ROW EXECUTE FUNCTION public.promote_audit_terms();

-- THE pricing function. p_units = how many rate_periods (days, weeks,
-- months, spots, insertions, or 1 campaign). Every surface prices here.
CREATE OR REPLACE FUNCTION public.promote_price(p_advert_id uuid, p_units numeric DEFAULT 1, p_on date DEFAULT CURRENT_DATE)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  a            public.advertisements%ROWTYPE;
  ag           public.promote_provider_agreements%ROWTYPE;
  v_pct        numeric;
  v_pct_source text;
  v_minor      int;
  v_provider   numeric;
  v_extras     numeric;
  v_fee        numeric;
  v_customer   numeric;
  v_insider    boolean;
  v_disclose   boolean;
BEGIN
  SELECT * INTO a FROM public.advertisements WHERE id = p_advert_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'not_found');
  END IF;

  v_insider := public.is_admin() OR (a.owner_id IS NOT NULL AND public.is_media_owner_member(a.owner_id));

  -- Unlisted placements are not priced for the public.
  IF a.lifecycle IN ('rejected', 'archived', 'pending_review') AND NOT v_insider THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'not_listed');
  END IF;
  IF p_units IS NULL OR p_units <= 0 THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'bad_units');
  END IF;
  IF a.rate_amount IS NULL OR a.rate_period IS NULL THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'no_rate');
  END IF;

  SELECT minor_units INTO v_minor FROM public.promote_currencies WHERE code = a.currency;
  IF v_minor IS NULL THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'unknown_currency', 'currency', a.currency);
  END IF;

  v_provider := round(a.rate_amount * p_units, v_minor);
  v_extras   := round(coalesce(a.production_cost_amount, 0) + coalesce(a.installation_cost_amount, 0), v_minor);

  IF a.owner_id IS NOT NULL THEN
    SELECT * INTO ag FROM public.promote_provider_agreements
     WHERE owner_id = a.owner_id
       AND effective_from <= p_on AND (effective_to IS NULL OR effective_to >= p_on)
     ORDER BY effective_from DESC, created_at DESC
     LIMIT 1;
  END IF;

  IF ag.id IS NULL THEN
    -- Decision 3: no agreement in force, no fee and no customer price.
    RETURN jsonb_build_object(
      'priced', false, 'reason', 'no_agreement',
      'currency', a.currency, 'rate_period', a.rate_period, 'units', p_units,
      'provider_subtotal', CASE WHEN v_insider THEN v_provider END);
  END IF;

  -- Most specific first: placement > promotion > provider agreement > subcategory > family > default.
  SELECT r.commission_pct, r.scope INTO v_pct, v_pct_source
    FROM public.promote_commission_rules r
   WHERE r.effective_from <= p_on AND (r.effective_to IS NULL OR r.effective_to >= p_on)
     AND r.advert_id = a.id AND r.scope IN ('placement', 'promotion')
   ORDER BY CASE r.scope WHEN 'placement' THEN 0 ELSE 1 END, r.effective_from DESC, r.created_at DESC
   LIMIT 1;
  IF v_pct IS NULL THEN
    v_pct := ag.commission_pct; v_pct_source := 'agreement';
  END IF;

  v_fee := round(v_provider * v_pct / 100, v_minor);
  v_customer := CASE ag.model WHEN 'reseller' THEN v_provider + v_fee ELSE v_provider END;
  v_disclose := ag.disclose_provider_rate OR v_insider;

  RETURN jsonb_build_object(
    'priced', true,
    'currency', a.currency,
    'rate_period', a.rate_period,
    'units', p_units,
    'model', ag.model,
    'provider_rate', CASE WHEN v_disclose THEN a.rate_amount END,
    'provider_subtotal', CASE WHEN v_disclose THEN v_provider END,
    'commission_pct', v_pct,
    'commission_source', v_pct_source,
    'commission_amount', v_fee,
    -- Referral: the provider owes the fee; the customer does not pay it.
    'commission_paid_by', CASE ag.model WHEN 'reseller' THEN 'customer' ELSE 'provider' END,
    'media_subtotal', v_customer,
    'production_cost', a.production_cost_amount,
    'installation_cost', a.installation_cost_amount,
    'customer_subtotal', v_customer + v_extras,
    'taxes', NULL,
    'taxes_note', 'Applicable taxes are stated on the quote.',
    'agreement_id', CASE WHEN v_insider THEN ag.id END
  );
END;
$fn$;

COMMENT ON FUNCTION public.promote_price(uuid, numeric, date) IS
  'The one Promote pricing function. Commission is computed here, once, at read time, and never stored into the provider rate.';

-- The default/family/subcategory rules apply when a provider agreement says
-- "use the platform rate": an agreement row created through this helper
-- copies the rate in force so the terms are fixed at signing.
CREATE OR REPLACE FUNCTION public.promote_platform_rate(p_subcategory text DEFAULT NULL, p_on date DEFAULT CURRENT_DATE)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT r.commission_pct
    FROM public.promote_commission_rules r
    LEFT JOIN public.promote_media_subcategories s ON s.code = p_subcategory
   WHERE r.effective_from <= p_on AND (r.effective_to IS NULL OR r.effective_to >= p_on)
     AND (   (r.scope = 'subcategory' AND r.subcategory_code = p_subcategory)
          OR (r.scope = 'family' AND r.family_code = s.family_code)
          OR  r.scope = 'default')
   ORDER BY CASE r.scope WHEN 'subcategory' THEN 0 WHEN 'family' THEN 1 ELSE 2 END,
            r.effective_from DESC, r.created_at DESC
   LIMIT 1;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. Sources, sync runs, sync events, source records
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.promote_sources (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 text NOT NULL UNIQUE,
  owner_id             uuid REFERENCES public.media_owners(id) ON DELETE SET NULL,
  kind                 text NOT NULL CHECK (kind IN
                         ('unknown', 'partner_upload', 'json_feed', 'xml_feed', 'partner_api', 'manual', 'directory_reference')),
  status               text NOT NULL DEFAULT 'awaiting_access' CHECK (status IN
                         ('awaiting_access', 'directory_reference', 'active', 'paused', 'failing', 'retired')),
  -- What NowOpen still needs from this provider, in words.
  access_requirements  text,
  website              text,
  country_codes        text[] NOT NULL DEFAULT '{}',
  schedule_minutes     int CHECK (schedule_minutes IS NULL OR schedule_minutes >= 15),
  freshness_days       int CHECK (freshness_days IS NULL OR freshness_days > 0),
  rate_limit_per_min   int CHECK (rate_limit_per_min IS NULL OR rate_limit_per_min > 0),
  -- Non-secret settings only (feed URL path, field map). Credentials live in
  -- Supabase Vault; secret_name is the vault key, never the secret.
  config               jsonb NOT NULL DEFAULT '{}'::jsonb,
  secret_name          text,
  last_success_at      timestamptz,
  last_error           text,
  consecutive_failures int NOT NULL DEFAULT 0,
  next_run_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  -- Only a connector that can actually be called may be active.
  CHECK (status <> 'active' OR kind IN ('partner_upload', 'json_feed', 'xml_feed', 'partner_api', 'manual'))
);

CREATE TABLE IF NOT EXISTS public.promote_sync_runs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id       uuid NOT NULL REFERENCES public.promote_sources(id) ON DELETE CASCADE,
  trigger         text NOT NULL CHECK (trigger IN ('schedule', 'manual', 'upload', 'retry')),
  status          text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'dead')),
  attempt         int NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  idempotency_key text NOT NULL UNIQUE,
  counts          jsonb NOT NULL DEFAULT '{}'::jsonb,
  error           text,
  next_retry_at   timestamptz,
  started_at      timestamptz,
  finished_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS promote_sync_runs_source_idx ON public.promote_sync_runs (source_id, created_at DESC);
CREATE INDEX IF NOT EXISTS promote_sync_runs_due_idx ON public.promote_sync_runs (status, next_retry_at) WHERE status IN ('queued', 'failed');

CREATE TABLE IF NOT EXISTS public.promote_sync_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id     uuid NOT NULL REFERENCES public.promote_sync_runs(id) ON DELETE CASCADE,
  advert_id  uuid REFERENCES public.advertisements(id) ON DELETE SET NULL,
  kind       text NOT NULL CHECK (kind IN
               ('created', 'updated', 'price_changed', 'availability_changed', 'removed',
                'duplicate_suspected', 'rejected_row', 'suspicious_change')),
  detail     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS promote_sync_events_run_idx ON public.promote_sync_events (run_id);

CREATE TABLE IF NOT EXISTS public.promote_source_records (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id     uuid NOT NULL REFERENCES public.promote_sources(id) ON DELETE CASCADE,
  external_id   text NOT NULL CHECK (btrim(external_id) <> ''),
  advert_id     uuid REFERENCES public.advertisements(id) ON DELETE SET NULL,
  content_hash  text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  removed_at    timestamptz,
  UNIQUE (source_id, external_id)
);
CREATE INDEX IF NOT EXISTS promote_source_records_advert_idx ON public.promote_source_records (advert_id);

DROP TRIGGER IF EXISTS promote_sync_events_freeze ON public.promote_sync_events;
CREATE TRIGGER promote_sync_events_freeze
  BEFORE UPDATE OR DELETE ON public.promote_sync_events
  FOR EACH ROW EXECUTE FUNCTION public.promote_freeze_row();

CREATE OR REPLACE FUNCTION public.promote_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$fn$;
DROP TRIGGER IF EXISTS promote_sources_touch ON public.promote_sources;
CREATE TRIGGER promote_sources_touch BEFORE UPDATE ON public.promote_sources
  FOR EACH ROW EXECUTE FUNCTION public.promote_touch_updated_at();

-- Providers named in the founder brief. None has given NowOpen access: every
-- row is a prospect or a verification reference, not a partner.
INSERT INTO public.promote_sources (name, kind, status, country_codes, access_requirements) VALUES
  ('VacantBoards', 'unknown', 'awaiting_access', ARRAY['NG'],
   'Partnership needed: authorised inventory feed or API access, written permission to list and resell, commission terms. API existence not confirmed.'),
  ('Alternative Adverts', 'unknown', 'awaiting_access', ARRAY['NG'],
   'Partnership needed: inventory export or feed (billboards, lampposts, BRT, TV, radio, online), permission to list, commission terms.'),
  ('JCDecaux Africa', 'unknown', 'awaiting_access', ARRAY['ZA','NG'],
   'Partnership needed: authorised inventory data and redistribution permission, commission terms.'),
  ('LASAA practitioner and structure directory', 'directory_reference', 'directory_reference', ARRAY['NG'],
   'Verification reference for Lagos: is the practitioner registered and the structure approved. Not inventory and not permission to resell.'),
  ('OHMSA members', 'directory_reference', 'directory_reference', ARRAY['ZA'],
   'Verification reference for South African media owners. Not inventory and not permission to resell.'),
  ('OOH Central', 'directory_reference', 'directory_reference', ARRAY[]::text[],
   'Discovery reference for African OOH media owners to approach. Not inventory and not permission to resell.')
ON CONFLICT (name) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 7. Duplicate candidates
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW public.promote_duplicate_candidates
WITH (security_invoker = true) AS
WITH live AS (
  SELECT id, title, subcategory_code, latitude, longitude, country_code,
         lower(coalesce(city, split_part(location, ',', 1))) AS city_key,
         regexp_replace(lower(title), '[^a-z0-9]+', '', 'g') AS title_key
    FROM public.advertisements
   WHERE lifecycle NOT IN ('rejected', 'archived')
)
SELECT a.id AS advert_id, b.id AS other_advert_id,
       CASE WHEN a.latitude IS NOT NULL AND b.latitude IS NOT NULL THEN 'same_site' ELSE 'same_title_city' END AS reason,
       CASE WHEN a.latitude IS NOT NULL AND b.latitude IS NOT NULL THEN
         round((6371000 * 2 * asin(sqrt(
           power(sin(radians((b.latitude - a.latitude)::float8) / 2), 2) +
           cos(radians(a.latitude::float8)) * cos(radians(b.latitude::float8)) *
           power(sin(radians((b.longitude - a.longitude)::float8) / 2), 2))))::numeric, 1)
       END AS metres_apart
  FROM live a
  JOIN live b ON a.id < b.id
 WHERE (a.latitude IS NOT NULL AND b.latitude IS NOT NULL
        AND a.subcategory_code IS NOT DISTINCT FROM b.subcategory_code
        AND abs(a.latitude - b.latitude) < 0.0003 AND abs(a.longitude - b.longitude) < 0.0003
        AND 6371000 * 2 * asin(sqrt(
              power(sin(radians((b.latitude - a.latitude)::float8) / 2), 2) +
              cos(radians(a.latitude::float8)) * cos(radians(b.latitude::float8)) *
              power(sin(radians((b.longitude - a.longitude)::float8) / 2), 2))) <= 30)
    OR (a.title_key = b.title_key AND a.title_key <> '' AND a.city_key = b.city_key
        AND a.country_code IS NOT DISTINCT FROM b.country_code);

-- ---------------------------------------------------------------------------
-- 8. Row-level security
-- ---------------------------------------------------------------------------

ALTER TABLE public.promote_media_families       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_media_subcategories  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_media_formats        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_currencies           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_fx_snapshots         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_price_history        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_provider_agreements  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_commission_rules     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_sources              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_sync_runs            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_sync_events          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promote_source_records       ENABLE ROW LEVEL SECURITY;

-- Reference data: anyone reads, admins write.
DROP POLICY IF EXISTS "Anyone reads promote families" ON public.promote_media_families;
CREATE POLICY "Anyone reads promote families" ON public.promote_media_families FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins manage promote families" ON public.promote_media_families;
CREATE POLICY "Admins manage promote families" ON public.promote_media_families FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Anyone reads promote subcategories" ON public.promote_media_subcategories;
CREATE POLICY "Anyone reads promote subcategories" ON public.promote_media_subcategories FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins manage promote subcategories" ON public.promote_media_subcategories;
CREATE POLICY "Admins manage promote subcategories" ON public.promote_media_subcategories FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Anyone reads promote formats" ON public.promote_media_formats;
CREATE POLICY "Anyone reads promote formats" ON public.promote_media_formats FOR SELECT USING (active OR public.is_admin());
DROP POLICY IF EXISTS "Admins manage promote formats" ON public.promote_media_formats;
CREATE POLICY "Admins manage promote formats" ON public.promote_media_formats FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Anyone reads promote currencies" ON public.promote_currencies;
CREATE POLICY "Anyone reads promote currencies" ON public.promote_currencies FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins manage promote currencies" ON public.promote_currencies;
CREATE POLICY "Admins manage promote currencies" ON public.promote_currencies FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Anyone reads promote fx" ON public.promote_fx_snapshots;
CREATE POLICY "Anyone reads promote fx" ON public.promote_fx_snapshots FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins record promote fx" ON public.promote_fx_snapshots;
CREATE POLICY "Admins record promote fx" ON public.promote_fx_snapshots FOR INSERT WITH CHECK (public.is_admin());

-- Price history: admins, and members of the placement's media owner.
DROP POLICY IF EXISTS "Admins and owners read price history" ON public.promote_price_history;
CREATE POLICY "Admins and owners read price history" ON public.promote_price_history FOR SELECT USING (
  public.is_admin() OR EXISTS (
    SELECT 1 FROM public.advertisements a
     WHERE a.id = promote_price_history.advert_id
       AND a.owner_id IS NOT NULL AND public.is_media_owner_member(a.owner_id)));

-- Agreements: admins manage; a media owner's members read their own.
DROP POLICY IF EXISTS "Admins manage provider agreements" ON public.promote_provider_agreements;
CREATE POLICY "Admins manage provider agreements" ON public.promote_provider_agreements FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Owners read own agreements" ON public.promote_provider_agreements;
CREATE POLICY "Owners read own agreements" ON public.promote_provider_agreements FOR SELECT USING (public.is_media_owner_member(owner_id));

DROP POLICY IF EXISTS "Admins manage commission rules" ON public.promote_commission_rules;
CREATE POLICY "Admins manage commission rules" ON public.promote_commission_rules FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Sources and sync ledger: admins; a provider reads its own source and runs.
DROP POLICY IF EXISTS "Admins manage promote sources" ON public.promote_sources;
CREATE POLICY "Admins manage promote sources" ON public.promote_sources FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Owners read own promote sources" ON public.promote_sources;
CREATE POLICY "Owners read own promote sources" ON public.promote_sources FOR SELECT USING (owner_id IS NOT NULL AND public.is_media_owner_member(owner_id));

DROP POLICY IF EXISTS "Admins manage promote sync runs" ON public.promote_sync_runs;
CREATE POLICY "Admins manage promote sync runs" ON public.promote_sync_runs FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Owners read own promote sync runs" ON public.promote_sync_runs;
CREATE POLICY "Owners read own promote sync runs" ON public.promote_sync_runs FOR SELECT USING (EXISTS (
  SELECT 1 FROM public.promote_sources s
   WHERE s.id = promote_sync_runs.source_id AND s.owner_id IS NOT NULL AND public.is_media_owner_member(s.owner_id)));

DROP POLICY IF EXISTS "Admins read promote sync events" ON public.promote_sync_events;
CREATE POLICY "Admins read promote sync events" ON public.promote_sync_events FOR SELECT USING (public.is_admin());
DROP POLICY IF EXISTS "Admins record promote sync events" ON public.promote_sync_events;
CREATE POLICY "Admins record promote sync events" ON public.promote_sync_events FOR INSERT WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins manage promote source records" ON public.promote_source_records;
CREATE POLICY "Admins manage promote source records" ON public.promote_source_records FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Function grants: pricing is public; trigger and helper functions are not callable.
REVOKE ALL ON FUNCTION public.promote_price(uuid, numeric, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.promote_price(uuid, numeric, date) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.promote_platform_rate(text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_platform_rate(text, date) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.promote_record_price() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_audit_terms() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.promote_freeze_row() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON public.promote_duplicate_candidates FROM anon;
GRANT SELECT ON public.promote_duplicate_candidates TO authenticated, service_role;

COMMIT;
