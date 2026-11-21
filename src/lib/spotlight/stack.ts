/**
 * Sections laid out top to bottom in a fixed space, without overflow.
 *
 * The story layouts carry more than the other formats (about, what they
 * offer, the question, up to six contact lines), and every business has a
 * different mix. Each section asks for a height; when they do not all fit,
 * sections that can shrink do (in order), then optional ones are dropped (in
 * order), and the flexible section (the contacts) takes what is left.
 */
export interface Section {
  key: string;
  /** Preferred height. 0 or `show: false` leaves the section out. */
  h: number;
  show?: boolean;
  /** Smallest height it may shrink to (defaults to h: it does not shrink). */
  min?: number;
  /** Lower drops first. Undefined: never dropped. */
  drop?: number;
  /** Takes whatever height is left (at least `min`). One per stack. */
  flex?: boolean;
}

export interface Placed { y: number; h: number }

export function stack(sections: Section[], top: number, bottom: number, gap: number): Record<string, Placed> {
  let live = sections.filter((s) => s.show !== false && (s.h > 0 || s.flex));
  const room = bottom - top;
  const sizeOf = (s: Section, hs: Map<string, number>) => (s.flex ? (s.min ?? 0) : hs.get(s.key) ?? s.h);
  const heights = new Map(live.map((s) => [s.key, s.h]));
  const total = () => live.reduce((n, s) => n + sizeOf(s, heights), 0) + gap * Math.max(0, live.length - 1);

  // 1. Shrink, in the order given.
  for (const s of live) {
    if (total() <= room) break;
    if (s.flex || s.min == null || s.min >= s.h) continue;
    const over = total() - room;
    heights.set(s.key, Math.max(s.min, s.h - over));
  }
  // 2. Drop optional sections, lowest priority first.
  const droppable = live.filter((s) => s.drop != null).sort((a, b) => (a.drop as number) - (b.drop as number));
  for (const s of droppable) {
    if (total() <= room) break;
    live = live.filter((x) => x !== s);
  }

  const out: Record<string, Placed> = {};
  const flexRoom = room - (total() - live.filter((s) => s.flex).reduce((n, s) => n + (s.min ?? 0), 0));
  let y = top;
  for (const s of live) {
    const h = s.flex ? Math.max(s.min ?? 0, flexRoom) : heights.get(s.key) ?? s.h;
    out[s.key] = { y: Math.round(y), h: Math.round(h) };
    y += h + gap;
  }
  return out;
}
