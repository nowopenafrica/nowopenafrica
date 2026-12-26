/**
 * Paints one moment of a VideoDocument onto a 2D canvas.
 *
 * ONE painter for the preview and (Phase D) the export, the design editor's
 * rule: a second renderer for export is a promise the two stay in step.
 *
 * The painter never seeks or plays media. The caller owns the <video> and
 * <audio> elements and keeps them at the right time; this draws whatever
 * frame each element currently shows. That split is what lets the export
 * step frame by frame while the preview plays in real time.
 *
 * `motion-scene` clips are handed to lib/renderVideo's scene painter with a
 * one-scene timeline built from the clip, so converted Motion Studio work
 * looks exactly as it did there.
 */

import { drawSceneFrame, RENDER_DIMENSIONS, type RenderAspect, type RenderTimeline, type SceneFrameOptions } from '../renderVideo';
import type { DirectorScene } from '../creativeDirector';
import { fontStack, type FontKey } from '../design/typefaces';
import {
  clipAt, clipEndMs, FX_PROPS, isEmbedAsset, MAX_SPEED, MIN_SPEED,
  type AdjustmentClip, type Clip, type ClipEffects, type ClipMask, type Ease, type FxProp, type Keyframe, type KeyframeProp, type MediaClip, type MediaFit,
  type MotionSceneClip, type ShapeClip, type TextClip, type Track, type Transform, type VideoDocument,
} from './videoDocument';
import { clipTransitionLook, cssFilter, effectiveEffects, gpuEffects, outgoingLook, textAnimAt, type TransitionLook } from './videoEffects';
import { drawMotionTemplate } from './motionTemplateClip';
import { applyGpu } from './videoGpu';
import { drawIcon, tracePath } from './videoShapes';

export type MediaSource = HTMLImageElement | HTMLVideoElement;

export interface FrameResources {
  /**
   * The loaded element for an asset, or null while it loads. `key` names the
   * player for this clip (see playerKey): two clips of one file on different
   * tracks need two players, each at its own time.
   */
  media: (assetId: string, key?: string) => MediaSource | null;
  /**
   * True for a platform video (YouTube…) that the editor shows through the
   * platform's own player UNDER the canvas: the painter clears its box to
   * transparent so that player shows through, and clips on higher tracks
   * still paint over it. Omitted (export), such a clip draws nothing.
   */
  hole?: (assetId: string) => boolean;
}

/**
 * Which player a clip uses: file + track + odd or even position. Neighbours
 * on a track alternate, so the next clip's player can already be waiting at
 * its first frame, and a dissolve can show both sides at once.
 */
export function playerKey(track: Track, clip: Clip, assetId: string): string {
  return `${assetId}|${track.id}|${track.clips.indexOf(clip) % 2}`;
}

export interface ActiveClip { track: Track; clip: Clip; localMs: number; look: TransitionLook; outgoing: boolean }

/** What each visual track shows at `ms`, bottom first, with the outgoing side of an overlapping transition. */
export function activeClips(doc: Pick<VideoDocument, 'tracks'>, ms: number): ActiveClip[] {
  const out: ActiveClip[] = [];
  for (const track of doc.tracks) {
    if (track.kind === 'audio' || track.hidden) continue;
    const clip = clipAt(track, ms);
    if (!clip) continue;
    const localMs = ms - clip.startMs;
    const prev = outgoingClip(track, clip, localMs);
    if (prev) out.push({ track, clip: prev, localMs: prev.durationMs + localMs, look: outgoingLook(clip.transitionIn!.type, localMs / clip.transitionIn!.ms), outgoing: true });
    out.push({ track, clip, localMs, look: clipTransitionLook(clip, localMs), outgoing: false });
  }
  return out;
}

/** The clip an overlapping entrance comes from, while that entrance runs. */
export function outgoingClip(track: Pick<Track, 'clips'>, clip: Clip, localMs: number): Clip | null {
  const tr = clip.transitionIn;
  if (!tr?.over || tr.type === 'cut' || tr.ms <= 0 || localMs >= tr.ms) return null;
  return track.clips.find((c) => clipEndMs(c) === clip.startMs) ?? null;
}

export interface EmbedPlacement {
  clipId: string;
  assetId: string;
  /** Normalised 0..1, like a transform. */
  box: { x: number; y: number; w: number; h: number };
  opacity: number;
  /** Where in the source video this moment is. */
  sourceSeconds: number;
}

/** Platform videos showing at `ms`, bottom track first, for the editor's player layer. */
export function embedPlacementsAt(doc: VideoDocument, ms: number): EmbedPlacement[] {
  const out: EmbedPlacement[] = [];
  for (const track of visualTracks(doc)) {
    const clip = clipAt(track, ms);
    if (!clip || clip.type !== 'media' || !isEmbedAsset(doc.assets[clip.assetId])) continue;
    const local = ms - clip.startMs;
    const t = transformAt(clip, local);
    out.push({
      clipId: clip.id,
      assetId: clip.assetId,
      box: { x: t.x, y: t.y, w: t.w, h: t.h },
      opacity: Math.max(0, Math.min(1, t.opacity)),
      sourceSeconds: sourceSecondsAt(clip, ms),
    });
  }
  return out;
}

// ── pure maths (tested) ─────────────────────────────────────────────────────

