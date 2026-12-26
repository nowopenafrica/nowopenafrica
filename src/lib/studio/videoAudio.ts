/**
 * How loud every clip is at every moment, for the preview and the export
 * alike. Both ask `clipGainAt`, so a fade, a keyframe or music dipping under
 * a voice sounds in the file exactly as it did in the editor.
 */

import { templateSoundSpan } from './motionTemplateClip';
import { clipEndMs, speedOf, type AudioClip, type AudioEq, type Clip, type MediaClip, type MotionTemplateClip, type Track, type VideoDocument } from './videoDocument';
import { valueAt } from './videoCompositor';

/** One stretch of one file being heard. */
export interface AudioSpan {
  track: Track;
  clip: Clip;
  assetId: string;
  startMs: number;
  endMs: number;
  /** Where in the file the span begins. */
  sourceMs: number;
  speed: number;
  eq?: AudioEq;
}

/** Everything in the project that makes a sound, with the tail a dissolve needs. */
export function audioSpans(doc: VideoDocument): AudioSpan[] {
  const out: AudioSpan[] = [];
  for (const track of doc.tracks) for (const clip of track.clips) {
    const end = clipEndMs(clip);
    const next = track.clips.find((c) => c.startMs === end);
    const over = next?.transitionIn?.over && next.transitionIn.type !== 'cut' ? next.transitionIn.ms : 0;
    if (clip.type === 'audio' || (clip.type === 'media' && doc.assets[clip.assetId]?.kind === 'video' && !clip.freeze && !clip.reverse)) {
      out.push({ track, clip, assetId: clip.assetId, startMs: clip.startMs, endMs: end + over, sourceMs: clip.inMs, speed: speedOf(clip), eq: clip.eq });
    } else if (clip.type === 'motion-template') {
      const span = templateSoundSpan(doc, clip);
      if (span && span.offsetMs < clip.durationMs) out.push({ track, clip, assetId: span.assetId, startMs: clip.startMs + span.offsetMs, endMs: end, sourceMs: span.sourceMs, speed: 1 });
    }
  }
  return out;
}

/** Does this track make any sound, given mutes and solos? */
export function trackAudible(doc: Pick<VideoDocument, 'tracks'>, track: Track): boolean {
  if (track.muted || (track.kind !== 'audio' && track.hidden)) return false;
  return !doc.tracks.some((t) => t.solo) || !!track.solo;
}

/** Music starts dipping this long before the voice and comes back this long after. */
export const DUCK_ATTACK_MS = 250;
export const DUCK_RELEASE_MS = 500;

/** 0 = no voice near, 1 = voice speaking. Pauses shorter than the release never let the music surge back. */
export function voicePresence(doc: Pick<VideoDocument, 'tracks'>, ms: number): number {
  let best = 0;
  for (const t of doc.tracks) {
    if (t.role !== 'voice' || !trackAudible(doc, t)) continue;
    for (const c of t.clips) {
      const end = clipEndMs(c);
      if (ms >= c.startMs && ms < end) return 1;
      if (ms < c.startMs) best = Math.max(best, 1 - (c.startMs - ms) / DUCK_ATTACK_MS);
      else best = Math.max(best, 1 - (ms - end) / DUCK_RELEASE_MS);
    }
  }
  return Math.max(0, best);
}

export const duckAt = (doc: Pick<VideoDocument, 'tracks'>, track: Track, ms: number): number =>
  (track.duck && track.role !== 'voice' ? 1 - Math.min(1, Math.max(0, track.duck)) * voicePresence(doc, ms) : 1);

type Sounding = MediaClip | AudioClip | MotionTemplateClip;
export const sounds = (c: Clip): c is Sounding => c.type === 'media' || c.type === 'audio' || c.type === 'motion-template';

/**
 * One clip's gain at `ms`, everything included. A clip dissolving into the
 * next keeps sounding past its own end while the two cross over.
 */
