// Scene tracing: turns a template instance into an editable layer map.
//
// Templates are code: every frame is drawn by `render()`. An editor still
// needs to know *what is where*: which text on screen belongs to which field,
// where each photo or clip sits, and when each element comes and goes, so
// that a click on the canvas selects the right field, the timeline can show
// one track per element, and snapping guides line up.
//
// traceScene() renders the instance through a recording canvas context. It
// samples the timeline, notes every text draw (string, font, colour, bounds,
// rotation, opacity) and every media draw (its visible frame after clipping),
// matches each string back to the field it came from, and returns layers with
// keyframes. Pixels still come from the template: a scene is a map of the
// editable layers, not a second renderer. Editing a layer means editing the
// field it is bound to (or the media slot), then rendering again.
//
// Runs wherever a 2D canvas exists (browser, worker with OffscreenCanvas).
import { type TemplateField, durationOf, shapeOf, sized, sizesOf, withDefaults } from './engine.ts';
import { type TemplateInstance, createInstance, mediaSlots } from './editorAdapter.ts';
import { templateById } from './templates/index.ts';

export const SCENE_FORMAT = 'nowopen.motion-scene';

/** One keyframe of a layer: box in template pixels, rotation in degrees, opacity 0..1. */
export interface SceneKey {
  t: number;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  o: number;
}

export interface SceneLayer {
  /** Stable within the scene: "<kind>:<field or static>:<n>". */
  id: string;
  kind: 'text' | 'media';
  /**
   * The field or media slot this layer shows. `match` says how: "value" (the
   * whole value), "part" (a line, a "—" part or a wrapped line of it).
   * null for fixed words the template draws itself ("TO OUR", step numbers).
   */
  bind: { key: string; match: 'value' | 'part' | 'within' } | null;
  /** The field's label, or the fixed text. */
  label: string;
  /** Text layers: the string drawn (with the instance's values) and its style. */
  text?: string;
  style?: { font: string; color: string | null; align: string };
  /** Shown only when the condition holds, e.g. the brand name gives way to a logo. */
  when?: { media: string; set: boolean };
  /** Time ranges (s) in which the layer is visible. */
  spans: [number, number][];
  keys: SceneKey[];
}