/** CSS cubic-bezier(x1, y1, x2, y2) at x, by bisection: exact enough at 24 steps for any frame. */
export function cubicBezier(b: [number, number, number, number], x: number): number {
  const at = (p1: number, p2: number, t: number) => 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (at(b[0], b[2], m) < x) lo = m; else hi = m; }
  return at(b[1], b[3], (lo + hi) / 2);
}

export function ease(kind: Ease, t: number, bezier?: Keyframe['bezier']): number {
  const x = Math.min(1, Math.max(0, t));
  switch (kind) {
    case 'easeIn': return x * x;
    case 'easeOut': return 1 - (1 - x) * (1 - x);
    case 'easeInOut': return x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x);
    case 'backOut': return x >= 1 ? 1 : 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2;
    case 'bounceOut': {
      const n = 7.5625; const d = 2.75;
      if (x < 1 / d) return n * x * x;
      if (x < 2 / d) return n * (x - 1.5 / d) ** 2 + 0.75;
      if (x < 2.5 / d) return n * (x - 2.25 / d) ** 2 + 0.9375;
      return x >= 1 ? 1 : n * (x - 2.625 / d) ** 2 + 0.984375;
    }
    case 'hold': return x >= 1 ? 1 : 0;
    case 'bezier': return x <= 0 ? 0 : x >= 1 ? 1 : cubicBezier(bezier ?? [0.25, 0.1, 0.25, 1], x);
    default: return x;
  }
}

/** A transform property at a moment within the clip: the base value unless keyframes say otherwise. */
export function valueAt(clip: Pick<Clip, 'keyframes'>, prop: KeyframeProp, base: number, localMs: number): number {
  const kfs = (clip.keyframes ?? []).filter((k) => k.prop === prop).sort((a, b) => a.tMs - b.tMs);
  if (kfs.length === 0) return base;
  if (localMs <= kfs[0].tMs) return kfs[0].value;
  const last = kfs[kfs.length - 1];
  if (localMs >= last.tMs) return last.value;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (localMs >= a.tMs && localMs <= b.tMs) {
      const span = b.tMs - a.tMs;
      return span === 0 ? b.value : mix(prop, a.value, b.value, ease(b.ease, (localMs - a.tMs) / span, b.bezier));
    }
  }
  return last.value;
}

function mix(prop: KeyframeProp, a: number, b: number, t: number): number {
  if (prop !== 'color') return a + (b - a) * t;
  const ch = (sh: number) => { const x = (a >> sh) & 255; const y = (b >> sh) & 255; return Math.max(0, Math.min(255, Math.round(x + (y - x) * t))) << sh; };
  return ch(16) | ch(8) | ch(0);
}

export const hexToInt = (hex: string): number => (/^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0xffffff);
export const intToHex = (n: number): string => `#${(Math.round(n) & 0xffffff).toString(16).padStart(6, '0')}`;

/** A clip's own colour at a moment (words or a graphic). */
export function colourAt(clip: Pick<Clip, 'keyframes'>, base: string, localMs: number): string {
  if (!clip.keyframes?.some((k) => k.prop === 'color')) return base;
  return intToHex(valueAt(clip, 'color', hexToInt(base), localMs));
}

/** Effects with any animated sliders set to their value at this moment. */
export function effectsAt(clip: { keyframes?: Keyframe[]; effects?: ClipEffects }, localMs: number): ClipEffects | undefined {
  const kf = clip.keyframes;
  if (!kf?.some((k) => k.prop.startsWith('fx.'))) return clip.effects;
  const base = effectiveEffects(clip.effects);
  const out: ClipEffects = { ...clip.effects };
  for (const p of FX_PROPS) {
    const prop = `fx.${p}` as KeyframeProp;
    if (kf.some((k) => k.prop === prop)) (out as Record<FxProp, number>)[p] = valueAt(clip, prop, base[p] ?? 0, localMs);
  }
  return out;
}

export function maskAt(clip: Pick<Clip, 'keyframes'>, m: ClipMask, localMs: number): ClipMask {
  if (!clip.keyframes?.some((k) => k.prop.startsWith('mask.'))) return m;
  const v = (p: 'x' | 'y' | 'w' | 'h' | 'rotation' | 'feather') => valueAt(clip, `mask.${p}`, m[p], localMs);
  return { ...m, x: v('x'), y: v('y'), w: v('w'), h: v('h'), rotation: v('rotation'), feather: v('feather') };
}

export function transformAt(clip: Clip & { transform: Transform }, localMs: number): Transform {
  const t = clip.transform;
  return {
    x: valueAt(clip, 'x', t.x, localMs),
    y: valueAt(clip, 'y', t.y, localMs),
    w: valueAt(clip, 'w', t.w, localMs),
    h: valueAt(clip, 'h', t.h, localMs),
    rotation: valueAt(clip, 'rotation', t.rotation, localMs),
    opacity: valueAt(clip, 'opacity', t.opacity, localMs),
  };
}

/** How far in a clip's entrance transition is: 0 = not yet visible, 1 = settled. */
export function transitionProgress(clip: Pick<Clip, 'transitionIn'>, localMs: number): number {
  const tr = clip.transitionIn;
  if (!tr || tr.type === 'cut' || tr.ms <= 0) return 1;
  return Math.min(1, Math.max(0, localMs / tr.ms));
}

