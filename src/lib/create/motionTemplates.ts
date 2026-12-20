/*
 * Motion templates on the Create page: the catalogue, its groups, filters,
 * and which templates the visitor may see.
 *
 * The templates are code in src/vendor/motion-templates (generated in
 * nowopenafrica/nowopenafrica; never edited here). The slim catalogue
 * (manifest/catalogue.json) is written by scripts/motion-kit-catalogue.mjs.
 *
 * Visibility comes from the database, never from the catalogue: a template is
 * shown only when motion_templates has a row for it that RLS lets this visitor
 * read. Customers get published rows; admins get every row, with its status.
 */
import { supabase } from '../supabase';

export type MotionShape = 'vertical' | 'portrait' | 'square' | 'landscape';

export interface MotionCatalogueSize {
  key: MotionShape;
  label: string;
  specId: string;
  width: number;
  height: number;
}

export interface MotionCatalogueTemplate {
  id: string;
  name: string;
  description: string;
  group: string;
  usesVideo: boolean;
  clipSlots: number;
  deliverable: string | null;
  sizes: MotionCatalogueSize[];
  durations: number[];
  defaultDuration: number;
}

export interface MotionCatalogue {
  generatedFrom: { repo: string; branch: string; commit: string };
  count: number;
  templates: MotionCatalogueTemplate[];
}

export type MotionStatus = 'draft' | 'in_review' | 'approved' | 'published' | 'archived';

export interface ShownMotionTemplate extends MotionCatalogueTemplate {
  status: MotionStatus | 'not-in-database';
  /** The published still (poster moment), when the row has one. */
  thumb?: string;
  /** Readability warnings from QA (motion_templates.qa_notes), shown before "Use this template". */
  notes?: string[];
}

export const SHAPE_LABELS: Record<MotionShape, string> = {
  vertical: 'Vertical 9:16',
  portrait: 'Portrait 4:5',
  square: 'Square 1:1',
  landscape: 'Landscape 16:9',
};

export const STATUS_LABELS: Record<ShownMotionTemplate['status'], string> = {
  draft: 'Draft',
  in_review: 'In review',
  approved: 'Approved',
  published: 'Published',
  archived: 'Archived',
  'not-in-database': 'Not in the database yet',
};

export async function loadMotionCatalogue(): Promise<MotionCatalogue> {
  const mod = await import('../../vendor/motion-templates/manifest/catalogue.json');
  return (mod.default ?? mod) as MotionCatalogue;
}

/** "Launch campaigns: Airlines" → family "Launch campaigns", sub "Airlines". */
export function splitGroup(group: string): { family: string; sub: string | null } {
  const i = group.indexOf(': ');
  return i === -1 ? { family: group, sub: null } : { family: group.slice(0, i), sub: group.slice(i + 2) };
}

export interface MotionFamily {
  family: string;
  count: number;
  subs: { sub: string; count: number }[];
}

/** Families in the order they first appear, with sub-groups; counts are of the templates given. */
export function familiesOf(templates: readonly { group: string }[]): MotionFamily[] {
  const out: MotionFamily[] = [];
  for (const t of templates) {
    const { family, sub } = splitGroup(t.group);
    let f = out.find((x) => x.family === family);
    if (!f) { f = { family, count: 0, subs: [] }; out.push(f); }
    f.count += 1;
    if (sub) {
      const s = f.subs.find((x) => x.sub === sub);
      if (s) s.count += 1; else f.subs.push({ sub, count: 1 });
    }
  }
  return out;
}

export interface MotionFilter {
  family: string | null;
  sub: string | null;
  shape: MotionShape | null;
  footage: 'any' | 'video' | 'animated';
  query: string;
}

export const NO_FILTER: MotionFilter = { family: null, sub: null, shape: null, footage: 'any', query: '' };

