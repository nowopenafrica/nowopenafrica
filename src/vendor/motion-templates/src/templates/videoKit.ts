// Shared pieces for video templates: the clip fields every one of them has,
// the four sizes, and text helpers used across layouts.
import { type TemplateField, type SizeVariant, SIZE, fitSize, font, footage, roundRect, sizeOf, text, wrap } from '../engine.ts';

/** The clip, where to start it, and whether to keep its sound. */
export const clipFields = (label = 'Your video clip'): TemplateField[] => [
  { key: 'clip', label, type: 'video', help: 'MP4 plays in every browser. A clip shorter than the template loops.' },
  { key: 'clipStart', label: 'Start the clip at (seconds)', type: 'text', default: '0', maxLength: 6 },
  { key: 'sound', label: 'Sound', type: 'select', default: 'Keep clip sound', options: ['Keep clip sound', 'Silent'] },
];

/** Vertical, portrait, square and landscape. */
export const FOUR_SIZES = (vertical = 'ig-reel', landscape = 'social-landscape-16x9'): SizeVariant[] => [
  SIZE.vertical(vertical),
  SIZE.portrait(),
  SIZE.square(),
  SIZE.landscape(landscape),
];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const lerpBox = (a: Box, b: Box, p: number): Box => ({
  x: a.x + (b.x - a.x) * p,
  y: a.y + (b.y - a.y) * p,
  w: a.w + (b.w - a.w) * p,
  h: a.h + (b.h - a.h) * p,
});

/** Wrapped text that fits a box: returns the lines and size, top-aligned at y. */
export function paragraph(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  maxW: number,
  maxH: number,
  opts: { max: number; weight?: number; family?: string; color: string; align?: CanvasTextAlign; lineH?: number; alpha?: number; stroke?: string },
) {
  const lh = opts.lineH ?? 1.12;
  let size = opts.max;
  let lines: string[] = [];
  for (; size > 14; size -= 2) {
    ctx.font = font(size, opts.weight ?? 800, opts.family);
    lines = wrap(ctx, s, maxW);
    if (lines.length * size * lh <= maxH && lines.every((l) => ctx.measureText(l).width <= maxW)) break;
  }
  ctx.save();
  ctx.globalAlpha *= opts.alpha ?? 1;
  ctx.font = font(size, opts.weight ?? 800, opts.family);
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  lines.forEach((ln, i) => {
    const ly = y + i * size * lh;
    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = Math.max(4, size * 0.16);
      ctx.strokeText(ln, x, ly);
    }
    ctx.fillStyle = opts.color;
    ctx.fillText(ln, x, ly);
  });
  ctx.restore();
  return { size, lines, height: lines.length * size * lh };
}

/** Darken the bottom of the frame (from `from` × height down) so text stays readable. */
export function scrimBottom(ctx: CanvasRenderingContext2D, w: number, h: number, from: number, alpha = 0.78) {
  const g = ctx.createLinearGradient(0, h * from, 0, h);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, h * from, w, h * (1 - from));
}

/** Darken the top of the frame down to `to` × height. */
export function scrimTop(ctx: CanvasRenderingContext2D, w: number, h: number, to: number, alpha = 0.6) {
  const g = ctx.createLinearGradient(0, 0, 0, h * to);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h * to);
}

/**
 * Fields for templates that take several clips: clip1…clipN with a start
 * point each, and which clip's sound goes into the export.
 */
export const multiClipFields = (labels: string[], sound = 'Sound from clip 1'): TemplateField[] => [
  ...labels.flatMap((label, i): TemplateField[] => [
    { key: `clip${i + 1}`, label, type: 'video', help: i === 0 ? 'MP4 plays in every browser. A clip shorter than the template loops.' : undefined },
    { key: `clip${i + 1}Start`, label: `${label}: start at (seconds)`, type: 'text', default: '0', maxLength: 6 },
  ]),
  { key: 'sound', label: 'Sound', type: 'select', default: sound, options: [...labels.map((_, i) => `Sound from clip ${i + 1}`), 'Silent'], help: 'One clip’s sound plays through the whole video.' },
];

