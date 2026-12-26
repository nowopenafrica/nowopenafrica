/**
 * Outlines shared by graphics (what a shape looks like) and masks (what part
 * of a clip shows). One path builder, so a star mask and a star graphic are
 * the same star.
 */

import type { MaskKind, VideoShapeKind } from './videoDocument';
import type { IconElement } from './icons';

type Kind = VideoShapeKind | MaskKind;

export const SHAPE_LABELS: Record<VideoShapeKind, string> = {
  rect: 'Rectangle', ellipse: 'Circle', triangle: 'Triangle', diamond: 'Diamond', hexagon: 'Hexagon', star: 'Star', heart: 'Heart',
  arrow: 'Arrow', line: 'Line', burst: 'Burst', speech: 'Speech bubble', ring: 'Ring', icon: 'Icon',
};
export const MASK_LABELS: Record<MaskKind, string> = {
  rect: 'Rectangle', ellipse: 'Circle', triangle: 'Triangle', diamond: 'Diamond', hexagon: 'Hexagon', star: 'Star', heart: 'Heart',
  free: 'Draw your own', text: 'Words', image: 'Picture',
};

/** Corner points, 0..1 of the box, for the straight-edged kinds; null for the curved ones. */
export function polygonFor(kind: Kind): [number, number][] | null {
  const ring = (n: number, rOuter: number, rInner: number, turn = -Math.PI / 2): [number, number][] =>
    Array.from({ length: n * 2 }, (_, i) => {
      const r = i % 2 === 0 ? rOuter : rInner;
      const a = turn + (i * Math.PI) / n;
      return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)];
    });
  switch (kind) {
    case 'triangle': return [[0.5, 0], [1, 1], [0, 1]];
    case 'diamond': return [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
    case 'hexagon': return [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]];
    case 'star': return ring(5, 0.5, 0.2);
    case 'burst': return ring(14, 0.5, 0.4);
    case 'arrow': return [[0, 0.3], [0.58, 0.3], [0.58, 0], [1, 0.5], [0.58, 1], [0.58, 0.7], [0, 0.7]];
    case 'speech': return null;
    default: return null;
  }
}

type PathCtx = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'rect' | 'ellipse' | 'arcTo' | 'bezierCurveTo'>;

export function rounded(ctx: PathCtx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Start a path for `kind` filling the box. `radius` is 0..0.5 of the shorter side. */
export function tracePath(ctx: PathCtx, kind: Kind, x: number, y: number, w: number, h: number, opts: { radius?: number; points?: [number, number][] } = {}): void {
  ctx.beginPath();
  const pts = kind === 'free' ? opts.points ?? [] : polygonFor(kind);
  if (pts) {
    pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(x + px * w, y + py * h) : ctx.lineTo(x + px * w, y + py * h)));
    if (pts.length) ctx.closePath();
    return;
  }
  switch (kind) {
    case 'ellipse':
    case 'ring':
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      return;
    case 'heart':
      ctx.moveTo(x + w / 2, y + h);
      ctx.bezierCurveTo(x - w * 0.18, y + h * 0.58, x + w * 0.02, y - h * 0.12, x + w / 2, y + h * 0.24);
      ctx.bezierCurveTo(x + w * 0.98, y - h * 0.12, x + w * 1.18, y + h * 0.58, x + w / 2, y + h);
      ctx.closePath();
      return;
    case 'speech':
      rounded(ctx, x, y, w, h * 0.78, Math.min(w, h) * 0.18);
      ctx.moveTo(x + w * 0.22, y + h * 0.76);
      ctx.lineTo(x + w * 0.2, y + h);
      ctx.lineTo(x + w * 0.45, y + h * 0.76);
      ctx.closePath();
      return;
    default:
      if (opts.radius) rounded(ctx, x, y, w, h, opts.radius * Math.min(w, h));
      else ctx.rect(x, y, w, h);
  }
}

/** Draw icon elements (24 x 24 units) centred in the box, in one colour. */
export function drawIcon(ctx: CanvasRenderingContext2D, els: IconElement[], x: number, y: number, w: number, h: number, colour: string, weight = 2) {
  if (typeof Path2D === 'undefined') return;
  const s = Math.min(w, h) / 24;
  ctx.save();
  ctx.translate(x + (w - 24 * s) / 2, y + (h - 24 * s) / 2);
  ctx.scale(s, s);
  ctx.strokeStyle = colour;
  ctx.lineWidth = weight;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const n = (v: string | undefined, d = 0) => (v === undefined ? d : Number(v) || 0);
  for (const [tag, a] of els) {
    const p = new Path2D();
    if (tag === 'path') p.addPath(new Path2D(a.d));
    else if (tag === 'circle') p.arc(n(a.cx), n(a.cy), n(a.r), 0, Math.PI * 2);
    else if (tag === 'ellipse') p.ellipse(n(a.cx), n(a.cy), n(a.rx), n(a.ry), 0, 0, Math.PI * 2);
    else if (tag === 'line') { p.moveTo(n(a.x1), n(a.y1)); p.lineTo(n(a.x2), n(a.y2)); }
    else if (tag === 'rect') rounded(p as unknown as PathCtx, n(a.x), n(a.y), n(a.width), n(a.height), n(a.rx));
    else {
      const nums = (a.points ?? '').trim().split(/[\s,]+/).map(Number);
      for (let i = 0; i + 1 < nums.length; i += 2) { if (i === 0) p.moveTo(nums[i], nums[i + 1]); else p.lineTo(nums[i], nums[i + 1]); }
      if (tag === 'polygon') p.closePath();
    }
    ctx.stroke(p);
  }
  ctx.restore();
}

/** Thin out a drawn outline (Ramer-Douglas-Peucker): a mouse path has hundreds of points, a mask needs tens. */
export function simplify(points: [number, number][], tolerance = 0.006): [number, number][] {
  if (points.length <= 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const len = Math.hypot(bx - ax, by - ay);
  let far = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const d = len === 0 ? Math.hypot(x - ax, y - ay) : Math.abs((by - ay) * x - (bx - ax) * y + bx * ay - by * ax) / len;
    if (d > far) { far = d; at = i; }
  }
  if (far <= tolerance) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}
