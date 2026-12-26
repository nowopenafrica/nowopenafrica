/**
 * What a shape, a letter or a page is filled with: one colour or a gradient.
 *
 * Stored as the CSS string the renderer already draws (templates have saved
 * `linear-gradient(...)` in `fill` since looks existed), so nothing needs
 * converting. This reads that string back into parts the panel can edit, and
 * refuses anything that is not a plain gradient of hex colours: a fill comes
 * out of a jsonb column and must never be able to carry `url(...)`.
 */

export interface Stop { colour: string; at: number }
export type Paint =
  | { kind: 'solid'; colour: string }
  | { kind: 'linear'; angle: number; stops: Stop[] }
  /** `at` is the middle and `r` the reach across and down, fractions of the box. */
  | { kind: 'radial'; stops: Stop[]; at?: [number, number]; r?: [number, number] };

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const two = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const NAMED: Record<string, string> = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', gray: '#808080', grey: '#808080', silver: '#c0c0c0', gold: '#ffd700', navy: '#000080', teal: '#008080', maroon: '#800000', lime: '#00ff00', cyan: '#00ffff', aqua: '#00ffff', magenta: '#ff00ff', fuchsia: '#ff00ff', brown: '#a52a2a', olive: '#808000', tomato: '#ff6347', crimson: '#dc143c', coral: '#ff7f50', indigo: '#4b0082', beige: '#f5f5dc', ivory: '#fffff0' };

