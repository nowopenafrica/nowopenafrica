-- NowOpen Creative Atlas: the creative taxonomy, specifications and request
-- intelligence for NowOpen Create (docs/creative-atlas/ARCHITECTURE.md).
--
-- One adjacency table holds all five levels (family, category, subcategory,
-- type, variation) instead of five near-identical tables. Specifications,
-- request examples, relations, fields and service pairs hang off it.
--
-- Content is NOT written here. The master data lives in src/lib/atlas and is
-- loaded by the generated seed file supabase/seed/creative_atlas_seed.sql,
-- which only inserts rows that are missing (ON CONFLICT DO NOTHING), so a
-- re-run never overwrites an admin's edit.
--
-- Security: everyone may read PUBLISHED rows; drafts, suggestions, search
-- misses and the audit log are admin-only; every write is is_admin(). AI may
-- only write to creative_atlas_suggestions, and only through admin review is
-- anything published.
--
-- Backward compatible: design_templates gains a NULLABLE atlas_type_key, so
-- existing templates and requests keep working unchanged.
--
-- Re-runnable.

-- ── Nodes (levels 1–5) ──────────────────────────────────────────────────
-- array_to_string is only STABLE, so a generated column cannot call it directly.
CREATE OR REPLACE FUNCTION public.creative_atlas_join(text[])
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT coalesce(array_to_string($1, ' '), '') $$;

CREATE TABLE IF NOT EXISTS public.creative_atlas_nodes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key             text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*){0,4}$'),
  slug            text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  level           smallint NOT NULL CHECK (level BETWEEN 1 AND 5),
  parent_id       uuid REFERENCES public.creative_atlas_nodes(id) ON DELETE RESTRICT,
  name            text NOT NULL CHECK (btrim(name) <> ''),
  description     text NOT NULL DEFAULT '',
  letter          text,
  aka             text[] NOT NULL DEFAULT '{}',
  uses            text[] NOT NULL DEFAULT '{}',
  industries      text[] NOT NULL DEFAULT '{}',
  platforms       text[] NOT NULL DEFAULT '{}',
  medium          text CHECK (medium IS NULL OR medium IN ('screen','document','print','large-format','spatial','packaging','textile','motion','video','photo','audio','3d','strategy')),
  modes           text[] NOT NULL DEFAULT '{}' CHECK (modes <@ ARRAY['template','design-editor','video-editor','custom','production']),
  pricing         text[] NOT NULL DEFAULT '{}' CHECK (pricing <@ ARRAY['free-template','noc-template','fixed-package','quote','retainer']),
  packs           text[] NOT NULL DEFAULT '{}',
  fields          text[] NOT NULL DEFAULT '{}',
  required_fields text[] NOT NULL DEFAULT '{}',
  deliverables    text[] NOT NULL DEFAULT '{}',
  notes           text[] NOT NULL DEFAULT '{}',
  services        text[] NOT NULL DEFAULT '{}',
  production      jsonb,
  complexity      smallint CHECK (complexity IS NULL OR complexity BETWEEN 1 AND 5),
  days_min        smallint CHECK (days_min IS NULL OR days_min >= 0),
  days_max        smallint CHECK (days_max IS NULL OR days_max >= days_min),
  spec_rule       text CHECK (spec_rule IS NULL OR spec_rule IN ('per-component','per-brief')),
  legacy          jsonb,
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','deprecated')),
  sort            integer NOT NULL DEFAULT 0,
  search          tsvector GENERATED ALWAYS AS (
                    setweight(to_tsvector('simple', coalesce(name, '')), 'A') ||
                    setweight(to_tsvector('simple', public.creative_atlas_join(aka)), 'A') ||
                    setweight(to_tsvector('simple', coalesce(description, '')), 'C')
                  ) STORED,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES public.users(id) ON DELETE SET NULL,
  CONSTRAINT creative_atlas_nodes_root CHECK ((level = 1) = (parent_id IS NULL)),
  CONSTRAINT creative_atlas_nodes_days CHECK ((days_min IS NULL) = (days_max IS NULL))
);

