// Editor adapter: the small API a timeline video editor (NowOpen Create) needs
// to use motion templates as editable scenes.
//
// A template is a pure function of (time, values, media). The editor owns the
// timeline, the media files and the final render; this adapter tells it:
//   - what a template needs (fields, media slots, sizes, lengths),
//   - how to make, check and save an instance of it (plain JSON, no DOM),
//   - where each media slot's clip should be at a given template time, so the
//     editor's own media engine can seek/play it,
//   - how to draw one frame onto any 2D canvas context at any scale.
//
// Nothing here touches the DOM at import time, so it also runs in Node and
// workers (rendering needs a CanvasRenderingContext2D, e.g. OffscreenCanvas).
import { type MotionTemplate, type SizeVariant, type TemplateField, durationOf, shapeOf, sized, sizesOf, withDefaults } from './engine.ts';
import { TEMPLATES, templateById } from './templates/index.ts';

/** A placed template: everything needed to redraw it, as plain JSON. */
export interface TemplateInstance {
  /** Format version of this object, for saved projects. */
  v: 1;
  templateId: string;
  /** Size key: 'vertical' | 'portrait' | 'square' | 'landscape'. */
  size: SizeVariant['key'];
  /** Length in seconds; always one of the template's lengths. */
  duration: number;
  /** Text, colour and select values, keyed by field key. Clip start points are `<key>Start`. */
  values: Record<string, string>;
  /** Media slot key → the editor's own asset ID (never a blob or URL). */
  media: Record<string, string | null>;
}

export type MediaSlot = { key: string; kind: 'video' | 'image'; label: string; help?: string; startKey?: string };

export interface TemplateSummary {
  id: string;
  name: string;
  description: string;
  deliverableId: string;
  usesVideo: boolean;
  slots: MediaSlot[];
  sizes: SizeVariant[];
  durations: number[];
  defaultDuration: number;
  fps: number;
  loop: boolean;
  posterTime: number;
  /** Editable non-media fields, in the order the inspector should show them. */
  fields: TemplateField[];
}

const START = /Start$/;

/** Media slots of a template: its video and image fields. */
export function mediaSlots(tpl: MotionTemplate): MediaSlot[] {
  return tpl.fields
    .filter((f) => f.type === 'video' || f.type === 'image')
    .map((f) => ({
      key: f.key,
      kind: f.type as 'video' | 'image',
      label: f.label,
      help: f.help,
      startKey: f.type === 'video' && tpl.fields.some((x) => x.key === `${f.key}Start`) ? `${f.key}Start` : undefined,
    }));
}

/** Everything an editor's template browser and inspector need. */
export function describeTemplate(tpl: MotionTemplate): TemplateSummary {
  return {
    id: tpl.id,
    name: tpl.name,
    description: tpl.description,
    deliverableId: tpl.deliverableId,
    usesVideo: tpl.fields.some((f) => f.type === 'video'),
    slots: mediaSlots(tpl),
    sizes: sizesOf(tpl),
    durations: tpl.durations ?? [tpl.duration],
    defaultDuration: tpl.duration,
    fps: tpl.fps,
    loop: tpl.loop,
    posterTime: tpl.posterTime,
    // Clip start points belong to the media slot, not the inspector list.
    fields: tpl.fields.filter((f) => f.type !== 'video' && f.type !== 'image' && !(START.test(f.key) && tpl.fields.some((x) => x.key === f.key.replace(START, '') && x.type === 'video'))),
  };
}

export const listTemplates = () => TEMPLATES.map(describeTemplate);

function need(id: string) {
  const tpl = templateById(id);
  if (!tpl) throw new Error(`Unknown template: ${id}`);
  return tpl;
}

/** A new instance with every field at its default. */
export function createInstance(templateId: string, opts: { size?: SizeVariant['key']; duration?: number } = {}): TemplateInstance {
  const tpl = need(templateId);
  const sizes = sizesOf(tpl);
  const size = sizes.find((s) => s.key === opts.size)?.key ?? sizes[0].key;
  const durations = tpl.durations ?? [tpl.duration];
  const duration = opts.duration && durations.includes(opts.duration) ? opts.duration : tpl.duration;
  const values: Record<string, string> = {};
  for (const f of tpl.fields) if (f.type !== 'video' && f.type !== 'image') values[f.key] = f.default ?? '';
  const media: Record<string, string | null> = {};
  for (const s of mediaSlots(tpl)) media[s.key] = null;
  return { v: 1, templateId, size, duration, values, media };
}

export interface Issue {
  field?: string;
  level: 'error' | 'warning';
  message: string;
}

