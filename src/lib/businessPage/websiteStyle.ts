import { contrastWithWhite, readableUnderWhite } from './theme';

/** Sections an owner can move. The first screen and contact stay where they are. */
export const SECTION_IDS = ['work', 'products', 'services', 'ask', 'about', 'reviews', 'questions'] as const;
export type SectionId = typeof SECTION_IDS[number];

export const COLOUR_CHOICES: { name: string; hex: string }[] = [
  { name: 'Blue', hex: '#1d4fd8' }, { name: 'Navy', hex: '#2b3f6b' }, { name: 'Teal', hex: '#0f6f68' },
  { name: 'Green', hex: '#2f6b2a' }, { name: 'Gold', hex: '#8f6400' }, { name: 'Orange', hex: '#b04a12' },
  { name: 'Red', hex: '#b3261e' }, { name: 'Pink', hex: '#a82462' }, { name: 'Purple', hex: '#6a2c8f' },
  { name: 'Black', hex: '#1f2328' },
];

/** What the page does when the owner has not chosen: shops lead with stock, others with their work. */
export const standardOrder = (sellsProducts: boolean): SectionId[] => (sellsProducts
  ? ['products', 'services', 'work', 'ask', 'about', 'reviews', 'questions']
  : ['work', 'services', 'products', 'ask', 'about', 'reviews', 'questions']);

/** The saved order, made safe: unknown names dropped, and a section added later still shown. */
export function sectionOrder(saved: unknown, sellsProducts: boolean): SectionId[] {
  const standard = standardOrder(sellsProducts);
  if (!Array.isArray(saved)) return standard;
  const known = [...new Set(saved)].filter((s): s is SectionId => standard.includes(s as SectionId));
  return [...known, ...standard.filter((s) => !known.includes(s))];
}

/**
 * Move a section past the next one that is actually on the page. Empty sections
 * are not listed, so stepping over them one by one would look like a dead button.
 */
export function moveSection(order: SectionId[], shown: SectionId[], id: SectionId, by: -1 | 1): SectionId[] {
  const visible = order.filter((s) => shown.includes(s));
  const target = visible[visible.indexOf(id) + by];
  if (!target || !visible.includes(id)) return order;
  const rest = order.filter((s) => s !== id);
  rest.splice(rest.indexOf(target) + (by === 1 ? 1 : 0), 0, id);
  return rest;
}

/** White text sits on this colour, so a pale one is deepened. The owner is told when it happens. */
export const isDeepened = (hex: string) => contrastWithWhite(hex) < 4.6 && readableUnderWhite(hex) !== hex;

/** Until the database has the columns there is nowhere to save a choice. */
export const canStyle = (b: object) => 'brand_color' in b && 'website_sections' in b;