/** Hex, rgb(), rgba() or a common name, as hex. Null for anything else. */
export function toHex(value: string | null | undefined): string | null {
  const v = (value ?? '').trim().toLowerCase();
  if (HEX.test(v)) return v.length === 4 ? `#${[...v.slice(1)].map((c) => c + c).join('')}` : v;
  if (NAMED[v]) return NAMED[v];
  const m = /^rgba?\(\s*([\d.]+)(%?)[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(v);
  if (!m) return null;
  const k = m[2] ? 2.55 : 1;
  const alpha = m[5] === undefined ? 1 : Number(m[5]) / (m[6] ? 100 : 1);
  return `#${two(Number(m[1]) * k)}${two(Number(m[3]) * k)}${two(Number(m[4]) * k)}${alpha < 1 ? two(alpha * 255) : ''}`;
}

const splitTop = (s: string): string[] => {
  const out: string[] = []; let depth = 0; let from = 0;
  [...s].forEach((c, i) => { if (c === '(') depth += 1; else if (c === ')') depth -= 1; else if (c === ',' && !depth) { out.push(s.slice(from, i)); from = i + 1; } });
  return [...out, s.slice(from)].map((x) => x.trim());
};
const SIDES: Record<string, number> = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270, 'to top right': 45, 'to bottom right': 135, 'to bottom left': 225, 'to top left': 315 };

/** The paint a CSS string describes, or null when it is not one this can edit. */
export function parsePaint(css: string | null | undefined): Paint | null {
  const flat = toHex(css);
  if (flat) return { kind: 'solid', colour: flat };
  const m = /^(linear|radial)-gradient\((.*)\)$/is.exec((css ?? '').trim());
  if (!m) return null;
  const parts = splitTop(m[2]);
  let angle = 180; let place: { at?: [number, number]; r?: [number, number] } = {};
  if (m[1] === 'linear') {
    const deg = /^(-?[\d.]+)deg$/.exec(parts[0]);
    if (deg) { angle = Number(deg[1]); parts.shift(); } else if (parts[0] in SIDES) angle = SIDES[parts.shift()!];
  } else if (!toHex(parts[0].replace(/\s+[\d.]+%$/, ''))) {
    const g = /^(?:(?:circle|ellipse)\s*)?(?:([\d.]+)%\s+([\d.]+)%\s*)?(?:at\s+(-?[\d.]+)%\s+(-?[\d.]+)%)?$/.exec(parts.shift()!);
    const at = g?.[3] === undefined ? null : [Number(g[3]) / 100, Number(g[4]) / 100] as [number, number];
    if (g?.[1]) place = { r: [Number(g[1]) / 100, Number(g[2]) / 100], at: at ?? [0.5, 0.5] };
    else if (at && (at[0] !== 0.5 || at[1] !== 0.5)) place = { at };
  }
  const stops: Stop[] = [];
  for (const [i, p] of parts.entries()) {
    const s = /^(.*?)(?:\s+(-?[\d.]+)%)?$/.exec(p);
    const colour = toHex(s?.[1]);
    if (!s || !colour) return null;
    stops.push({ colour, at: s[2] === undefined ? i / Math.max(1, parts.length - 1) : Number(s[2]) / 100 });
  }
  if (stops.length < 2) return null;
  return m[1] === 'linear' ? { kind: 'linear', angle, stops } : { kind: 'radial', stops, ...place };
}

const stopsCss = (stops: Stop[]) => stops.map((s) => `${toHex(s.colour) ?? '#000000'} ${Math.round(Math.min(1, Math.max(0, s.at)) * 1000) / 10}%`).join(', ');
export function paintCss(p: Paint): string {
  if (p.kind === 'solid') return toHex(p.colour) ?? '#000000';
  if (p.kind === 'linear') return `linear-gradient(${Math.round(p.angle * 10) / 10}deg, ${stopsCss(p.stops)})`;
  const pc = (v: number) => `${Math.round(v * 1000) / 10}%`;
  const [x, y] = p.at ?? [0.5, 0.5];
  return `radial-gradient(${p.r ? `${pc(p.r[0])} ${pc(p.r[1])}` : 'circle'} at ${pc(x)} ${pc(y)}, ${stopsCss(p.stops)})`;
}

/** The same glow as SVG `<radialGradient>` attributes; none for one centred in its box. */
export function glowAttributes(p: Extract<Paint, { kind: 'radial' }>): { cx?: number; cy?: number; r?: number; gradientTransform?: string } {
  if (!p.at && !p.r) return {};
  const [x, y] = p.at ?? [0.5, 0.5]; const [rx, ry] = p.r ?? [0.5, 0.5];
  return { cx: 0, cy: 0, r: 1, gradientTransform: `translate(${x} ${y}) scale(${Math.max(0.001, rx)} ${Math.max(0.001, ry)})` };
}

/** The first colour, for a swatch or for somewhere only one colour fits. */
export const mainColour = (css: string | null | undefined, fallback = '#111827'): string => {
  const p = parsePaint(css);
  return (!p ? fallback : p.kind === 'solid' ? p.colour : p.stops[0].colour).slice(0, 7);
};

/** The same gradient as an SVG `<linearGradient>` line across a box of w by h. */
export function gradientLine(angle: number, w = 1, h = 1): { x1: number; y1: number; x2: number; y2: number } {
  const a = (angle * Math.PI) / 180; const [dx, dy] = [Math.sin(a), -Math.cos(a)];
  const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
  return { x1: (w / 2 - dx * half) / w, y1: (h / 2 - dy * half) / h, x2: (w / 2 + dx * half) / w, y2: (h / 2 + dy * half) / h };
}

export const GRADIENTS: { name: string; css: string }[] = ([
  ['Sunrise', 135, '#ff9a3c', '#ff3d77'], ['Lagoon', 135, '#0ea5e9', '#0f766e'], ['Royal', 135, '#4f46e5', '#9333ea'], ['Forest', 160, '#14532d', '#65a30d'],
  ['Gold leaf', 120, '#7c4a03', '#f5d485'], ['Midnight', 160, '#0f172a', '#334155'], ['Blush', 135, '#fbcfe8', '#fda4af'], ['Ember', 160, '#450a0a', '#ea580c'],
  ['Mint', 135, '#d1fae5', '#5eead4'], ['Clay', 135, '#78350f', '#d6a17a'], ['Orchid', 120, '#c026d3', '#f472b6'], ['Sky', 180, '#38bdf8', '#e0f2fe'],
  ['Ocean', 160, '#0c4a6e', '#22d3ee'], ['Lime', 135, '#3f6212', '#bef264'], ['Pearl', 160, '#f8fafc', '#cbd5e1'], ['Charcoal', 135, '#111827', '#4b5563'],
] as [string, number, string, string][]).map(([name, angle, a, b]) => ({ name, css: paintCss({ kind: 'linear', angle, stops: [{ colour: a, at: 0 }, { colour: b, at: 1 }] }) }));
