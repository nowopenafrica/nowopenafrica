/**
 * The live layer over the bundled Atlas, for the customer pages.
 *
 * The tree, specs, questions and classifier ship in code (fast, no round
 * trip). What an admin changes in the tables is applied on top:
 *
 *  - publishing: RLS shows visitors only published types, so a type an admin
 *    set to draft or deprecated is missing from the live read and is hidden;
 *  - wording: name, description and synonyms come from the table.
 *
 * If the live read fails, the bundle is shown as shipped: a network error must
 * not empty the catalogue.
 */
import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { TEMPLATE_COLUMNS, entryFromRow, normaliseRow, type TemplateRow } from '../create/templateCatalogue';
import { DESIGN_TEMPLATES, type DesignTemplate } from '../designTemplates';
import { TYPES } from './atlas';
import type { Classification } from './classify';
import type { ResolvedType } from './types';

export interface LiveType { slug: string; name: string; description: string; aka: string[] }
/** slug → live row; null when the live read failed (show the bundle). */
export type Live = Map<string, LiveType> | null;

export async function fetchLive(): Promise<Live> {
  try {
    return await readLive();
  } catch {
    return null;
  }
}

async function readLive(): Promise<Live> {
  const { data, error } = await supabase
    .from('creative_atlas_nodes')
    .select('slug,name,description,aka')
    .eq('level', 4)
    .eq('status', 'published')
    .limit(1000);
  if (error || !data) return null;
  // An empty table (seed not loaded) is not "hide everything".
  if (data.length === 0) return null;
  return new Map((data as LiveType[]).map((r) => [r.slug, r]));
}

/** The type as visitors should see it, or null when it is not published. */
export function view(t: ResolvedType, live: Live): ResolvedType | null {
  if (!live) return t;
  const row = live.get(t.slug);
  if (!row) return null;
  if (row.name === t.name && row.description === t.description && row.aka.join('|') === t.aka.join('|')) return t;
  return { ...t, name: row.name, description: row.description, aka: row.aka };
}

export const visibleTypes = (live: Live, from: ResolvedType[] = TYPES): ResolvedType[] =>
  from.map((t) => view(t, live)).filter((t): t is ResolvedType => !!t);

/** Drop hidden types from a classification; a match with nothing left becomes unmatched. */
export function visibleClassification(c: Classification, live: Live): Classification {
  if (!live) return c;
  const candidates = c.candidates
    .map((x) => ({ ...x, type: view(x.type, live) }))
    .filter((x): x is typeof x & { type: ResolvedType } => !!x.type);
  const best = candidates[0] ?? null;
  const options = c.options
    ?.filter((o) => live.has(o.slug))
    .map((o) => ({ ...o, label: live.get(o.slug)!.name }));
  const pkg = c.package && {
    campaign: c.package.campaign ? view(c.package.campaign, live) : null,
    items: c.package.items.map((t) => view(t, live)).filter((t): t is ResolvedType => !!t),
  };
  let status = c.status;
  if (status === 'matched' && !best) status = 'unmatched';
  if (status === 'ambiguous' && (!options || options.length < 2)) status = best ? 'matched' : 'unmatched';
  if (status === 'package' && (!pkg || pkg.items.length < 2)) status = best ? 'matched' : 'unmatched';
  return { ...c, status, best, candidates, options, package: pkg };
}

let cache: Promise<Live> | null = null;
/** Clear the cached live read (tests, and after an admin edit in the same tab). */
export const resetLive = () => { cache = null; };

/** The live layer, read once per page load. `undefined` while loading. */
export function useLive(): Live | undefined {
  const [live, setLive] = useState<Live | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    cache ??= fetchLive().catch(() => null);
    void cache.then((l) => { if (alive) setLive(l); });
    return () => { alive = false; };
  }, []);
  return live;
}

/** Published uploaded templates an admin linked to this type. */
export async function uploadedTemplatesFor(typeKey: string): Promise<DesignTemplate[]> {
  try {
    return await readUploaded(typeKey);
  } catch {
    return [];
  }
}

async function readUploaded(typeKey: string): Promise<DesignTemplate[]> {
  const { data, error } = await supabase
    .from('design_templates')
    .select(TEMPLATE_COLUMNS)
    .eq('status', 'published')
    .eq('atlas_type_key', typeKey)
    .limit(60);
  if (error || !data) return [];
  const taken = new Set(DESIGN_TEMPLATES.map((t) => t.key));
  const out: DesignTemplate[] = [];
  for (const row of data as unknown as TemplateRow[]) {
    const read = entryFromRow(normaliseRow(row), taken);
    if (read.ok) { taken.add(read.entry.template.key); out.push(read.entry.template); }
  }
  return out;
}

/** Types whose sizes use this canvas: the suggestions when linking a template. */
export function typesForFormat(format: string | null, from: ResolvedType[] = TYPES): ResolvedType[] {
  if (!format) return [];
  return from.filter((t) => t.specs.some((s) => s.designFormat === format || s.studioPreset === format));
}