export function filterMotion<T extends MotionCatalogueTemplate>(templates: readonly T[], f: MotionFilter): T[] {
  const q = f.query.trim().toLowerCase();
  return templates.filter((t) => {
    const g = splitGroup(t.group);
    if (f.family && g.family !== f.family) return false;
    if (f.sub && g.sub !== f.sub) return false;
    if (f.shape && !t.sizes.some((s) => s.key === f.shape)) return false;
    if (f.footage === 'video' && !t.usesVideo) return false;
    if (f.footage === 'animated' && t.usesVideo) return false;
    if (q && !`${t.name} ${t.description} ${t.group} ${t.deliverable ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export type MotionVisibility =
  | { state: 'ok'; statuses: Map<string, MotionStatus>; thumbs?: Map<string, string>; notes?: Map<string, string[]> }
  | { state: 'missing' }
  | { state: 'error'; message: string };

/** PostgREST says a table is unknown with PGRST205 (schema cache) or Postgres 42P01. */
const isMissingTable = (code: string | undefined) => code === 'PGRST205' || code === '42P01';

/** Postgres says a column is unknown with 42703 (qa_notes arrived with 20261220235000). */
const isMissingColumn = (code: string | undefined) => code === '42703' || code === 'PGRST204';

export async function loadMotionVisibility(): Promise<MotionVisibility> {
  let res: { data: unknown[] | null; error: { code?: string; message: string } | null } =
    await supabase.from('motion_templates').select('slug, status, thumbnail_url, qa_notes').limit(1000);
  // A database without qa_notes still shows its templates, just without warnings.
  if (res.error && isMissingColumn(res.error.code)) {
    res = await supabase.from('motion_templates').select('slug, status, thumbnail_url').limit(1000);
  }
  const { data, error } = res;
  if (error) {
    if (isMissingTable(error.code)) return { state: 'missing' };
    return { state: 'error', message: error.message };
  }
  const statuses = new Map<string, MotionStatus>();
  const thumbs = new Map<string, string>();
  const notes = new Map<string, string[]>();
  for (const row of (data ?? []) as { slug: string; status: MotionStatus; thumbnail_url: string | null; qa_notes?: string[] | null }[]) {
    statuses.set(row.slug, row.status);
    if (row.thumbnail_url) thumbs.set(row.slug, row.thumbnail_url);
    const n = (row.qa_notes ?? []).filter((x) => typeof x === 'string' && x.trim() !== '');
    if (n.length) notes.set(row.slug, n);
  }
  return { state: 'ok', statuses, thumbs, notes };
}

/**
 * The templates this visitor sees: catalogue entries with a readable row, in
 * catalogue order. Archived rows are left out even for admins. Before the
 * table exists, only a development build shows the catalogue, each card
 * marked as not in the database; production shows nothing.
 */
export function shownMotionTemplates(
  catalogue: readonly MotionCatalogueTemplate[],
  visibility: MotionVisibility,
  dev: boolean,
): ShownMotionTemplate[] {
  if (visibility.state === 'ok') {
    return catalogue.flatMap((t) => {
      const status = visibility.statuses.get(t.id);
      const thumb = visibility.thumbs?.get(t.id);
      const notes = visibility.notes?.get(t.id);
      return status && status !== 'archived' ? [{ ...t, status, ...(thumb ? { thumb } : {}), ...(notes?.length ? { notes } : {}) }] : [];
    });
  }
  if (visibility.state === 'missing' && dev) return catalogue.map((t) => ({ ...t, status: 'not-in-database' as const }));
  return [];
}

/** The size to show a template in: the filter's shape when it has one, else its first size. */
export function sizeFor(t: MotionCatalogueTemplate, shape: MotionShape | null): MotionCatalogueSize {
  return t.sizes.find((s) => s.key === shape) ?? t.sizes[0];
}

export const lengthLabel = (durations: readonly number[]) =>
  durations.length === 1 ? `${durations[0]}s` : `${Math.min(...durations)}–${Math.max(...durations)}s`;

/** The size closest in shape to a w x h frame: a template placed in a project fills as much of it as it can. */
export function sizeNearest(t: MotionCatalogueTemplate, w: number, h: number): MotionCatalogueSize {
  const want = Math.log(w / h);
  return t.sizes.reduce((best, s) => (Math.abs(Math.log(s.width / s.height) - want) < Math.abs(Math.log(best.width / best.height) - want) ? s : best), t.sizes[0]);
}
