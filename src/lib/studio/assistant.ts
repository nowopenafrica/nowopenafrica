import { readableInk } from '../design/palettes';
import type { DesignObject, DesignPage, TextObject } from './designDocument';
import { inPaintOrder } from './designDocument';
import { inherited, leavesOf } from './hierarchy';
import { toHex, parsePaint } from './paint';
import { outerBounds, scaleSelection } from './selection';

/**
 * Whole-design suggestions.
 *
 * Rules, not a model: each one is a function from a page to a new page, made
 * of the same objects with the same ids. So every suggestion can be shown
 * before it is applied, applies as one undo step, costs nothing, and leaves
 * everything editable. Locked and hidden things are never touched.
 */

export interface Suggestion { title: string; note: string; page: DesignPage }
export type CommandKey = 'headline' | 'premium' | 'luxury' | 'balance' | 'align' | 'contrast' | 'layouts';

const free = (page: DesignPage) => inherited(page).objects.filter((o) => o.visible && !o.locked && o.type !== 'group');
const texts = (page: DesignPage) => free(page).filter((o): o is TextObject => o.type === 'text' && !!o.text.trim());
const headlineOf = (page: DesignPage) => [...texts(page)].sort((a, b) => b.size - a.size)[0] ?? null;
const change = (page: DesignPage, to: Map<string, Partial<DesignObject>>): DesignPage =>
  (to.size ? { ...page, objects: page.objects.map((o) => (to.has(o.id) ? { ...o, ...to.get(o.id) } as DesignObject : o)) } : page);

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** The middle colour of a fill, for judging what can be read on it. */
function flat(css: string | undefined): string | null {
  const p = parsePaint(css);
  if (!p) return null;
  if (p.kind === 'solid') return p.colour.length > 7 && p.colour.endsWith('00') ? null : p.colour.slice(0, 7);
  const mix = [1, 3, 5].map((i) => Math.round(p.stops.reduce((n, s) => n + parseInt(s.colour.slice(i, i + 2), 16), 0) / p.stops.length));
  return `#${mix.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}
/** What a piece of text sits on, or null over a picture, where one colour says nothing. */
function behind(page: DesignPage, t: TextObject): string | null {
  const under = inPaintOrder(inherited(page)).filter((o) => o.visible && o.z < t.z && o.type !== 'group' && o.type !== 'text' && o.type !== 'icon').reverse();
  const [cx, cy] = [t.x + t.w / 2, t.y + t.h / 2];
  for (const o of under) {
    if (cx < o.x || cx > o.x + o.w || cy < o.y || cy > o.y + o.h) continue;
    if (o.type !== 'shape') return null;
    const c = o.opacity > 0.6 ? flat(o.fill) : null;
    if (c) return c;
  }
  return page.backgroundMedia?.assetId ? null : flat(page.background ?? '#ffffff');
}

export function readable(page: DesignPage): DesignPage {
  const to = new Map<string, Partial<DesignObject>>();
  for (const t of texts(page)) {
    const ground = behind(page, t);
    const ink = (toHex(t.colour ?? '#111827') ?? '#111827').slice(0, 7);
    if (ground && contrast(ink, ground) < 4.5) to.set(t.id, { colour: readableInk(ground), gradient: undefined } as Partial<TextObject>);
  }
  return change(page, to);
}

export function prominent(page: DesignPage): DesignPage {
  const h = headlineOf(page);
  if (!h) return page;
  const others = free(page).filter((o) => o.id !== h.id && o.h < 0.6 && o.type !== 'group');
  const below = others.filter((o) => o.y >= h.y + h.h * 0.85);
  const ceiling = Math.max(0.03, ...others.filter((o) => o.type === 'text' && o.y < h.y).map((o) => Math.min(h.y, o.y + o.h)));
  const gap = below.length ? Math.max(0, Math.min(...below.map((o) => o.y)) - h.y - h.h) : Math.max(0, 0.96 - h.y - h.h);
  const room = below.length ? Math.max(0, 0.96 - Math.max(...below.map((o) => o.y + o.h))) : 0;
  const rise = Math.max(0, h.y - ceiling);
  /* As much of a quarter as there is space for: down into the gap, then by moving what is under it, then up. */
  for (let grow = 1.25; grow > 1.02; grow -= 0.05) {
    const size = Math.min(0.4, h.size * grow);
    const w = Math.max(h.w, Math.min(h.w * grow, 0.92));
    const tall = h.h * grow * ((h.w * grow) / w);
    const extra = tall - h.h;
    if (size <= h.size || extra > gap + room + rise) continue;
    const x = Math.min(Math.max(0.04, h.align === 'center' ? h.x - (w - h.w) / 2 : h.align === 'right' ? h.x + h.w - w : h.x), Math.max(0, 0.96 - w));
    const push = Math.min(Math.max(0, extra - gap), room);
    const up = Math.max(0, extra - gap - push);
    const to = new Map<string, Partial<DesignObject>>([[h.id, { size, w, x, y: h.y - up, h: tall, weight: Math.max(700, h.weight ?? 600) } as Partial<TextObject>]]);
    if (push > 0) for (const o of below) to.set(o.id, { y: o.y + push });
    return change(page, to);
  }
  return page;
}

export const LUXURY = [
  { name: 'Black and gold', css: 'linear-gradient(150deg, #0b0b0c 0%, #1d1a14 55%, #5a4520 100%)', gold: '#d8b25c' },
  { name: 'Deep emerald', css: 'linear-gradient(150deg, #04231d 0%, #0b3b30 60%, #14594a 100%)', gold: '#dcc48e' },
  { name: 'Midnight', css: 'linear-gradient(160deg, #0a1024 0%, #151f45 60%, #2b3a75 100%)', gold: '#c9d3f2' },
  { name: 'Burgundy', css: 'linear-gradient(150deg, #21060d 0%, #4a0d1e 60%, #7a1c34 100%)', gold: '#e6c79c' },
];
const onLuxury = (page: DesignPage, css: string): DesignPage =>
  readable({ ...page, background: css, backgroundMedia: undefined, pattern: undefined, duotone: undefined });

export function premium(page: DesignPage): DesignPage {
  const look = LUXURY[0];
  const h = headlineOf(page);
  const to = new Map<string, Partial<DesignObject>>();
  for (const t of texts(page)) {
    if (t.id === h?.id) to.set(t.id, { font: 'serif', weight: 600, tracking: 0, upper: false } as Partial<TextObject>);
    else if (t.text.length <= 32 && t.size <= (h?.size ?? 1) * 0.5) to.set(t.id, { upper: true, tracking: 0.14, weight: 500, size: t.size * 0.88 } as Partial<TextObject>);
    else to.set(t.id, { weight: 400 } as Partial<TextObject>);
  }
  for (const o of free(page)) if (o.type === 'shape' && o.w * o.h < 0.2) to.set(o.id, { fill: look.gold } as Partial<DesignObject>);
  const dressed = change(page, to);
  return dressed.backgroundMedia?.assetId ? readable(dressed) : onLuxury(dressed, look.css);
}

const bleeds = (o: DesignObject) => o.w > 0.9 && o.h > 0.45;
export function balanced(page: DesignPage, margin = 0.07): DesignPage {
  const ids = free(page).filter((o) => !bleeds(o)).map((o) => o.id);
  const box = outerBounds(page, ids);
  if (!box) return page;
  const my = margin * (page.width / page.height);
  const s = Math.min(1, (1 - 2 * margin) / box.w, (1 - 2 * my) / box.h);
  const fit = scaleSelection(page, ids, s, s, { x: box.x, y: box.y });
  const [dx, dy] = [0.5 - (box.w * s) / 2 - box.x, 0.5 - (box.h * s) / 2 - box.y];
  if (s === 1 && Math.abs(dx) < 0.002 && Math.abs(dy) < 0.002) return page;
  return change(fit, new Map(fit.objects.filter((o) => ids.includes(o.id)).map((o) => [o.id, { x: o.x + dx, y: o.y + dy }])));
}

/** Text with the button or panel drawn under it: moved as one. */
interface Block { ids: string[]; x: number; y: number; w: number; h: number; loose: boolean }
function blocks(page: DesignPage): Block[] {
  const all = free(page);
  const used = new Set<string>();
  const out: Block[] = [];
  for (const t of texts(page).sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (used.has(t.id)) continue;
    const pad = all.find((o) => o.type === 'shape' && o.z < t.z && o.w * o.h < 0.25 && o.x <= t.x + 0.02 && o.y <= t.y + 0.02 && o.x + o.w >= t.x + t.w - 0.02 && o.y + o.h >= t.y + t.h - 0.02);
    const group = page.objects.find((g) => g.type === 'group' && !g.parentId && leavesOf(page, g.id).includes(t.id));
    const ids = group ? leavesOf(page, group.id) : pad ? all.filter((o) => o.id === pad.id || (o.x >= pad.x - 0.01 && o.y >= pad.y - 0.01 && o.x + o.w <= pad.x + pad.w + 0.01 && o.y + o.h <= pad.y + pad.h + 0.01)).map((o) => o.id) : [t.id];
    const box = outerBounds(page, ids);
    if (!box || box.w * box.h > 0.6) continue;
    ids.forEach((i) => used.add(i));
    out.push({ ids, ...box, loose: ids.length === 1 });
  }
  return out;
}

function stack(page: DesignPage, list: Block[], area: { x: number; y: number; w: number; h: number }, align: 'left' | 'center'): DesignPage {
  let out = page;
  const wide = list.map((b) => (b.loose ? area.w : Math.min(b.w, area.w)));
  /* A narrower box needs more lines: allow for them before fitting the stack. */
  const tall = list.map((b, i) => b.h * (b.loose ? Math.max(1, b.w / wide[i]) : wide[i] / b.w));
  const total = tall.reduce((n, h) => n + h, 0);
  const s = Math.min(1, (area.h * 0.94) / total);
  const gap = Math.min(0.045, list.length > 1 ? (area.h - total * s) / (list.length - 1) : 0);
  let y = area.y + (area.h - total * s - gap * (list.length - 1)) / 2;
  list.forEach((b, i) => {
    const k = b.loose ? s : (wide[i] / b.w) * s;
    out = scaleSelection(out, b.ids, k, k, { x: b.x, y: b.y });
    const w = b.w * k;
    const x = b.loose ? area.x : align === 'center' ? area.x + (area.w - w) / 2 : area.x;
    out = change(out, new Map(out.objects.filter((o) => b.ids.includes(o.id)).map((o) => [o.id, {
      x: o.x + x - b.x, y: o.y + y - b.y,
      ...(b.loose ? { x: area.x, w: area.w, h: tall[i] * s, align, rotation: 0 } : {}),
    } as Partial<DesignObject>])));
    y += tall[i] * s + gap;
  });
  return out;
}

export function lineUp(page: DesignPage): DesignPage {
  const list = blocks(page);
  const h = headlineOf(page);
  if (list.length < 2 || !h) return page;
  const centred = h.align === 'center' || Math.abs(h.x + h.w / 2 - 0.5) < 0.03;
  const left = Math.max(0.05, h.x);
  const to = new Map<string, Partial<DesignObject>>();
  for (const b of list) {
    const dx = centred ? 0.5 - b.w / 2 - b.x : left - b.x;
    for (const o of page.objects) if (b.ids.includes(o.id)) to.set(o.id, { x: o.x + dx, ...(b.loose ? { align: centred ? 'center' : 'left' } : {}) } as Partial<DesignObject>);
  }
  return change(page, to);
}

export function layouts(page: DesignPage): Suggestion[] {
  const list = blocks(page);
  if (!list.length) return [];
  const picture = free(page).filter((o) => o.type === 'image' && !bleeds(o)).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const put = (p: DesignPage, box: { x: number; y: number; w: number; h: number }) => (picture ? change(p, new Map([[picture.id, { ...box, rotation: 0 }]])) : p);
  const wide = page.width > page.height * 1.2;
  return [
    { title: 'Centred', note: 'Everything on the middle line.', page: put(stack(page, list, picture ? { x: 0.1, y: 0.52, w: 0.8, h: 0.42 } : { x: 0.1, y: 0.12, w: 0.8, h: 0.76 }, 'center'), { x: 0.25, y: 0.07, w: 0.5, h: 0.4 }) },
    { title: 'Left column', note: picture ? 'Words on the left, picture down the right side.' : 'Words in a column on the left.', page: put(stack(page, list, { x: 0.07, y: 0.1, w: picture ? 0.45 : wide ? 0.55 : 0.72, h: 0.8 }, 'left'), { x: 0.57, y: 0, w: 0.43, h: 1 }) },
    { title: 'Low and bold', note: picture ? 'Picture across the top, words beneath it.' : 'Words set along the bottom, space above.', page: put(stack(page, list, { x: 0.07, y: 0.54, w: 0.86, h: 0.4 }, 'left'), { x: 0, y: 0, w: 1, h: 0.5 }) },
  ];
}

export const COMMANDS: { key: CommandKey; label: string; words: RegExp }[] = [
  { key: 'layouts', label: 'Show three other layouts', words: /alternative|other layouts?|compositions?|different layouts?|variations?/ },
  { key: 'premium', label: 'Make it look more premium', words: /premium|elegant|classy|high.?end|expensive/ },
  { key: 'luxury', label: 'Add a luxury background', words: /luxur/ },
  { key: 'headline', label: 'Make the headline stand out', words: /(headline|title).*(prominent|stand|bigger|bolder|pop|stronger)|emphasi[sz]e/ },
  { key: 'balance', label: 'Balance the layout', words: /balance|centre everything|center everything|margins?|tidy/ },
  { key: 'align', label: 'Line everything up', words: /align|line (it |everything )?up/ },
  { key: 'contrast', label: 'Make the words easier to read', words: /contrast|readab|legib|easier to read|hard to read/ },
];
export const commandFor = (prompt: string): CommandKey | null => COMMANDS.find((c) => c.words.test(prompt.toLowerCase()))?.key ?? null;

/** What a command offers. An empty list means it found nothing to change. */
export function suggest(page: DesignPage, key: CommandKey): Suggestion[] {
  const one = (title: string, note: string, to: DesignPage) => (to === page ? [] : [{ title, note, page: to }]);
  switch (key) {
    case 'layouts': return layouts(page);
    case 'premium': return one('More premium', 'A serif headline, spaced small capitals, gold accents and a deep background.', premium(page));
    case 'luxury': return LUXURY.map((l) => ({ title: l.name, note: 'Background changed; words recoloured where they would be hard to read.', page: onLuxury(page, l.css) }));
    case 'headline': return one('Stronger headline', 'Bigger and bold, with room made around it.', prominent(page));
    case 'balance': return one('Balanced', 'Even space all round, nothing outside the margin.', balanced(page));
    case 'align': return one('Lined up', 'Every block on the headline’s edge or middle line.', lineUp(page));
    default: return one('Easier to read', 'Only words with too little contrast change colour.', readable(page));
  }
}

/**
 * A palette over the whole page: ground behind, ink on the words, the accents
 * on shapes in turn. Pictures and imported artwork keep their own colours.
 */
export function repaint(page: DesignPage, c: { ground: string; ink: string; primary: string; secondary: string; highlight: string }): DesignPage {
  const h = headlineOf(page);
  const turn = [c.primary, c.secondary, c.highlight];
  const known = new Map<string, string>();
  const to = new Map<string, Partial<DesignObject>>();
  for (const o of free(page)) {
    if (o.type === 'text') to.set(o.id, { colour: o.id === h?.id && contrast(c.primary, c.ground) >= 3 ? c.primary : c.ink, gradient: undefined } as Partial<TextObject>);
    else if (o.type === 'icon') to.set(o.id, { colour: c.primary } as Partial<DesignObject>);
    else if (o.type === 'shape' && o.fill && flat(o.fill)) {
      /* Things that shared a colour still share one. */
      if (!known.has(o.fill)) known.set(o.fill, turn[known.size % turn.length]);
      to.set(o.id, { fill: known.get(o.fill) } as Partial<DesignObject>);
    }
  }
  return readable({ ...change(page, to), background: c.ground, pattern: undefined, duotone: undefined });
}