/** Fill a box with a source of another shape, cropping the overflow (CSS object-fit: cover). */
export function coverRect(srcW: number, srcH: number, boxW: number, boxH: number): { sx: number; sy: number; sw: number; sh: number } {
  if (srcW <= 0 || srcH <= 0 || boxW <= 0 || boxH <= 0) return { sx: 0, sy: 0, sw: srcW, sh: srcH };
  const scale = Math.max(boxW / srcW, boxH / srcH);
  const sw = boxW / scale;
  const sh = boxH / scale;
  return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh };
}

/** The motion renderer's layout depends on its named aspect; pick the one nearest this frame. */
export function aspectFor(width: number, height: number): RenderAspect {
  const want = width / height;
  let best: RenderAspect = 'Vertical';
  let bestD = Infinity;
  for (const [k, d] of Object.entries(RENDER_DIMENSIONS) as [RenderAspect, { width: number; height: number }][]) {
    const diff = Math.abs(Math.log(d.width / d.height / want));
    if (diff < bestD) { best = k; bestD = diff; }
  }
  return best;
}

/** Greedy word wrap with explicit line breaks kept. `measure` returns a width in px. */
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) { out.push(''); continue; }
    let line = words[0];
    for (const w of words.slice(1)) {
      const next = `${line} ${w}`;
      if (measure(next) <= maxWidth) line = next;
      else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}

/** Visual tracks, bottom to top, that draw anything at all. */
export const visualTracks = (doc: VideoDocument): Track[] => doc.tracks.filter((t) => t.kind !== 'audio' && !t.hidden);

// ── painting ────────────────────────────────────────────────────────────────

function isReady(el: MediaSource | null): el is MediaSource {
  if (!el) return false;
  if (el instanceof HTMLImageElement) return el.complete && el.naturalWidth > 0;
  return el.readyState >= 2 && el.videoWidth > 0;
}

type Box = { x: number; y: number; w: number; h: number };

