-- Spotlight Studio: admin-made business features (design doc
-- docs/superpowers/specs/2026-11-20-spotlight-studio-design.md).
--
-- One row per spotlight. Facts, copy, media and design are jsonb because the
-- workspace edits them as documents and their shape will grow; the editor
-- reads them through src/lib/spotlight/types.ts readProject().
--
-- Admin only. Sending a spotlight writes brand_social_* rows, which are all
-- is_admin()-gated, so an editor who could open this would hit a wall at the
-- last step.

CREATE TABLE IF NOT EXISTS public.spotlight_projects (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id      uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  instagram_handle text,
  website_url      text,
  title            text NOT NULL DEFAULT 'Untitled spotlight',
  status           text NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('researching','draft','needs_review','approved','exported','sent','archived')),
  template_key     text NOT NULL DEFAULT 'brand_spotlight',
  facts            jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(facts) = 'object'),
  copy             jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(copy) = 'object'),
  media            jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(media) = 'array'),
  design           jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(design) = 'object'),
  quality          jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(quality) = 'object'),
  approved_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at      timestamptz,
  approval_note    text,
  version          integer NOT NULL DEFAULT 1,
  created_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS spotlight_projects_status_idx ON public.spotlight_projects (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS spotlight_projects_handle_idx ON public.spotlight_projects (lower(instagram_handle));
CREATE INDEX IF NOT EXISTS spotlight_projects_business_idx ON public.spotlight_projects (business_id);

-- Optimistic concurrency: every write bumps the version, and the client
-- updates with .eq('version', expected). Zero rows back = somebody else saved.
CREATE OR REPLACE FUNCTION public.spotlight_projects_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.version := OLD.version + 1;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS spotlight_projects_touch ON public.spotlight_projects;
CREATE TRIGGER spotlight_projects_touch
  BEFORE UPDATE ON public.spotlight_projects
  FOR EACH ROW EXECUTE FUNCTION public.spotlight_projects_touch();

CREATE TABLE IF NOT EXISTS public.spotlight_exports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid NOT NULL REFERENCES public.spotlight_projects(id) ON DELETE CASCADE,
  format       text NOT NULL CHECK (format IN ('portrait','square','story','landscape','pdf','mp4')),
  storage_path text NOT NULL,
  bytes        bigint,
  created_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS spotlight_exports_project_idx ON public.spotlight_exports (project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.spotlight_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.spotlight_projects(id) ON DELETE CASCADE,
  actor_id   uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  action     text NOT NULL,
  detail     jsonb NOT NULL DEFAULT '{}'::jsonb,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS spotlight_events_project_idx ON public.spotlight_events (project_id, at DESC);

ALTER TABLE public.spotlight_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spotlight_exports  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spotlight_events   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage spotlight_projects" ON public.spotlight_projects;
CREATE POLICY "Admins manage spotlight_projects" ON public.spotlight_projects
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins manage spotlight_exports" ON public.spotlight_exports;
CREATE POLICY "Admins manage spotlight_exports" ON public.spotlight_exports
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Events are an audit trail: insert and read, never edit or delete.
DROP POLICY IF EXISTS "Admins read spotlight_events" ON public.spotlight_events;
CREATE POLICY "Admins read spotlight_events" ON public.spotlight_events
  FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "Admins add spotlight_events" ON public.spotlight_events;
CREATE POLICY "Admins add spotlight_events" ON public.spotlight_events
  FOR INSERT TO authenticated WITH CHECK (public.is_admin());
