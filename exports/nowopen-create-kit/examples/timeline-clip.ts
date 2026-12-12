// Example: a template as one clip on an editor timeline.
//
// The editor already has a timeline, a media library and a renderer. This shows
// the glue: keep a TemplateInstance on the clip, resolve its media slots to
// elements, seek those elements to the right source time, then draw.
//
// Adapt the names (`Asset`, `resolveAsset`, the clip fields) to the editor's
// own types. Nothing here is specific to a UI framework.
import {
  type TemplateInstance,
  audioSlot,
  clipSourceTime,
  createInstance,
  mediaSlots,
  outputOf,
  renderInstance,
} from '../src/editorAdapter.ts';
import { templateById } from '../src/templates/index.ts';

/** What the editor's media library gives back for an asset ID. */
export type Asset = HTMLVideoElement | HTMLImageElement | ImageBitmap;

export interface TemplateClip {
  kind: 'motion-template';
  id: string;
  /** Where the clip sits on the timeline, in seconds. */
  start: number;
  instance: TemplateInstance;
}

export function newTemplateClip(templateId: string, start: number, size?: TemplateInstance['size']): TemplateClip {
  return { kind: 'motion-template', id: crypto.randomUUID(), start, instance: createInstance(templateId, { size }) };
}

/** Length on the timeline: the template's chosen length. */
export const clipLength = (c: TemplateClip) => c.instance.duration;

/**
 * Seek every video slot to where the template wants it at timeline time `T`,
 * and wait until the frames are ready. Call before drawing a frame for export.
 * For live playback, play the videos and only correct drift (see player.ts syncClips).
 */
export async function prepareFrame(c: TemplateClip, T: number, resolveAsset: (assetId: string) => Asset | null) {
  const t = T - c.start;
  const tpl = templateById(c.instance.templateId);
  if (!tpl) return {};
  const media: Record<string, CanvasImageSource | null> = {};
  const waits: Promise<void>[] = [];
  for (const slot of mediaSlots(tpl)) {
    const assetId = c.instance.media[slot.key];
    const el = assetId ? resolveAsset(assetId) : null;
    media[slot.key] = el;
    if (slot.kind !== 'video' || !(el instanceof HTMLVideoElement)) continue;
    // null = not this clip's turn yet: hold on its first frame (its start point).
    const startAt = Math.max(0, parseFloat(c.instance.values[`${slot.key}Start`] ?? '') || 0);
    const target = clipSourceTime(c.instance, slot.key, t, el.duration) ?? startAt;
    if (Math.abs(el.currentTime - target) > 1 / 120) {
      waits.push(new Promise((ok) => el.addEventListener('seeked', () => ok(), { once: true })));
      el.currentTime = target;
    }
  }
  await Promise.all(waits);
  return media;
}

/**
 * Draw the clip at timeline time `T` into the editor's frame. `box` is where
 * the editor places it (usually the whole frame when the project size matches
 * one of the template's sizes).
 */
export function drawTemplateClip(
  ctx: CanvasRenderingContext2D,
  c: TemplateClip,
  T: number,
  media: Record<string, CanvasImageSource | null>,
  box: { x: number; y: number; width: number; height: number },
) {
  ctx.save();
  ctx.translate(box.x, box.y);
  renderInstance(ctx, c.instance, T - c.start, media, { width: box.width, height: box.height });
  ctx.restore();
}

/** Audio for the editor's mixer: which slot's sound to use and from where in the source. */
export function audioFor(c: TemplateClip) {
  const slot = audioSlot(c.instance);
  if (!slot || !c.instance.media[slot]) return null;
  return {
    assetId: c.instance.media[slot] as string,
    /** Source time at clip time t (null while that clip waits for its turn: silence). */
    sourceTimeAt: (t: number, sourceDuration?: number) => clipSourceTime(c.instance, slot, t, sourceDuration),
    timelineStart: c.start,
    duration: outputOf(c.instance).duration,
  };
}