/** Fit a whole source inside a box (CSS object-fit: contain). */
export function containRect(srcW: number, srcH: number, box: Box): Box {
  if (srcW <= 0 || srcH <= 0) return box;
  const s = Math.min(box.w / srcW, box.h / srcH);
  const w = srcW * s;
  const h = srcH * s;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

type Crop = NonNullable<MediaClip['crop']>;

/** The part of a source a crop leaves, in source pixels. */
export function croppedRect(sw: number, sh: number, crop: Crop | undefined): { x: number; y: number; w: number; h: number } {
  if (!crop) return { x: 0, y: 0, w: sw, h: sh };
  const w = Math.max(1, sw * (1 - crop.l - crop.r));
  const h = Math.max(1, sh * (1 - crop.t - crop.b));
  return { x: sw * crop.l, y: sh * crop.t, w, h };
}

function drawMedia(ctx: CanvasRenderingContext2D, img: CanvasImageSource, sw: number, sh: number, crop: Crop | undefined, box: Box, fit: MediaFit, filter: string, frameW: number) {
  const src = croppedRect(sw, sh, crop);
  const r = coverRect(src.w, src.h, box.w, box.h);
  if (fit === 'cover') {
    ctx.filter = filter;
    ctx.drawImage(img, src.x + r.sx, src.y + r.sy, r.sw, r.sh, box.x, box.y, box.w, box.h);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  if (fit === 'blur-fill') {
    /* The same picture, enlarged to fill and blurred, behind the whole picture. */
    const blur = Math.max(2, Math.round(frameW * 0.03));
    ctx.filter = `${filter === 'none' ? '' : `${filter} `}blur(${blur}px) brightness(85%)`;
    ctx.drawImage(img, src.x + r.sx, src.y + r.sy, r.sw, r.sh, box.x - blur, box.y - blur, box.w + blur * 2, box.h + blur * 2);
  }
  const c = containRect(src.w, src.h, box);
  ctx.filter = filter;
  ctx.drawImage(img, src.x, src.y, src.w, src.h, c.x, c.y, c.w, c.h);
  ctx.restore();
}

function drawVignette(ctx: CanvasRenderingContext2D, box: Box, strength: number) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const r = Math.hypot(box.w, box.h) / 2;
  const g = ctx.createRadialGradient(cx, cy, r * 0.35, cx, cy, r);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${Math.min(0.9, strength)})`);
  ctx.filter = 'none';
  ctx.fillStyle = g;
  ctx.fillRect(box.x, box.y, box.w, box.h);
}

/** Deterministic grain: the same frame always gets the same speckle, so exports are repeatable. */
function drawGrain(ctx: CanvasRenderingContext2D, box: Box, strength: number, seed: number, frameW: number) {
  /* Speckle is sized to the frame, so a small preview and a 4K file show the same texture. */
  const u = Math.max(0.2, frameW / 1080);
  let s = (seed * 9301 + 49297) % 233280;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const dots = Math.round((box.w * box.h) / (900 * u * u) * strength);
  ctx.filter = 'none';
  for (let i = 0; i < dots; i++) {
    const v = rnd() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${0.08 + rnd() * 0.12})`;
    ctx.fillRect(box.x + rnd() * box.w, box.y + rnd() * box.h, 1.5 * u, 1.5 * u);
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawText(ctx: CanvasRenderingContext2D, clip: TextClip, W: number, box: Box, localMs: number) {
  const s = clip.style;
  const px = Math.max(1, s.size * W);
  const text = s.uppercase ? clip.text.toUpperCase() : clip.text;
  ctx.font = `${s.italic ? 'italic ' : ''}${s.weight} ${px}px ${fontStack(s.font as FontKey)}`;
  try { ctx.letterSpacing = `${s.letterSpacing}em`; } catch { /* older browsers ignore */ }
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const lines = wrapLines(text, box.w, (t) => ctx.measureText(t).width);
  const lh = px * s.lineHeight;
  const total = lines.reduce((n, l) => n + [...l].length, 0);
  const anim = textAnimAt(clip.animation, clip.durationMs, localMs, total);
  const b = anim.block;

  /* Animate the block around its own centre. */
  const cx = box.x + box.w / 2;
  const cy = box.y + Math.min(box.h, lines.length * lh) / 2;
  ctx.translate(cx + b.dx * px, cy + b.dy * px);
  if (b.rotation) ctx.rotate((b.rotation * Math.PI) / 180);
  ctx.scale(b.scale * b.scaleX, b.scale);
  ctx.translate(-cx, -cy);
  ctx.globalAlpha *= Math.max(0, Math.min(1, b.alpha));
  if (b.blur > 0.01) ctx.filter = `blur(${(b.blur * px).toFixed(1)}px)`;

  const widths = lines.map((l) => ctx.measureText(l).width);
  const lineX = (i: number) => (s.align === 'left' ? box.x : s.align === 'right' ? box.x + box.w - widths[i] : box.x + (box.w - widths[i]) / 2);

  if (s.background && s.background.opacity > 0 && lines.some((l) => l)) {
    const pad = s.background.padding * px;
    const minX = Math.min(...lines.map((_, i) => lineX(i)));
    const maxW = Math.max(...widths);
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * s.background.opacity;
    ctx.fillStyle = s.background.color;
    roundRect(ctx, minX - pad, box.y - pad, maxW + pad * 2, lines.length * lh + pad * 2 - (lh - px), s.background.radius * px);
    ctx.fill();
    ctx.globalAlpha = prevAlpha;
  }

  if (s.shadow || b.glow > 0) {
    ctx.shadowColor = b.glow > 0 ? s.color : s.shadow!.color;
    ctx.shadowBlur = b.glow > 0 ? px * (0.2 + 0.4 * b.glow) : s.shadow!.blur * px;
    ctx.shadowOffsetX = b.glow > 0 ? 0 : s.shadow!.x * px;
    ctx.shadowOffsetY = b.glow > 0 ? 0 : s.shadow!.y * px;
  }
  if (s.stroke && s.stroke.width > 0) {
    ctx.strokeStyle = s.stroke.color;
    ctx.lineWidth = s.stroke.width * px;
    ctx.lineJoin = 'round';
  }
  const colour = colourAt(clip, s.color, localMs);
  ctx.fillStyle = colour;
  if (s.gradient) ctx.fillStyle = linear(ctx, { x: Math.min(...lines.map((_, i) => lineX(i))), y: box.y, w: Math.max(1, ...widths), h: lines.length * lh }, colour, s.gradient);

  if (s.curve) { drawCurved(ctx, clip, lines[0] ?? '', box, px); return; }
  if (s.highlight && !anim.perChar && anim.visibleChars === Infinity) {
    drawSpoken(ctx, clip, lines, lineX, box.y, lh, px, localMs, s.highlight);
    return;
  }

  let shown = 0;
  lines.forEach((line, li) => {
    const y = box.y + li * lh;
    const chars = [...line];
    const allVisible = shown + chars.length <= anim.visibleChars;
    if (!anim.perChar && allVisible) {
      if (s.stroke && s.stroke.width > 0) ctx.strokeText(line, lineX(li), y);
      ctx.fillText(line, lineX(li), y);
      shown += chars.length;
      return;
    }
    /* Letter by letter: typewriter, staggered fades, waves. */
    let x = lineX(li);
    for (const ch of chars) {
      if (shown >= anim.visibleChars) return;
      const w = ctx.measureText(ch).width;
      const look = anim.perChar ? anim.perChar(shown, total) : { alpha: 1, dy: 0, scale: 1 };
      if (look.alpha > 0.001) {
        const a = ctx.globalAlpha;
        ctx.globalAlpha = a * look.alpha;
        const yy = y + look.dy * px;
        if (s.stroke && s.stroke.width > 0) ctx.strokeText(ch, x, yy);
        ctx.fillText(ch, x, yy);
        ctx.globalAlpha = a;
      }
      x += w;
      shown++;
    }
  });
}

function linear(ctx: CanvasRenderingContext2D, b: Box, from: string, g: { to: string; angle: number }): CanvasGradient {
  const a = ((g.angle - 90) * Math.PI) / 180;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const reach = (Math.abs(Math.cos(a)) * b.w + Math.abs(Math.sin(a)) * b.h) / 2;
  const grad = ctx.createLinearGradient(cx - Math.cos(a) * reach, cy - Math.sin(a) * reach, cx + Math.cos(a) * reach, cy + Math.sin(a) * reach);
  grad.addColorStop(0, from);
  grad.addColorStop(1, g.to);
  return grad;
}

/** One line of words along an arc. */
function drawCurved(ctx: CanvasRenderingContext2D, clip: TextClip, line: string, box: Box, px: number) {
  const s = clip.style;
  const chars = [...line];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0);
  const bend = Math.max(-1, Math.min(1, s.curve ?? 0));
  if (!total || Math.abs(bend) < 0.01) return;
  const sweep = Math.abs(bend) * Math.PI * 1.2;
  const r = total / sweep;
  const up = bend > 0;
  const cx = box.x + box.w / 2;
  const cy = up ? box.y + r + px : box.y - r;
  let a = -sweep / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = up ? 'alphabetic' : 'top';
  chars.forEach((ch, i) => {
    const half = widths[i] / r / 2;
    a += half;
    ctx.save();
    ctx.translate(cx + Math.sin(a) * r, cy + (up ? -1 : 1) * Math.cos(a) * r);
    ctx.rotate(up ? a : -a);
    if (s.stroke && s.stroke.width > 0) ctx.strokeText(ch, 0, 0);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    a += half;
  });
}

