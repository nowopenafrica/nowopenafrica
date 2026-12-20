import { isStockPlaceholder } from '../stockImage';

/** A photo of the site itself: present, and not a stock picture standing in for it. */
export function hasRealPhoto(a: { image_url?: string | null }): boolean {
  const url = (a.image_url ?? '').trim();
  return url !== '' && !isStockPlaceholder(url);
}

/*
 * One random number per placement per page load. Re-renders (typing in the
 * search box, changing a filter) keep the same order; a new visit gets a new one.
 */
const visitKeys = new Map<string, number>();
export function visitOrder(id: string): number {
  let k = visitKeys.get(id);
  if (k === undefined) { k = Math.random(); visitKeys.set(id, k); }
  return k;
}

/**
 * Placements with a real photo first, the rest after (founder, 2026-12-20:
 * "show placement advert with images first", "also randomise"). Within each
 * group the order is shuffled per visit by `order` (default visitOrder); pass
 * `null` to keep the incoming order. Returns a new array.
 */
export function photoFirst<T extends { id: string | number; image_url?: string | null }>(
  list: readonly T[],
  order: ((id: string) => number) | null = visitOrder,
): T[] {
  const arrange = (xs: T[]) => (order ? xs.sort((a, b) => order(String(a.id)) - order(String(b.id))) : xs);
  return [...arrange(list.filter(hasRealPhoto)), ...arrange(list.filter((a) => !hasRealPhoto(a)))];
}
