-- NowOpen Intelligent Importer (founder brief 2026-12-19).
-- Design: docs/superpowers/specs/2026-12-19-intelligent-importer-design.md
--
-- One module-neutral layer in front of the destinations that already exist:
--   importer_sources  one row per website (the Source Library)
--   importer_jobs     one submission: a list of links, a whole site, or a sync
--   importer_pages    the page queue; each page is classified and routed to
--                     Promote (promote_url_imports -> staged run), Business
--                     (radar_candidates) or a service draft (business_services)
-- Pricing: promote_price() stays the one pricing function; rules and
-- agreements gain margin / fixed-fee / minimum / cap.
-- Partner status: importer_record_agreement is the admin's audited statement
-- that terms exist with the vendor. Only after it are imports priced and
-- publishable (founder 12-19: treat vendors as agreed, one click each).

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Source Library
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.importer_sources (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domain            text NOT NULL UNIQUE CHECK (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  name              text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 200),
  website           text,
  business_id       uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  media_owner_id    uuid REFERENCES public.media_owners(id) ON DELETE SET NULL,
  promote_source_id uuid REFERENCES public.promote_sources(id) ON DELETE SET NULL,
  relationship      text NOT NULL DEFAULT 'public_source' CHECK (relationship IN
                      ('public_source', 'contacted', 'authorised_reseller', 'confirmed_partner', 'do_not_import')),
  modules           text[] NOT NULL DEFAULT '{}',
  country_codes     text[] NOT NULL DEFAULT '{}',
  robots_status     text CHECK (robots_status IS NULL OR robots_status IN ('allowed', 'disallowed', 'unreadable', 'none')),
  robots_checked_at timestamptz,
  start_urls        text[] NOT NULL DEFAULT '{}',
  include_patterns  text[] NOT NULL DEFAULT '{}',
  exclude_patterns  text[] NOT NULL DEFAULT '{}',
  page_cap          int NOT NULL DEFAULT 150 CHECK (page_cap BETWEEN 1 AND 500),
  sync_schedule     text NOT NULL DEFAULT 'off' CHECK (sync_schedule IN ('off', 'weekly', 'monthly')),
  next_sync_at      timestamptz,
  last_job_id       uuid,
  last_job_at       timestamptz,
  notes             text,
  created_by        uuid DEFAULT auth.uid(),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS importer_sources_touch ON public.importer_sources;
CREATE TRIGGER importer_sources_touch BEFORE UPDATE ON public.importer_sources
  FOR EACH ROW EXECUTE FUNCTION public.promote_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Jobs and the page queue
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.importer_jobs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id   uuid NOT NULL REFERENCES public.importer_sources(id) ON DELETE CASCADE,
  mode        text NOT NULL CHECK (mode IN ('urls', 'site', 'sync')),
  status      text NOT NULL DEFAULT 'queued' CHECK (status IN
                ('queued', 'discovering', 'processing', 'done', 'stopped', 'failed')),
  page_cap    int NOT NULL CHECK (page_cap BETWEEN 1 AND 500),
  message     text,
  created_by  uuid DEFAULT auth.uid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS importer_jobs_status_idx ON public.importer_jobs (status, created_at);
CREATE INDEX IF NOT EXISTS importer_jobs_source_idx ON public.importer_jobs (source_id, created_at DESC);

DROP TRIGGER IF EXISTS importer_jobs_touch ON public.importer_jobs;
CREATE TRIGGER importer_jobs_touch BEFORE UPDATE ON public.importer_jobs
  FOR EACH ROW EXECUTE FUNCTION public.promote_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.importer_pages (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id             uuid NOT NULL REFERENCES public.importer_jobs(id) ON DELETE CASCADE,
  source_id          uuid NOT NULL REFERENCES public.importer_sources(id) ON DELETE CASCADE,
  url                text NOT NULL CHECK (url ~ '^https?://' AND length(url) <= 2000),
  canonical_url      text NOT NULL,
  depth              int NOT NULL DEFAULT 0 CHECK (depth BETWEEN 0 AND 3),
  found_via          text NOT NULL DEFAULT 'start' CHECK (found_via IN ('start', 'sitemap', 'link', 'pagination')),
  status             text NOT NULL DEFAULT 'queued' CHECK (status IN
                       ('queued', 'fetching', 'fetched', 'routed', 'skipped', 'blocked', 'failed')),
  kind               text CHECK (kind IS NULL OR kind IN ('listing', 'collection', 'vendor', 'other')),
  module             text CHECK (module IS NULL OR module IN ('promote', 'business', 'service', 'product', 'none')),
  category           text,
  confidence         numeric(4,3) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  classify_basis     text CHECK (classify_basis IS NULL OR classify_basis IN ('structured', 'ai', 'admin')),
  needs_choice       boolean NOT NULL DEFAULT false,
  title              text,
  final_url          text,
  structured         jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Kept only until the page is routed, so a placement is not fetched twice.
  page_html          text,
  page_text          text,
  service_draft      jsonb,
  error              text,
  attempts           int NOT NULL DEFAULT 0,
  promote_import_id  uuid REFERENCES public.promote_url_imports(id) ON DELETE SET NULL,
  radar_candidate_id uuid REFERENCES public.radar_candidates(id) ON DELETE SET NULL,
  service_id         uuid REFERENCES public.business_services(id) ON DELETE SET NULL,
  ai_provider        text,
  ai_model           text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  processed_at       timestamptz,
  UNIQUE (job_id, canonical_url)
);
CREATE INDEX IF NOT EXISTS importer_pages_queue_idx ON public.importer_pages (status, created_at);
CREATE INDEX IF NOT EXISTS importer_pages_job_idx ON public.importer_pages (job_id, status);
CREATE INDEX IF NOT EXISTS importer_pages_canon_idx ON public.importer_pages (canonical_url, processed_at DESC);

DROP TRIGGER IF EXISTS importer_pages_touch ON public.importer_pages;
CREATE TRIGGER importer_pages_touch BEFORE UPDATE ON public.importer_pages
  FOR EACH ROW EXECUTE FUNCTION public.promote_touch_updated_at();

ALTER TABLE public.promote_url_imports
  ADD COLUMN IF NOT EXISTS importer_page_id uuid REFERENCES public.importer_pages(id) ON DELETE SET NULL;

-- RLS: admins read; writes only through the functions below and the
-- intelligent-importer edge function (service role).
ALTER TABLE public.importer_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.importer_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.importer_pages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read importer sources" ON public.importer_sources;
CREATE POLICY "Admins read importer sources" ON public.importer_sources FOR SELECT USING (public.is_admin());
DROP POLICY IF EXISTS "Admins read importer jobs" ON public.importer_jobs;
CREATE POLICY "Admins read importer jobs" ON public.importer_jobs FOR SELECT USING (public.is_admin());
DROP POLICY IF EXISTS "Admins read importer pages" ON public.importer_pages;
CREATE POLICY "Admins read importer pages" ON public.importer_pages FOR SELECT USING (public.is_admin());

-- Business drafts land in the existing radar review, under their own source.
INSERT INTO public.radar_sources (key, name, kind, active, automated_access, bulk_extraction,
                                  competing_dataset, redistribution, licence, authorised_by, authorised_at, notes)
SELECT 'intelligent_importer', 'Intelligent Importer', kind, true, automated_access, bulk_extraction,
       competing_dataset, redistribution,
       'Read from the business''s own public website by the Intelligent Importer at an administrator''s request; every value is grounded in the page and reviewed before publishing.',
       'NowOpen Africa', now(), 'Always reviewed; never published unreviewed.'
  FROM public.radar_sources WHERE key = 'admin_import'
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Pricing: margin, fixed fee, minimum, cap
-- ---------------------------------------------------------------------------

ALTER TABLE public.promote_commission_rules
  ADD COLUMN IF NOT EXISTS pricing_kind text NOT NULL DEFAULT 'markup',
  ADD COLUMN IF NOT EXISTS fixed_fee numeric(14,2),
  ADD COLUMN IF NOT EXISTS min_fee numeric(14,2),
  ADD COLUMN IF NOT EXISTS max_fee numeric(14,2);
ALTER TABLE public.promote_provider_agreements
  ADD COLUMN IF NOT EXISTS pricing_kind text NOT NULL DEFAULT 'markup',
  ADD COLUMN IF NOT EXISTS fixed_fee numeric(14,2),
  ADD COLUMN IF NOT EXISTS min_fee numeric(14,2),
  ADD COLUMN IF NOT EXISTS max_fee numeric(14,2);

ALTER TABLE public.promote_commission_rules DROP CONSTRAINT IF EXISTS promote_commission_rules_pricing_kind_check;
ALTER TABLE public.promote_commission_rules ADD CONSTRAINT promote_commission_rules_pricing_kind_check CHECK (
  pricing_kind IN ('markup', 'margin', 'fixed')
  AND (pricing_kind <> 'fixed' OR fixed_fee IS NOT NULL)
  AND (fixed_fee IS NULL OR fixed_fee >= 0) AND (min_fee IS NULL OR min_fee >= 0)
  AND (max_fee IS NULL OR max_fee >= coalesce(min_fee, 0)));
ALTER TABLE public.promote_provider_agreements DROP CONSTRAINT IF EXISTS promote_provider_agreements_pricing_kind_check;
ALTER TABLE public.promote_provider_agreements ADD CONSTRAINT promote_provider_agreements_pricing_kind_check CHECK (
  pricing_kind IN ('markup', 'margin', 'fixed')
  AND (pricing_kind <> 'fixed' OR fixed_fee IS NOT NULL)
  AND (fixed_fee IS NULL OR fixed_fee >= 0) AND (min_fee IS NULL OR min_fee >= 0)
  AND (max_fee IS NULL OR max_fee >= coalesce(min_fee, 0)));

-- The arithmetic, in one place.
--   markup: fee = provider * pct / 100
--   margin: customer = provider / (1 - pct / 100); fee = customer - provider
--   fixed:  fee = fixed_fee
-- then the minimum and the cap. Never confuse markup and margin: 10% markup on
-- 500,000 is 50,000; a 10% margin is 55,555.56.
CREATE OR REPLACE FUNCTION public.promote_commission_calc(
  p_provider numeric, p_kind text, p_pct numeric, p_fixed numeric, p_min numeric, p_max numeric, p_minor int)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $fn$
DECLARE v_fee numeric;
BEGIN
  IF p_provider IS NULL THEN RETURN NULL; END IF;
  v_fee := CASE coalesce(p_kind, 'markup')
             WHEN 'fixed'  THEN coalesce(p_fixed, 0)
             WHEN 'margin' THEN CASE WHEN coalesce(p_pct, 0) >= 100 THEN NULL
                                     ELSE p_provider / (1 - coalesce(p_pct, 0) / 100) - p_provider END
             ELSE p_provider * coalesce(p_pct, 0) / 100
           END;
  IF v_fee IS NULL THEN RETURN NULL; END IF;
  IF p_min IS NOT NULL THEN v_fee := greatest(v_fee, p_min); END IF;
  IF p_max IS NOT NULL THEN v_fee := least(v_fee, p_max); END IF;
  RETURN round(v_fee, coalesce(p_minor, 2));
END;
$fn$;

-- promote_price, as in 20261212120000, with the fee from promote_commission_calc
-- and a 'status' (verified | request_quote) for the importer and the UI.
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
  r            public.promote_commission_rules%ROWTYPE;
  v_pct        numeric;
  v_kind       text;
  v_fixed      numeric;
  v_min        numeric;
  v_max        numeric;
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

  IF a.lifecycle IN ('rejected', 'archived', 'pending_review') AND NOT v_insider THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'not_listed');
  END IF;
  IF p_units IS NULL OR p_units <= 0 THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'bad_units');
  END IF;
  IF a.rate_amount IS NULL OR a.rate_period IS NULL THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'no_rate', 'status', 'request_quote');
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
    RETURN jsonb_build_object(
      'priced', false, 'reason', 'no_agreement', 'status', 'request_quote',
      'currency', a.currency, 'rate_period', a.rate_period, 'units', p_units,
      'provider_subtotal', CASE WHEN v_insider THEN v_provider END);
  END IF;

  -- Most specific first: placement > promotion > provider agreement.
  SELECT * INTO r
    FROM public.promote_commission_rules cr
   WHERE cr.effective_from <= p_on AND (cr.effective_to IS NULL OR cr.effective_to >= p_on)
     AND cr.advert_id = a.id AND cr.scope IN ('placement', 'promotion')
   ORDER BY CASE cr.scope WHEN 'placement' THEN 0 ELSE 1 END, cr.effective_from DESC, cr.created_at DESC
   LIMIT 1;
  IF r.id IS NOT NULL THEN
    v_pct := r.commission_pct; v_kind := r.pricing_kind; v_fixed := r.fixed_fee;
    v_min := r.min_fee; v_max := r.max_fee; v_pct_source := r.scope;
  ELSE
    v_pct := ag.commission_pct; v_kind := ag.pricing_kind; v_fixed := ag.fixed_fee;
    v_min := ag.min_fee; v_max := ag.max_fee; v_pct_source := 'agreement';
  END IF;

  v_fee := public.promote_commission_calc(v_provider, v_kind, v_pct, v_fixed, v_min, v_max, v_minor);
  v_customer := CASE ag.model WHEN 'reseller' THEN v_provider + v_fee ELSE v_provider END;
  v_disclose := ag.disclose_provider_rate OR v_insider;

  RETURN jsonb_build_object(
    'priced', true,
    'status', 'verified',
    'currency', a.currency,
    'rate_period', a.rate_period,
    'units', p_units,
    'model', ag.model,
    'provider_rate', CASE WHEN v_disclose THEN a.rate_amount END,
    'provider_subtotal', CASE WHEN v_disclose THEN v_provider END,
    'pricing_kind', v_kind,
    'commission_pct', CASE WHEN v_kind = 'fixed' THEN NULL ELSE v_pct END,
    'commission_source', v_pct_source,
    'commission_amount', v_fee,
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

-- promote_price_preview, as in 20261213040000, with the agreement's pricing kind.
CREATE OR REPLACE FUNCTION public.promote_price_preview(
  p_amount numeric, p_currency text, p_subcategory text DEFAULT NULL, p_owner_id uuid DEFAULT NULL,
  p_units numeric DEFAULT 1, p_production numeric DEFAULT NULL, p_installation numeric DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  ag         public.promote_provider_agreements%ROWTYPE;
  v_minor    int;
  v_provider numeric;
  v_extras   numeric;
  v_pct      numeric;
  v_source   text;
  v_fee      numeric;
  v_media    numeric;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF p_amount IS NULL OR p_amount < 0 THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'no_rate', 'status', 'request_quote');
  END IF;
  SELECT minor_units INTO v_minor FROM public.promote_currencies WHERE code = upper(coalesce(p_currency, ''));
  IF v_minor IS NULL THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'unknown_currency', 'currency', p_currency);
  END IF;
  IF p_units IS NULL OR p_units <= 0 THEN
    RETURN jsonb_build_object('priced', false, 'reason', 'bad_units');
  END IF;

  v_provider := round(p_amount * p_units, v_minor);
  v_extras   := round(coalesce(p_production, 0) + coalesce(p_installation, 0), v_minor);

  IF p_owner_id IS NOT NULL THEN
    SELECT * INTO ag FROM public.promote_provider_agreements
     WHERE owner_id = p_owner_id AND effective_from <= CURRENT_DATE
       AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
     ORDER BY effective_from DESC, created_at DESC LIMIT 1;
  END IF;

  IF ag.id IS NOT NULL THEN
    v_pct := ag.commission_pct; v_source := 'agreement';
    v_fee := public.promote_commission_calc(v_provider, ag.pricing_kind, v_pct, ag.fixed_fee, ag.min_fee, ag.max_fee, v_minor);
  ELSE
    v_pct := coalesce(public.promote_platform_rate(p_subcategory), 0); v_source := 'platform_suggested';
    v_fee := public.promote_commission_calc(v_provider, 'markup', v_pct, NULL, NULL, NULL, v_minor);
  END IF;
  v_media := CASE WHEN coalesce(ag.model, 'reseller') = 'reseller' THEN v_provider + v_fee ELSE v_provider END;

  RETURN jsonb_build_object(
    'priced', ag.id IS NOT NULL,
    'status', CASE WHEN ag.id IS NOT NULL THEN 'verified' ELSE 'suggested' END,
    'reason', CASE WHEN ag.id IS NULL THEN 'no_agreement' END,
    'currency', upper(p_currency),
    'units', p_units,
    'model', ag.model,
    'pricing_kind', coalesce(ag.pricing_kind, 'markup'),
    'provider_subtotal', v_provider,
    'commission_pct', CASE WHEN ag.pricing_kind = 'fixed' THEN NULL ELSE v_pct END,
    'commission_source', v_source,
    'commission_amount', v_fee,
    'commission_paid_by', CASE WHEN ag.model = 'referral' THEN 'provider' ELSE 'customer' END,
    'media_subtotal', v_media,
    'extras', v_extras,
    'customer_subtotal', v_media + v_extras,
    'taxes_note', 'Applicable taxes are stated on the quote.');
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. Helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.importer_domain(p_url text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT nullif(regexp_replace(lower(substring(coalesce(p_url, '') from '^(?:[a-z]+://)?([^/:?#]+)')), '^www\.', ''), '');
$fn$;

CREATE OR REPLACE FUNCTION public.importer_canonical(p_url text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $fn$
  -- scheme and www ignored, fragment and trailing slash dropped, utm_* removed
  SELECT regexp_replace(
           regexp_replace(
             regexp_replace(lower(regexp_replace(p_url, '#.*$', '')), '^https?://(www\.)?', ''),
             '([?&])utm_[^&]*(&|$)', '\1', 'g'),
           '[/?&]+$', '');
$fn$;

CREATE OR REPLACE FUNCTION public.importer_audit(p_action text, p_id uuid, p_detail jsonb)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $fn$
  INSERT INTO public.audit_log (actor_id, action, entity_type, entity_id, detail)
  VALUES (auth.uid(), p_action, 'importer_sources', p_id::text, p_detail);
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Admin functions: sources
-- ---------------------------------------------------------------------------

-- Find or create the source for a website. Links an existing NowOpen business
-- and Promote source by domain before creating anything.
CREATE OR REPLACE FUNCTION public.importer_upsert_source(p_url text, p_name text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_domain text := public.importer_domain(p_url);
  v_id     uuid;
  v_biz    uuid;
  v_psrc   public.promote_sources%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF v_domain IS NULL OR v_domain !~ '^[a-z0-9.-]+\.[a-z]{2,}$' THEN
    RAISE EXCEPTION 'Not a website address: %', left(coalesce(p_url, ''), 200) USING errcode = '22023';
  END IF;

  SELECT id INTO v_id FROM public.importer_sources WHERE domain = v_domain;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  SELECT b.id INTO v_biz FROM public.businesses b
   WHERE public.importer_domain(b.website) = v_domain
   ORDER BY b.created_at LIMIT 1;
  SELECT * INTO v_psrc FROM public.promote_sources s
   WHERE public.importer_domain(s.website) = v_domain
   ORDER BY (s.owner_id IS NOT NULL) DESC, s.created_at LIMIT 1;

  INSERT INTO public.importer_sources (domain, name, website, business_id, promote_source_id, media_owner_id, start_urls)
  VALUES (v_domain,
          coalesce(nullif(btrim(p_name), ''), v_psrc.name, (SELECT name FROM public.businesses WHERE id = v_biz), v_domain),
          'https://' || v_domain,
          v_biz, v_psrc.id, v_psrc.owner_id,
          ARRAY[p_url])
  RETURNING id INTO v_id;
  PERFORM public.importer_audit('importer_source_created', v_id, jsonb_build_object('domain', v_domain));
  RETURN v_id;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.importer_update_source(p_id uuid, p_patch jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_old public.importer_sources%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO v_old FROM public.importer_sources WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source % does not exist', p_id USING errcode = 'P0002'; END IF;
  IF p_patch ? 'relationship' AND p_patch->>'relationship' IN ('authorised_reseller', 'confirmed_partner')
     AND v_old.media_owner_id IS NULL THEN
    RAISE EXCEPTION 'Record the agreement first: that creates the supplier and its terms.' USING errcode = '22023';
  END IF;

  UPDATE public.importer_sources SET
    name             = coalesce(nullif(btrim(p_patch->>'name'), ''), name),
    relationship     = coalesce(p_patch->>'relationship', relationship),
    page_cap         = coalesce((p_patch->>'page_cap')::int, page_cap),
    sync_schedule    = coalesce(p_patch->>'sync_schedule', sync_schedule),
    next_sync_at     = CASE WHEN p_patch ? 'sync_schedule' THEN
                         CASE p_patch->>'sync_schedule' WHEN 'weekly' THEN now() + interval '7 days'
                                                       WHEN 'monthly' THEN now() + interval '1 month' END
                       ELSE next_sync_at END,
    include_patterns = CASE WHEN p_patch ? 'include_patterns' THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'include_patterns')) ELSE include_patterns END,
    exclude_patterns = CASE WHEN p_patch ? 'exclude_patterns' THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'exclude_patterns')) ELSE exclude_patterns END,
    start_urls       = CASE WHEN p_patch ? 'start_urls' THEN ARRAY(SELECT jsonb_array_elements_text(p_patch->'start_urls')) ELSE start_urls END,
    business_id      = CASE WHEN p_patch ? 'business_id' THEN nullif(p_patch->>'business_id', '')::uuid ELSE business_id END,
    notes            = CASE WHEN p_patch ? 'notes' THEN left(p_patch->>'notes', 2000) ELSE notes END
   WHERE id = p_id;

  PERFORM public.importer_audit('importer_source_updated', p_id,
    jsonb_build_object('patch', p_patch, 'old_relationship', v_old.relationship));
