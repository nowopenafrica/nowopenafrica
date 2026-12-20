/*
 * Motion templates QA: the browser side. Bundled by run.cjs and loaded in
 * headless Chrome, it renders every template with the kit's own adapter and
 * scene tracer (the same code Create runs) and checks it against the kit's
 * acceptance list (src/vendor/motion-templates/QA.md), the parts a machine
 * can measure:
 *
 *   renders   every frame at the template's fps, no exception; poster not blank (gate)
 *   determ    the poster frame is identical however frames were drawn     10
 *   valid     the defaults pass validateInstance (no errors)               10
 *   inFrame   default text sits inside the frame at the poster moment     15
 *   longest   text filled to maxLength stays inside and overlaps nothing   15
 *   safeZone  vertical sizes: no field text in the bottom ~420 px or the
 *             right ~120 px (scaled from 1080 x 1920)                       10
 *   colours   very light and very dark brand colours keep text readable    10
 *   (renders is worth 30 and gates: a template that fails it scores 0)
 *
 * A template's score is its LOWEST size's score: every size must hold up.
 * What a machine cannot judge (taste, real footage, sound, browsers) is not
 * scored here and is left to people.
 */
import { createInstance, renderInstance, validateInstance, type TemplateInstance } from '../../src/vendor/motion-templates/src/editorAdapter.ts';
import { traceScene, layersAt, type MotionScene } from '../../src/vendor/motion-templates/src/sceneTrace.ts';
import { templateById } from '../../src/vendor/motion-templates/src/templates/index.ts';

