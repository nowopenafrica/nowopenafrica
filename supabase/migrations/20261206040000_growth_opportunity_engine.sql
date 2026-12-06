-- NowOpen Africa: Global Growth Engine, phase 1 (6 Dec 2026).
--
-- The opportunity engine: funding, investors, sponsors, partners, media and events in one
-- pipeline, a verified company-facts repository that every proposal must draw from, and a
-- founder approval queue that nothing outward-facing can skip.
--
-- Reused, not rebuilt: volunteers and applicants stay in os_form_applications, the AI workforce
-- in os_workforce / workforce_runs, press items in os_press, social content in brand_social_*,
-- the tour in tour_*. This migration adds only what nothing else holds:
--
--   growth_facts               the facts proposals may use; each one verified by a person, or measured live
--   growth_opportunities       every funding / investor / sponsor / partner / media / event opportunity
--   growth_opportunity_events  the audit trail: who moved what, when, and why (written by triggers)
--   growth_actions             tasks and the founder approval queue in one table
--   growth_daily_sweep()       deterministic daily job: closes passed deadlines, asks for re-checks, alerts
--   growth_briefing()          the founder's daily briefing, computed from rows
--
-- Rules enforced in the database, not only in the UI:
--   * An opportunity can be marked open, upcoming or rolling only with an http(s) source and the
--     date somebody checked it. Recycled lists and say-so stay 'unverified'.
--   * A fit score needs its reasoning; an estimated value is flagged as an estimate.
--   * 'won' needs an outcome note (what was actually secured), never just a stage change.
--   * Moving an opportunity to submitted or contacted needs an APPROVED action on it.
--   * Outreach, submissions, publishing, spending and contracts always need approval, and only a
--     signed-in admin can approve. The service role (agents, cron) can propose but never approve.
--   * A fact is 'verified' only with a value, a source and the admin who verified it.
--   * Admins only (is_admin()). Investor, sponsor and relationship data is never public.
--
-- Comments in this file use -- only: Postgres block comments nest.

-- 0 ── helpers ───────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.growth_lagos_today()
RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'Africa/Lagos')::date;
$$;

CREATE OR REPLACE FUNCTION public.growth_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- 1 ── verified company facts ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.growth_facts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key          text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9_.]+$'),
  label        text NOT NULL CHECK (length(btrim(label)) > 0),
  category     text NOT NULL CHECK (category IN (
                 'company', 'founder', 'product', 'traction', 'financial', 'impact', 'market', 'legal', 'team')),
  value        text NOT NULL DEFAULT '',
  status       text NOT NULL DEFAULT 'needs_founder'
                 CHECK (status IN ('needs_founder', 'verified', 'retired')),
  source       text NOT NULL DEFAULT '',
  sensitive    boolean NOT NULL DEFAULT false,
  verified_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_at  timestamptz,
  sort         smallint NOT NULL DEFAULT 100,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT growth_fact_verified_is_backed CHECK (
    status <> 'verified'
    OR (length(btrim(value)) > 0 AND length(btrim(source)) > 0
        AND verified_at IS NOT NULL AND verified_by IS NOT NULL))
);

-- A fact goes back to needs_founder when its value changes after verification, so an edited
-- number is never carried forward under someone else's sign-off.
CREATE OR REPLACE FUNCTION public.growth_fact_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'verified' AND NEW.status = 'verified'
     AND (NEW.value IS DISTINCT FROM OLD.value OR NEW.source IS DISTINCT FROM OLD.source)
     AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at THEN
    NEW.status := 'needs_founder';
    NEW.verified_at := NULL;
    NEW.verified_by := NULL;
  END IF;
  IF NEW.status = 'verified' AND (TG_OP = 'INSERT' OR OLD.status <> 'verified'
       OR NEW.verified_at IS DISTINCT FROM OLD.verified_at) THEN
    IF auth.uid() IS NULL OR NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only a signed-in admin can verify a company fact'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.verified_by := auth.uid();
    NEW.verified_at := coalesce(NEW.verified_at, now());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_growth_fact_guard ON public.growth_facts;