/** Placeholder colours so empty tiles read as different clips. */
export const TILE_TINTS = ['#E2603A', '#2F80ED', '#8E54E9', '#20A779'];

/** Cut a box into parts side by side ('h') or stacked ('v'), with gaps. */
export function splitBox(a: Box, dir: 'h' | 'v', parts: number[], gap: number): Box[] {
  const total = parts.reduce((x, y) => x + y, 0);
  const len = (dir === 'h' ? a.w : a.h) - gap * (parts.length - 1);
  let off = 0;
  return parts.map((p) => {
    const s = (len * p) / total;
    const b = dir === 'h' ? { x: a.x + off, y: a.y, w: s, h: a.h } : { x: a.x, y: a.y + off, w: a.w, h: s };
    off += s + gap;
    return b;
  });
}

/** Collage tiles for 2–4 clips, arranged to suit the area's shape. */
export function collageBoxes(a: Box, n: number, gap: number): Box[] {
  const wide = a.w >= a.h * 0.95;
  if (n >= 4) return splitBox(a, 'v', [1, 1], gap).flatMap((row) => splitBox(row, 'h', [1, 1], gap));
  if (n === 3) {
    if (wide) {
      const [big, side] = splitBox(a, 'h', [1.45, 1], gap);
      return [big, ...splitBox(side, 'v', [1, 1], gap)];
    }
    const [top, bottom] = splitBox(a, 'v', [1.1, 1], gap);
    return [top, ...splitBox(bottom, 'h', [1, 1], gap)];
  }
  return splitBox(a, wide ? 'h' : 'v', [1, 1], gap);
}

/** One clip in a rounded tile. */
export function clipTile(ctx: CanvasRenderingContext2D, clip: CanvasImageSource | null | undefined, b: Box, t: number, tint: string, r = 24, zoom = 1) {
  if (b.w <= 1 || b.h <= 1) return;
  ctx.save();
  roundRect(ctx, b.x, b.y, b.w, b.h, Math.min(r, b.w / 2, b.h / 2));
  ctx.clip();
  footage(ctx, clip, b.x, b.y, b.w, b.h, t, tint, zoom);
  ctx.restore();
}

/** Scale a box about its centre. */
export const scaleBox = (b: Box, s: number): Box => ({ x: b.x + (b.w * (1 - s)) / 2, y: b.y + (b.h * (1 - s)) / 2, w: b.w * s, h: b.h * s });

/**
 * The customer's logo if they added one, otherwise their name set in bold.
 * (x, y) is the anchor at the vertical centre; align says which edge x is.
 */
export function brandMark(
  ctx: CanvasRenderingContext2D,
  logo: CanvasImageSource | null | undefined,
  name: string,
  x: number,
  y: number,
  maxW: number,
  maxH: number,
  color: string,
  align: 'left' | 'center' | 'right' = 'left',
  alpha = 1,
) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (logo) {
    const [iw, ih] = sizeOf(logo);
    const s = Math.min(maxW / iw, maxH / ih);
    const w = iw * s;
    const h = ih * s;
    ctx.drawImage(logo, align === 'left' ? x : align === 'center' ? x - w / 2 : x - w, y - h / 2, w, h);
  } else if (name) {
    text(ctx, name, x, y, { size: fitSize(ctx, name, maxW, maxH * 0.8, 900), weight: 900, color, align });
  }
  ctx.restore();
}

/**
 * Count a figure up to its value: "3,500" → "1,750" at p = 0.5. Prefixes and
 * suffixes ("KSh 2.5M", "98%") are kept; text without a number is returned as is.
 */
export function countUp(value: string, p: number) {
  const m = /^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(value.trim());
  if (!m) return value;
  const [, pre, num, post] = m;
  const target = Number(num.replace(/,/g, ''));
  const decimals = num.includes('.') ? num.split('.')[1].length : 0;
  const now = target * Math.max(0, Math.min(1, p));
  let out = now.toFixed(decimals);
  if (num.includes(',')) out = Number(out).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return pre + out + post;
}

/** Lines of a longtext field, trimmed and without blanks. */
export const lines = (s: string | undefined, max = 99) => (s ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, max);