/** Problems with an instance: unknown size or length, over-long text, bad options. */
export function validateInstance(inst: TemplateInstance): Issue[] {
  const tpl = templateById(inst.templateId);
  if (!tpl) return [{ level: 'error', message: `Unknown template: ${inst.templateId}` }];
  const out: Issue[] = [];
  if (!sizesOf(tpl).some((s) => s.key === inst.size)) out.push({ level: 'error', message: `Size ${inst.size} is not offered; use one of ${sizesOf(tpl).map((s) => s.key).join(', ')}.` });
  const durations = tpl.durations ?? [tpl.duration];
  if (!durations.includes(inst.duration)) out.push({ level: 'error', message: `Length ${inst.duration}s is not offered; use one of ${durations.join(', ')}s.` });
  for (const f of tpl.fields) {
    const val = inst.values[f.key];
    if (f.type === 'video' || f.type === 'image') continue;
    if (val === undefined) continue;
    if (f.maxLength && val.length > f.maxLength) out.push({ field: f.key, level: 'warning', message: `${f.label}: ${val.length} characters, the layout is designed for ${f.maxLength}.` });
    if (f.type === 'select' && f.options && !f.options.includes(val)) out.push({ field: f.key, level: 'error', message: `${f.label}: "${val}" is not one of ${f.options.join(' / ')}.` });
    if (f.type === 'color' && !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(val)) out.push({ field: f.key, level: 'error', message: `${f.label}: use a hex colour like #1A2B3C.` });
    if (START.test(f.key) && val && !(parseFloat(val) >= 0)) out.push({ field: f.key, level: 'error', message: `${f.label}: use a number of seconds, 0 or more.` });
  }
  const videoSlots = mediaSlots(tpl).filter((s) => s.kind === 'video');
  if (videoSlots.length && videoSlots.every((s) => !inst.media[s.key])) out.push({ level: 'warning', message: 'No clip added yet: the preview shows moving light where your footage goes.' });
  return out;
}

/** The template sized for the instance, and its values as the renderer reads them. */
function resolve(inst: TemplateInstance) {
  const tpl = sized(need(inst.templateId), inst.size);
  const values: Record<string, string> = { ...inst.values, __duration: String(inst.duration) };
  return { tpl, values, d: durationOf(tpl, values) };
}

/** Output settings for the editor's export: pixel size, frame rate, length, spec. */
export function outputOf(inst: TemplateInstance) {
  const { tpl, d } = resolve(inst);
  return { width: tpl.width, height: tpl.height, fps: tpl.fps, duration: d, specId: tpl.specId, loop: tpl.loop };
}

/**
 * Where slot `key`'s clip should be, in seconds of the source file, at template
 * time `t`. Returns null while the clip is waiting for its turn (montages):
 * the editor then holds it on its first frame (at the start point).
 * `sourceDuration` (if known) loops clips shorter than their part.
 */
export function clipSourceTime(inst: TemplateInstance, key: string, t: number, sourceDuration?: number): number | null {
  const { tpl, values, d } = resolve(inst);
  const local = tpl.clipTime ? tpl.clipTime(key, t, d) : t;
  if (local < 0) return null;
  const start = Math.max(0, parseFloat(values[`${key}Start`] ?? '') || 0);
  if (sourceDuration && sourceDuration > start) return start + (local % Math.max(0.1, sourceDuration - start));
  return start + local;
}

/** Which slot's sound the template asks for ("Keep clip sound", "Sound from clip 2", "Silent"). */
export function audioSlot(inst: TemplateInstance): string | null {
  const tpl = need(inst.templateId);
  const choice = inst.values.sound ?? tpl.fields.find((f) => f.key === 'sound')?.default ?? '';
  if (!choice || choice === 'Silent') return null;
  const n = /clip (\d+)/i.exec(choice)?.[1];
  if (n) return `clip${n}`;
  return tpl.fields.find((f) => f.type === 'video')?.key ?? null;
}

/**
 * Draw the instance at template time `t` onto `ctx`. The template is laid out
 * at its own pixel size and scaled to `target` (default: the template's size),
 * drawn at (0, 0) of the context's current transform, so the editor can place
 * it with its own translate/scale. `media` maps slot keys to drawable elements
 * (an HTMLVideoElement already seeked to clipSourceTime, an image, a bitmap).
 */
export function renderInstance(
  ctx: CanvasRenderingContext2D,
  inst: TemplateInstance,
  t: number,
  media: Record<string, CanvasImageSource | null>,
  target?: { width: number; height: number },
) {
  const { tpl, values, d } = resolve(inst);
  ctx.save();
  if (target) ctx.scale(target.width / tpl.width, target.height / tpl.height);
  ctx.beginPath();
  ctx.rect(0, 0, tpl.width, tpl.height);
  ctx.clip();
  tpl.render({ ctx, w: tpl.width, h: tpl.height, t: Math.max(0, Math.min(d, t)), d, shape: shapeOf(tpl.width, tpl.height), v: withDefaults(tpl, values), img: media });
  ctx.restore();
}

/** Save and load: instances are plain JSON; this checks the shape on load. */
export function serializeInstance(inst: TemplateInstance) {
  return JSON.stringify(inst);
}

export function parseInstance(json: string): TemplateInstance {
  const o = JSON.parse(json);
  if (o?.v !== 1 || typeof o.templateId !== 'string' || typeof o.values !== 'object' || typeof o.media !== 'object') throw new Error('Not a motion template instance (v1).');
  // Fields added to the template since it was saved get their defaults.
  const fresh = createInstance(o.templateId, { size: o.size, duration: o.duration });
  return { ...fresh, values: { ...fresh.values, ...o.values }, media: { ...fresh.media, ...o.media } };
}
