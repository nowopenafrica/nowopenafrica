/*
 * Motion template clips on the Video Studio timeline (kit ONBOARDING §2).
 *
 * The compositor draws synchronously, but the template code is a lazy chunk.
 * So the page and the export call ensureMotionKit(doc) first; until it has
 * loaded, a template clip draws a plain "loading" frame rather than nothing.
 *
 * Template time is `clip.inMs + local ms`. Footage in a template's slots is
 * seeked to clipSourceTime(), and its sound plays only from the slot the
 * template's `sound` field names (audioSlot()). The template is never
 * stretched: when the project's shape differs, it is letterboxed.
 */
import { loadMotionKit, type MotionKit } from '../create/motionKit';
import { blankVideoDocument, VIDEO_FPS, videoId, type MotionTemplateClip, type MotionTemplateInstance, type VideoDocument, type VideoFps } from './videoDocument';

let kit: MotionKit | null = null;

export const motionKitNow = (): MotionKit | null => kit;

export function docUsesTemplates(doc: Pick<VideoDocument, 'tracks'>): boolean {
  return doc.tracks.some((t) => t.clips.some((c) => c.type === 'motion-template'));
}

/** Load the template code when the document needs it. Resolves at once when it does not. */
export async function ensureMotionKit(doc?: Pick<VideoDocument, 'tracks'>): Promise<MotionKit | null> {
  if (kit) return kit;
  if (doc && !docUsesTemplates(doc)) return null;
  kit = await loadMotionKit();
  return kit;
}

/** For tests: drop the loaded kit, or install a stand-in. */
export function setMotionKitForTests(k: MotionKit | null) { kit = k; }

export const templateSeconds = (clip: Pick<MotionTemplateClip, 'inMs'>, localMs: number) => (clip.inMs + Math.max(0, localMs)) / 1000;

type Drawable = HTMLImageElement | HTMLVideoElement;
const ready = (el: Drawable | null | undefined): el is Drawable =>
  !!el && (el instanceof HTMLVideoElement ? el.readyState >= 2 && el.videoWidth > 0 : el.complete && el.naturalWidth > 0);

/** The box a template of `ow`×`oh` fills inside the frame without stretching. */
export function letterbox(W: number, H: number, ow: number, oh: number) {
  const s = Math.min(W / ow, H / oh);
  const w = Math.round(ow * s);
  const h = Math.round(oh * s);
  return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
}