type Check = { pass: boolean; note?: string };
const W8 = { renders: 30, determ: 10, valid: 10, inFrame: 15, longest: 15, safeZone: 10, colours: 10 } as const;

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function draw(inst: TemplateInstance, t: number, w: number, h: number, scale = 1) {
  const c = canvas(Math.round(w * scale), Math.round(h * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  renderInstance(ctx, inst, t, {}, { width: c.width, height: c.height });
  return c;
}
const lum = (r: number, g: number, b: number) => {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
function hash(c: HTMLCanvasElement) {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i += 7) { h ^= d[i]; h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function blank(c: HTMLCanvasElement) {
  const s = canvas(48, 48); const g = s.getContext('2d')!; g.drawImage(c, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data; const v: number[] = [];
  for (let i = 0; i < d.length; i += 4) v.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) < 2;
}
/** Contrast between the darkest and lightest 5% of a box (1 = flat, no visible text). */
function boxContrast(g: CanvasRenderingContext2D, k: { x: number; y: number; w: number; h: number }, S: number) {
  const x = Math.max(0, Math.floor(k.x * S)); const y = Math.max(0, Math.floor(k.y * S));
  const w = Math.min(g.canvas.width - x, Math.ceil(k.w * S)); const h = Math.min(g.canvas.height - y, Math.ceil(k.h * S));
  if (w < 2 || h < 2) return null;
  const px = g.getImageData(x, y, w, h).data; const L: number[] = [];
  for (let i = 0; i < px.length; i += 4) L.push(lum(px[i], px[i + 1], px[i + 2]));
  L.sort((p, q) => p - q);
  return (L[Math.floor(L.length * 0.95)] + 0.05) / (L[Math.floor(L.length * 0.05)] + 0.05);
}
const textAt = (scene: MotionScene, t: number) => layersAt(scene, t, {}).filter(({ layer }) => layer.kind === 'text');
const inside = (k: { x: number; y: number; w: number; h: number }, W: number, H: number, tol: number) =>
  k.x >= -tol && k.y >= -tol && k.x + k.w <= W + tol && k.y + k.h <= H + tol;

/** Words to fill a field to its limit: the default repeated, as a long real entry would read. */
function longest(def: string, max: number) {
  const base = (def || 'Your business name here').replace(/\s+/g, ' ').trim();
  let s = base; while (s.length < max) s += ' ' + base;
  return s.slice(0, max).trim();
}

function checkSize(id: string, size: string): { score: number; checks: Record<string, Check> } {
  const tpl = templateById(id)!;
  const inst = createInstance(id, { size: size as TemplateInstance['size'] });
  const sv = (tpl.sizes ?? [{ key: size, width: tpl.width, height: tpl.height }]).find((s) => s.key === size) ?? { width: tpl.width, height: tpl.height };
  const W = sv.width; const H = sv.height; const d = inst.duration; const poster = Math.min(tpl.posterTime ?? d / 2, d);
  const checks: Record<string, Check> = {};

  // renders (gate)
  try {
    // Every frame at the template's own frame rate: a crash between samples
    // (hotel-room-showcase throws for 0.1 s before its room list) is a crash.
    const fps = tpl.fps || 30; const tiny = draw(inst, 0, W, H, 0.03125); const tg = tiny.getContext('2d')!;
    for (let f = 0; f <= Math.ceil(d * fps); f++) renderInstance(tg, inst, Math.min(d, f / fps), {}, { width: tiny.width, height: tiny.height });
    draw(inst, d, W, H, 0.125);
    const p = draw(inst, poster, W, H, 0.25);
    checks.renders = blank(p) ? { pass: false, note: 'poster frame is blank' } : { pass: true };
  } catch (e) { checks.renders = { pass: false, note: String((e as Error).message ?? e).slice(0, 160) }; }
  if (!checks.renders.pass) return { score: 0, checks };

  // determinism
  const a = hash(draw(inst, poster, W, H, 0.25)); draw(inst, d, W, H, 0.25); draw(inst, 0, W, H, 0.25);
  const b = hash(draw(inst, poster, W, H, 0.25));
  checks.determ = a === b ? { pass: true } : { pass: false, note: 'poster differs after drawing other frames' };

  // valid defaults
  const errs = validateInstance(inst).filter((i) => i.level === 'error');
  checks.valid = errs.length ? { pass: false, note: errs.map((e) => e.message).join('; ').slice(0, 160) } : { pass: true };

  // default text inside the frame
  const scene = traceScene(inst, { step: 0.25 });
  // Scene boxes are traced, not drawn: a box over flat colour at the poster
  // moment (text mid-reveal, masked, or traced off its glyphs) says nothing
  // about the picture, so layout checks use only boxes with real ink in them.
  const base = draw(inst, poster, W, H, 0.5).getContext('2d')!;
  const inked = new Set<string>(); const ghosts: string[] = [];
  for (const { layer, key } of textAt(scene, poster)) {
    const c = boxContrast(base, key, 0.5);
    if (c !== null && c >= 1.5) inked.add(layer.id); else if (layer.bind) ghosts.push(layer.label);
  }
  const seen = (sc: MotionScene, t: number) => textAt(sc, t).filter(({ layer }) => inked.has(layer.id));
  const tol = Math.max(W, H) * 0.004;
  const out = seen(scene, poster).filter(({ layer, key }) => layer.bind?.match !== 'within' && !inside(key, W, H, tol));
  checks.inFrame = out.length ? { pass: false, note: `outside: ${out.map(({ layer }) => layer.label).slice(0, 3).join(', ')}` } : { pass: true };

  // longest text
  const fields = tpl.fields.filter((f) => f.type === 'text' && f.maxLength);
  if (!fields.length) checks.longest = { pass: true, note: 'no length-limited text fields' };
  else {
    const long: TemplateInstance = { ...inst, values: { ...inst.values } };
    for (const f of fields) long.values[f.key] = longest(inst.values[f.key] ?? '', f.maxLength!);
    try {
      const ls = traceScene(long, { step: 0.25 });
      const at = textAt(ls, poster).filter(({ layer }) => inked.has(layer.id) && layer.bind?.match !== 'within');
      const outL = at.filter(({ key }) => !inside(key, W, H, tol));
      const bound = at.filter(({ layer }) => layer.bind);
      const clash: string[] = [];
      for (let i = 0; i < bound.length; i++) for (let j = i + 1; j < bound.length; j++) {
        const p = bound[i]; const q = bound[j];
        if (p.layer.bind!.key === q.layer.bind!.key) continue;
        const ix = Math.max(0, Math.min(p.key.x + p.key.w, q.key.x + q.key.w) - Math.max(p.key.x, q.key.x));
        const iy = Math.max(0, Math.min(p.key.y + p.key.h, q.key.y + q.key.h) - Math.max(p.key.y, q.key.y));
        const small = Math.min(p.key.w * p.key.h, q.key.w * q.key.h);
        if (small > 0 && (ix * iy) / small > 0.15) clash.push(`${p.layer.label} / ${q.layer.label}`);
      }
      checks.longest = outL.length || clash.length
        ? { pass: false, note: [outL.length ? `outside: ${outL.map(({ layer }) => layer.label).slice(0, 2).join(', ')}` : '', clash.length ? `overlap: ${clash.slice(0, 2).join(', ')}` : ''].filter(Boolean).join('; ') }
        : { pass: true };
    } catch (e) { checks.longest = { pass: false, note: `throws with long text: ${String((e as Error).message ?? e).slice(0, 100)}` }; }
  }

  // safe zones, vertical sizes only
  if (H / W >= 1.6) {
    const bottom = H - 420 * (H / 1920); const right = W - 120 * (W / 1080);
    const bad = seen(scene, poster).filter(({ layer, key }) => layer.bind && (
      (Math.min(key.y + key.h, H) - Math.max(key.y, bottom)) > key.h * 0.5
      || (Math.min(key.x + key.w, W) - Math.max(key.x, right)) > key.w * 0.5));
    checks.safeZone = bad.length ? { pass: false, note: `in safe zone: ${bad.map(({ layer }) => layer.label).slice(0, 3).join(', ')}` } : { pass: true };
  } else checks.safeZone = { pass: true, note: 'not vertical' };

  // colour extremes
  const colours = tpl.fields.filter((f) => f.type === 'color');
  if (!colours.length) checks.colours = { pass: true, note: 'no colour fields' };
  else {
    const S = 0.5; const weak: string[] = [];
    const layers = seen(scene, poster).filter(({ layer, key }) => layer.bind && key.w * key.h > 0 && key.o > 0.5);
    for (const f of colours) for (const hex of ['#F7F7F7', '#111111']) {
      const ci: TemplateInstance = { ...inst, values: { ...inst.values, [f.key]: hex } };
      const g = draw(ci, poster, W, H, S).getContext('2d')!;
      for (const { layer, key } of layers) {
        const c = boxContrast(g, key, S);
        if (c !== null && c < 2) weak.push(`${layer.label} with ${f.label} ${hex}`);
      }
    }
    checks.colours = weak.length ? { pass: false, note: `hard to read: ${weak.slice(0, 2).join('; ')}` } : { pass: true };
  }

  let score = 0;
  for (const [k, w] of Object.entries(W8)) if (checks[k]?.pass) score += w;
  if (ghosts.length) checks.sceneNote = { pass: true, note: `scene box with no visible text at the poster moment: ${[...new Set(ghosts)].slice(0, 3).join(', ')}` };
  return { score, checks };
}

/** Every size of one template, plus its thumbnail (first size, poster moment). */
(window as any).qa = (id: string) => {
  const tpl = templateById(id);
  if (!tpl) return { id, score: 0, sizes: {}, error: 'not in the kit' };
  const sizes = (tpl.sizes ?? [{ key: createInstance(id).size }]).map((s: { key: string }) => s.key);
  const per: Record<string, ReturnType<typeof checkSize>> = {};
  for (const s of sizes) {
    try { per[s] = checkSize(id, s); } catch (e) { per[s] = { score: 0, checks: { renders: { pass: false, note: String((e as Error).message ?? e).slice(0, 160) } } }; }
  }
  const score = Math.min(...Object.values(per).map((p) => p.score));
  return { id, score, sizes: per };
};

(window as any).thumb = (id: string, max: number) => {
  const tpl = templateById(id)!; const inst = createInstance(id);
  const sv = (tpl.sizes ?? []).find((s) => s.key === inst.size) ?? { width: tpl.width, height: tpl.height };
  const k = max / Math.max(sv.width, sv.height);
  return draw(inst, Math.min(tpl.posterTime ?? inst.duration / 2, inst.duration), sv.width, sv.height, k).toDataURL('image/webp', 0.85);
};

/** One preview frame (JPEG, base64) of the first size at time t. */
(window as any).frame = (id: string, t: number, max: number) => {
  const tpl = templateById(id)!; const inst = createInstance(id);
  const sv = (tpl.sizes ?? []).find((s) => s.key === inst.size) ?? { width: tpl.width, height: tpl.height };
  const k = max / Math.max(sv.width, sv.height);
  const W = Math.round(sv.width * k / 2) * 2; const H = Math.round(sv.height * k / 2) * 2;
  const c = canvas(W, H); renderInstance(c.getContext('2d')!, inst, t, {}, { width: W, height: H });
  return { w: W, h: H, d: inst.duration, jpg: c.toDataURL('image/jpeg', 0.85).split(',')[1] };
};
(window as any).ready = true;
