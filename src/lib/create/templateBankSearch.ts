import { classify, searchAtlas } from '../atlas/classify';
import { typeBySlug } from '../atlas/atlas';
import type { BankDesign } from './templateBank';
import { BANK_DESIGNS } from './templateBankData';
import { FAMILY_ORDER, placeOf } from './templateBankGroups';

/*
 * Search the Template Bank the way the Creative Atlas reads a request.
 *
 * "menu for my restaurant", "flyer for a sale", "something for the front of
 * my shop" go through the Atlas classifier (lib/atlas/classify.ts): its
 * types, their other names and the real requests each one lists. Designs of
 * the best types come first, then designs whose own name or brand holds a
 * word of the request, then designs of related types. When the request
 * names a line of business, designs drawn for a demo brand in that line
 * rank higher. No model is involved.
 */

/** What line of business each demo brand is in (the Atlas's industry keys). */
const BRAND_INDUSTRY: [RegExp, string][] = [
  [/^Ember & Yam/, 'hospitality'],
  [/^Mama Pot/, 'hospitality'],
  [/^Saffron Room/, 'hospitality'],
  [/^Kora Labs/, 'technology'],
  [/^Harbour & Hale/, 'real-estate'],
  /* Promotion kits (canvas F-H), one fictional brand per sector. */
  [/^Brisa/, 'hospitality'], [/^FLIP/, 'hospitality'], [/^Alder House/, 'hospitality'], [/^Cirra/, 'hospitality'],
  [/^Nuvo/, 'technology'], [/^Pace/, 'sports'], [/^Velune/, 'beauty'], [/^Arden Sola/, 'automotive'],
  [/^Norvale/, 'finance'], [/^Halden & Rowe/, 'real-estate'], [/^Maren Vale/, 'fashion'],
];
export const brandIndustry = (brand: string): string | null =>
  BRAND_INDUSTRY.find(([re]) => re.test(brand))?.[1] ?? null;

const STOP = new Set(['the', 'and', 'for', 'with', 'my', 'our', 'a', 'an', 'of', 'to', 'in', 'on', 'need', 'want', 'make', 'design', 'designs', 'some', 'new']);
/* Whole words, plurals folded ("menus" is "menu"); never a prefix, or "sign" would find "signature". */
const fold = (w: string) => (w.length > 4 && w.endsWith('es') && !w.endsWith('ses') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const words = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
  .filter((w) => w.length >= 3 && !STOP.has(w)).map(fold);

/* A design scoring under this share of the best one is noise, not an answer. */
const KEEP = 0.2;

export interface BankResults {
  designs: BankDesign[];
  /** The Atlas types found, best first: what the results are "for". */
  types: string[];
  industry: string | null;
}

export function searchBank(query: string, designs: readonly BankDesign[] = BANK_DESIGNS): BankResults {
  const q = query.trim();
  if (q.length < 2) return { designs: [], types: [], industry: null };

  const read = classify(q, 12);
  const typeScore = new Map<string, number>();
  const put = (slug: string, s: number) => typeScore.set(slug, Math.max(typeScore.get(slug) ?? 0, s));
  for (const c of read.candidates) put(c.type.slug, c.score);
  for (const o of read.options ?? []) put(o.slug, (read.best?.score ?? 10) * 0.9);
  for (const t of read.package?.items ?? []) put(t.slug, (read.best?.score ?? 10) * 0.8);
  searchAtlas(q, 12).forEach((t, i) => put(t.slug, Math.max(1, 10 - i)));
  /* Related types fill out a short answer, well below the types asked for. */
  for (const c of read.candidates.slice(0, 3)) {
    for (const r of typeBySlug(c.type.slug)?.related ?? []) put(r, c.score * 0.25);
  }

  const asked = words(q);
  const industry = read.industry;
  const scored: { d: BankDesign; s: number }[] = [];
  for (const d of designs) {
    let s = typeScore.get(d.atlasType) ?? 0;
    const own = words(`${d.name} ${d.brand}`);
    const hits = asked.filter((w) => own.includes(w)).length;
    s += hits * 6;
    if (s <= 0) continue;
    if (industry && brandIndustry(d.brand) === industry) s *= 1.4;
    scored.push({ d, s });
  }
  const rank = (d: BankDesign) => FAMILY_ORDER.indexOf(placeOf(d.atlasType).familyId);
  scored.sort((a, b) => b.s - a.s || rank(a.d) - rank(b.d) || a.d.name.localeCompare(b.d.name));
  const top = scored[0]?.s ?? 0;
  while (scored.length && scored[scored.length - 1].s < top * KEEP) scored.pop();

  const types: string[] = [];
  for (const { d } of scored) if (!types.includes(d.atlasType)) types.push(d.atlasType);
  return { designs: scored.map((x) => x.d), types, industry };
}