CREATE TRIGGER trg_growth_fact_guard BEFORE INSERT OR UPDATE ON public.growth_facts
  FOR EACH ROW EXECUTE FUNCTION public.growth_fact_guard();
DROP TRIGGER IF EXISTS trg_growth_facts_touch ON public.growth_facts;
CREATE TRIGGER trg_growth_facts_touch BEFORE UPDATE ON public.growth_facts
  FOR EACH ROW EXECUTE FUNCTION public.growth_touch_updated_at();

-- The questions every application asks. Values are deliberately EMPTY: the founder answers them.
-- Nothing below is a fact until a signed-in admin verifies it.
INSERT INTO public.growth_facts (key, label, category, sensitive, sort) VALUES
  ('company.legal_name',        'Registered company name',                          'company',   false, 10),
  ('company.registration',      'Registration number and country (e.g. CAC RC number)', 'legal',  false, 11),
  ('company.founded',           'Year founded',                                     'company',   false, 12),
  ('company.headquarters',      'Headquarters city and country',                    'company',   false, 13),
  ('company.website',           'Website',                                          'company',   false, 14),
  ('company.one_liner',         'One-sentence description',                         'product',   false, 20),
  ('company.mission',           'Mission',                                          'company',   false, 21),
  ('product.pillars',           'What the Business, Advertise and Media pillars each do', 'product', false, 22),
  ('product.business_model',    'How NowOpen makes money (plans, credits, promotion)', 'product', false, 23),
  ('founder.names',             'Founder name(s) and roles',                        'founder',   false, 30),
  ('founder.bio',               'Founder biography (approved wording)',             'founder',   false, 31),
  ('team.size',                 'Team size (full-time, part-time, contractors)',    'team',      false, 32),
  ('financial.revenue_to_date', 'Revenue to date, with the period and currency',    'financial', true,  40),
  ('financial.funding_raised',  'Funding raised to date (amount, type, from whom)',  'financial', true,  41),
  ('financial.monthly_burn',    'Monthly costs',                                    'financial', true,  42),
  ('financial.ask',             'Current raise or funding ask, and its use',        'financial', true,  43),
  ('traction.paying_customers', 'Paying customers (count and period)',              'traction',  true,  50),
  ('traction.partnerships',     'Signed partnerships (names only if signed and public)', 'traction', false, 51),
  ('impact.statement',          'Impact statement (who benefits and how it is measured)', 'impact', false, 60),
  ('market.problem',            'The problem, in the founder''s words',             'market',    false, 61),
  ('market.size',               'Market size, with its source',                     'market',    false, 62),
  ('legal.tax_id',              'Tax identification (where an application asks)',   'legal',     true,  70)
ON CONFLICT (key) DO NOTHING;

-- Facts measured from production rows, recomputed on every call. Labels say exactly what is
-- counted so nobody reads "directory listings" as "businesses using NowOpen".
CREATE OR REPLACE FUNCTION public.growth_live_facts()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- coalesce: a NULL here would skip the IF and let the caller through.
  IF NOT coalesce(public.is_admin() OR auth.role() = 'service_role', false) THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN jsonb_build_object(
    'as_of', now(),
    'facts', jsonb_build_array(
      jsonb_build_object('key', 'live.directory_listings',
        'label', 'Open directory listings (most imported from public sources, not signed up by the business)',
        'value', (SELECT count(*) FROM public.businesses WHERE status = 'open')),
      jsonb_build_object('key', 'live.claimed_listings',
        'label', 'Listings claimed by their owner',
        'value', (SELECT count(*) FROM public.businesses WHERE status = 'open' AND claim_status = 'claimed')),
      jsonb_build_object('key', 'live.user_accounts',
        'label', 'Registered user accounts',
        'value', (SELECT count(*) FROM public.users))
    ));
END;
$$;
REVOKE ALL ON FUNCTION public.growth_live_facts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.growth_live_facts() TO authenticated, service_role;

