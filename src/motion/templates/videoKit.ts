// Shared pieces for video templates: the clip fields every one of them has,
// the four sizes, and text helpers used across layouts.
import { type TemplateField, type SizeVariant, SIZE, font, wrap } from '../engine.ts';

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