/** Which word is being said. Timed words win; otherwise words share the clip by length. */
export function spokenWordAt(clip: Pick<TextClip, 'text' | 'words' | 'durationMs'>, localMs: number): number {
  if (clip.words?.length) {
    let at = -1;
    clip.words.forEach((w, i) => { if (localMs >= w.startMs) at = i; });
    return at;
  }
  const words = clip.text.split(/\s+/).filter(Boolean);
  const total = words.reduce((n, w) => n + w.length + 1, 0);
  let t = 0;
  for (let i = 0; i < words.length; i++) {
    t += ((words[i].length + 1) / total) * clip.durationMs;
    if (localMs < t) return i;
  }
  return words.length - 1;
}

function drawSpoken(ctx: CanvasRenderingContext2D, clip: TextClip, lines: string[], lineX: (i: number) => number, top: number, lh: number, px: number, localMs: number, highlight: string) {
  const now = spokenWordAt(clip, localMs);
  const base = ctx.fillStyle;
  const s = clip.style;
  let n = 0;
  lines.forEach((line, li) => {
    let before = '';
    for (const word of line.split(' ')) {
      if (!word) { before += ' '; continue; }
      const x = lineX(li) + ctx.measureText(before).width;
      const y = top + li * lh;
      ctx.fillStyle = n === now ? highlight : base;
      if (s.stroke && s.stroke.width > 0) ctx.strokeText(word, x, y);
      ctx.fillText(word, x, y);
      before += `${word} `;
      n++;
    }
  });
  void px;
}

function drawShape(ctx: CanvasRenderingContext2D, clip: ShapeClip, W: number, box: Box, localMs: number) {
  const fill = colourAt(clip, clip.fill, localMs);
  if (clip.shadow) {
    ctx.shadowColor = clip.shadow.color;
    ctx.shadowBlur = clip.shadow.blur * W;
    ctx.shadowOffsetY = clip.shadow.y * W;
  }
  if (clip.shape === 'icon') { drawIcon(ctx, clip.icon ?? [], box.x, box.y, box.w, box.h, fill, clip.stroke ? Math.max(0.5, clip.stroke.width * 300) : 2); return; }
  const paint = clip.gradient ? linear(ctx, box, fill, clip.gradient) : fill;
  if (clip.shape === 'line') {
    ctx.fillStyle = paint;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    return;
  }
  tracePath(ctx, clip.shape, box.x, box.y, box.w, box.h, { radius: clip.radius });
  if (clip.shape === 'ring') {
    ctx.strokeStyle = paint;
    ctx.lineWidth = (clip.stroke?.width ?? 0.012) * W;
    ctx.stroke();
    return;
  }
  ctx.fillStyle = paint;
  ctx.fill();
  if (clip.stroke && clip.stroke.width > 0) {
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = clip.stroke.color;
    ctx.lineWidth = clip.stroke.width * W;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

// ── layers and masks ────────────────────────────────────────────────────────

const scratch = new Map<string, HTMLCanvasElement>();

/** A cleared working canvas, reused between frames. */
function layer(name: string, w: number, h: number): CanvasRenderingContext2D {
  let c = scratch.get(name);
  if (!c) { c = document.createElement('canvas'); scratch.set(name, c); }
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  const x = c.getContext('2d')!;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'source-over';
  x.filter = 'none';
  x.shadowColor = 'transparent';
  x.clearRect(0, 0, w, h);
  return x;
}

const lumaMasks = new WeakMap<HTMLImageElement, CanvasImageSource>();

/** A mask picture: its own transparency, or its brightness when it is solid. */
function maskPicture(img: HTMLImageElement): CanvasImageSource {
  const had = lumaMasks.get(img);
  if (had) return had;
  const s = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * s));
  c.height = Math.max(1, Math.round(img.naturalHeight * s));
  const x = c.getContext('2d')!;
  x.drawImage(img, 0, 0, c.width, c.height);
  let out: CanvasImageSource = img;
  try {
    const d = x.getImageData(0, 0, c.width, c.height);
    let solid = true;
    for (let i = 3; i < d.data.length; i += 4) if (d.data[i] < 250) { solid = false; break; }
    if (solid) {
      for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = Math.round(d.data[i] * 0.2126 + d.data[i + 1] * 0.7152 + d.data[i + 2] * 0.0722);
      x.putImageData(d, 0, 0);
      out = c;
    }
  } catch { /* a picture the browser will not read: use it as it is */ }
  lumaMasks.set(img, out);
  return out;
}