COMMENT ON TABLE public.creative_atlas_nodes IS
  'Creative Atlas: 1 family, 2 category, 3 subcategory, 4 creative type, 5 variation. key is the stable dotted id; never reuse one.';

CREATE UNIQUE INDEX IF NOT EXISTS creative_atlas_nodes_sibling_slug ON public.creative_atlas_nodes (parent_id, slug);
-- Type slugs are global: related links and URLs use them.
CREATE UNIQUE INDEX IF NOT EXISTS creative_atlas_nodes_type_slug ON public.creative_atlas_nodes (slug) WHERE level = 4;
CREATE INDEX IF NOT EXISTS creative_atlas_nodes_parent ON public.creative_atlas_nodes (parent_id, sort);
CREATE INDEX IF NOT EXISTS creative_atlas_nodes_search ON public.creative_atlas_nodes USING gin (search);
CREATE INDEX IF NOT EXISTS creative_atlas_nodes_aka ON public.creative_atlas_nodes USING gin (aka);
CREATE INDEX IF NOT EXISTS creative_atlas_nodes_industries ON public.creative_atlas_nodes USING gin (industries);

-- A child sits exactly one level below its parent; updated_at moves on edit.
CREATE OR REPLACE FUNCTION public.creative_atlas_nodes_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE parent_level smallint;
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    SELECT level INTO parent_level FROM public.creative_atlas_nodes WHERE id = NEW.parent_id;
    IF parent_level IS NULL OR parent_level <> NEW.level - 1 THEN
      RAISE EXCEPTION 'creative_atlas_nodes: level % cannot sit under level %', NEW.level, parent_level;
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS creative_atlas_nodes_guard ON public.creative_atlas_nodes;
CREATE TRIGGER creative_atlas_nodes_guard BEFORE INSERT OR UPDATE ON public.creative_atlas_nodes
  FOR EACH ROW EXECUTE FUNCTION public.creative_atlas_nodes_guard();

-- ── Specification presets (the specification engine) ───────────────────
CREATE TABLE IF NOT EXISTS public.creative_atlas_specs (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id               uuid NOT NULL REFERENCES public.creative_atlas_nodes(id) ON DELETE CASCADE,
  key                   text NOT NULL CHECK (key ~ '^[a-z0-9]+([.-][a-z0-9]+)*$'),
  label                 text NOT NULL,
  w                     numeric CHECK (w IS NULL OR w >= 0),
  h                     numeric CHECK (h IS NULL OR h >= 0),
  unit                  text CHECK (unit IS NULL OR unit IN ('px','mm','cm','in','ft','m')),
  dpi                   integer CHECK (dpi IS NULL OR dpi BETWEEN 10 AND 2400),
  bleed_mm              numeric CHECK (bleed_mm IS NULL OR bleed_mm >= 0),
  safe_mm               numeric CHECK (safe_mm IS NULL OR safe_mm >= 0),
  colour                text CHECK (colour IS NULL OR colour IN ('RGB','CMYK','RGB+CMYK')),
  formats               text[] NOT NULL DEFAULT '{}',
  fps                   numeric,
  duration_sec          integer[] NOT NULL DEFAULT '{}',
  codec                 text,
  max_file_mb           numeric,
  market                text CHECK (market IS NULL OR market ~ '^[A-Z]{2}$'),
  status                text NOT NULL CHECK (status IN ('iso-standard','platform-common','industry-common','market-common','supplier')),
  confirm_with_supplier boolean NOT NULL DEFAULT false,
  source                text,
  verified_at           date,
  note                  text,
  design_format         text,
  studio_preset         text,
  sort                  integer NOT NULL DEFAULT 0,
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (node_id, key),
  -- A size is "verified" only with the page it was checked against.
  CONSTRAINT creative_atlas_specs_verified_source CHECK (verified_at IS NULL OR (source IS NOT NULL AND btrim(source) <> '')),
  -- Market sizes are never presented as definitive.
  CONSTRAINT creative_atlas_specs_market_confirm CHECK (status <> 'market-common' OR confirm_with_supplier),
  -- Never mix screen pixels with print colour.
  CONSTRAINT creative_atlas_specs_px_rgb CHECK (unit IS DISTINCT FROM 'px' OR colour IS DISTINCT FROM 'CMYK')
);
CREATE INDEX IF NOT EXISTS creative_atlas_specs_node ON public.creative_atlas_specs (node_id, sort);