END;
$fn$;

-- The one click: the admin states that terms exist with this vendor. Creates
-- (or reuses) the media owner, an agreement in force and an active Promote
-- source, and marks the source authorised. Audited.
CREATE OR REPLACE FUNCTION public.importer_record_agreement(
  p_source_id uuid, p_model text DEFAULT 'reseller', p_commission_pct numeric DEFAULT NULL,
  p_pricing_kind text DEFAULT 'markup', p_fixed_fee numeric DEFAULT NULL,
  p_min_fee numeric DEFAULT NULL, p_max_fee numeric DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  s       public.importer_sources%ROWTYPE;
  v_owner uuid;
  v_psrc  uuid;
  v_ag    uuid;
  v_pct   numeric;
  v_name  text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF p_note IS NULL OR btrim(p_note) = '' THEN
    RAISE EXCEPTION 'Say what the agreement is (who agreed, when, how).' USING errcode = '22023';
  END IF;
  SELECT * INTO s FROM public.importer_sources WHERE id = p_source_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source % does not exist', p_source_id USING errcode = 'P0002'; END IF;
  IF s.relationship = 'do_not_import' THEN
    RAISE EXCEPTION '% is marked do not import.', s.name USING errcode = '22023';
  END IF;

  v_owner := s.media_owner_id;
  IF v_owner IS NULL THEN
    SELECT id INTO v_owner FROM public.media_owners WHERE public.importer_domain(website) = s.domain LIMIT 1;
  END IF;
  IF v_owner IS NULL THEN
    INSERT INTO public.media_owners (name, website, country_codes, business_id, relationship)
    VALUES (s.name, s.website, s.country_codes, s.business_id, 'active')
    RETURNING id INTO v_owner;
  ELSE
    UPDATE public.media_owners SET relationship = 'active' WHERE id = v_owner;
  END IF;

  v_pct := coalesce(p_commission_pct, public.promote_platform_rate(NULL), 7.5);
  INSERT INTO public.promote_provider_agreements
    (owner_id, model, commission_pct, pricing_kind, fixed_fee, min_fee, max_fee, note)
  VALUES (v_owner, coalesce(p_model, 'reseller'), CASE WHEN p_pricing_kind = 'fixed' THEN 0 ELSE v_pct END,
          coalesce(p_pricing_kind, 'markup'), p_fixed_fee, p_min_fee, p_max_fee, left(p_note, 2000))
  RETURNING id INTO v_ag;

  v_psrc := s.promote_source_id;
  IF v_psrc IS NULL THEN
    v_name := s.name;
    IF EXISTS (SELECT 1 FROM public.promote_sources WHERE name = v_name) THEN
      v_name := s.name || ' (' || s.domain || ')';
    END IF;
    INSERT INTO public.promote_sources (name, owner_id, kind, status, website, country_codes, access_requirements)
    VALUES (v_name, v_owner, 'manual', 'active', s.website, s.country_codes,
            'Imported from the supplier''s website by the Intelligent Importer under the recorded agreement.')
    RETURNING id INTO v_psrc;
  ELSE
    UPDATE public.promote_sources
       SET owner_id = v_owner,
           kind = CASE WHEN kind IN ('unknown', 'directory_reference') THEN 'manual' ELSE kind END,
           status = 'active'
     WHERE id = v_psrc;
  END IF;

  UPDATE public.importer_sources
     SET media_owner_id = v_owner, promote_source_id = v_psrc,
         relationship = CASE WHEN relationship = 'confirmed_partner' THEN relationship ELSE 'authorised_reseller' END
   WHERE id = p_source_id;

  PERFORM public.importer_audit('importer_agreement_recorded', p_source_id, jsonb_build_object(
    'media_owner_id', v_owner, 'agreement_id', v_ag, 'promote_source_id', v_psrc,
    'model', p_model, 'commission_pct', v_pct, 'pricing_kind', p_pricing_kind, 'note', p_note));
  RETURN jsonb_build_object('media_owner_id', v_owner, 'agreement_id', v_ag, 'promote_source_id', v_psrc);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. Admin functions: jobs and routing
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.importer_start_job(p_source_id uuid, p_mode text, p_urls text[] DEFAULT NULL, p_page_cap int DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  s      public.importer_sources%ROWTYPE;
  v_job  uuid;
  v_urls text[];
  v_cap  int;
  u      text;
BEGIN
  IF NOT (public.is_admin() OR coalesce(auth.role(), '') = 'service_role' OR session_user = 'postgres') THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO s FROM public.importer_sources WHERE id = p_source_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source % does not exist', p_source_id USING errcode = 'P0002'; END IF;
  IF s.relationship = 'do_not_import' THEN
    RAISE EXCEPTION '% is marked do not import.', s.name USING errcode = '22023';
  END IF;
  IF p_mode NOT IN ('urls', 'site', 'sync') THEN
    RAISE EXCEPTION 'Unknown mode %', p_mode USING errcode = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.importer_jobs WHERE source_id = p_source_id AND status IN ('queued', 'discovering', 'processing')) THEN
    RAISE EXCEPTION 'An import of % is already running. Stop it or wait for it to finish.', s.name USING errcode = '22023';
  END IF;

  v_urls := coalesce(p_urls, CASE WHEN cardinality(s.start_urls) > 0 THEN s.start_urls ELSE ARRAY[s.website] END);
  v_urls := ARRAY(SELECT DISTINCT x FROM unnest(v_urls) x
                   WHERE x ~ '^https?://' AND public.importer_domain(x) = s.domain AND length(x) <= 2000);
  IF cardinality(v_urls) = 0 THEN
    RAISE EXCEPTION 'No links on % to start from.', s.domain USING errcode = '22023';
  END IF;
  v_cap := least(greatest(coalesce(p_page_cap, s.page_cap), 1), 500);
  IF p_mode = 'urls' THEN v_cap := least(greatest(v_cap, cardinality(v_urls)), 500); END IF;

  INSERT INTO public.importer_jobs (source_id, mode, page_cap, status, created_by)
  VALUES (p_source_id, p_mode, v_cap, CASE WHEN p_mode = 'urls' THEN 'processing' ELSE 'discovering' END, auth.uid())
  RETURNING id INTO v_job;

  FOREACH u IN ARRAY v_urls[1:v_cap] LOOP
    INSERT INTO public.importer_pages (job_id, source_id, url, canonical_url, depth, found_via)
    VALUES (v_job, p_source_id, u, public.importer_canonical(u), 0, 'start')
    ON CONFLICT (job_id, canonical_url) DO NOTHING;
  END LOOP;

  UPDATE public.importer_sources SET last_job_id = v_job, last_job_at = now(),
         start_urls = CASE WHEN p_mode = 'site' THEN v_urls ELSE start_urls END
   WHERE id = p_source_id;
  RETURN v_job;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.importer_stop_job(p_job_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  UPDATE public.importer_jobs SET status = 'stopped', finished_at = now(), message = 'Stopped by an admin.'
   WHERE id = p_job_id AND status IN ('queued', 'discovering', 'processing');
  UPDATE public.importer_pages SET status = 'skipped', error = 'Job stopped.', page_html = NULL
   WHERE job_id = p_job_id AND status IN ('queued', 'fetching');
END;
$fn$;

-- The admin picks (or corrects) where a page belongs. The worker routes it on
-- its next pass. Placements already routed keep their draft.
CREATE OR REPLACE FUNCTION public.importer_set_route(p_page_ids uuid[], p_module text, p_category text DEFAULT NULL)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_n int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  IF p_module NOT IN ('promote', 'business', 'service', 'product', 'none') THEN
    RAISE EXCEPTION 'Unknown module %', p_module USING errcode = '22023';
  END IF;
  UPDATE public.importer_pages
     SET module = p_module, category = coalesce(p_category, category), classify_basis = 'admin',
         needs_choice = false, confidence = 1,
         status = CASE WHEN status IN ('fetched', 'routed') AND promote_import_id IS NULL
                         AND radar_candidate_id IS NULL AND service_id IS NULL THEN 'fetched' ELSE status END
   WHERE id = ANY (p_page_ids);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  -- Make sure the worker wakes for it.
  UPDATE public.importer_jobs j SET status = 'processing', finished_at = NULL
    FROM (SELECT DISTINCT job_id FROM public.importer_pages WHERE id = ANY (p_page_ids) AND status = 'fetched') p
   WHERE j.id = p.job_id AND j.status = 'done';
  RETURN v_n;
END;
$fn$;

-- Approve a service draft: becomes a business_services row of the vendor.
CREATE OR REPLACE FUNCTION public.importer_approve_service(p_page_id uuid, p_draft jsonb DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  p    public.importer_pages%ROWTYPE;
  s    public.importer_sources%ROWTYPE;
  d    jsonb;
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT * INTO p FROM public.importer_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Page % does not exist', p_page_id USING errcode = 'P0002'; END IF;
  IF p.service_id IS NOT NULL THEN RETURN p.service_id; END IF;
  SELECT * INTO s FROM public.importer_sources WHERE id = p.source_id;
  IF s.business_id IS NULL THEN
    RAISE EXCEPTION 'Link % to its NowOpen business first (Source Library).', s.name USING errcode = '22023';
  END IF;
  d := coalesce(p_draft, p.service_draft, '{}'::jsonb);
  IF btrim(coalesce(d->>'name', '')) = '' THEN
    RAISE EXCEPTION 'The service needs a name.' USING errcode = '22023';
  END IF;
  INSERT INTO public.business_services (business_id, name, description, price)
  VALUES (s.business_id, left(d->>'name', 200), left(d->>'description', 4000), left(d->>'price', 200))
  RETURNING id INTO v_id;
  UPDATE public.importer_pages SET service_id = v_id, service_draft = d WHERE id = p_page_id;
  RETURN v_id;
END;
$fn$;

-- Publish chosen placement drafts of an agreed vendor: stage them on the
-- vendor's Promote source, apply exactly those rows, and approve the placements
-- the apply created or updated. Rows held (duplicates, big price moves) stay
-- held for a person and are reported.
CREATE OR REPLACE FUNCTION public.importer_publish_placements(p_import_ids uuid[], p_approve boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_src     uuid;
  v_n_src   int;
  v_run     uuid;
  v_staged  uuid[];
  v_apply   jsonb;
  v_ad      uuid;
  v_pub     int := 0;
  v_held    int := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  SELECT count(DISTINCT s.promote_source_id), min(s.promote_source_id::text)::uuid INTO v_n_src, v_src
    FROM public.promote_url_imports u
    JOIN public.importer_pages p ON p.id = u.importer_page_id
    JOIN public.importer_sources s ON s.id = p.source_id
   WHERE u.id = ANY (p_import_ids);
  IF v_n_src = 0 OR v_src IS NULL THEN
    RAISE EXCEPTION 'Record the vendor''s agreement first (Source Library); then its listings can be published.' USING errcode = '22023';
  END IF;
  IF v_n_src > 1 THEN
    RAISE EXCEPTION 'Publish one vendor at a time.' USING errcode = '22023';
  END IF;

  PERFORM public.promote_url_imports_to_run(p_import_ids, v_src);
  SELECT run_id INTO v_run FROM public.promote_url_imports WHERE id = ANY (p_import_ids) AND run_id IS NOT NULL
   ORDER BY updated_at DESC LIMIT 1;
  SELECT array_agg(staged_record_id) INTO v_staged FROM public.promote_url_imports
   WHERE id = ANY (p_import_ids) AND run_id = v_run AND staged_record_id IS NOT NULL;
  IF v_staged IS NULL THEN
    RETURN jsonb_build_object('published', 0, 'held', 0, 'note', 'Nothing was staged.');
  END IF;
  v_apply := public.promote_apply_selected(v_run, v_staged);

  FOR v_ad IN
    SELECT sr.advert_id FROM public.promote_staged_records sr
     WHERE sr.id = ANY (v_staged) AND sr.outcome IN ('created', 'updated') AND sr.advert_id IS NOT NULL
  LOOP
    IF p_approve AND EXISTS (SELECT 1 FROM public.advertisements WHERE id = v_ad AND lifecycle = 'pending_review') THEN
      PERFORM public.admin_review_placement(v_ad, true, 'Published from the Intelligent Importer under the recorded vendor agreement');
      v_pub := v_pub + 1;
    END IF;
  END LOOP;
  SELECT count(*) INTO v_held FROM public.promote_staged_records
   WHERE id = ANY (v_staged) AND outcome IN ('held', 'rejected');

  RETURN jsonb_build_object('run_id', v_run, 'published', v_pub, 'held', v_held, 'apply', v_apply);
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. Progress and analytics
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.importer_job_progress(p_job_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'pages_discovered', count(*),
      'pages_processed',  count(*) FILTER (WHERE status IN ('fetched', 'routed', 'skipped', 'blocked', 'failed')),
      'listings_found',   count(*) FILTER (WHERE kind = 'listing' OR module IN ('promote', 'service', 'product')),
      'awaiting_choice',  count(*) FILTER (WHERE needs_choice),
      'skipped',          count(*) FILTER (WHERE status = 'skipped'),
      'blocked',          count(*) FILTER (WHERE status = 'blocked'),
      'errors',           count(*) FILTER (WHERE status = 'failed'),
      'queued',           count(*) FILTER (WHERE status IN ('queued', 'fetching')),
      'by_module',        (SELECT coalesce(jsonb_object_agg(module, n), '{}'::jsonb)
                             FROM (SELECT module, count(*) n FROM public.importer_pages
                                    WHERE job_id = p_job_id AND module IS NOT NULL GROUP BY module) m),
      'duplicates',       (SELECT count(*) FROM public.promote_url_imports u
                             JOIN public.importer_pages p ON p.id = u.importer_page_id
                             JOIN public.promote_staged_records sr ON sr.id = u.staged_record_id
                            WHERE p.job_id = p_job_id AND sr.plan = 'hold'
                              AND EXISTS (SELECT 1 FROM unnest(sr.reasons) r WHERE r ILIKE '%duplicate%')),
      'awaiting_review',  (SELECT count(*) FROM public.promote_url_imports u
                             JOIN public.importer_pages p ON p.id = u.importer_page_id
                            WHERE p.job_id = p_job_id AND u.status = 'extracted')
                          + count(*) FILTER (WHERE module = 'service' AND service_id IS NULL AND service_draft IS NOT NULL)
                          + (SELECT count(*) FROM public.radar_candidates rc
                               JOIN public.importer_pages p ON p.radar_candidate_id = rc.id
                              WHERE p.job_id = p_job_id AND rc.status IN ('pending', 'review', 'held')))
      FROM public.importer_pages WHERE job_id = p_job_id);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.importer_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE v_potential jsonb; v_earned jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING errcode = '42501';
  END IF;

  -- Potential: listed placements with a verified price, summed per currency.
  SELECT coalesce(jsonb_object_agg(cur, jsonb_build_object('inventory_value', inv, 'commission', fee, 'listings', n)), '{}'::jsonb)
    INTO v_potential
    FROM (SELECT pr->>'currency' AS cur,
                 sum((pr->>'customer_subtotal')::numeric) AS inv,
                 sum((pr->>'commission_amount')::numeric) AS fee,
                 count(*) AS n
            FROM (SELECT public.promote_price(a.id) AS pr FROM public.advertisements a
                   WHERE a.lifecycle IN ('partner_supplied', 'partner_verified')) x
           WHERE (pr->>'priced')::boolean
           GROUP BY 1) t;

  -- Earned: commission on settled quotes (money actually taken).
  SELECT coalesce(jsonb_object_agg(currency, amt), '{}'::jsonb) INTO v_earned
    FROM (SELECT currency, sum(commission_amount) AS amt
            FROM public.promote_settlements WHERE status <> 'refunded' GROUP BY currency) t;

  RETURN jsonb_build_object(
    'sources', (SELECT coalesce(jsonb_object_agg(relationship, n), '{}'::jsonb)
                  FROM (SELECT relationship, count(*) n FROM public.importer_sources GROUP BY relationship) x),
    'jobs', (SELECT coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
               FROM (SELECT status, count(*) n FROM public.importer_jobs GROUP BY status) x),
    'pages', (SELECT coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                FROM (SELECT status, count(*) n FROM public.importer_pages GROUP BY status) x),
    'listings_by_module', (SELECT coalesce(jsonb_object_agg(module, n), '{}'::jsonb)
                             FROM (SELECT module, count(*) n FROM public.importer_pages
                                    WHERE module IS NOT NULL AND module <> 'none' GROUP BY module) x),
    'placement_drafts', (SELECT coalesce(jsonb_object_agg(u.status, n), '{}'::jsonb)
                           FROM (SELECT status, count(*) n FROM public.promote_url_imports
                                  WHERE importer_page_id IS NOT NULL GROUP BY status) u),
    'published_placements', (SELECT count(*) FROM public.advertisements a
                               JOIN public.promote_staged_records sr ON sr.advert_id = a.id
                               JOIN public.promote_url_imports u ON u.staged_record_id = sr.id
                              WHERE u.importer_page_id IS NOT NULL
                                AND a.lifecycle IN ('partner_supplied', 'partner_verified')),
    'placements_by_country', (SELECT coalesce(jsonb_object_agg(coalesce(country_code, '?'), n), '{}'::jsonb)
                                FROM (SELECT country_code, count(*) n FROM public.advertisements
                                       WHERE lifecycle IN ('partner_supplied', 'partner_verified') GROUP BY country_code) x),
    'placements_request_quote', (SELECT count(*) FROM public.advertisements
                                  WHERE lifecycle IN ('partner_supplied', 'partner_verified') AND rate_amount IS NULL),
    'business_drafts', (SELECT coalesce(jsonb_object_agg(rc.status, n), '{}'::jsonb)
                          FROM (SELECT status, count(*) n FROM public.radar_candidates
                                 WHERE source_key = 'intelligent_importer' GROUP BY status) rc),
    'services_added', (SELECT count(*) FROM public.importer_pages WHERE service_id IS NOT NULL),
    'import_success_rate', (SELECT CASE WHEN count(*) = 0 THEN NULL
                                        ELSE round(count(*) FILTER (WHERE status IN ('fetched', 'routed'))::numeric / count(*), 3) END
                              FROM public.importer_pages WHERE status NOT IN ('queued', 'fetching')),
    'potential', v_potential,
    'earned', v_earned,
    'note', 'Potential = listed placements with a verified price (not revenue). Earned = commission on settled quotes.');
END;
$fn$;

-- ---------------------------------------------------------------------------
-- 8. Background worker tick (pg_cron) and scheduled syncs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.tick_importer()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE v_url text; v_key text; v_anon text; v_id bigint; s record;
BEGIN
  -- Due syncs become jobs (skipped if one is already running for that source).
  FOR s IN SELECT id, sync_schedule FROM public.importer_sources
            WHERE sync_schedule <> 'off' AND relationship <> 'do_not_import'
              AND next_sync_at IS NOT NULL AND next_sync_at <= now()
              AND NOT EXISTS (SELECT 1 FROM public.importer_jobs j
                               WHERE j.source_id = importer_sources.id AND j.status IN ('queued', 'discovering', 'processing'))
  LOOP
    BEGIN
      PERFORM public.importer_start_job(s.id, 'sync', NULL, NULL);
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'tick_importer: sync of % not started: %', s.id, SQLERRM;
    END;
    UPDATE public.importer_sources
       SET next_sync_at = now() + CASE s.sync_schedule WHEN 'weekly' THEN interval '7 days' ELSE interval '1 month' END
     WHERE id = s.id;
  END LOOP;

  -- Re-queue pages a worker left half-done.
  UPDATE public.importer_pages SET status = 'queued'
   WHERE status = 'fetching' AND updated_at < now() - interval '5 minutes';

  IF NOT EXISTS (SELECT 1 FROM public.importer_jobs WHERE status IN ('queued', 'discovering', 'processing')) THEN
    RETURN NULL;
  END IF;

  SELECT value INTO v_url  FROM public.private_config WHERE key = 'importer_endpoint';
  SELECT value INTO v_key  FROM public.private_config WHERE key = 'automation_secret';
  SELECT value INTO v_anon FROM public.private_config WHERE key = 'anon_key';
  IF v_url IS NULL OR v_key IS NULL THEN
    RAISE NOTICE 'tick_importer: importer_endpoint or automation_secret not configured.';
    RETURN NULL;
  END IF;

  SELECT net.http_post(
    url     := v_url,
    body    := '{"action":"work"}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(v_anon, ''),
      'x-automation-key', v_key),
    timeout_milliseconds := 55000
  ) INTO v_id;
  RETURN v_id;
END;
$fn$;

INSERT INTO public.private_config (key, value)
SELECT 'importer_endpoint', replace(value, '/run-workforce', '/intelligent-importer')
  FROM public.private_config WHERE key = 'workforce_endpoint'
ON CONFLICT (key) DO NOTHING;

DO $cron$
BEGIN
  PERFORM cron.unschedule('nowopen-importer-tick')
   WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nowopen-importer-tick');
  PERFORM cron.schedule('nowopen-importer-tick', '*/2 * * * *', 'SELECT public.tick_importer()');
END;
$cron$;

-- ---------------------------------------------------------------------------
-- 9. AI routes on the gateway
-- ---------------------------------------------------------------------------

INSERT INTO public.ai_task_routes (task, department, description, models, max_tokens, effort, daily_budget_usd)
VALUES
  ('importer.classify', 'promote',
   'Intelligent Importer: says what a vendor page is (listing, collection, vendor profile) and which module it belongs to. Low confidence goes to an admin.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 600, 'low', 2),
  ('importer.extract_placement', 'promote',
   'Copies an advertising placement''s facts out of its page. Every value must be on the page or it is dropped.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 2500, 'low', 3),
  ('importer.extract_service', 'promote',
   'Copies a service offer (name, description, published price) out of a vendor page. Grounded in the page.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 800, 'low', 1)
ON CONFLICT (task) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 10. Grants
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.promote_commission_calc(numeric, text, numeric, numeric, numeric, numeric, int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_audit(text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.importer_upsert_source(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_update_source(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_record_agreement(uuid, text, numeric, text, numeric, numeric, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_start_job(uuid, text, text[], int) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_stop_job(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_set_route(uuid[], text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_approve_service(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_publish_placements(uuid[], boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_job_progress(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.importer_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tick_importer() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.promote_commission_calc(numeric, text, numeric, numeric, numeric, numeric, int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.importer_upsert_source(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importer_update_source(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importer_record_agreement(uuid, text, numeric, text, numeric, numeric, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importer_start_job(uuid, text, text[], int) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.importer_stop_job(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importer_set_route(uuid[], text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importer_approve_service(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importer_publish_placements(uuid[], boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importer_job_progress(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importer_overview() TO authenticated;

GRANT SELECT ON public.importer_sources, public.importer_jobs, public.importer_pages TO authenticated;
GRANT ALL ON public.importer_sources, public.importer_jobs, public.importer_pages TO service_role;

COMMIT;
