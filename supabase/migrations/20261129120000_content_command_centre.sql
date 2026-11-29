-- Content Command Centre, phase 1 (29 Nov 2026).
-- Extends Brand Social instead of building a second content system:
--   brand_social_series      the recurring shows (Found It on NowOpen, Ask Africa, ...)
--   brand_social_production  one production record per content row: stage, owner, deadline, script, shots
--   brand_social_consents    who agreed to appear or be featured, for what, and how they said yes
-- Publishing still goes only through brand_social_content.status = 'approved' and its guard;
-- a production stage never approves or publishes anything by itself.
-- Schema only: seed rows (series, consent 001) are loaded separately.

CREATE TABLE IF NOT EXISTS public.brand_social_series (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug             text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  name             text NOT NULL,
  department       text NOT NULL,
  description      text NOT NULL,
  audience         text,
  objective        text,
  format           text,
  duration         text,
  hook_templates   text[] NOT NULL DEFAULT '{}',
  script_structure text,
  cta_options      text[] NOT NULL DEFAULT '{}',
  production_needs text,
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.brand_social_content
  ADD COLUMN IF NOT EXISTS series_id  uuid REFERENCES public.brand_social_series(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS week_no    smallint CHECK (week_no BETWEEN 1 AND 60),
  ADD COLUMN IF NOT EXISTS department text;
CREATE INDEX IF NOT EXISTS idx_brand_social_content_series ON public.brand_social_content (series_id, planned_at);

CREATE TABLE IF NOT EXISTS public.brand_social_consents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind         text NOT NULL CHECK (kind IN ('presenter','business_owner','customer','creator','street_guest','other')),
  person_name  text NOT NULL,
  handle       text,
  business_id  uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  content_id   uuid REFERENCES public.brand_social_content(id) ON DELETE SET NULL,
  scope        text NOT NULL,              -- what they agreed to
  excludes     text,                       -- what they did NOT agree to (e.g. AI likeness)
  evidence     text NOT NULL,              -- how the yes was given and where the proof is kept
  given_at     timestamptz NOT NULL,
  withdrawn_at timestamptz,
  recorded_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (withdrawn_at IS NULL OR withdrawn_at >= given_at)
);
CREATE INDEX IF NOT EXISTS idx_brand_social_consents_business ON public.brand_social_consents (business_id);
CREATE INDEX IF NOT EXISTS idx_brand_social_consents_content ON public.brand_social_consents (content_id);

CREATE TABLE IF NOT EXISTS public.brand_social_production (
  content_id     uuid PRIMARY KEY REFERENCES public.brand_social_content(id) ON DELETE CASCADE,
  stage          text NOT NULL DEFAULT 'idea' CHECK (stage IN (
                   'idea','research','concept_approved','script_writing','script_approved','production_ready',
                   'recording','editing','internal_review','business_approval','final_approval',
                   'scheduled','published','analysis_complete')),
  owner_id       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  owner_name     text,
  deadline       date,
  presenter_mode text,
  script         text,
  shot_list      text,
  broll          text,
  onscreen_text  text,
  edit_notes     text,
  thumbnail      text,
  asset_needs    text,
  consent_needs  text,
  business_id    uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  shoot_batch    smallint,
  shoot_by       date,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_brand_social_production_stage ON public.brand_social_production (stage, deadline);

CREATE OR REPLACE FUNCTION public.touch_brand_social_cc()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_touch_brand_social_series ON public.brand_social_series;
CREATE TRIGGER trg_touch_brand_social_series BEFORE UPDATE ON public.brand_social_series
  FOR EACH ROW EXECUTE FUNCTION public.touch_brand_social_cc();
DROP TRIGGER IF EXISTS trg_touch_brand_social_production ON public.brand_social_production;
CREATE TRIGGER trg_touch_brand_social_production BEFORE UPDATE ON public.brand_social_production
  FOR EACH ROW EXECUTE FUNCTION public.touch_brand_social_cc();

-- Admins only, same as every other brand_social table.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['brand_social_series','brand_social_consents','brand_social_production'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "Admins manage %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "Admins manage %s" ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t, t);
  END LOOP;
END $$;