function paintMask(x: CanvasRenderingContext2D, m: ClipMask, box: Box, W: number, H: number, res: FrameResources) {
  const b: Box = { x: box.x + m.x * box.w, y: box.y + m.y * box.h, w: m.w * box.w, h: m.h * box.h };
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  if (m.invert) {
    x.save();
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#000';
    x.fillRect(0, 0, W, H);
    x.restore();
    x.globalCompositeOperation = 'destination-out';
  }
  if (m.rotation) { x.translate(cx, cy); x.rotate((m.rotation * Math.PI) / 180); x.translate(-cx, -cy); }
  const soft = m.feather * Math.min(box.w, box.h) * 0.5;
  if (soft > 0.3) x.filter = `blur(${soft.toFixed(1)}px)`;
  x.fillStyle = '#000';
  if (m.kind === 'image') {
    const el = m.assetId ? res.media(m.assetId) : null;
    if (el instanceof HTMLImageElement && isReady(el)) {
      const c = containRect(el.naturalWidth, el.naturalHeight, b);
      x.drawImage(maskPicture(el), c.x, c.y, c.w, c.h);
    }
  } else if (m.kind === 'text') {
    const words = m.text || 'TEXT';
    const face = fontStack((m.font ?? 'sans') as FontKey);
    x.font = `${m.weight ?? 700} 100px ${face}`;
    const size = Math.min((b.w / Math.max(1, x.measureText(words).width)) * 100, b.h);
    x.font = `${m.weight ?? 700} ${size}px ${face}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(words, cx, cy);
  } else {
    tracePath(x, m.kind, b.x, b.y, b.w, b.h, { radius: m.radius, points: m.points });
    x.fill();
  }
}

function drawMotionScene(ctx: CanvasRenderingContext2D, doc: VideoDocument, track: Track, clip: MotionSceneClip, localMs: number) {
  const fps = doc.fps;
  const frames = Math.max(1, Math.round((clip.durationMs * fps) / 1000));
  const scenes: DirectorScene[] = [];
  scenes[clip.sceneIndex] = { ...clip.scene, seconds: clip.durationMs / 1000 };
  /* The painter crossfades into the NEXT scene; give it the real neighbour when one is butted up against this clip. */
  const next = track.clips.find((c) => c.startMs === clipEndMs(clip));
  if (next && next.type === 'motion-scene') scenes[clip.sceneIndex + 1] = next.scene;
  const timeline: RenderTimeline = {
    fps,
    totalFrames: frames,
    totalSeconds: frames / fps,
    scenes: [{ index: clip.sceneIndex, frames, seconds: frames / fps, startFrame: 0, endFrame: frames }],
  };
  const look = clip.look;
  const opts: SceneFrameOptions = {
    businessName: look.businessName,
    directionLabel: look.directionLabel,
    hook: look.hook,
    cta: look.cta,
    aspect: aspectFor(doc.width, doc.height),
    fps,
    logoEmoji: look.logoEmoji,
    palette: look.palette,
    treatment: look.treatment,
    scenesCount: clip.sceneCount,
    background: look.background?.color,
    backgroundStrength: look.background ? look.background.strength / 100 : undefined,
  };
  drawSceneFrame(ctx, doc.width, doc.height, opts, scenes, timeline, Math.min(frames - 1, Math.floor((localMs * fps) / 1000)));
}

/** Clip the drawing to the part of the box a wipe or circle has revealed so far. */
function applyReveal(ctx: CanvasRenderingContext2D, look: TransitionLook, box: Box) {
  const r = look.reveal;
  if (!r) return;
  ctx.beginPath();
  if (r.kind === 'rect') ctx.rect(box.x + r.x * box.w, box.y + r.y * box.h, r.w * box.w, r.h * box.h);
  else ctx.arc(box.x + box.w / 2, box.y + box.h / 2, (r.r * Math.hypot(box.w, box.h)) / 2, 0, Math.PI * 2);
  ctx.clip();
}

/** Turn, scale and offset the canvas around a clip's box. */
function place(ctx: CanvasRenderingContext2D, box: Box, rotation: number, scale: number) {
  if (!rotation && scale === 1) return;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  ctx.translate(cx, cy);
  if (rotation) ctx.rotate((rotation * Math.PI) / 180);
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);
}

const FULL: Transform = { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 };
const hasTransform = (c: Clip): c is MediaClip | TextClip | ShapeClip => c.type === 'media' || c.type === 'text' || c.type === 'shape';

function boxOf(clip: Clip, localMs: number, look: TransitionLook, W: number, H: number): { t: Transform; box: Box } {
  const t = hasTransform(clip) ? transformAt(clip, localMs) : FULL;
  return { t, box: { x: t.x * W + look.dx * W, y: t.y * H + look.dy * H, w: t.w * W, h: t.h * H } };
}

/** Everything a clip draws, straight onto `ctx`. `under` is the picture so far, for adjustment layers. */
function paintContent(ctx: CanvasRenderingContext2D, doc: VideoDocument, a: ActiveClip, ms: number, res: FrameResources, under: HTMLCanvasElement) {
  const { track, clip, look } = a;
  const W = doc.width;
  const H = doc.height;
  const local = a.localMs;
  const frameNo = Math.floor((ms * doc.fps) / 1000);
  const { t, box } = boxOf(clip, local, look, W, H);
  ctx.filter = 'none';
  ctx.globalAlpha = Math.max(0, Math.min(1, t.opacity * look.alpha));

  if (clip.type === 'adjustment') { drawAdjustment(ctx, clip, local, look, W, H, frameNo, under); return; }
  if (clip.type === 'audio') return;
  place(ctx, box, t.rotation + look.rotation, look.scale);
  applyReveal(ctx, look, box);

  if (clip.type === 'motion-scene' || clip.type === 'motion-template') {
    ctx.translate(look.dx * W, look.dy * H);
    const inside = Math.min(local, clip.durationMs - 1);
    if (clip.type === 'motion-scene') drawMotionScene(ctx, doc, track, clip, inside);
    else drawMotionTemplate(ctx, W, H, clip, inside, (id) => res.media(id, playerKey(track, clip, id)));
    if (look.dx || look.dy) ctx.translate(-look.dx * W, -look.dy * H);
  } else if (clip.type === 'media') {
    if (res.hole?.(clip.assetId)) ctx.clearRect(box.x, box.y, box.w, box.h);
    else {
      const el = res.media(clip.assetId, playerKey(track, clip, clip.assetId));
      if (isReady(el)) {
        const fx = effectsAt(clip, local);
        let sw = el instanceof HTMLImageElement ? el.naturalWidth : el.videoWidth;
        let sh = el instanceof HTMLImageElement ? el.naturalHeight : el.videoHeight;
        let img: CanvasImageSource = el;
        const gpu = gpuEffects(fx, look.fx);
        if (gpu) {
          /* No more pixels than the box shows: the shader's cost follows the preview size. */
          const s = Math.min(1, Math.max(box.w / sw, box.h / sh));
          const done = applyGpu(el, sw * s, sh * s, gpu, frameNo);
          if (done) { img = done; sw = done.width; sh = done.height; }
        }
        if (clip.flipX || clip.flipY) {
          const cx = box.x + box.w / 2;
          const cy = box.y + box.h / 2;
          ctx.translate(cx, cy);
          ctx.scale(clip.flipX ? -1 : 1, clip.flipY ? -1 : 1);
          ctx.translate(-cx, -cy);
        }
        drawMedia(ctx, img, sw, sh, clip.crop, box, clip.fit ?? 'cover', cssFilter(fx, W, look.blur * W), W);
        const eff = effectiveEffects(fx);
        if (eff.vignette) drawVignette(ctx, box, eff.vignette);
        if (eff.grain) drawGrain(ctx, box, eff.grain, frameNo, W);
      }
    }
  } else {
    if (look.blur > 0) ctx.filter = `blur(${(look.blur * W).toFixed(1)}px)`;
    if (clip.type === 'text') drawText(ctx, clip, W, box, local);
    else drawShape(ctx, clip, W, box, local);
  }
  if (look.overlay) {
    ctx.filter = 'none';
    ctx.shadowColor = 'transparent';
    ctx.globalAlpha = look.overlay.alpha;
    ctx.fillStyle = look.overlay.color;
    ctx.fillRect(box.x, box.y, box.w, box.h);
  }
}

function drawAdjustment(ctx: CanvasRenderingContext2D, clip: AdjustmentClip, local: number, look: TransitionLook, W: number, H: number, frameNo: number, under: HTMLCanvasElement) {
  const fx = effectsAt(clip, local);
  const copy = layer('adjust', W, H);
  copy.drawImage(under, 0, 0);
  const gpu = gpuEffects(fx, look.fx);
  const img = (gpu && applyGpu(copy.canvas, W, H, gpu, frameNo)) || copy.canvas;
  ctx.globalAlpha = Math.max(0, Math.min(1, valueAt(clip, 'opacity', clip.amount, local) * look.alpha));
  applyReveal(ctx, look, { x: 0, y: 0, w: W, h: H });
  ctx.filter = cssFilter(fx, W, look.blur * W);
  ctx.drawImage(img, 0, 0, W, H);
  const eff = effectiveEffects(fx);
  const full = { x: 0, y: 0, w: W, h: H };
  if (eff.vignette) drawVignette(ctx, full, eff.vignette);
  if (eff.grain) drawGrain(ctx, full, eff.grain, frameNo, W);
}

/**
 * Paint the frame at `ms`. The canvas must already be doc.width x doc.height;
 * for a smaller preview or a larger file pass scaledDoc(doc, factor), since
 * everything in a document is a fraction of the frame.
 */
export function drawVideoFrame(ctx: CanvasRenderingContext2D, doc: VideoDocument, ms: number, res: FrameResources): void {
  const W = doc.width;
  const H = doc.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  for (const a of activeClips(doc, ms)) {
    const { clip } = a;
    const isHole = clip.type === 'media' && !!res.hole?.(clip.assetId);
    const blend = clip.blend && clip.blend !== 'normal' ? clip.blend : null;
    ctx.save();
    if (isHole || (!clip.mask && !blend)) {
      paintContent(ctx, doc, a, ms, res, ctx.canvas);
    } else {
      /* On its own layer first, so a mask or a blend acts on the finished clip and not on each stroke of it. */
      const own = layer('content', W, H);
      own.save();
      paintContent(own, doc, a, ms, res, ctx.canvas);
      own.restore();
      if (clip.mask) {
        const { t, box } = boxOf(clip, a.localMs, a.look, W, H);
        const m = layer('mask', W, H);
        m.save();
        place(m, box, t.rotation + a.look.rotation, a.look.scale);
        paintMask(m, maskAt(clip, clip.mask, a.localMs), box, W, H, res);
        m.restore();
        own.globalAlpha = 1;
        own.filter = 'none';
        own.globalCompositeOperation = 'destination-in';
        own.drawImage(m.canvas, 0, 0);
        own.globalCompositeOperation = 'source-over';
      }
      if (blend) ctx.globalCompositeOperation = blend as GlobalCompositeOperation;
      ctx.drawImage(own.canvas, 0, 0);
    }
    ctx.restore();
  }
}

/** The same document at another pixel size. Even numbers, at least 2 px. */
export function scaledDoc(doc: VideoDocument, factor: number): VideoDocument {
  if (factor === 1) return doc;
  const even = (n: number) => Math.max(2, Math.round((n * factor) / 2) * 2);
  return { ...doc, width: even(doc.width), height: even(doc.height) };
}

/** Where a media element should be, in seconds, for a clip at timeline time `ms`. */
export function sourceSecondsAt(clip: { startMs: number; inMs: number; speed?: number; type?: Clip['type']; durationMs?: number; freeze?: boolean; reverse?: boolean }, ms: number): number {
  const speed = clip.speed && Number.isFinite(clip.speed) ? Math.min(MAX_SPEED, Math.max(MIN_SPEED, clip.speed)) : 1;
  if (clip.freeze) return clip.inMs / 1000;
  const local = Math.max(0, ms - clip.startMs);
  if (clip.reverse && clip.durationMs) return Math.max(0, clip.inMs + (clip.durationMs - local) * speed) / 1000;
  return (clip.inMs + local * speed) / 1000;
}

/** An audio clip's gain at a moment: its volume shaped by its fades. */
export function audioGainAt(clip: { startMs: number; durationMs: number; volume: number; fadeInMs: number; fadeOutMs: number }, ms: number): number {
  const local = ms - clip.startMs;
  if (local < 0 || local >= clip.durationMs) return 0;
  let g = clip.volume;
  if (clip.fadeInMs > 0 && local < clip.fadeInMs) g *= local / clip.fadeInMs;
  const left = clip.durationMs - local;
  if (clip.fadeOutMs > 0 && left < clip.fadeOutMs) g *= left / clip.fadeOutMs;
  return Math.max(0, g);
}

/**
 * Click to select (Create 2.0, 2026-12-20): the clip under a point of the
 * preview at `ms`, topmost first, the same way drawVideoFrame paints it.
 *
 * `nx`/`ny` are 0..1 across the frame. A media or text clip is hit inside
 * its box, rotated and scaled exactly as drawn (transition look included);
 * a motion scene or motion template fills the frame, so any point hits it.
 * Clips on a locked track are skipped so a click falls through to what can
 * be edited. Returns the clip and its track, or null for empty black.
 */
export function clipAtPoint(doc: VideoDocument, ms: number, nx: number, ny: number): { clip: Clip; track: Track } | null {
  const W = doc.width;
  const H = doc.height;
  const px = nx * W;
  const py = ny * H;
  const tracks = visualTracks(doc);
  for (let i = tracks.length - 1; i >= 0; i -= 1) {
    const track = tracks[i];
    if (track.locked) continue;
    const clip = clipAt(track, ms);
    if (!clip) continue;
    const local = ms - clip.startMs;
    if (clip.type === 'motion-scene' || clip.type === 'motion-template') return { clip, track };
    if (!hasTransform(clip)) continue;
    const look = clipTransitionLook(clip, local);
    const t = transformAt(clip, local);
    const box = { x: t.x * W + look.dx * W, y: t.y * H + look.dy * H, w: t.w * W, h: t.h * H };
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    /* Undo the drawn rotation and scale about the centre, then test the plain box. */
    const rad = (-(t.rotation + look.rotation) * Math.PI) / 180;
    const scale = look.scale || 1;
    const dx = (px - cx) / scale;
    const dy = (py - cy) / scale;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    if (Math.abs(lx) <= box.w / 2 && Math.abs(ly) <= box.h / 2) return { clip, track };
  }
  return null;
}

/** Where a clip sits at `ms`, 0..1 of the frame, for the selection outline over the preview. */
export function clipOutlineAt(clip: Clip, ms: number): { x: number; y: number; w: number; h: number; rotation: number } | null {
  if (ms < clip.startMs || ms >= clipEndMs(clip)) return null;
  if (clip.type === 'motion-scene' || clip.type === 'motion-template') return { x: 0, y: 0, w: 1, h: 1, rotation: 0 };
  if (!hasTransform(clip)) return null;
  const local = ms - clip.startMs;
  const look = clipTransitionLook(clip, local);
  const t = transformAt(clip, local);
  return { x: t.x + look.dx, y: t.y + look.dy, w: t.w, h: t.h, rotation: t.rotation + look.rotation };
}