-- 2 ── opportunities ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.growth_opportunities (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind                 text NOT NULL CHECK (kind IN (
                         'funding', 'investor', 'sponsor', 'partner', 'media', 'event', 'community')),
  -- Funding detail: what kind of money or support it is.
  instrument           text NOT NULL DEFAULT 'unknown' CHECK (instrument IN (
                         'grant', 'equity', 'debt', 'prize', 'sponsorship', 'in_kind', 'credits',
                         'programme', 'mixed', 'unknown')),
  title                text NOT NULL CHECK (length(btrim(title)) > 0),
  organisation         text NOT NULL CHECK (length(btrim(organisation)) > 0),
  summary              text NOT NULL DEFAULT '',
  official_url         text NOT NULL DEFAULT '' CHECK (official_url = '' OR official_url ~* '^https?://'),
  apply_url            text NOT NULL DEFAULT '' CHECK (apply_url = '' OR apply_url ~* '^https?://'),
  source_url           text NOT NULL DEFAULT '' CHECK (source_url = '' OR source_url ~* '^https?://'),
  source_checked_at    timestamptz,
  source_note          text NOT NULL DEFAULT '',
  -- Value: benefit is free text ("$25k credits + mentoring"); amounts only when the source states them.
  benefit              text NOT NULL DEFAULT '',
  amount_min           numeric CHECK (amount_min IS NULL OR amount_min >= 0),
  amount_max           numeric CHECK (amount_max IS NULL OR amount_max >= 0),
  currency             char(3) CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  -- Our own guess of what it is worth to us; always an estimate, never shown as a result.
  estimated_value      numeric CHECK (estimated_value IS NULL OR estimated_value >= 0),
  estimate_basis       text NOT NULL DEFAULT '',
  -- Fit
  geography            text[] NOT NULL DEFAULT '{}',
  sectors              text[] NOT NULL DEFAULT '{}',
  stage_fit            text NOT NULL DEFAULT '',
  eligibility          text NOT NULL DEFAULT '',
  eligibility_verdict  text NOT NULL DEFAULT 'unknown'
                         CHECK (eligibility_verdict IN ('unknown', 'eligible', 'likely', 'unlikely', 'ineligible')),
  required_docs        text[] NOT NULL DEFAULT '{}',
  fit_score            smallint CHECK (fit_score IS NULL OR fit_score BETWEEN 0 AND 100),
  fit_reasoning        text NOT NULL DEFAULT '',
  -- Timing
  opens_on             date,
  deadline             date,
  rolling              boolean NOT NULL DEFAULT false,
  availability         text NOT NULL DEFAULT 'unverified' CHECK (availability IN (
                         'unverified', 'upcoming', 'open', 'rolling', 'closed', 'discontinued')),
  -- Pipeline
  stage                text NOT NULL DEFAULT 'discovered' CHECK (stage IN (
                         'discovered', 'qualified', 'researched', 'intro_needed', 'preparing',
                         'awaiting_approval', 'approved', 'submitted', 'contacted', 'meeting',
                         'due_diligence', 'negotiation', 'won', 'lost', 'declined', 'not_eligible', 'withdrawn')),
  priority             smallint NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 3),
  -- Relationship (public professional channels only)
  contact_name         text NOT NULL DEFAULT '',
  contact_channel      text NOT NULL DEFAULT '',
  introduction_path    text NOT NULL DEFAULT '',
  next_action          text NOT NULL DEFAULT '',
  next_action_due      date,
  -- Outcome (actuals, never estimates)
  outcome_note         text NOT NULL DEFAULT '',
  outcome_value        numeric CHECK (outcome_value IS NULL OR outcome_value >= 0),
  outcome_currency     char(3) CHECK (outcome_currency IS NULL OR outcome_currency ~ '^[A-Z]{3}$'),
  -- Provenance
  discovered_by        text NOT NULL DEFAULT 'founder',
  notes                text NOT NULL DEFAULT '',
  dedupe_key           text GENERATED ALWAYS AS (
                         lower(regexp_replace(btrim(organisation) || '|' || btrim(title), '\s+', ' ', 'g'))) STORED,
  created_by           uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT growth_opp_dedupe UNIQUE (kind, dedupe_key),
  CONSTRAINT growth_opp_amounts CHECK (amount_min IS NULL OR amount_max IS NULL OR amount_max >= amount_min),
  CONSTRAINT growth_opp_amount_currency CHECK (
    (amount_min IS NULL AND amount_max IS NULL) OR currency IS NOT NULL),
  CONSTRAINT growth_opp_dates CHECK (opens_on IS NULL OR deadline IS NULL OR deadline >= opens_on),
  -- Open / upcoming / rolling is a claim about the world: it needs a source and the date it was checked.
  CONSTRAINT growth_opp_availability_sourced CHECK (
    availability NOT IN ('open', 'upcoming', 'rolling')
    OR (source_url ~* '^https?://' AND source_checked_at IS NOT NULL)),
  CONSTRAINT growth_opp_fit_explained CHECK (
    fit_score IS NULL OR length(btrim(fit_reasoning)) > 0),
  CONSTRAINT growth_opp_estimate_explained CHECK (
    estimated_value IS NULL OR length(btrim(estimate_basis)) > 0),
  CONSTRAINT growth_opp_won_has_outcome CHECK (
    stage <> 'won' OR length(btrim(outcome_note)) > 0)
);

