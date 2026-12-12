import { typeBySlug } from '../atlas/atlas';
import type { BankDesign } from './templateBank';

/** The Atlas place of a design: "Social media graphics · Instagram post". */
export function placeOf(slug: string): { family: string; category: string; type: string } {
  const t = typeBySlug(slug);
  return t ? { family: t.path[0], category: t.path[1], type: t.path[3] } : { family: '', category: '', type: slug };
}

export function groupByType(designs: readonly BankDesign[]) {
  const groups = new Map<string, { slug: string; label: string; family: string; designs: BankDesign[] }>();
  for (const d of designs) {
    const place = placeOf(d.atlasType);
    if (!groups.has(d.atlasType)) groups.set(d.atlasType, { slug: d.atlasType, label: place.type, family: place.family, designs: [] });
    groups.get(d.atlasType)!.designs.push(d);
  }
  /* Family first, then type: the Atlas's own order of reading. */
  return [...groups.values()].sort((a, b) => a.family.localeCompare(b.family) || a.label.localeCompare(b.label));
}


/**
 * Every design, one of each kind in turn, so the first row on Create shows
 * the range (a post, a thumbnail, a box, a card ...) rather than eight cards.
 */
export function interleaved(designs: readonly BankDesign[]): BankDesign[] {
  const groups = groupByType(designs).map((g) => [...g.designs]);
  const out: BankDesign[] = [];
  for (let i = 0; out.length < designs.length; i++) for (const g of groups) if (g[i]) out.push(g[i]);
  return out;
}
