/**
 * Reads and writes for the Atlas admin (brief §12, §15, Phase 7).
 *
 * Every write is allowed by RLS only for `is_admin()` and is recorded by the
 * audit trigger with the acting user. Writes ask for the changed row back:
 * an UPDATE that RLS filters to zero rows is not an error in PostgREST, so
 * "no error" alone would report a refused edit as saved.
 *
 * PostgREST returns at most 1,000 rows per request; the node table holds more
 * than that, so whole-table reads are paged.
 */
import { supabase } from '../supabase';
import type { MissRow, NodeRow, TemplateMapRow } from './health';

const PAGE = 1000;

/** Read a whole table in pages of 1,000. */
export async function readAll<T>(table: string, columns: string, order = 'id'): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select(columns).order(order).range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return out;
  }
}

export const NODE_COLUMNS = 'id,key,slug,level,parent_id,name,description,aka,status,spec_rule,updated_at';

export interface AdminData {
  nodes: NodeRow[];
  specNodeIds: string[];
  exampleNodeIds: string[];
  templates: TemplateMapRow[];
  misses: MissRow[];
  suggestions: SuggestionRow[];
}

export interface SuggestionRow {
  id: string;
  source: 'ai' | 'admin' | 'search-miss';
  proposal: Record<string, unknown>;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  reviewed_at: string | null;
  review_note: string | null;
}

/** Searches the Atlas could not place, from this many days back. */
export const MISS_DAYS = 90;

export async function loadAdminData(today = new Date()): Promise<AdminData> {
  const since = new Date(today.getTime() - MISS_DAYS * 86_400_000).toISOString();
  const [nodes, specs, examples, templates, misses, suggestions] = await Promise.all([
    readAll<NodeRow>('creative_atlas_nodes', NODE_COLUMNS, 'key'),
    readAll<{ node_id: string }>('creative_atlas_specs', 'node_id'),
    readAll<{ node_id: string }>('creative_atlas_examples', 'node_id'),
    readAll<TemplateMapRow>('design_templates', 'key,label,status,format,atlas_type_key', 'key'),
    supabase.from('creative_atlas_search_misses').select('query,created_at').gte('created_at', since)
      .order('created_at', { ascending: false }).limit(PAGE)
      .then(({ data, error }) => { if (error) throw new Error(`search misses: ${error.message}`); return (data ?? []) as MissRow[]; }),
    supabase.from('creative_atlas_suggestions').select('id,source,proposal,reason,status,created_at,reviewed_at,review_note')
      .order('created_at', { ascending: false }).limit(200)
      .then(({ data, error }) => { if (error) throw new Error(`suggestions: ${error.message}`); return (data ?? []) as SuggestionRow[]; }),
  ]);
  return {
    nodes,
    specNodeIds: specs.map((s) => s.node_id),
    exampleNodeIds: examples.map((e) => e.node_id),
    templates,
    misses,
    suggestions,
  };
}

/** The editable text and publishing state of a node. */
export interface NodePatch {
  name?: string;
  description?: string;
  aka?: string[];
  status?: NodeRow['status'];
}

export async function updateNode(id: string, patch: NodePatch, actor: string | null): Promise<NodeRow> {
  const { data, error } = await supabase
    .from('creative_atlas_nodes')
    .update({ ...patch, updated_by: actor })
    .eq('id', id)
    .select(NODE_COLUMNS);
  if (error) throw new Error(error.message);
  const row = (data ?? [])[0] as NodeRow | undefined;
  if (!row) throw new Error('Not saved: the database refused the change (admins only).');
  return row;
}

export async function reviewSuggestion(
  id: string, status: 'approved' | 'rejected', note: string, actor: string | null,
): Promise<SuggestionRow> {
  const { data, error } = await supabase
    .from('creative_atlas_suggestions')
    .update({ status, review_note: note.trim() || null, reviewed_by: actor, reviewed_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id,source,proposal,reason,status,created_at,reviewed_at,review_note');
  if (error) throw new Error(error.message);
  const row = (data ?? [])[0] as SuggestionRow | undefined;
  if (!row) throw new Error('Not saved: already reviewed, or the database refused the change.');
  return row;
}

/** Link an uploaded template to a creative type, or unlink it with null. */
export async function setTemplateType(templateKey: string, typeKey: string | null): Promise<void> {
  const { data, error } = await supabase
    .from('design_templates')
    .update({ atlas_type_key: typeKey })
    .eq('key', templateKey)
    .select('key');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error('Not saved: the database refused the change.');
}

/* ── Bulk edit by CSV (update only) ────────────────────────────────────────
 *
 * The export carries key, name, description, synonyms and status. An import
 * may change those four on rows that already exist, and nothing else: it never
 * creates, moves or deletes a node, so a bad file cannot break the tree. The
 * page shows the diff before anything is written.
 */

export const CSV_HEADER = ['key', 'level', 'name', 'description', 'synonyms', 'status'] as const;

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function nodesToCsv(nodes: NodeRow[]): string {
  const rows = nodes.map((n) => [n.key, String(n.level), n.name, n.description, n.aka.join('; '), n.status].map(csvCell).join(','));
  return [CSV_HEADER.join(','), ...rows].join('\n') + '\n';
}

/** RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

export interface ImportChange { id: string; key: string; patch: NodePatch; before: NodePatch }
export interface ImportPlan { changes: ImportChange[]; problems: string[] }

const STATUSES = new Set(['draft', 'published', 'deprecated']);

export function planImport(text: string, nodes: NodeRow[]): ImportPlan {
  const rows = parseCsv(text);
  const problems: string[] = [];
  if (rows.length === 0) return { changes: [], problems: ['The file is empty.'] };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name);
  if (col('key') < 0) return { changes: [], problems: ['The first row must be the header, with a "key" column.'] };

  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const seen = new Set<string>();
  const changes: ImportChange[] = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (name: string) => (col(name) >= 0 ? (r[col(name)] ?? '').trim() : undefined);
    const key = get('key') ?? '';
    const node = byKey.get(key);
    if (!node) { problems.push(`Line ${line}: no node with key "${key}". Import only edits existing rows.`); return; }
    if (seen.has(key)) { problems.push(`Line ${line}: "${key}" appears twice.`); return; }
    seen.add(key);

    const patch: NodePatch = {};
    const before: NodePatch = {};
    const name = get('name');
    if (name !== undefined && name !== node.name) {
      if (!name) { problems.push(`Line ${line}: "${key}" cannot have an empty name.`); return; }
      patch.name = name; before.name = node.name;
    }
    const description = get('description');
    if (description !== undefined && description !== node.description) { patch.description = description; before.description = node.description; }
    const synonyms = get('synonyms');
    if (synonyms !== undefined) {
      const aka = synonyms.split(';').map((s) => s.trim()).filter(Boolean);
      if (aka.join('|') !== node.aka.join('|')) { patch.aka = aka; before.aka = node.aka; }
    }
    const status = get('status');
    if (status !== undefined && status !== node.status) {
      if (!STATUSES.has(status)) { problems.push(`Line ${line}: status "${status}" must be draft, published or deprecated.`); return; }
      patch.status = status as NodeRow['status']; before.status = node.status;
    }
    if (Object.keys(patch).length) changes.push({ id: node.id, key, patch, before });
  });
  return { changes, problems };
}