-- ── Request examples (how customers ask) ───────────────────────────────
CREATE TABLE IF NOT EXISTS public.creative_atlas_examples (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id    uuid NOT NULL REFERENCES public.creative_atlas_nodes(id) ON DELETE CASCADE,
  phrase     text NOT NULL CHECK (length(btrim(phrase)) BETWEEN 3 AND 300),
  source     text NOT NULL DEFAULT 'seed' CHECK (source IN ('seed','admin','search-log')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS creative_atlas_examples_unique ON public.creative_atlas_examples (node_id, lower(phrase));

-- ── Relations between types ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.creative_atlas_relations (
  node_id    uuid NOT NULL REFERENCES public.creative_atlas_nodes(id) ON DELETE CASCADE,
  related_id uuid NOT NULL REFERENCES public.creative_atlas_nodes(id) ON DELETE CASCADE,
  kind       text NOT NULL DEFAULT 'related' CHECK (kind IN ('related','component','upsell')),
  PRIMARY KEY (node_id, related_id, kind),
  CHECK (node_id <> related_id)
);

-- ── Reference data: industries, request fields, field packs ────────────
CREATE TABLE IF NOT EXISTS public.creative_atlas_industries (
  key   text PRIMARY KEY CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name  text NOT NULL,
  words text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS public.creative_atlas_fields (
  key        text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]*$'),
  label      text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('text','textarea','email','phone','url','number','select','multiselect','boolean','date','dimensions','file','files','colour-list')),
  help       text,
  options    text[],
  show_if    jsonb,
  min        numeric,
  max        numeric,
  max_length integer,
  pattern    text CHECK (pattern IS NULL OR pattern IN ('phone','email','url'))
);

CREATE TABLE IF NOT EXISTS public.creative_atlas_field_packs (
  key      text PRIMARY KEY CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  label    text NOT NULL,
  fields   text[] NOT NULL DEFAULT '{}',
  required text[] NOT NULL DEFAULT '{}' CHECK (required <@ fields)
);

-- ── Deliverable ↔ service pairs ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.creative_atlas_service_pairs (
  node_id          uuid NOT NULL REFERENCES public.creative_atlas_nodes(id) ON DELETE CASCADE,
  deliverable      text NOT NULL,
  service          text NOT NULL,
  service_category text NOT NULL,
  kind             text NOT NULL CHECK (kind IN ('print','install','shoot','production','retainer','development')),
  PRIMARY KEY (node_id, service)
);

-- ── Governance: suggestions, search misses, versions, audit ────────────
CREATE TABLE IF NOT EXISTS public.creative_atlas_suggestions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source       text NOT NULL CHECK (source IN ('ai','admin','search-miss')),
  proposal     jsonb NOT NULL,
  reason       text NOT NULL DEFAULT '',
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_by   uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_by  uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at  timestamptz,
  review_note  text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creative_atlas_suggestions_reviewed CHECK ((status = 'pending') = (reviewed_at IS NULL))
);
COMMENT ON TABLE public.creative_atlas_suggestions IS
  'Proposed Atlas changes. AI writes here only; an admin approves before anything reaches creative_atlas_nodes.';

