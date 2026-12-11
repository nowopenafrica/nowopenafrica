/**
 * Quality control (brief §15 and founder recommendation 5).
 *
 * `integrityErrors` are hard errors: the data is wrong and tests fail.
 * `completeness` is the minimum standard per published type; a type that
 * misses it is reported (and counted on the health dashboard), not hidden.
 */
import { FAMILIES, TYPES, TYPE_BY_SLUG } from './atlas';
import { FIELD_BY_KEY, PACK_BY_KEY } from './fields';
import { INDUSTRY_KEYS } from './industries';
import type { Medium, ResolvedType, SpecPreset } from './types';

const PHYSICAL: Medium[] = ['print', 'large-format', 'spatial', 'packaging', 'textile'];
const SCREEN: Medium[] = ['screen', 'motion', 'video'];
const PHYSICAL_UNITS = new Set(['mm', 'cm', 'in', 'ft', 'm']);
/** Media whose deliverable has a size; others (strategy, audio, photo) may have none. */
const NEEDS_SPEC: Medium[] = ['screen', 'print', 'large-format', 'packaging', 'video', 'motion', 'document'];

export const SERVICE_CATEGORIES = new Set([
  'design-studio', 'branding-identity', 'print-packaging', 'marketing-campaigns', 'video-motion',
  'business-digital', 'creative-services', 'print-production', 'bundles',
]);

export interface Issue { id: string; problem: string }

function specErrors(t: ResolvedType, s: SpecPreset): string[] {
  const out: string[] = [];
  if (!s.key || !s.label) out.push('spec without key/label');
  if (s.verifiedAt && !s.source) out.push(`spec ${s.key}: verifiedAt without a source`);
  if (s.status === 'iso-standard' && !s.source) out.push(`spec ${s.key}: iso-standard without the standard named`);
  const sized = !!s.unit && (s.w ?? 0) > 0 && (s.h ?? 0) > 0;
  // Non-negotiable 3: never mix physical print specs with digital ones.
  if (sized && s.unit === 'px' && s.colour === 'CMYK') out.push(`spec ${s.key}: pixels with CMYK`);
  if (sized && s.unit && PHYSICAL_UNITS.has(s.unit) && s.colour === 'RGB' && !['photo', '3d'].includes(t.medium)) out.push(`spec ${s.key}: physical size with RGB`);
  if (sized && SCREEN.includes(t.medium) && s.unit !== 'px' && !s.bleedMm) out.push(`spec ${s.key}: screen product with a physical unit`);
  if (s.status === 'market-common' && !s.confirmWithSupplier) out.push(`spec ${s.key}: market-common size must be confirmed with the supplier`);
  if (s.fps && s.unit !== 'px') out.push(`spec ${s.key}: video spec not in pixels`);
  return out;
}

export function integrityErrors(): Issue[] {
  const issues: Issue[] = [];
  const add = (id: string, problem: string) => issues.push({ id, problem });

  // Unique slugs at every level, and globally for types (related links use them).
  const seen = new Map<string, string>();
  for (const t of TYPES) {
    if (seen.has(t.slug)) add(t.id, `duplicate type slug (also ${seen.get(t.slug)})`);
    seen.set(t.slug, t.id);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.slug)) add(t.id, 'slug is not kebab-case');
  }
  for (const f of FAMILIES) {
    const cats = new Set<string>();
    for (const c of f.categories) {
      if (cats.has(c.slug)) add(c.id, 'duplicate category slug in family');
      cats.add(c.slug);
      const subs = new Set<string>();
      for (const s of c.subcategories) {
        if (subs.has(s.slug)) add(s.id, 'duplicate subcategory slug in category');
        subs.add(s.slug);
        if (s.types.length === 0) add(s.id, 'empty subcategory');
      }
    }
  }

  for (const t of TYPES) {
    for (const r of t.related) if (!TYPE_BY_SLUG.has(r)) add(t.id, `related → unknown type "${r}"`);
    if (t.related.includes(t.slug)) add(t.id, 'related to itself');
    for (const i of t.industries) if (!INDUSTRY_KEYS.has(i)) add(t.id, `unknown industry "${i}"`);
    for (const p of t.packs) if (!PACK_BY_KEY.has(p)) add(t.id, `unknown field pack "${p}"`);
    for (const k of [...t.fields, ...t.required]) if (!FIELD_BY_KEY.has(k)) add(t.id, `unknown field "${k}"`);
    for (const s of t.services) if (!SERVICE_CATEGORIES.has(s)) add(t.id, `unknown service category "${s}"`);
    const keys = new Set<string>();
    for (const s of t.specs) {
      if (keys.has(s.key)) add(t.id, `duplicate spec key "${s.key}"`);
      keys.add(s.key);
      for (const e of specErrors(t, s)) add(t.id, e);
    }
    const vs = new Set<string>();
    for (const v of t.variations) { if (vs.has(v.slug)) add(t.id, `duplicate variation "${v.slug}"`); vs.add(v.slug); }
    // Deliverable vs service (founder rule 2): production must not be the only way to get a design file for screen media.
    if (t.modes.length === 0) add(t.id, 'no creation mode');
    if (PHYSICAL.includes(t.medium) && t.modes.includes('video-editor')) add(t.id, 'physical product offered in the video editor');
  }
  return issues;
}

/** Field keys a type's form will show, so completeness can check it is not empty. */
export const formFieldKeys = (t: ResolvedType): string[] =>
  [...new Set([...t.packs.flatMap((p) => PACK_BY_KEY.get(p)?.fields ?? []), ...t.fields])];

export interface Completeness {
  id: string;
  name: string;
  missing: string[];
}

/** Founder minimum standard per published type. */
export function completeness(t: ResolvedType): Completeness {
  const missing: string[] = [];
  if (t.description.trim().length < 20) missing.push('description');
  if (t.uses.length === 0 && t.examples.length === 0) missing.push('real-world application');
  if (t.aka.length === 0) missing.push('synonyms');
  if (t.examples.length === 0) missing.push('request examples');
  if (formFieldKeys(t).length === 0) missing.push('request fields');
  if (NEEDS_SPEC.includes(t.medium) && t.specs.length === 0 && !t.specRule) missing.push('specifications');
  if (t.specRule === 'per-component' && t.related.length === 0) missing.push('component types');
  if (t.modes.length === 0) missing.push('editor / production route');
  return { id: t.id, name: t.name, missing };
}

export function healthReport() {
  const rows = TYPES.filter((t) => t.status === 'published').map(completeness);
  const incomplete = rows.filter((r) => r.missing.length > 0);
  const byGap: Record<string, number> = {};
  for (const r of incomplete) for (const m of r.missing) byGap[m] = (byGap[m] ?? 0) + 1;
  return {
    published: rows.length,
    complete: rows.length - incomplete.length,
    incomplete: incomplete.length,
    byGap,
    rows: incomplete,
    verifiedSpecs: TYPES.flatMap((t) => t.specs).filter((s) => !!s.verifiedAt).length,
    supplierConfirmSpecs: TYPES.flatMap((t) => t.specs).filter((s) => s.confirmWithSupplier).length,
  };
}
