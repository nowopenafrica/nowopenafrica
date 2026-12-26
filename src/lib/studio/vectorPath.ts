/**
 * SVG path data, read into absolute moves, lines and cubic curves.
 *
 * An imported logo is paths inside transformed groups. To make each one an
 * object with its own box, the transform has to be folded into the numbers and
 * the exact bounds worked out. Both need the path as data, not as a string.
 */

export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** `a` applied after `b`: the order SVG nests a child's transform in its parent's. */
export const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
export const applyMatrix = (m: Matrix, x: number, y: number): [number, number] =>
  [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const RAD = Math.PI / 180;

/** The `transform` attribute as one matrix. An unknown function is ignored. */
export function parseTransform(value: string | null): Matrix {
  let out = IDENTITY;
  for (const [, name, args] of (value ?? '').matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const n = args.split(/[\s,]+/).filter(Boolean).map(Number);
    if (n.some((x) => !Number.isFinite(x))) continue;
    let m: Matrix | null = null;
    if (name === 'matrix' && n.length === 6) m = n as Matrix;
    else if (name === 'translate') m = [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0];
    else if (name === 'scale') m = [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0];
    else if (name === 'skewX') m = [1, 0, Math.tan((n[0] ?? 0) * RAD), 1, 0, 0];
    else if (name === 'skewY') m = [1, Math.tan((n[0] ?? 0) * RAD), 0, 1, 0, 0];
    else if (name === 'rotate') {
      const c = Math.cos((n[0] ?? 0) * RAD); const s = Math.sin((n[0] ?? 0) * RAD);
      const [cx, cy] = [n[1] ?? 0, n[2] ?? 0];
      m = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
    }
    if (m) out = multiply(out, m);
  }
  return out;
}

export type Segment =
  | { c: 'M' | 'L'; p: [number, number] }
  | { c: 'C'; p: [number, number, number, number, number, number] }
  | { c: 'Z' };

/** One elliptical arc as cubic curves (the SVG implementation notes, F.6). */
function arcToCubics(x1: number, y1: number, rxIn: number, ryIn: number, phiDeg: number, large: boolean, sweep: boolean, x2: number, y2: number): Segment[] {
  let rx = Math.abs(rxIn); let ry = Math.abs(ryIn);
  if (!rx || !ry) return [{ c: 'L', p: [x2, y2] }];
  if (x1 === x2 && y1 === y2) return [];
  const phi = phiDeg * RAD; const cos = Math.cos(phi); const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2; const dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy; const yp = -sin * dx + cos * dy;
  const over = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (over > 1) { rx *= Math.sqrt(over); ry *= Math.sqrt(over); }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / (rx * rx * yp * yp + ry * ry * xp * xp)));
  const cxp = (k * rx * yp) / ry; const cyp = (-k * ry * xp) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2; const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const start = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx);
  let delta = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx) - start;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  const pieces = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9));
  const step = delta / pieces;
  const t = (4 / 3) * Math.tan(step / 4);
  const at = (a: number, tx: number, ty: number): [number, number] => {
    const u = rx * (Math.cos(a) - tx * Math.sin(a)); const v = ry * (Math.sin(a) + ty * Math.cos(a));
    return [cx + cos * u - sin * v, cy + sin * u + cos * v];
  };
  const out: Segment[] = [];
  for (let i = 0; i < pieces; i += 1) {
    const a = start + i * step; const b = a + step;
    const c1 = at(a, t, t); const c2 = at(b, -t, -t);
    const end = i === pieces - 1 ? [x2, y2] as [number, number] : at(b, 0, 0);
    out.push({ c: 'C', p: [...c1, ...c2, ...end] });
  }
  return out;
}

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** Read path data. Stops at the first thing it cannot read, as SVG says to. */
export function parsePath(d: string): Segment[] {
  const out: Segment[] = [];
  let i = 0; let x = 0; let y = 0; let sx = 0; let sy = 0;
  let cmd = ''; let lastC: [number, number] | null = null; let lastQ: [number, number] | null = null;
  const NUM = /[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/y;
  const FLAG = /[\s,]*([01])/y;
  const read = (re: RegExp): number | null => {
    re.lastIndex = i;
    const m = re.exec(d);
    if (!m) return null;
    i = re.lastIndex;
    return Number(m[1]);
  };
  while (i < d.length) {
    const gap = /[\s,]*/y; gap.lastIndex = i; gap.exec(d); i = gap.lastIndex;
    if (i >= d.length) break;
    if (/[a-zA-Z]/.test(d[i])) { cmd = d[i]; i += 1; } else if (!cmd || cmd.toUpperCase() === 'Z') break;
    const up = cmd.toUpperCase(); const rel = cmd !== up; const count = ARGS[up];
    if (count === undefined) break;
    if (up === 'Z') { out.push({ c: 'Z' }); x = sx; y = sy; lastC = lastQ = null; continue; }
    const a: number[] = [];
    for (let k = 0; k < count; k += 1) {
      const n = read(up === 'A' && (k === 3 || k === 4) ? FLAG : NUM);
      if (n === null) return out;
      a.push(n);
    }
    const ox = rel ? x : 0; const oy = rel ? y : 0;
    const quad = (qx: number, qy: number, ex: number, ey: number) => {
      out.push({ c: 'C', p: [x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey] });
      lastQ = [qx, qy]; lastC = null; x = ex; y = ey;
    };
    if (up === 'M') { x = a[0] + ox; y = a[1] + oy; sx = x; sy = y; out.push({ c: 'M', p: [x, y] }); cmd = rel ? 'l' : 'L'; lastC = lastQ = null; }
    else if (up === 'L' || up === 'H' || up === 'V') {
      const nx = up === 'V' ? x : a[0] + ox; const ny = up === 'V' ? a[0] + oy : up === 'H' ? y : a[1] + oy;
      x = nx; y = ny; out.push({ c: 'L', p: [x, y] }); lastC = lastQ = null;
    } else if (up === 'C' || up === 'S') {
      const [c1x, c1y] = up === 'C' ? [a[0] + ox, a[1] + oy] : lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y];
      const r = up === 'C' ? a.slice(2) : a;
      const p: [number, number, number, number, number, number] = [c1x, c1y, r[0] + ox, r[1] + oy, r[2] + ox, r[3] + oy];
      out.push({ c: 'C', p }); lastC = [p[2], p[3]]; lastQ = null; x = p[4]; y = p[5];
    } else if (up === 'Q') quad(a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy);
    else if (up === 'T') { const q: [number, number] = lastQ ? [2 * x - lastQ[0], 2 * y - lastQ[1]] : [x, y]; quad(q[0], q[1], a[0] + ox, a[1] + oy); }
    else { out.push(...arcToCubics(x, y, a[0], a[1], a[2], a[3] === 1, a[4] === 1, a[5] + ox, a[6] + oy)); x = a[5] + ox; y = a[6] + oy; lastC = lastQ = null; }
  }
  return out;
}