export function clipGainAt(doc: Pick<VideoDocument, 'tracks'>, track: Track, clip: Clip, ms: number): number {
  if (!sounds(clip) || !trackAudible(doc, track)) return 0;
  if (clip.type === 'media' && (clip.freeze || clip.reverse)) return 0;
  const local = ms - clip.startMs;
  const end = clipEndMs(clip);
  let g = Math.max(0, valueAt(clip, 'volume', clip.volume ?? 1, Math.min(local, clip.durationMs)));
  if (local < 0) return 0;
  const next = track.clips.find((c) => c.startMs === end);
  const over = next?.transitionIn?.over && next.transitionIn.type !== 'cut' ? next.transitionIn.ms : 0;
  if (ms >= end + over) return 0;
  /* Equal-power, so the middle of a crossover does not dip. */
  if (ms >= end) g *= Math.cos(((ms - end) / over) * (Math.PI / 2));
  const tr = clip.transitionIn;
  if (tr?.over && tr.type !== 'cut' && local < tr.ms && track.clips.some((c) => clipEndMs(c) === clip.startMs)) g *= Math.sin((local / tr.ms) * (Math.PI / 2));
  const fadeIn = clip.type === 'motion-template' ? 0 : clip.fadeInMs ?? 0;
  const fadeOut = clip.type === 'motion-template' ? 0 : clip.fadeOutMs ?? 0;
  if (fadeIn > 0 && local < fadeIn) g *= local / fadeIn;
  if (fadeOut > 0 && !over && end - ms < fadeOut) g *= Math.max(0, end - ms) / fadeOut;
  return g * (track.volume ?? 1) * duckAt(doc, track, ms);
}

/** Does this clip's level change while it plays? A steady one needs a single number, not a curve. */
export function gainCurve(doc: Pick<VideoDocument, 'tracks'>, track: Track, clip: Clip, fromMs: number, toMs: number, stepMs = 20): Float32Array {
  const n = Math.max(2, Math.ceil((toMs - fromMs) / stepMs) + 1);
  const out = new Float32Array(n);
  /* The last point sits a hair inside the range, so a clip that just stops is not faded to nothing. */
  for (let i = 0; i < n; i++) out[i] = clipGainAt(doc, track, clip, Math.min(toMs - 0.01, fromMs + ((toMs - fromMs) * i) / (n - 1)));
  return out;
}

/**
 * Play faster or slower without changing pitch (WSOLA: overlapping slices,
 * each nudged to where it lines up best with the one before). Browsers keep
 * the pitch when an <audio> element changes speed, so the export must too.
 */
export function stretch(channels: Float32Array[], speed: number, rate: number): Float32Array[] {
  if (Math.abs(speed - 1) < 0.001 || !channels.length) return channels;
  const inLen = channels[0].length;
  const outLen = Math.max(1, Math.round(inLen / speed));
  const win = Math.round(rate * 0.046) & ~1;
  const hop = win / 2;
  const seek = Math.round(rate * 0.012);
  const out = channels.map(() => new Float32Array(outLen + win));
  const hann = new Float32Array(win);
  for (let i = 0; i < win; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win);
  const lead = channels[0];
  let prev = 0;
  for (let k = 0, at = 0; at < outLen; k++, at += hop) {
    const want = Math.round(at * speed);
    let best = want;
    if (k > 0) {
      /* The natural continuation of the slice before; look for the closest match near where we should be. */
      const cont = prev + hop;
      let top = -Infinity;
      for (let d = -seek; d <= seek; d += 4) {
        const s = want + d;
        if (s < 0) continue;
        let corr = 0;
        for (let i = 0; i < hop; i += 8) corr += (lead[s + i] ?? 0) * (lead[cont + i] ?? 0);
        if (corr > top) { top = corr; best = s; }
      }
    }
    prev = best;
    for (let c = 0; c < channels.length; c++) {
      const src = channels[c];
      const dst = out[c];
      for (let i = 0; i < win; i++) {
        const w = k === 0 && i < hop ? 1 : hann[i];
        dst[at + i] += (src[best + i] ?? 0) * w;
      }
    }
  }
  return out.map((o) => o.subarray(0, outLen));
}