CREATE TABLE IF NOT EXISTS public.creative_atlas_search_misses (
  id          bigserial PRIMARY KEY,
  query       text NOT NULL CHECK (length(btrim(query)) BETWEEN 2 AND 200),
  user_id     uuid REFERENCES public.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS creative_atlas_search_misses_recent ON public.creative_atlas_search_misses (created_at DESC);

CREATE TABLE IF NOT EXISTS public.creative_atlas_versions (
  version      text PRIMARY KEY,
  notes        text NOT NULL DEFAULT '',
  published_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  published_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.creative_atlas_audit (
  id         bigserial PRIMARY KEY,
  table_name text NOT NULL,
  row_id     text NOT NULL,
  action     text NOT NULL,
  old_row    jsonb,
  new_row    jsonb,
  actor      uuid DEFAULT auth.uid(),
  at         timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.creative_atlas_audit_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.creative_atlas_audit (table_name, row_id, action, old_row, new_row)
  VALUES (TG_TABLE_NAME,
          coalesce((CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END) ->> 'id', ''),
          TG_OP,
          CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
          CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END);
  RETURN coalesce(NEW, OLD);
END $$;
REVOKE ALL ON FUNCTION public.creative_atlas_audit_row() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS creative_atlas_nodes_audit ON public.creative_atlas_nodes;
CREATE TRIGGER creative_atlas_nodes_audit AFTER UPDATE OR DELETE ON public.creative_atlas_nodes
  FOR EACH ROW EXECUTE FUNCTION public.creative_atlas_audit_row();
DROP TRIGGER IF EXISTS creative_atlas_specs_audit ON public.creative_atlas_specs;
CREATE TRIGGER creative_atlas_specs_audit AFTER UPDATE OR DELETE ON public.creative_atlas_specs
  FOR EACH ROW EXECUTE FUNCTION public.creative_atlas_audit_row();
DROP TRIGGER IF EXISTS creative_atlas_suggestions_audit ON public.creative_atlas_suggestions;
CREATE TRIGGER creative_atlas_suggestions_audit AFTER UPDATE OR DELETE ON public.creative_atlas_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.creative_atlas_audit_row();

-- ── Templates join the taxonomy (nullable: nothing existing breaks) ────
ALTER TABLE public.design_templates ADD COLUMN IF NOT EXISTS atlas_type_key text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'design_templates_atlas_type_fk') THEN
    ALTER TABLE public.design_templates ADD CONSTRAINT design_templates_atlas_type_fk
      FOREIGN KEY (atlas_type_key) REFERENCES public.creative_atlas_nodes(key) ON UPDATE CASCADE ON DELETE SET NULL;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS design_templates_atlas_type ON public.design_templates (atlas_type_key);

-- ── Row level security ─────────────────────────────────────────────────
ALTER TABLE public.creative_atlas_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_specs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_examples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_relations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_industries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_field_packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_service_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_search_misses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creative_atlas_audit ENABLE ROW LEVEL SECURITY;

-- Public read of published nodes; admins see everything.
DROP POLICY IF EXISTS creative_atlas_nodes_read ON public.creative_atlas_nodes;
CREATE POLICY creative_atlas_nodes_read ON public.creative_atlas_nodes
  FOR SELECT TO anon, authenticated USING (status = 'published' OR public.is_admin());

-- Child rows are readable when their node is.
DROP POLICY IF EXISTS creative_atlas_specs_read ON public.creative_atlas_specs;
CREATE POLICY creative_atlas_specs_read ON public.creative_atlas_specs
  FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM public.creative_atlas_nodes n WHERE n.id = node_id AND (n.status = 'published' OR public.is_admin())));
DROP POLICY IF EXISTS creative_atlas_examples_read ON public.creative_atlas_examples;
CREATE POLICY creative_atlas_examples_read ON public.creative_atlas_examples
  FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM public.creative_atlas_nodes n WHERE n.id = node_id AND (n.status = 'published' OR public.is_admin())));
DROP POLICY IF EXISTS creative_atlas_relations_read ON public.creative_atlas_relations;
CREATE POLICY creative_atlas_relations_read ON public.creative_atlas_relations
  FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM public.creative_atlas_nodes n WHERE n.id = node_id AND (n.status = 'published' OR public.is_admin())));