export function drawMotionTemplate(
  ctx: CanvasRenderingContext2D, W: number, H: number, clip: MotionTemplateClip, localMs: number,
  media: (assetId: string) => Drawable | null,
): void {
  const k = kit;
  if (!k) {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#9ca3af';
    ctx.font = `600 ${Math.round(Math.min(W, H) / 24)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Loading template…', W / 2, H / 2);
    return;
  }
  const out = k.outputOf(clip.instance);
  const box = letterbox(W, H, out.width, out.height);
  const slots: Record<string, CanvasImageSource | null> = {};
  for (const [slot, assetId] of Object.entries(clip.instance.media)) {
    const el = assetId ? media(assetId) : null;
    slots[slot] = ready(el) ? el : null;
  }
  ctx.save();
  ctx.translate(box.x, box.y);
  k.renderInstance(ctx, clip.instance, templateSeconds(clip, localMs), slots, { width: box.w, height: box.h });
  ctx.restore();
}

export interface SlotTime {
  slot: string;
  assetId: string;
  /** Seconds into the source file, or null while the clip waits for its turn (hold its first frame, silent). */
  seconds: number | null;
  /** The template's start point for this slot, where a waiting clip is held. */
  holdAt: number;
}

/** Where each footage slot should be at a moment of the clip. Images are left out: they have no time. */
export function templateSlotTimes(
  doc: Pick<VideoDocument, 'assets'>, clip: MotionTemplateClip, localMs: number, sourceSeconds?: (assetId: string) => number | undefined,
): SlotTime[] {
  const k = kit;
  if (!k) return [];
  const t = templateSeconds(clip, localMs);
  const out: SlotTime[] = [];
  for (const [slot, assetId] of Object.entries(clip.instance.media)) {
    if (!assetId || doc.assets[assetId]?.kind !== 'video') continue;
    const holdAt = Math.max(0, parseFloat(clip.instance.values[`${slot}Start`] ?? '') || 0);
    out.push({ slot, assetId, seconds: k.clipSourceTime(clip.instance, slot, t, sourceSeconds?.(assetId)), holdAt });
  }
  return out;
}

/** The asset whose sound this clip plays, or null for silent. */
export function templateSoundAsset(doc: Pick<VideoDocument, 'assets'>, clip: MotionTemplateClip): string | null {
  const k = kit;
  if (!k) return null;
  const slot = k.audioSlot(clip.instance);
  const assetId = slot ? clip.instance.media[slot] : null;
  return assetId && doc.assets[assetId]?.kind === 'video' ? assetId : null;
}

/**
 * The template's sound as one stretch for the export mixer: when it starts
 * within the clip and where in the source file. Montages bring a clip in
 * part-way through, so the first moment its slot is playing is searched for.
 */
export function templateSoundSpan(doc: Pick<VideoDocument, 'assets'>, clip: MotionTemplateClip): { assetId: string; offsetMs: number; sourceMs: number } | null {
  const k = kit;
  const assetId = templateSoundAsset(doc, clip);
  if (!k || !assetId) return null;
  const slot = k.audioSlot(clip.instance)!;
  for (let local = 0; local < clip.durationMs; local += 50) {
    const s = k.clipSourceTime(clip.instance, slot, templateSeconds(clip, local));
    if (s !== null) return { assetId, offsetMs: local, sourceMs: Math.round(s * 1000) };
  }
  return null;
}

/** Every asset a template clip shows, for loading and export checks. */
export function templateAssets(clip: MotionTemplateClip): string[] {
  return Object.values(clip.instance.media).filter((x): x is string => !!x);
}

// ── starting a video from a template ──────────────────────────────────────

/** What the Create page hands Video Studio: the template and the words already typed. */
export interface TemplateStart {
  templateId: string;
  size?: MotionTemplateInstance['size'];
  duration?: number;
  values?: Record<string, string>;
}

/* sessionStorage, not the address: typed words can be long and are nobody else's business. */
const START_KEY = 'nowopen_motion_template_start';
const START_TTL_MS = 30 * 60_000;

export function clearTemplateStart(): void {
  try { sessionStorage.removeItem(START_KEY); } catch { /* nothing to clear */ }
}

export function rememberTemplateStart(start: TemplateStart): void {
  try { sessionStorage.setItem(START_KEY, JSON.stringify({ ...start, at: Date.now() })); } catch { /* private mode: the defaults still open */ }
}

/**
 * The start the Create page left for `templateId`, if under 30 minutes old.
 * Not cleared here (a development double-run of an effect would lose it):
 * call clearTemplateStart() once the project has opened.
 */
export function readTemplateStart(templateId: string): TemplateStart | null {
  try {
    const raw = sessionStorage.getItem(START_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as TemplateStart & { at?: number };
    if (o.templateId !== templateId || typeof o.at !== 'number' || Date.now() - o.at > START_TTL_MS) return null;
    const values: Record<string, string> = {};
    for (const [k, v] of Object.entries(o.values ?? {})) if (typeof v === 'string') values[k] = v;
    return { templateId, size: o.size, duration: o.duration, values };
  } catch {
    return null;
  }
}

/** A new project the template's own size and length, holding the template as one clip. Null for an unknown template. */
export function documentFromTemplate(k: MotionKit, start: TemplateStart): VideoDocument | null {
  const tpl = k.templateById(start.templateId);
  if (!tpl) return null;
  const fresh = k.createInstance(start.templateId, { size: start.size, duration: start.duration });
  const known = new Set(Object.keys(fresh.values));
  const values = { ...fresh.values };
  for (const [key, v] of Object.entries(start.values ?? {})) if (known.has(key)) values[key] = v;
  const instance: MotionTemplateInstance = { ...fresh, values };
  const out = k.outputOf(instance);
  const fps = (VIDEO_FPS as readonly number[]).includes(out.fps) ? (out.fps as VideoFps) : 30;
  const doc = blankVideoDocument(out.width, out.height, fps, tpl.name);
  const track = doc.tracks.find((t) => t.kind === 'video') ?? doc.tracks[0];
  const clip: MotionTemplateClip = {
    id: videoId('c'), type: 'motion-template', startMs: 0, durationMs: Math.round(instance.duration * 1000), inMs: 0, instance, volume: 1,
  };
  return { ...doc, tracks: doc.tracks.map((t) => (t.id === track.id ? { ...t, clips: [clip] } : t)) };
}
