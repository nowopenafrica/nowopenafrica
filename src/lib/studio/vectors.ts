/**
 * Vector artwork as an editable object: an imported logo part, a drawn line,
 * a heart, a speech bubble.
 *
 * It carries its own paths, each with its own paint, in its own `box`, so it
 * scales without losing sharpness and every colour in it can be changed.
 * Values come out of a jsonb column and are drawn as live SVG, so every path
 * is checked on the way in and paint goes through lib/studio/paint.ts.
 */

import type { DesignObject, DesignPage, VectorObject } from './designDocument';
import { objectId } from './designDocument';
import { readCut } from './appearance';
import { parsePaint, paintCss, toHex } from './paint';
import { parsePath, pathBox, pathData, transformPath, type Segment } from './vectorPath';

export interface VectorPart {
  d: string;
  /** A hex colour or a gradient (paint.ts); absent means not filled. */
  fill?: string;
  stroke?: string;
  /** In the units of `box`. */
  strokeWidth?: number;
  evenOdd?: boolean;
  opacity?: number;
  /** Dash and gap lengths, in the units of `box`. */
  dash?: number[];
  /** Line ends and corners. Round when not said. */
  cap?: 'butt' | 'square';
  join?: 'miter' | 'bevel';
}

const SAFE_D = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/;
export const MAX_PARTS = 4000;

export function readParts(raw: unknown): VectorPart[] {
  if (!Array.isArray(raw)) return [];
  const out: VectorPart[] = [];
  for (const item of raw.slice(0, MAX_PARTS)) {
    const p = item as Partial<VectorPart> | null;
    if (!p || typeof p.d !== 'string' || !SAFE_D.test(p.d)) continue;
    const fill = parsePaint(p.fill);
    const stroke = toHex(p.stroke);
    out.push({
      d: p.d,
      ...(fill ? { fill: paintCss(fill) } : {}),
      ...(stroke ? { stroke, strokeWidth: typeof p.strokeWidth === 'number' && p.strokeWidth > 0 ? p.strokeWidth : 1 } : {}),
      ...(p.evenOdd ? { evenOdd: true } : {}),
      ...(Array.isArray(p.dash) && p.dash.length && p.dash.length <= 8 && p.dash.every((v) => typeof v === 'number' && v >= 0) && p.dash.some((v) => v > 0) ? { dash: p.dash } : {}),
      ...(p.cap === 'butt' || p.cap === 'square' ? { cap: p.cap } : {}),
      ...(p.join === 'miter' || p.join === 'bevel' ? { join: p.join } : {}),
      ...(typeof p.opacity === 'number' ? { opacity: Math.min(1, Math.max(0, p.opacity)) } : {}),
    });
  }
  return out;
}