DROP POLICY IF EXISTS creative_atlas_service_pairs_read ON public.creative_atlas_service_pairs;
CREATE POLICY creative_atlas_service_pairs_read ON public.creative_atlas_service_pairs
  FOR SELECT TO anon, authenticated USING (EXISTS (SELECT 1 FROM public.creative_atlas_nodes n WHERE n.id = node_id AND (n.status = 'published' OR public.is_admin())));

DROP POLICY IF EXISTS creative_atlas_industries_read ON public.creative_atlas_industries;
CREATE POLICY creative_atlas_industries_read ON public.creative_atlas_industries FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS creative_atlas_fields_read ON public.creative_atlas_fields;
CREATE POLICY creative_atlas_fields_read ON public.creative_atlas_fields FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS creative_atlas_field_packs_read ON public.creative_atlas_field_packs;
CREATE POLICY creative_atlas_field_packs_read ON public.creative_atlas_field_packs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS creative_atlas_versions_read ON public.creative_atlas_versions;
CREATE POLICY creative_atlas_versions_read ON public.creative_atlas_versions FOR SELECT TO anon, authenticated USING (true);

-- Admin writes on every content table.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['creative_atlas_nodes','creative_atlas_specs','creative_atlas_examples','creative_atlas_relations',
                           'creative_atlas_industries','creative_atlas_fields','creative_atlas_field_packs',
                           'creative_atlas_service_pairs','creative_atlas_versions','creative_atlas_suggestions']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_write', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t || '_admin_write', t);
  END LOOP;
END $$;

-- Suggestions, misses and audit: admins read.
DROP POLICY IF EXISTS creative_atlas_search_misses_admin_read ON public.creative_atlas_search_misses;
CREATE POLICY creative_atlas_search_misses_admin_read ON public.creative_atlas_search_misses
  FOR SELECT TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS creative_atlas_audit_admin_read ON public.creative_atlas_audit;
CREATE POLICY creative_atlas_audit_admin_read ON public.creative_atlas_audit
  FOR SELECT TO authenticated USING (public.is_admin());

-- Signed-in people may record a search the Atlas could not place, as themselves.
-- (Anonymous misses are not stored: no unauthenticated writes.)
DROP POLICY IF EXISTS creative_atlas_search_misses_insert ON public.creative_atlas_search_misses;
CREATE POLICY creative_atlas_search_misses_insert ON public.creative_atlas_search_misses
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

REVOKE ALL ON public.creative_atlas_nodes, public.creative_atlas_specs, public.creative_atlas_examples,
  public.creative_atlas_relations, public.creative_atlas_industries, public.creative_atlas_fields,
  public.creative_atlas_field_packs, public.creative_atlas_service_pairs, public.creative_atlas_versions,
  public.creative_atlas_suggestions, public.creative_atlas_search_misses, public.creative_atlas_audit FROM anon;
GRANT SELECT ON public.creative_atlas_nodes, public.creative_atlas_specs, public.creative_atlas_examples,
  public.creative_atlas_relations, public.creative_atlas_industries, public.creative_atlas_fields,
  public.creative_atlas_field_packs, public.creative_atlas_service_pairs, public.creative_atlas_versions TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.creative_atlas_nodes, public.creative_atlas_specs, public.creative_atlas_examples,
  public.creative_atlas_relations, public.creative_atlas_industries, public.creative_atlas_fields,
  public.creative_atlas_field_packs, public.creative_atlas_service_pairs, public.creative_atlas_versions,
  public.creative_atlas_suggestions TO authenticated;
GRANT SELECT, INSERT ON public.creative_atlas_search_misses TO authenticated;
GRANT USAGE ON SEQUENCE public.creative_atlas_search_misses_id_seq TO authenticated;
GRANT SELECT ON public.creative_atlas_audit TO authenticated;
