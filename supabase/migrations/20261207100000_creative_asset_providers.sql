-- Creative asset providers: admin settings for external stock search in
-- NowOpen Create (stage 01a, docs/create-studio-upgrade/STAGE-0-AUDIT-2026-12-07.md).
--
-- One row per provider. The creative-assets edge function reads it with the
-- service role; when this table is absent it uses safe defaults (search on,
-- premium hidden, insert impossible), so the function can ship before this
-- migration is applied.
--
-- insert_enabled is stored now so the rule exists before the feature does:
-- it cannot be true without a recorded licence approval (who decided, when,
-- and a reference to the written confirmation). Stage 01a has no insert path
-- at all; the function reports insertEnabled false whatever this says.
--
-- Provider assets never enter design_assets: that library refuses sources
-- without a licence row on purpose, and this table does not change that.
--
-- Re-runnable.

CREATE TABLE IF NOT EXISTS public.creative_asset_providers (
  provider               text PRIMARY KEY CHECK (provider ~ '^[a-z0-9][a-z0-9-]*$'),
  search_enabled         boolean NOT NULL DEFAULT true,
  enabled_kinds          text[]  NOT NULL DEFAULT ARRAY['photo','vector','psd','icon','video']
                           CHECK (enabled_kinds <@ ARRAY['photo','vector','psd','icon','video']),
  show_premium           boolean NOT NULL DEFAULT false,
  insert_enabled         boolean NOT NULL DEFAULT false,
  licence_approval_ref   text,
  licence_approved_by    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  licence_approved_at    timestamptz,
  notes                  text NOT NULL DEFAULT '',
  updated_by             uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creative_asset_providers_insert_needs_licence CHECK (
    NOT insert_enabled
    OR (licence_approval_ref IS NOT NULL AND btrim(licence_approval_ref) <> ''
        AND licence_approved_by IS NOT NULL AND licence_approved_at IS NOT NULL)
  )
);

COMMENT ON TABLE public.creative_asset_providers IS
  'Admin settings for external stock search in Create. Read by the creative-assets edge function.';
COMMENT ON COLUMN public.creative_asset_providers.insert_enabled IS
  'Placing provider assets into customer designs. Refused without a recorded licence approval.';

ALTER TABLE public.creative_asset_providers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS creative_asset_providers_admin_read ON public.creative_asset_providers;
CREATE POLICY creative_asset_providers_admin_read ON public.creative_asset_providers
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS creative_asset_providers_admin_write ON public.creative_asset_providers;
CREATE POLICY creative_asset_providers_admin_write ON public.creative_asset_providers
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

REVOKE ALL ON public.creative_asset_providers FROM anon;
GRANT SELECT, UPDATE ON public.creative_asset_providers TO authenticated;

INSERT INTO public.creative_asset_providers (provider, notes)
VALUES ('magnific', 'Magnific (formerly Freepik) stock search. Search and preview only until the API licence is confirmed.')
ON CONFLICT (provider) DO NOTHING;