export interface MotionScene {
  format: typeof SCENE_FORMAT;
  version: 1;
  templateId: string;
  name: string;
  size: string;
  specId: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  loop: boolean;
  /** Seconds between samples the keyframes were taken from. */
  sampleStep: number;
  /** How the pixels are made: always the template's own render code. */
  plate: { renderer: 'template'; templateId: string };
  /** Inspector fields (text, choices, colours) with their current values. */
  fields: (TemplateField & { value: string })[];
  media: { key: string; kind: 'image' | 'video'; label: string; help?: string; startKey?: string }[];
  layers: SceneLayer[];
  /** The instance traced: load it into the editor as is. */
  instance: TemplateInstance;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const EMPTY: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
const inter = (a: Box, b: Box): Box => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
const isEmpty = (b: Box) => !(b.x1 > b.x0 && b.y1 > b.y0);

interface Draw {
  kind: 'text' | 'media';
  key: string; // text string, or media slot key
  box: Box;
  rot: number;
  alpha: number;
  font?: string;
  color?: string | null;
  align?: string;
}

/**
 * A context that draws as usual and records text and media draws, with the
 * clip region tracked as a bounding box (path extents at each clip()).
 */
function recorder(real: CanvasRenderingContext2D, slotOf: Map<unknown, string>, unit: number) {
  const draws: Draw[] = [];
  let path: Box = { ...EMPTY };
  const clips: Box[] = [{ x0: 0, y0: 0, x1: Infinity, y1: Infinity }];
  const pt = (x: number, y: number) => {
    const m = real.getTransform();
    return [(m.a * x + m.c * y + m.e) / unit, (m.b * x + m.d * y + m.f) / unit];
  };
  const add = (x: number, y: number) => {
    const [px, py] = pt(x, y);
    path = { x0: Math.min(path.x0, px), y0: Math.min(path.y0, py), x1: Math.max(path.x1, px), y1: Math.max(path.y1, py) };
  };
  const boxOf = (x0: number, y0: number, x1: number, y1: number): Box => {
    const c = [pt(x0, y0), pt(x1, y0), pt(x0, y1), pt(x1, y1)];
    return { x0: Math.min(...c.map((p) => p[0])), y0: Math.min(...c.map((p) => p[1])), x1: Math.max(...c.map((p) => p[0])), y1: Math.max(...c.map((p) => p[1])) };
  };
  const rotation = () => {
    const m = real.getTransform();
    return (Math.atan2(m.b, m.a) * 180) / Math.PI;
  };
  const clipNow = () => clips[clips.length - 1];
  const text = (s: string, x: number, y: number) => {
    if (!s) return;
    const mt = real.measureText(s);
    const b = inter(boxOf(x - mt.actualBoundingBoxLeft, y - mt.actualBoundingBoxAscent, x + mt.actualBoundingBoxRight, y + mt.actualBoundingBoxDescent), clipNow());
    if (isEmpty(b)) return;
    const fs = real.fillStyle;
    draws.push({ kind: 'text', key: s, box: b, rot: rotation(), alpha: real.globalAlpha, font: real.font, color: typeof fs === 'string' ? fs : null, align: real.textAlign });
  };
  const hooks: Record<string, (...a: never[]) => unknown> = {
    beginPath: () => { path = { ...EMPTY }; real.beginPath(); },
    moveTo: (x: number, y: number) => { add(x, y); real.moveTo(x, y); },
    lineTo: (x: number, y: number) => { add(x, y); real.lineTo(x, y); },
    rect: (x: number, y: number, w: number, h: number) => { add(x, y); add(x + w, y + h); add(x + w, y); add(x, y + h); real.rect(x, y, w, h); },
    arc: (x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean) => { add(x - r, y - r); add(x + r, y + r); real.arc(x, y, r, a0, a1, ccw); },
    ellipse: (x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw?: boolean) => { const m = Math.max(rx, ry); add(x - m, y - m); add(x + m, y + m); real.ellipse(x, y, rx, ry, rot, a0, a1, ccw); },
    arcTo: (x1: number, y1: number, x2: number, y2: number, r: number) => { add(x1, y1); add(x2, y2); real.arcTo(x1, y1, x2, y2, r); },
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => { add(cx, cy); add(x, y); real.quadraticCurveTo(cx, cy, x, y); },
    bezierCurveTo: (a: number, b: number, c: number, d: number, x: number, y: number) => { add(a, b); add(c, d); add(x, y); real.bezierCurveTo(a, b, c, d, x, y); },
    clip: (...a: unknown[]) => {
      // An even-odd clip with holes (a frame around cut-outs) keeps the outer box.
      clips[clips.length - 1] = inter(clipNow(), path);
      (real.clip as (...x: unknown[]) => void)(...a);
    },
    save: () => { clips.push({ ...clipNow() }); real.save(); },
    restore: () => { if (clips.length > 1) clips.pop(); real.restore(); },
    fillText: (s: string, x: number, y: number, mw?: number) => { text(s, x, y); mw === undefined ? real.fillText(s, x, y) : real.fillText(s, x, y, mw); },
    strokeText: (s: string, x: number, y: number, mw?: number) => { mw === undefined ? real.strokeText(s, x, y) : real.strokeText(s, x, y, mw); },
    drawImage: (...a: unknown[]) => {
      const slot = slotOf.get(a[0]);
      if (slot) {
        const src = a[0] as { width: number; height: number };
        const [dx, dy, dw, dh] = a.length >= 9 ? (a.slice(5, 9) as number[]) : a.length >= 5 ? (a.slice(1, 5) as number[]) : [a[1] as number, a[2] as number, src.width, src.height];
        const b = inter(boxOf(dx, dy, dx + dw, dy + dh), clipNow());
        if (!isEmpty(b)) draws.push({ kind: 'media', key: slot, box: b, rot: rotation(), alpha: real.globalAlpha });
      }
      (real.drawImage as (...x: unknown[]) => void)(...a);
    },
  };
  const ctx = new Proxy(real, {
    get(target, prop) {
      if (typeof prop === 'string' && prop in hooks) return hooks[prop];
      const v = Reflect.get(target, prop, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
    set(target, prop, value) {
      return Reflect.set(target, prop, value, target);
    },
  });
  return { ctx, draws, reset: () => { draws.length = 0; path = { ...EMPTY }; clips.length = 1; } };
}

const norm = (s: string) => s.toLowerCase().replace(/[“”"‘’']/g, '').replace(/\s+/g, ' ').trim();

/** Which field a drawn string comes from: the whole value first, then the smallest value containing it. */
function binder(fields: TemplateField[], values: Record<string, string>) {
  const cands = fields.filter((f) => f.type === 'text' || f.type === 'longtext' || f.type === 'select').map((f) => ({ key: f.key, v: norm(values[f.key] ?? '') })).filter((c) => c.v);
  const memo = new Map<string, SceneLayer['bind']>();
  // `prev` is the field of the text drawn just before: wrapped lines and list
  // items are drawn one after another, so a line found in it stays with it
  // ("family" after "Care for every member of your" is the headline's, not
  // part of "Riverside Family Clinic").
  return (s: string, prev?: string | null): SceneLayer['bind'] => {
    const n = norm(s);
    const pv = prev ? cands.find((c) => c.key === prev) : undefined;
    if (pv && pv.v !== n && n.length >= 2 && pv.v.includes(n) && !cands.some((c) => c.v === n)) return { key: pv.key, match: 'part' };
    if (memo.has(n)) return memo.get(n)!;
    let out: SceneLayer['bind'] = null;
    const exact = cands.find((c) => c.v === n);
    if (exact) out = { key: exact.key, match: 'value' };
    else if (n.length >= 3) {
      const part = cands.filter((c) => c.v.includes(n)).sort((a, b) => a.v.length - b.v.length)[0];
      if (part) out = { key: part.key, match: 'part' };
      else {
        // Composed text ("John 3:16 · NIV", a ticker repeating its message):
        // bind to the longest field value it contains.
        const within = cands.filter((c) => c.v.length >= 3 && n.includes(c.v)).sort((a, b) => b.v.length - a.v.length)[0];
        if (within) out = { key: within.key, match: 'within' };
      }
    }
    memo.set(n, out);
    return out;
  };
}

/** Keep only the keyframes needed to reproduce the samples by linear interpolation. */
function simplify(keys: SceneKey[]) {
  if (keys.length <= 2) return keys;
  const tol: Record<keyof SceneKey, number> = { t: 0, x: 1.5, y: 1.5, w: 1.5, h: 1.5, r: 0.5, o: 0.02 };
  const props = ['x', 'y', 'w', 'h', 'r', 'o'] as const;
  const out = [keys[0]];
  let a = 0;
  for (let i = 1; i < keys.length - 1; i++) {
    const b = i + 1;
    let ok = true;
    for (let j = a + 1; j <= i && ok; j++) {
      const p = (keys[j].t - keys[a].t) / (keys[b].t - keys[a].t);
      for (const k of props) if (Math.abs(keys[a][k] + (keys[b][k] - keys[a][k]) * p - keys[j][k]) > tol[k]) ok = false;
    }
    if (!ok) {
      out.push(keys[i]);
      a = i;
    }
  }
  out.push(keys[keys.length - 1]);
  return out;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Stand-in media for tracing: a plain canvas per slot (16:9 for clips, 4:3 for photos, 3:1 for logos). */
function stand(kind: 'image' | 'video', key: string) {
  const [w, h] = kind === 'video' ? [1600, 900] : key === 'logo' ? [600, 200] : [1200, 900];
  const c = makeCanvas(w, h);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, w, h);
  return c;
}

interface Pass {
  layers: Map<string, { draw: Draw; samples: Map<number, Draw> }>;
}

function runPass(inst: TemplateInstance, media: Record<string, CanvasImageSource | null>, times: number[], unit: number): Pass {
  const base = templateById(inst.templateId)!;
  const tpl = sized(base, inst.size);
  const values: Record<string, string> = { ...inst.values, __duration: String(inst.duration) };
  const d = durationOf(tpl, values);
  const v = withDefaults(tpl, values);
  const canvas = makeCanvas(Math.ceil(tpl.width * unit), Math.ceil(tpl.height * unit));
  const real = canvas.getContext('2d') as CanvasRenderingContext2D;
  const slotOf = new Map<unknown, string>(Object.entries(media).filter(([, m]) => m).map(([k, m]) => [m, k]));
  const rec = recorder(real, slotOf, unit);
  const bind = binder(base.fields, v);
  const layers: Pass['layers'] = new Map();
  times.forEach((t, si) => {
    rec.reset();
    real.setTransform(unit, 0, 0, unit, 0, 0);
    real.clearRect(0, 0, tpl.width, tpl.height);
    real.save();
    tpl.render({ ctx: rec.ctx, w: tpl.width, h: tpl.height, t: Math.max(0, Math.min(d, t)), d, shape: shapeOf(tpl.width, tpl.height), v, img: media });
    real.restore();
    const seen = new Map<string, number>();
    let prev: string | null = null;
    for (const dr of rec.draws) {
      if (dr.alpha <= 0.01) continue;
      dr.box = inter(dr.box, { x0: 0, y0: 0, x1: tpl.width, y1: tpl.height });
      if (isEmpty(dr.box)) continue;
      const b: SceneLayer['bind'] = dr.kind === 'text' ? bind(dr.key, prev) : { key: dr.key, match: 'value' };
      if (dr.kind === 'text') prev = b?.key ?? null;
      const lk = dr.kind === 'text' ? `text:${b ? b.key : 'static'}:${norm(dr.key)}` : `media:${dr.key}`;
      const n = seen.get(lk) ?? 0;
      seen.set(lk, n + 1);
      const id = `${lk}#${n}`;
      const L = layers.get(id) ?? { draw: dr, samples: new Map() };
      L.samples.set(si, dr);
      layers.set(id, L);
    }
  });
  return { layers };
}

/**
 * Trace an instance into a scene. `step` is the sampling interval in seconds
 * (default 0.1 s up to 30 s, 0.2 s beyond); `unit` the render scale used while
 * tracing (geometry is always reported in template pixels).
 */
export function traceScene(inst: TemplateInstance, opts: { step?: number; unit?: number; media?: Record<string, CanvasImageSource | null> } = {}): MotionScene {
  const base = templateById(inst.templateId);
  if (!base) throw new Error(`Unknown template: ${inst.templateId}`);
  const tpl = sized(base, inst.size);
  const values: Record<string, string> = { ...inst.values, __duration: String(inst.duration) };
  const d = durationOf(tpl, values);
  const step = opts.step ?? (d > 30 ? 0.2 : 0.1);
  const unit = opts.unit ?? 0.25;
  const times: number[] = [];
  for (let t = 0; t <= d + 1e-6; t += step) times.push(r2(Math.min(t, d)));
  const slots = mediaSlots(base);
  const fields = withDefaults(base, values);

  // Pass 1: every slot filled except the logo (so the brand name shows).
  const media: Record<string, CanvasImageSource | null> = {};
  for (const s of slots) media[s.key] = opts.media?.[s.key] ?? (s.key === 'logo' ? null : stand(s.kind, s.key));
  const main = runPass(inst, media, times, unit);
  // Pass 2 (templates with a logo slot): with a logo, to find where it goes
  // and which brand-name layers it replaces. Sampled at half the rate.
  const hasLogo = slots.some((s) => s.key === 'logo');
  const logoTimes = times.filter((_, i) => i % 2 === 0);
  const withLogo = hasLogo && !opts.media?.logo ? runPass(inst, { ...media, logo: stand('image', 'logo') }, logoTimes, unit) : null;

  const build = (id: string, L: Pass['layers'] extends Map<string, infer V> ? V : never, ts: number[]): SceneLayer => {
    const dr = L.draw;
    const keys: SceneKey[] = [];
    let last: SceneKey | null = null;
    const spans: [number, number][] = [];
    ts.forEach((t, si) => {
      const s = L.samples.get(si);
      if (s) {
        const k = { t, x: r1(s.box.x0), y: r1(s.box.y0), w: r1(s.box.x1 - s.box.x0), h: r1(s.box.y1 - s.box.y0), r: r1(s.rot), o: r2(Math.min(1, s.alpha)) };
        if (!last || last.o === 0) spans.push([t, t]);
        else spans[spans.length - 1][1] = t;
        keys.push(k);
        last = k;
      } else if (last && last.o > 0) {
        // Hidden: hold the last geometry at zero opacity.
        last = { ...last, t, o: 0 };
        keys.push(last);
      }
    });
    const bindKey = id.split(':')[1];
    const field = base.fields.find((f) => f.key === bindKey);
    const fv = norm(fields[bindKey] ?? '');
    const dv = norm(dr.key);
    const bind: SceneLayer['bind'] = dr.kind === 'media' ? { key: dr.key, match: 'value' } : bindKey === 'static' ? null : { key: bindKey, match: fv === dv ? 'value' : fv.includes(dv) ? 'part' : 'within' };
    return {
      id,
      kind: dr.kind,
      bind,
      label: field?.label ?? (dr.kind === 'media' ? slots.find((s) => s.key === dr.key)?.label ?? dr.key : dr.key),
      ...(dr.kind === 'text' ? { text: dr.key, style: { font: dr.font ?? '', color: dr.color ?? null, align: dr.align ?? 'left' } } : {}),
      spans,
      keys: simplify(keys),
    };
  };

  let layers = [...main.layers].map(([id, L]) => build(id, L, times));
  if (withLogo) {
    // Brand-name layers missing once a logo is set are shown only without one.
    const idsWithLogo = new Set(withLogo.layers.keys());
    layers = layers.map((l) => (l.kind === 'text' && !idsWithLogo.has(l.id) && l.bind ? { ...l, when: { media: 'logo', set: false } } : l));
    const logo = withLogo.layers.get('media:logo#0');
    if (logo) layers.push({ ...build('media:logo#0', logo, logoTimes), when: { media: 'logo', set: true } });
  }
  // Drop flickers: fixed (unbound) text seen in fewer than three samples, such
  // as the in-between numbers of a count-up.
  layers = layers.filter((l) => l.bind || l.keys.filter((k) => k.o > 0).length >= 3);
  // Order: media first (they sit under text), then by first appearance.
  layers.sort((a, b) => (a.kind === b.kind ? (a.spans[0]?.[0] ?? 0) - (b.spans[0]?.[0] ?? 0) : a.kind === 'media' ? -1 : 1));

  return {
    format: SCENE_FORMAT,
    version: 1,
    templateId: base.id,
    name: base.name,
    size: inst.size,
    specId: tpl.specId,
    width: tpl.width,
    height: tpl.height,
    fps: tpl.fps,
    duration: d,
    loop: tpl.loop,
    sampleStep: step,
    plate: { renderer: 'template', templateId: base.id },
    fields: base.fields.filter((f) => f.type !== 'image' && f.type !== 'video').map((f) => ({ ...f, value: fields[f.key] ?? '' })),
    media: slots,
    layers,
    instance: inst,
  };
}

/** Scenes for every size of a template, at its default length and values. */
export function traceTemplate(id: string, opts: { step?: number; unit?: number } = {}) {
  const tpl = templateById(id);
  if (!tpl) throw new Error(`Unknown template: ${id}`);
  return sizesOf(tpl).map((z) => traceScene(createInstance(id, { size: z.key }), opts));
}

/**
 * The layers visible at time t, top-most last: use for click-to-select on the
 * canvas. `filled` says which media slots hold something (default: the
 * instance's own media); it decides between a logo and the brand name.
 */
export function layersAt(scene: MotionScene, t: number, filled?: Record<string, boolean>) {
  const has = (k: string) => filled?.[k] ?? Boolean(scene.instance.media[k]);
  return scene.layers
    .filter((l) => !l.when || has(l.when.media) === l.when.set)
    .map((l) => ({ layer: l, key: keyAt(l, t) }))
    .filter((x): x is { layer: SceneLayer; key: SceneKey } => !!x.key && x.key.o > 0.05);
}

/** A layer's box at time t, interpolated between keyframes (null outside its keys). */
export function keyAt(layer: SceneLayer, t: number): SceneKey | null {
  const k = layer.keys;
  if (!k.length || t < k[0].t || t > k[k.length - 1].t) return null;
  let i = 0;
  while (i < k.length - 1 && k[i + 1].t < t) i++;
  const a = k[i];
  const b = k[Math.min(i + 1, k.length - 1)];
  if (b.t === a.t) return a;
  const p = (t - a.t) / (b.t - a.t);
  const m = (x: number, y: number) => x + (y - x) * p;
  return { t, x: m(a.x, b.x), y: m(a.y, b.y), w: m(a.w, b.w), h: m(a.h, b.h), r: m(a.r, b.r), o: m(a.o, b.o) };
}
