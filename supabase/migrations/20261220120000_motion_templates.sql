/*
  # motion_templates: which motion templates customers may see

  The templates themselves are code (src/vendor/motion-templates, generated
  from nowopenafrica/nowopenafrica branch claude/motion-graphics-bible). This
  table holds one row per template and decides who sees it: a template is
  shown to customers only when its row is 'published'.

  Ported from that branch's 20240706000000_motion_taxonomy.sql, with three
  changes:
    - dated now, so it sorts after every migration production already has;
    - deliverable_id and spec_id are plain text: production has no
      motion_deliverables or motion_spec_presets tables to reference;
    - template_group and uses_video added, so admin review can filter by the
      kit's groups without reading the code.

  The publish check is kept as it was: no template is published without a
  preview, a thumbnail, an editable source and a score of at least 85.

  RLS: anyone may read published rows; admins (is_admin()) read and write
  everything. The Create page reads with the visitor's own session.
*/
CREATE TABLE IF NOT EXISTS motion_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  deliverable_id text,
  title text NOT NULL,
  description text,
  template_group text,
  uses_video boolean NOT NULL DEFAULT false,
  kind text NOT NULL DEFAULT 'native' CHECK (kind IN ('native','pre_rendered','effect','transition','background','package')),
  spec_id text,
  width integer,
  height integer,
  fps numeric,
  duration_sec numeric,
  source_document jsonb,
  preview_url text,
  thumbnail_url text,
  required_fonts text[] NOT NULL DEFAULT '{}',
  licence jsonb NOT NULL DEFAULT '{"fonts":"system","footage":"customer","images":"customer","music":"none"}',
  tier text NOT NULL DEFAULT 'free' CHECK (tier IN ('free','premium')),
  noc_price numeric,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','approved','published','archived')),
  quality_score integer CHECK (quality_score BETWEEN 0 AND 100),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT motion_templates_publishable CHECK (
    status <> 'published'
    OR (preview_url IS NOT NULL AND thumbnail_url IS NOT NULL AND coalesce(quality_score, 0) >= 85
        AND (kind <> 'native' OR source_document IS NOT NULL))
  )
);

CREATE INDEX IF NOT EXISTS motion_templates_status_idx ON motion_templates (status);
CREATE INDEX IF NOT EXISTS motion_templates_group_idx ON motion_templates (template_group);

ALTER TABLE motion_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read published motion templates" ON motion_templates;
CREATE POLICY "Public can read published motion templates" ON motion_templates
  FOR SELECT USING (status = 'published');

DROP POLICY IF EXISTS "Admins manage motion templates" ON motion_templates;
CREATE POLICY "Admins manage motion templates" ON motion_templates
  FOR ALL TO authenticated USING (is_admin()) WITH CHECK (is_admin());

GRANT SELECT ON motion_templates TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON motion_templates TO authenticated;