/** Every colour in the artwork, most used first. What the colour swatches show. */
export function vectorColours(v: Pick<VectorObject, 'parts'>): string[] {
  const seen = new Map<string, number>();
  for (const p of readParts(v.parts)) for (const c of [p.fill, p.stroke]) if (c) seen.set(c, (seen.get(c) ?? 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

export const recolourVector = (v: VectorObject, from: string, to: string): VectorObject => ({
  ...v,
  parts: readParts(v.parts).map((p) => ({
    ...p,
    ...(p.fill === from ? { fill: to } : {}),
    ...(p.stroke === from ? { stroke: toHex(to) ?? p.stroke } : {}),
  })),
});

/** Paths in the units of a width by height sheet, as one object placed where they were. */
export function vectorFrom(parts: { path: Segment[]; part: Omit<VectorPart, 'd'> }[], sheet: { width: number; height: number }, name: string): VectorObject | null {
  const boxes = parts.map((p) => pathBox(p.path)).filter((b): b is NonNullable<typeof b> => !!b);
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)); const y = Math.min(...boxes.map((b) => b.y));
  /* A straight line has no height; it still needs a box to be picked up by. */
  const thin = Math.max(sheet.width, sheet.height) / 400;
  const w = Math.max(thin, Math.max(...boxes.map((b) => b.x + b.w)) - x);
  const h = Math.max(thin, Math.max(...boxes.map((b) => b.y + b.h)) - y);
  return {
    id: objectId('v'), type: 'vector', name,
    x: x / sheet.width, y: y / sheet.height, w: w / sheet.width, h: h / sheet.height,
    rotation: 0, opacity: 1, visible: true, locked: false, z: 1,
    box: [w, h],
    parts: parts.map((p) => ({ ...p.part, d: pathData(transformPath(p.path, [1, 0, 0, 1, -x, -y])) })),
  };
}

/** One object per path, each exactly where it was drawn. */
export function breakApart(page: DesignPage, id: string): { page: DesignPage; ids: string[] } {
  const v = page.objects.find((o) => o.id === id);
  if (!v || v.type !== 'vector' || v.rotation || v.skew || v.flipX || v.flipY) return { page, ids: [] };
  const parts = readParts(v.parts);
  if (parts.length < 2) return { page, ids: [] };
  const outline = readCut(v.cut);
  const sheet = { width: v.box[0] / v.w, height: v.box[1] / v.h };
  const made = parts.map((p, i) => {
    const { d, ...part } = p;
    const path = transformPath(parsePath(d), [1, 0, 0, 1, v.x * sheet.width, v.y * sheet.height]);
    const out = vectorFrom([{ path, part }], sheet, `${v.name} ${i + 1}`);
    /* Fractions of one layer step, settled into whole numbers by the caller's reorder. */
    /* What the whole was cut to, each piece still is. */
    const cut = out && outline?.map(([px, py]): [number, number] => [(v.x + px * v.w - out.x) / out.w, (v.y + py * v.h - out.y) / out.h]);
    return out && { ...out, ...(cut ? { cut } : {}), ...(v.blur ? { blur: v.blur } : {}), opacity: v.opacity, blend: v.blend, parentId: v.parentId, z: v.z + i / (parts.length + 1) } as VectorObject;
  }).filter((o): o is VectorObject => !!o);
  return { page: { ...page, objects: page.objects.flatMap((o): DesignObject[] => (o.id === id ? made : [o])) }, ids: made.map((o) => o.id) };
}

/** Ready-made vector shapes, drawn on a 100 by 100 sheet. */
export const VECTOR_SHAPES: { key: string; name: string; d: string; line?: boolean; ratio?: number }[] = [
  { key: 'heart', name: 'Heart', d: 'M50 92C22 70 4 52 4 31C4 16 15 6 28 6C38 6 46 12 50 21C54 12 62 6 72 6C85 6 96 16 96 31C96 52 78 70 50 92Z' },
  { key: 'bubble', name: 'Speech bubble', d: 'M12 6H88Q98 6 98 16V60Q98 70 88 70H44L22 94V70H12Q2 70 2 60V16Q2 6 12 6Z' },
  { key: 'ring', name: 'Ring', d: 'M50 2A48 48 0 1 1 49.99 2ZM50 20A30 30 0 1 0 50.01 20Z' },
  { key: 'half', name: 'Half circle', d: 'M2 98A48 48 0 0 1 98 98Z', ratio: 2 },
  { key: 'quarter', name: 'Quarter circle', d: 'M2 98V2A96 96 0 0 1 98 98Z' },
  { key: 'moon', name: 'Moon', d: 'M66 4A48 48 0 1 0 96 66A38 38 0 1 1 66 4Z' },
  { key: 'drop', name: 'Drop', d: 'M50 2C66 28 84 46 84 64A34 34 0 0 1 16 64C16 46 34 28 50 2Z' },
  { key: 'cloud', name: 'Cloud', d: 'M26 84A22 22 0 0 1 22 41A26 26 0 0 1 70 32A24 24 0 0 1 78 84Z', ratio: 1.4 },
  { key: 'blob', name: 'Soft shape', d: 'M54 4C78 2 98 22 96 46C95 64 86 74 74 86C60 100 34 98 18 84C2 70 0 46 10 28C18 12 34 6 54 4Z' },
  { key: 'blob2', name: 'Soft shape 2', d: 'M30 8C46 -2 74 6 88 24C102 42 96 66 80 78C66 88 56 100 36 94C14 88 -2 68 4 44C8 28 16 16 30 8Z' },
  { key: 'ribbon', name: 'Ribbon', d: 'M2 10H98L84 50L98 90H2L16 50Z', ratio: 3.4 },
  { key: 'tag', name: 'Price tag', d: 'M4 30L34 4H96V96H34L4 70ZM28 42A8 8 0 1 0 28.01 42Z', ratio: 1.7 },
  { key: 'arch', name: 'Arch', d: 'M4 98V50A46 46 0 0 1 96 50V98Z', ratio: 0.8 },
  { key: 'wave', name: 'Wave band', d: 'M0 30C20 4 34 4 50 26C66 48 82 46 100 22V100H0Z', ratio: 4 },
  { key: 'swoosh', name: 'Swoosh', d: 'M2 74C30 86 70 66 98 14C82 72 34 104 2 74Z', ratio: 2.4 },
  { key: 'squiggle', name: 'Squiggle', d: 'M4 50C14 10 24 10 32 50C40 90 50 90 58 50C66 10 76 10 84 50C88 70 92 74 96 70', line: true, ratio: 3 },
  { key: 'curve', name: 'Curved line', d: 'M4 90C30 10 70 10 96 90', line: true, ratio: 2 },
  { key: 'arrow-curve', name: 'Curved arrow', d: 'M6 90C10 40 40 16 88 22M66 6L90 22L70 44', line: true },
  { key: 'bracket', name: 'Corner bracket', d: 'M96 4H4V96', line: true },
  { key: 'underline', name: 'Brush underline', d: 'M2 60C24 40 62 34 98 42C74 44 44 52 24 72C40 64 60 60 78 62', line: true, ratio: 6 },
];

export function newVectorShape(key: string, page: Pick<DesignPage, 'width' | 'height'>, colour: string): VectorObject | null {
  const s = VECTOR_SHAPES.find((x) => x.key === key);
  const path = s && parsePath(s.d);
  const box = path && pathBox(path);
  if (!s || !path || !box) return null;
  const ratio = s.ratio ?? box.w / box.h;
  const w = ratio > 2 ? 0.5 : 0.3;
  const h = (w * page.width) / ratio / page.height;
  /* Drawn at its real proportions, so a line keeps an even weight. */
  const [bw, bh] = [100 * Math.max(1, ratio), 100 * Math.max(1, ratio) / ratio];
  const scaled = transformPath(path, [bw / box.w, 0, 0, bh / box.h, -(box.x * bw) / box.w, -(box.y * bh) / box.h]);
  const hex = toHex(colour) ?? '#4f46e5';
  return {
    id: objectId('v'), type: 'vector', name: s.name,
    x: (1 - w) / 2, y: (1 - h) / 2, w, h, rotation: 0, opacity: 1, visible: true, locked: false, z: 1,
    box: [bw, bh],
    parts: [{ d: pathData(scaled), evenOdd: true, ...(s.line ? { stroke: hex, strokeWidth: 5 } : { fill: hex }) }],
  };
}