CREATE INDEX IF NOT EXISTS growth_opp_kind_stage_idx ON public.growth_opportunities (kind, stage);
CREATE INDEX IF NOT EXISTS growth_opp_deadline_idx ON public.growth_opportunities (deadline) WHERE deadline IS NOT NULL;

DROP TRIGGER IF EXISTS trg_growth_opportunities_touch ON public.growth_opportunities;
CREATE TRIGGER trg_growth_opportunities_touch BEFORE UPDATE ON public.growth_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.growth_touch_updated_at();

-- 3 ── audit trail ───────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.growth_opportunity_events (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  opportunity_id  uuid REFERENCES public.growth_opportunities(id) ON DELETE CASCADE,
  action_id       uuid,
  kind            text NOT NULL CHECK (kind IN (
                    'created', 'stage', 'availability', 'action', 'sweep', 'deadline_alert', 'note')),
  from_value      text,
  to_value        text,
  note            text NOT NULL DEFAULT '',
  actor           uuid DEFAULT auth.uid(),
  actor_role      text NOT NULL DEFAULT coalesce(auth.role(), 'unknown'),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS growth_events_opp_idx ON public.growth_opportunity_events (opportunity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS growth_events_created_idx ON public.growth_opportunity_events (created_at DESC);

CREATE OR REPLACE FUNCTION public.growth_opportunity_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.growth_opportunity_events (opportunity_id, kind, to_value, note)
    VALUES (NEW.id, 'created', NEW.stage, 'by ' || NEW.discovered_by);
    RETURN NEW;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.growth_opportunity_events (opportunity_id, kind, from_value, to_value)
    VALUES (NEW.id, 'stage', OLD.stage, NEW.stage);
  END IF;
  IF NEW.availability IS DISTINCT FROM OLD.availability THEN
    INSERT INTO public.growth_opportunity_events (opportunity_id, kind, from_value, to_value)
    VALUES (NEW.id, 'availability', OLD.availability, NEW.availability);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_growth_opportunity_log ON public.growth_opportunities;
CREATE TRIGGER trg_growth_opportunity_log AFTER INSERT OR UPDATE OF stage, availability ON public.growth_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.growth_opportunity_log();

-- 4 ── actions: tasks + founder approval queue ───────────────────────────────────────────────────
-- The one definition of "outward or costly": used by the generated column and the guard trigger.
CREATE OR REPLACE FUNCTION public.growth_action_needs_approval(p_kind text, p_cost numeric)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_kind IN ('outreach', 'submit_application', 'publish', 'spend', 'contract')
         OR coalesce(p_cost, 0) > 0;
$$;

CREATE TABLE IF NOT EXISTS public.growth_actions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id     uuid REFERENCES public.growth_opportunities(id) ON DELETE CASCADE,
  kind               text NOT NULL CHECK (kind IN (
                       'research', 'verify', 'prepare_document', 'outreach', 'submit_application',
                       'follow_up', 'meeting', 'publish', 'spend', 'contract', 'other')),
  title              text NOT NULL CHECK (length(btrim(title)) > 0),
  description        text NOT NULL DEFAULT '',
  reason             text NOT NULL DEFAULT '',
  expected_benefit   text NOT NULL DEFAULT '',
  risks              text NOT NULL DEFAULT '',
  evidence           text[] NOT NULL DEFAULT '{}',
  cost_estimate      numeric CHECK (cost_estimate IS NULL OR cost_estimate >= 0),
  cost_currency      char(3) CHECK (cost_currency IS NULL OR cost_currency ~ '^[A-Z]{3}$'),
  -- Draft content (an email, an application answer, a proposal) waiting for the founder.
  payload            jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- 1 observe, 2 prepare, 3 execute approved, 4 limited autonomous.
  autonomy_level     smallint NOT NULL DEFAULT 2 CHECK (autonomy_level BETWEEN 1 AND 4),
  requires_approval  boolean GENERATED ALWAYS AS (
                       public.growth_action_needs_approval(kind, cost_estimate)) STORED,
  proposed_by        text NOT NULL DEFAULT 'founder',
  status             text NOT NULL DEFAULT 'proposed' CHECK (status IN (
                       'proposed', 'approved', 'rejected', 'deferred', 'done', 'cancelled')),
  due_on             date,
  deferred_until     date,
  decided_by         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at         timestamptz,
  decision_note      text NOT NULL DEFAULT '',
  done_at            timestamptz,
  created_by         uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT growth_action_cost_currency CHECK (cost_estimate IS NULL OR cost_currency IS NOT NULL),
  CONSTRAINT growth_action_deferred_dated CHECK (status <> 'deferred' OR deferred_until IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS growth_actions_status_idx ON public.growth_actions (status, due_on);
CREATE INDEX IF NOT EXISTS growth_actions_opp_idx ON public.growth_actions (opportunity_id);

CREATE OR REPLACE FUNCTION public.growth_action_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  old_status text := CASE WHEN TG_OP = 'UPDATE' THEN OLD.status ELSE NULL END;
BEGIN
  -- A decision is a person's: only a signed-in admin approves, rejects or defers.
  IF NEW.status IN ('approved', 'rejected', 'deferred') AND NEW.status IS DISTINCT FROM old_status THEN
    IF auth.uid() IS NULL OR NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only a signed-in admin can approve, reject or defer a growth action'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.decided_by := auth.uid();
    NEW.decided_at := now();
  END IF;
  -- An action that needs approval cannot be marked done without one.
  IF NEW.status = 'done' AND NEW.status IS DISTINCT FROM old_status THEN
    -- Generated columns are not computed yet in a BEFORE trigger, so derive it here.
    IF public.growth_action_needs_approval(NEW.kind, NEW.cost_estimate)
       AND coalesce(old_status, '') <> 'approved' THEN
      RAISE EXCEPTION 'This action needs founder approval before it can be done'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.done_at := now();
  END IF;
  -- Editing the substance of an approved action withdraws the approval.
  IF TG_OP = 'UPDATE' AND OLD.status = 'approved' AND NEW.status = 'approved'
     AND (NEW.payload IS DISTINCT FROM OLD.payload OR NEW.kind IS DISTINCT FROM OLD.kind
          OR NEW.cost_estimate IS DISTINCT FROM OLD.cost_estimate) THEN
    NEW.status := 'proposed';
    NEW.decided_by := NULL;
    NEW.decided_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_growth_action_guard ON public.growth_actions;
CREATE TRIGGER trg_growth_action_guard BEFORE INSERT OR UPDATE ON public.growth_actions
  FOR EACH ROW EXECUTE FUNCTION public.growth_action_guard();
DROP TRIGGER IF EXISTS trg_growth_actions_touch ON public.growth_actions;
CREATE TRIGGER trg_growth_actions_touch BEFORE UPDATE ON public.growth_actions
  FOR EACH ROW EXECUTE FUNCTION public.growth_touch_updated_at();

CREATE OR REPLACE FUNCTION public.growth_action_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.growth_opportunity_events (opportunity_id, action_id, kind, from_value, to_value, note)
    VALUES (NEW.opportunity_id, NEW.id, 'action',
            CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status,
            NEW.kind || ': ' || left(NEW.title, 120));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_growth_action_log ON public.growth_actions;
CREATE TRIGGER trg_growth_action_log AFTER INSERT OR UPDATE OF status ON public.growth_actions
  FOR EACH ROW EXECUTE FUNCTION public.growth_action_log();

-- An opportunity reaches submitted / contacted only behind an approved (or done) outward action.
CREATE OR REPLACE FUNCTION public.growth_opportunity_stage_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.stage IN ('submitted', 'contacted')
     AND (TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.growth_actions a
      WHERE a.opportunity_id = NEW.id
        AND a.kind IN ('outreach', 'submit_application', 'follow_up', 'meeting')
        AND a.status IN ('approved', 'done')
        AND a.decided_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Record an approved outreach or submission action before marking this %', NEW.stage
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_growth_opportunity_stage_guard ON public.growth_opportunities;
CREATE TRIGGER trg_growth_opportunity_stage_guard BEFORE INSERT OR UPDATE OF stage ON public.growth_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.growth_opportunity_stage_guard();

-- 5 ── RLS: admins only ──────────────────────────────────────────────────────────────────────────
ALTER TABLE public.growth_facts              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_opportunities      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_opportunity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.growth_actions            ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS growth_facts_admin ON public.growth_facts;
CREATE POLICY growth_facts_admin ON public.growth_facts
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS growth_opportunities_admin ON public.growth_opportunities;
CREATE POLICY growth_opportunities_admin ON public.growth_opportunities
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS growth_actions_admin ON public.growth_actions;
CREATE POLICY growth_actions_admin ON public.growth_actions
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
-- The audit trail is read-only to admins; only the SECURITY DEFINER triggers and the sweep write it.
DROP POLICY IF EXISTS growth_events_admin_read ON public.growth_opportunity_events;
CREATE POLICY growth_events_admin_read ON public.growth_opportunity_events
  FOR SELECT TO authenticated USING (public.is_admin());

REVOKE ALL ON public.growth_facts, public.growth_opportunities, public.growth_actions,
  public.growth_opportunity_events FROM anon;

-- 6 ── daily sweep (deterministic, no AI) ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.growth_daily_sweep()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  today     date := public.growth_lagos_today();
  n_closed  int := 0;
  n_recheck int := 0;
  n_opened  int := 0;
  n_alerts  int := 0;
  r         record;
BEGIN
  -- pg_cron has no JWT (auth.role() is null); API callers must be the service role or an admin.
  -- Never guard on current_user here: inside SECURITY DEFINER it is always the owner.
  IF NOT (auth.role() IS NULL OR auth.role() = 'service_role' OR public.is_admin()) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- a) Deadlines that have passed close the opportunity. Never reopened automatically.
  FOR r IN
    SELECT id FROM public.growth_opportunities
    WHERE availability IN ('open', 'upcoming') AND deadline IS NOT NULL AND deadline < today
  LOOP
    UPDATE public.growth_opportunities SET availability = 'closed' WHERE id = r.id;
    INSERT INTO public.growth_opportunity_events (opportunity_id, kind, note)
    VALUES (r.id, 'sweep', 'Deadline passed; marked closed');
    n_closed := n_closed + 1;
  END LOOP;

  -- b) Upcoming programmes whose opening date has come: ask a person to confirm they opened.
  --    The sweep never marks anything open itself.
  FOR r IN
    SELECT o.id, o.title FROM public.growth_opportunities o
    WHERE o.availability = 'upcoming' AND o.opens_on IS NOT NULL AND o.opens_on <= today
      AND NOT EXISTS (SELECT 1 FROM public.growth_actions a
                      WHERE a.opportunity_id = o.id AND a.kind = 'verify'
                        AND a.status IN ('proposed', 'approved', 'deferred'))
  LOOP
    INSERT INTO public.growth_actions (opportunity_id, kind, title, reason, proposed_by, autonomy_level, due_on)
    VALUES (r.id, 'verify', 'Confirm on the official page that "' || left(r.title, 80) || '" has opened',
            'Its opening date has passed. Check the source before marking it open.', 'growth_sweep', 1, today);
    n_opened := n_opened + 1;
  END LOOP;

  -- c) Live claims older than 30 days get a re-check task.
  FOR r IN
    SELECT o.id, o.title FROM public.growth_opportunities o
    WHERE o.availability IN ('open', 'upcoming', 'rolling')
      AND o.source_checked_at < now() - interval '30 days'
      AND o.stage NOT IN ('won', 'lost', 'declined', 'not_eligible', 'withdrawn')
      AND NOT EXISTS (SELECT 1 FROM public.growth_actions a
                      WHERE a.opportunity_id = o.id AND a.kind = 'verify'
                        AND a.status IN ('proposed', 'approved', 'deferred'))
  LOOP
    INSERT INTO public.growth_actions (opportunity_id, kind, title, reason, proposed_by, autonomy_level, due_on)
    VALUES (r.id, 'verify', 'Re-check "' || left(r.title, 80) || '" on its official source',
            'Last checked more than 30 days ago; eligibility, dates or status may have changed.',
            'growth_sweep', 1, today + 3);
    n_recheck := n_recheck + 1;
  END LOOP;

  -- d) Deadlines inside 14 days on live, unsubmitted opportunities: one alert per opportunity per week.
  FOR r IN
    SELECT o.id, o.title, o.organisation, o.deadline FROM public.growth_opportunities o
    WHERE o.availability IN ('open', 'rolling') AND o.deadline BETWEEN today AND today + 14
      AND o.stage IN ('discovered', 'qualified', 'researched', 'intro_needed', 'preparing',
                      'awaiting_approval', 'approved')
      AND NOT EXISTS (SELECT 1 FROM public.growth_opportunity_events e
                      WHERE e.opportunity_id = o.id AND e.kind = 'deadline_alert'
                        AND e.created_at > now() - interval '6 days')
  LOOP
    INSERT INTO public.notifications (user_id, title, body, type, link)
    SELECT u.id,
           'Deadline in ' || (r.deadline - today) || ' days',
           format('%s (%s) closes on %s and has not been submitted.', r.title, r.organisation,
                  to_char(r.deadline, 'DD Mon YYYY')),
           'growth', '/admin-creator?section=growth-engine'
    FROM public.users u WHERE u.role = 'admin';
    INSERT INTO public.growth_opportunity_events (opportunity_id, kind, note)
    VALUES (r.id, 'deadline_alert', 'Closes ' || r.deadline);
    n_alerts := n_alerts + 1;
  END LOOP;

  INSERT INTO public.growth_opportunity_events (kind, note)
  VALUES ('sweep', format('closed %s, confirm-opened %s, re-check %s, deadline alerts %s',
                          n_closed, n_opened, n_recheck, n_alerts));

  RETURN jsonb_build_object('closed', n_closed, 'confirm_opened', n_opened,
                            'recheck', n_recheck, 'deadline_alerts', n_alerts);
