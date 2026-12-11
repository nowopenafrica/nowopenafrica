/**
 * Taxonomy health from the LIVE tables (brief §15).
 *
 * Every number here is counted from rows the admin page read, never from the
 * seed in code: once admins edit the tables, the seed's own health report
 * (validate.ts) describes what was shipped, not what is live. Measures with no
 * data source yet are returned as `null` so the page says "not measured"
 * instead of showing a zero that reads like a fact.
 */
import { normalise } from './classify';

export interface NodeRow {
  id: string;
  key: string;
  slug: string;
  level: number;
  parent_id: string | null;
  name: string;
  description: string;
  aka: string[];
  status: 'draft' | 'published' | 'deprecated';
  spec_rule: string | null;
  updated_at: string;
}

export interface TemplateMapRow {
  key: string;
  label: string;
  status: string;
  format: string | null;
  atlas_type_key: string | null;
}

export interface MissRow { query: string; created_at: string }

export interface Gap { key: string; name: string; status: NodeRow['status']; missing: string[] }

export interface Health {
  levels: Record<1 | 2 | 3 | 4 | 5, number>;
  types: { published: number; draft: number; deprecated: number };
  gaps: Gap[];
  /** Same normalised name twice under one parent, or two types with one name. */
  duplicates: { name: string; keys: string[] }[];
  templates: { uploaded: number; published: number; unmapped: number; unmappedPublished: number };
  topMisses: { query: string; count: number; last: string }[];
  pendingSuggestions: number;
  /** No request or analytics source records these yet. */
  mostRequestedTypes: null;
  mostPopularFamilies: null;
}

export const MIN_DESCRIPTION = 20;

/**
 * Each node's sizing rule, inherited from the nearest ancestor that sets one,
 * as the bundle resolves it (atlas.ts `near('specRule')`): a family such as
 * Illustration is "per-brief" for every type under it.
 */
export function inheritedRules(nodes: NodeRow[]): Map<string, string | null> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const memo = new Map<string, string | null>();
  const rule = (id: string | null, depth = 0): string | null => {
    if (!id || depth > 6) return null;
    if (memo.has(id)) return memo.get(id)!;
    const n = byId.get(id);
    const r = n ? n.spec_rule ?? rule(n.parent_id, depth + 1) : null;
    memo.set(id, r);
    return r;
  };
  for (const n of nodes) rule(n.id);
  return memo;
}

/** What a type lacks against the minimum standard (brief §15). `rule` is the
 *  inherited sizing rule; it defaults to the row's own. */
export function typeGaps(n: NodeRow, specCount: number, exampleCount: number, rule: string | null = n.spec_rule): string[] {
  const out: string[] = [];
  if (n.description.trim().length < MIN_DESCRIPTION) out.push('description');
  if (n.aka.length === 0) out.push('synonyms');
  if (exampleCount === 0) out.push('request examples');
  if (specCount === 0 && !rule) out.push('specifications');
  return out;
}

export function groupMisses(rows: MissRow[], limit = 20): Health['topMisses'] {
  const by = new Map<string, { query: string; count: number; last: string }>();
  for (const r of rows) {
    const k = normalise(r.query).trim();
    if (!k) continue;
    const cur = by.get(k);
    if (cur) {
      cur.count += 1;
      if (r.created_at > cur.last) cur.last = r.created_at;
    } else {
      by.set(k, { query: r.query.trim(), count: 1, last: r.created_at });
    }
  }
  return [...by.values()].sort((a, b) => b.count - a.count || b.last.localeCompare(a.last)).slice(0, limit);
}

export function health(input: {
  nodes: NodeRow[];
  specNodeIds: string[];
  exampleNodeIds: string[];
  templates: TemplateMapRow[];
  misses: MissRow[];
  pendingSuggestions: number;
}): Health {
  const tally = (ids: string[]) => {
    const m = new Map<string, number>();
    for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  };
  const specs = tally(input.specNodeIds);
  const examples = tally(input.exampleNodeIds);
  const rules = inheritedRules(input.nodes);

  const levels = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Health['levels'];
  const types = { published: 0, draft: 0, deprecated: 0 };
  const gaps: Gap[] = [];
  for (const n of input.nodes) {
    levels[n.level as 1 | 2 | 3 | 4 | 5] += 1;
    if (n.level !== 4) continue;
    types[n.status] += 1;
    if (n.status === 'deprecated') continue;
    const missing = typeGaps(n, specs.get(n.id) ?? 0, examples.get(n.id) ?? 0, rules.get(n.id) ?? null);
    if (missing.length) gaps.push({ key: n.key, name: n.name, status: n.status, missing });
  }

  const dupes = new Map<string, string[]>();
  for (const n of input.nodes) {
    if (n.status === 'deprecated') continue;
    const scope = n.level === 4 ? 'type' : `${n.level}:${n.parent_id ?? ''}`;
    const k = `${scope}|${normalise(n.name).trim()}`;
    dupes.set(k, [...(dupes.get(k) ?? []), n.key]);
  }
  const duplicates = [...dupes.entries()]
    .filter(([, keys]) => keys.length > 1)
    .map(([k, keys]) => ({ name: k.split('|')[1], keys }));

  const typeKeys = new Set(input.nodes.filter((n) => n.level === 4).map((n) => n.key));
  const mapped = (t: TemplateMapRow) => !!t.atlas_type_key && typeKeys.has(t.atlas_type_key);
  const templates = {
    uploaded: input.templates.length,
    published: input.templates.filter((t) => t.status === 'published').length,
    unmapped: input.templates.filter((t) => !mapped(t)).length,
    unmappedPublished: input.templates.filter((t) => t.status === 'published' && !mapped(t)).length,
  };

  return {
    levels,
    types,
    gaps,
    duplicates,
    templates,
    topMisses: groupMisses(input.misses),
    pendingSuggestions: input.pendingSuggestions,
    mostRequestedTypes: null,
    mostPopularFamilies: null,
  };
}