export const transformPath = (path: Segment[], m: Matrix): Segment[] => path.map((s) => {
  if (s.c === 'Z') return s;
  const p: number[] = [];
  for (let i = 0; i < s.p.length; i += 2) p.push(...applyMatrix(m, s.p[i], s.p[i + 1]));
  return { c: s.c, p } as Segment;
});

export interface PathBox { x: number; y: number; w: number; h: number }

/** Exact bounds: a curve is measured at its turning points, not at its handles. */
export function pathBox(path: Segment[]): PathBox | null {
  const xs: number[] = []; const ys: number[] = [];
  let from: [number, number] = [0, 0]; let start: [number, number] = [0, 0];
  const cubic = (a: number, b: number, c: number, d: number, into: number[]) => {
    into.push(a, d);
    const A = -a + 3 * b - 3 * c + d; const B = 2 * (a - 2 * b + c); const C = b - a;
    const roots = Math.abs(A) < 1e-9 ? (Math.abs(B) < 1e-9 ? [] : [-C / B])
      : (() => { const q = B * B - 4 * A * C; return q < 0 ? [] : [(-B + Math.sqrt(q)) / (2 * A), (-B - Math.sqrt(q)) / (2 * A)]; })();
    for (const t of roots) if (t > 0 && t < 1) { const u = 1 - t; into.push(u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d); }
  };
  path.forEach((s, i) => {
    if (s.c === 'Z') { from = start; return; }
    if (s.c === 'C') { cubic(from[0], s.p[0], s.p[2], s.p[4], xs); cubic(from[1], s.p[1], s.p[3], s.p[5], ys); from = [s.p[4], s.p[5]]; return; }
    /* A move with nothing drawn after it leaves no mark. */
    if (s.c === 'M') { start = s.p; from = s.p; if (path[i + 1] && path[i + 1].c !== 'M') { xs.push(s.p[0]); ys.push(s.p[1]); } return; }
    xs.push(s.p[0]); ys.push(s.p[1]); from = s.p;
  });
  if (!xs.length) return null;
  const x = xs.reduce((m, n) => Math.min(m, n)); const y = ys.reduce((m, n) => Math.min(m, n));
  return { x, y, w: xs.reduce((m, n) => Math.max(m, n)) - x, h: ys.reduce((m, n) => Math.max(m, n)) - y };
}

const r = (n: number) => String(Math.round(n * 1000) / 1000);
export const pathData = (path: Segment[]): string => path.map((s) => (s.c === 'Z' ? 'Z' : `${s.c}${s.p.map(r).join(' ')}`)).join('');

const K = 0.5522847498;
export const ellipsePath = (cx: number, cy: number, rx: number, ry: number): Segment[] => [
  { c: 'M', p: [cx + rx, cy] },
  { c: 'C', p: [cx + rx, cy + K * ry, cx + K * rx, cy + ry, cx, cy + ry] },
  { c: 'C', p: [cx - K * rx, cy + ry, cx - rx, cy + K * ry, cx - rx, cy] },
  { c: 'C', p: [cx - rx, cy - K * ry, cx - K * rx, cy - ry, cx, cy - ry] },
  { c: 'C', p: [cx + K * rx, cy - ry, cx + rx, cy - K * ry, cx + rx, cy] },
  { c: 'Z' },
];
export const rectPath = (x: number, y: number, w: number, h: number, rx = 0, ry = rx): Segment[] => (rx > 0
  ? parsePath(`M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`)
  : parsePath(`M${x} ${y}H${x + w}V${y + h}H${x}Z`));

/** A hand-drawn stroke as a smooth curve through its points. */
export function smoothPath(points: [number, number][], closed: boolean): Segment[] {
  if (points.length < 2) return [];
  const at = (i: number) => (closed ? points[(i + points.length) % points.length] : points[Math.min(points.length - 1, Math.max(0, i))]);
  const out: Segment[] = [{ c: 'M', p: points[0] }];
  for (let i = 0; i < (closed ? points.length : points.length - 1); i += 1) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push({ c: 'C', p: [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]] });
  }
  if (closed) out.push({ c: 'Z' });
  return out;
}

/** Drop points that hardly bend the line (Ramer-Douglas-Peucker). */
export function simplify(points: [number, number][], tolerance: number): [number, number][] {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0; let at = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i];
    const gap = len ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (gap > far) { far = gap; at = i; }
  }
  if (far <= tolerance) return [a, b];
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}
