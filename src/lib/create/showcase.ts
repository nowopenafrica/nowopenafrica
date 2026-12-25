import type { BankDesign } from './templateBank';

/*
 * Which Template Bank designs the homepage shows, and how they are drawn.
 *
 * A fresh set on every visit, from the whole library (founder's call,
 * 2026-12-12). Limited to boards a card can show well: square to portrait
 * (1:1 up to 9:16), so no leaderboards, skyscrapers or three-slide carousels
 * squeezed into a column. Motion graphics are left out: some still carry
 * editable text from hidden animation frames (see the Template Bank notes),
 * and their first frame is not what the board looks like.
 */
export function showcaseable(d: BankDesign): boolean {
  if (d.batch.startsWith('06')) return false;
  const ratio = d.height / d.width;
  return ratio >= 1 && ratio <= 16 / 9;
}

/** `n` random showable designs, no repeats. */
export function drawShowcase(all: readonly BankDesign[], n: number): BankDesign[] {
  const out = all.filter(showcaseable);
  // Partial Fisher-Yates: the first n slots end up a uniform random sample.
  for (let i = 0; i < Math.min(n, out.length); i++) {
    const j = i + Math.floor(Math.random() * (out.length - i));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.slice(0, n);
}

/** The canvas batch as a visitor would say it: "10 · Merchandise & apparel" -> "Merchandise & apparel". */
export function designCategory(d: BankDesign): string {
  if (d.batch.startsWith('Promotions')) return 'Promotions';
  const name = d.batch.split(' · ')[1] ?? d.batch;
  if (name === 'Core set') return 'Essentials';
  return name.replace(/, continued$/, '');
}