END;
$$;
REVOKE ALL ON FUNCTION public.growth_daily_sweep() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.growth_daily_sweep() TO authenticated, service_role;

SELECT cron.unschedule('nowopen-growth-daily-sweep')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nowopen-growth-daily-sweep');
SELECT cron.schedule('nowopen-growth-daily-sweep', '15 5 * * *',
  $cron$select public.growth_daily_sweep();$cron$);

-- 7 ── founder briefing ──────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.growth_briefing()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  today date := public.growth_lagos_today();
  active_stages text[] := ARRAY['discovered', 'qualified', 'researched', 'intro_needed', 'preparing',
                                'awaiting_approval', 'approved', 'submitted', 'contacted', 'meeting',
                                'due_diligence', 'negotiation'];
BEGIN
  -- coalesce: a NULL here would skip the IF and let the caller through.
  IF NOT coalesce(public.is_admin() OR auth.role() = 'service_role', false) THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN jsonb_build_object(
    'date', today,
    -- 1. What progressed yesterday
    'progressed', coalesce((
      SELECT jsonb_agg(jsonb_build_object('title', o.title, 'from', e.from_value, 'to', e.to_value, 'at', e.created_at)
                       ORDER BY e.created_at DESC)
      FROM public.growth_opportunity_events e JOIN public.growth_opportunities o ON o.id = e.opportunity_id
      WHERE e.kind = 'stage' AND e.created_at >= now() - interval '1 day'), '[]'::jsonb),
    -- 2. What was discovered
    'discovered', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'title', title, 'organisation', organisation,
                                          'availability', availability) ORDER BY created_at DESC)
      FROM public.growth_opportunities WHERE created_at >= now() - interval '1 day'), '[]'::jsonb),
    -- 3. Highest-value opportunity today: best fit, verified live, soonest deadline
    'top', (
      SELECT jsonb_build_object('id', id, 'title', title, 'organisation', organisation, 'fit_score', fit_score,
                                'fit_reasoning', fit_reasoning, 'deadline', deadline, 'next_action', next_action)
      FROM public.growth_opportunities
      WHERE stage = ANY (active_stages) AND availability IN ('open', 'rolling')
        AND eligibility_verdict NOT IN ('ineligible', 'unlikely')
      ORDER BY fit_score DESC NULLS LAST, deadline ASC NULLS LAST, priority ASC
      LIMIT 1),
    -- 4. Waiting for founder approval
    'awaiting_approval', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'title', a.title,
                                          'opportunity', o.title, 'proposed_by', a.proposed_by) ORDER BY a.created_at)
      FROM public.growth_actions a LEFT JOIN public.growth_opportunities o ON o.id = a.opportunity_id
      WHERE a.status = 'proposed' AND a.requires_approval), '[]'::jsonb),
    -- 5. Blocked: overdue actions and facts the founder still has to supply
    'overdue_actions', (SELECT count(*) FROM public.growth_actions
                        WHERE status IN ('proposed', 'approved') AND due_on < today),
    'facts_needed', (SELECT count(*) FROM public.growth_facts WHERE status = 'needs_founder'),
    -- 6. Needs a human relationship: intros and meetings
    'relationship_work', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title, 'organisation', organisation, 'stage', stage,
                                          'introduction_path', introduction_path))
      FROM public.growth_opportunities WHERE stage IN ('intro_needed', 'meeting', 'negotiation')), '[]'::jsonb),
    -- 7. Next: deadlines in the coming 21 days
    'deadlines', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title, 'organisation', organisation,
                                          'deadline', deadline, 'stage', stage) ORDER BY deadline)
      FROM public.growth_opportunities
      WHERE deadline BETWEEN today AND today + 21 AND stage = ANY (active_stages)
        AND availability IN ('open', 'rolling', 'upcoming')), '[]'::jsonb),
    -- 8. Measurable results: actuals only, by currency. Estimates are reported apart.
    'won', coalesce((
      SELECT jsonb_agg(jsonb_build_object('currency', outcome_currency, 'total', total, 'count', n))
      FROM (SELECT outcome_currency, sum(outcome_value) total, count(*) n
            FROM public.growth_opportunities WHERE stage = 'won' GROUP BY 1) w), '[]'::jsonb),
    'pipeline', coalesce((
      SELECT jsonb_object_agg(kind, stages) FROM (
        SELECT kind, jsonb_object_agg(stage, n) stages
        FROM (SELECT kind, stage, count(*) n FROM public.growth_opportunities GROUP BY 1, 2) s GROUP BY kind) k),
      '{}'::jsonb),
    'last_sweep', (SELECT max(created_at) FROM public.growth_opportunity_events
                   WHERE kind = 'sweep' AND opportunity_id IS NULL)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.growth_briefing() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.growth_briefing() TO authenticated, service_role;
