/**
 * The assembled Atlas: ids derived, inheritance resolved, indexes built.
 *
 * Inheritance: family defaults → category defaults → type. The nearest value
 * wins, except `fields`, `required` and `notes`, which accumulate (a billboard
 * keeps the outdoor notes AND its own).
 */
import type { Category, CreativeType, Family, Intelligence, ResolvedType, Subcategory } from './types';
import { DIGITAL } from './data/digital';
import { PRINT } from './data/print';
import { BRANDING } from './data/branding';
import { PACKAGING } from './data/packaging';
import { ENVIRONMENTAL } from './data/environmental';
import { MOTION, VIDEO } from './data/motion-video';
import { PHOTO, ILLUSTRATION } from './data/image-art';
import { UIUX, MERCH, PUBLISHING } from './data/product-pub';
import { CAMPAIGNS, CGI, AUDIO } from './data/campaign-cgi-audio';

/** Bump when the master data changes shape or content; stored with every export. */
export const ATLAS_VERSION = '2026.12.11-1';

function assemble(families: Family[]): Family[] {
  for (const f of families) {
    f.id = f.slug;
    for (const c of f.categories) {
      c.id = `${f.id}.${c.slug}`;
      for (const s of c.subcategories) {
        s.id = `${c.id}.${s.slug}`;
        for (const t of s.types) t.id = `${s.id}.${t.slug}`;
      }
    }
  }
  return families;
}

export const FAMILIES: Family[] = assemble([
  DIGITAL, PRINT, BRANDING, PACKAGING, ENVIRONMENTAL, MOTION, VIDEO, PHOTO,
  ILLUSTRATION, UIUX, MERCH, PUBLISHING, CAMPAIGNS, CGI, AUDIO,
]);

const uniq = <T>(xs: T[]) => [...new Set(xs)];

function resolve(f: Family, c: Category, s: Subcategory, t: CreativeType): ResolvedType {
  const layers: Intelligence[] = [f.defaults, c.defaults, t];
  const near = <K extends keyof Intelligence>(k: K): Intelligence[K] => {
    for (let i = layers.length - 1; i >= 0; i--) if (layers[i][k] !== undefined) return layers[i][k];
    return undefined;
  };
  const acc = (k: 'fields' | 'required' | 'notes') => uniq(layers.flatMap((l) => l[k] ?? []));
  return {
    ...t,
    medium: near('medium') ?? 'screen',
    modes: near('modes') ?? [],
    pricing: near('pricing') ?? [],
    packs: near('packs') ?? [],
    fields: acc('fields'),
    required: acc('required'),
    notes: acc('notes'),
    deliverables: near('deliverables') ?? [],
    services: near('services') ?? [],
    production: near('production'),
    complexity: near('complexity'),
    days: near('days'),
    specRule: near('specRule'),
    familyId: f.id,
    categoryId: c.id,
    subcategoryId: s.id,
    path: [f.name, c.name, s.name, t.name],
  };
}

export const TYPES: ResolvedType[] = FAMILIES.flatMap((f) =>
  f.categories.flatMap((c) => c.subcategories.flatMap((s) => s.types.map((t) => resolve(f, c, s, t)))));

export const TYPE_BY_ID = new Map(TYPES.map((t) => [t.id, t]));
export const TYPE_BY_SLUG = new Map(TYPES.map((t) => [t.slug, t]));
export const FAMILY_BY_ID = new Map(FAMILIES.map((f) => [f.id, f]));

export const typeBySlug = (slug: string): ResolvedType | undefined => TYPE_BY_SLUG.get(slug);

/** "Print → Outdoor advertising (OOH) → Lamppost and street advertising → Lamppost banner" */
export const breadcrumb = (t: ResolvedType, sep = ' → '): string => t.path.join(sep);

export function counts() {
  const categories = FAMILIES.reduce((n, f) => n + f.categories.length, 0);
  const subcategories = FAMILIES.reduce((n, f) => n + f.categories.reduce((m, c) => m + c.subcategories.length, 0), 0);
  const variations = TYPES.reduce((n, t) => n + t.variations.length, 0);
  const specs = TYPES.reduce((n, t) => n + t.specs.length, 0);
  const examples = TYPES.reduce((n, t) => n + t.examples.length, 0);
  return { families: FAMILIES.length, categories, subcategories, types: TYPES.length, variations, specs, examples };
}

/** Types related to a type, resolved (unknown slugs are skipped; the validator reports them). */
export const relatedTypes = (t: ResolvedType): ResolvedType[] =>
  t.related.map((s) => TYPE_BY_SLUG.get(s)).filter((x): x is ResolvedType => !!x);
