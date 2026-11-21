/**
 * A spotlight as a Video Studio document, rendered by the existing exporter.
 *
 * Four acts: the cover (the spotlight page with the headline animated over
 * it), the business's own footage or photos with what they offer, the full
 * spotlight page again held long enough to read (about, offers, contacts),
 * and the outro card with the contact details and the QR code. Instagram
 * embeds are never placed: the exporter is handed a real file instead.
 */
import {
  blankTrack, VIDEO_SCHEMA_VERSION, type MediaClip, type TextClip, type TextClipStyle,
  type VideoAsset, type VideoDocument,
} from '../studio/videoDocument';
import { displayHeadline, displayOffers } from './display';
import { SPOTLIGHT_FORMATS, type ImageFormat, type VideoSeconds } from './formats';
import { aspectOf, featuredVisual, fitFor, galleryImages, orientationOf, type Orientation } from './media';
import { copyText, factText, videoOf, type MediaItem, type SpotlightProject } from './types';

/** Seconds for cover / footage / details page / outro card, per preset. */
export const SCENE_SPLIT: Record<VideoSeconds, [number, number, number, number]> = {
  10: [2, 4, 2, 2],
  15: [3, 6, 3, 3],
  30: [4, 14, 6, 6],
};

const FULL = { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 };
const FADE = { type: 'fade' as const, ms: 400 };
const MIN_PHOTO_MS = 1500;

/** Where the animated headline sits on the cover still, per format (fractions of the frame). */
export const HEADLINE_BOX: Record<ImageFormat, { x: number; y: number; w: number; h: number; size: number }> = {
  // Mirrors the headline box in SpotlightCanvas (px / format size).
  portrait: { x: 0.059, y: 0.08, w: 0.881, h: 0.159, size: 0.11 },
  square: { x: 0.056, y: 0.087, w: 0.889, h: 0.156, size: 0.1 },
  story: { x: 0.067, y: 0.514, w: 0.867, h: 0.102, size: 0.1 },
  landscape: { x: 0.583, y: 0.1, w: 0.383, h: 0.248, size: 0.05 },
};

/** Where the headline sits for this format AND picture shape (the story and landscape layouts rearrange). */
export function headlineBox(format: ImageFormat, shape: Orientation | null) {
  if (format === 'story' && shape === 'portrait') return { x: 0.085, y: 0.528, w: 0.83, h: 0.104, size: 0.09 };
  if (format === 'story' && shape === 'landscape') return { x: 0.067, y: 0.361, w: 0.867, h: 0.149, size: 0.1 };
  if (format === 'landscape' && shape === 'landscape') return { x: 0.583, y: 0.1, w: 0.383, h: 0.306, size: 0.05 };
  return HEADLINE_BOX[format];
}

const style = (over: Partial<TextClipStyle>): TextClipStyle => ({
  font: 'coolvetica', size: 0.045, weight: 400, color: '#111827', align: 'left', letterSpacing: 0, lineHeight: 1.12, ...over,
});

function asset(m: MediaItem): VideoAsset {
  return {
    kind: m.kind,
    path: m.storagePath ?? m.url ?? undefined,
    width: m.width ?? undefined,
    height: m.height ?? undefined,
    durationMs: m.durationMs ?? undefined,
  };
}

let seq = 0;
const cid = (p: string) => `${p}_${(++seq).toString(36)}`;

function mediaClip(assetId: string, startMs: number, durationMs: number, extra: Partial<MediaClip> = {}): MediaClip {
  return {
    id: cid('c'), type: 'media', assetId, startMs, durationMs, inMs: 0, transform: { ...FULL }, fit: 'cover',
    transitionIn: FADE, ...extra,
  };
}

function textClip(text: string, startMs: number, durationMs: number, box: { x: number; y: number; w: number; h: number }, s: Partial<TextClipStyle>, anim: TextClip['animation']): TextClip {
  return { id: cid('t'), type: 'text', text, startMs, durationMs, transform: { ...box, rotation: 0, opacity: 1 }, style: style(s), animation: anim };
}

export interface SpotlightStills {
  /** Storage path (or URL) of the cover still: the layout with the headline left blank. */
  cover: string;
  /** Storage path (or URL) of the end card: contact, QR, NowOpen footer. */
  end: string;
  /** The full spotlight page (headline included), held before the outro. Defaults to the cover. */
  details?: string;
  /**
   * Where the canvas actually fitted the headline (fractions of the frame,
   * size as a fraction of its width). The animated headline is drawn there, at
   * that size, so a long headline never spills over the text below it.
   */
  headline?: { x: number; y: number; w: number; h: number; size: number } | null;
}

export function spotlightToVideo(p: SpotlightProject, format: ImageFormat, seconds: VideoSeconds, stills: SpotlightStills): VideoDocument {
  seq = 0;
  const spec = SPOTLIGHT_FORMATS[format];
  const [coverS, mediaS, detailsS] = SCENE_SPLIT[seconds];
  const coverMs = coverS * 1000; const mediaMs = mediaS * 1000; const detailsMs = detailsS * 1000;
  const total = seconds * 1000;

  const assets: Record<string, VideoAsset> = {
    cover: { kind: 'image', path: stills.cover, width: spec.width, height: spec.height },
    end: { kind: 'image', path: stills.end, width: spec.width, height: spec.height },
  };
  if (stills.details) assets.details = { kind: 'image', path: stills.details, width: spec.width, height: spec.height };
  const video = blankTrack('video', 'Pictures', 'track_video');
  const text = blankTrack('text', 'Words', 'track_text');

  // Act 1 — cover, a slow push in.
  video.clips.push(mediaClip('cover', 0, coverMs, {
    transitionIn: undefined,
    keyframes: [
      { prop: 'w', tMs: 0, value: 1, ease: 'linear' }, { prop: 'w', tMs: coverMs, value: 1.04, ease: 'linear' },
      { prop: 'h', tMs: 0, value: 1, ease: 'linear' }, { prop: 'h', tMs: coverMs, value: 1.04, ease: 'linear' },
      { prop: 'x', tMs: 0, value: 0, ease: 'linear' }, { prop: 'x', tMs: coverMs, value: -0.02, ease: 'linear' },
      { prop: 'y', tMs: 0, value: 0, ease: 'linear' }, { prop: 'y', tMs: coverMs, value: -0.02, ease: 'linear' },
    ],
  }));
  const hb = stills.headline ?? headlineBox(format, orientationOf(featuredVisual(p.media)));
  const headline = displayHeadline(p);
  if (headline) {
    text.clips.push(textClip(headline, 200, coverMs - 200, hb, { font: 'coolvetica', size: hb.size, weight: 700, lineHeight: 1.15, letterSpacing: -0.01 },
      { in: { type: 'letters-rise', ms: 700 }, out: { type: 'fade', ms: 300 } }));
  }

  // Act 2 — the business's own footage, else its photos, else the cover holds.
  let at = coverMs;
  const actEnd = coverMs + mediaMs;
  const vid = videoOf(p.media);
  if (vid && (vid.storagePath || vid.url)) {
    assets[vid.id] = asset(vid);
    const len = Math.min(mediaMs, vid.durationMs && vid.durationMs > 0 ? vid.durationMs : mediaMs);
    video.clips.push(mediaClip(vid.id, at, len, { volume: 1, fit: fitFor(aspectOf(vid), spec.width / spec.height) }));
    at += len;
  }
  const photos = galleryImages(p.media).filter((m) => m.storagePath || m.url);
  const room = actEnd - at;
  if (room > 0 && photos.length) {
    const count = Math.max(1, Math.min(photos.length, Math.floor(room / MIN_PHOTO_MS)));
    const each = Math.floor(room / count);
    for (let i = 0; i < count; i++) {
      const m = photos[i];
      assets[m.id] = asset(m);
      const dur = i === count - 1 ? actEnd - at : each;
      video.clips.push(mediaClip(m.id, at, dur, {
        fit: fitFor(aspectOf(m), spec.width / spec.height),
        keyframes: [
          { prop: 'w', tMs: 0, value: 1.06, ease: 'easeOut' }, { prop: 'w', tMs: dur, value: 1, ease: 'easeOut' },
          { prop: 'h', tMs: 0, value: 1.06, ease: 'easeOut' }, { prop: 'h', tMs: dur, value: 1, ease: 'easeOut' },
          { prop: 'x', tMs: 0, value: -0.03, ease: 'easeOut' }, { prop: 'x', tMs: dur, value: 0, ease: 'easeOut' },
          { prop: 'y', tMs: 0, value: -0.03, ease: 'easeOut' }, { prop: 'y', tMs: dur, value: 0, ease: 'easeOut' },
        ],
      }));
      at += dur;
    }
  }
  if (at < actEnd) {
    // Nothing (or not enough) of the business's own to show: extend the cover rather than invent footage.
    const first = video.clips[0];
    if (at === coverMs && video.clips.length === 1) first.durationMs = actEnd;
    else video.clips.push(mediaClip('cover', at, actEnd - at));
    at = actEnd;
  }

  // Words over act 2: up to three offers, then the audience question.
  const lower = format === 'landscape'
    ? { x: 0.05, y: 0.72, w: 0.6, h: 0.14 }
    : { x: 0.07, y: format === 'story' ? 0.68 : 0.74, w: 0.86, h: 0.12 };
  const card = { background: { color: '#ffffff', opacity: 0.94, padding: 0.4, radius: 0.25 } };
  const offers = displayOffers(p).slice(0, 3);
  const question = copyText(p.copy, 'question');
  const offerSpan = question ? Math.round(mediaMs * 0.6) : mediaMs;
  if (offers.length) {
    const each = Math.floor(offerSpan / offers.length);
    offers.forEach((o, i) => {
      text.clips.push(textClip(o, coverMs + i * each, each, lower, { size: format === 'landscape' ? 0.03 : 0.052, weight: 700, ...card },
        { in: { type: 'rise', ms: 350 }, out: { type: 'fade', ms: 250 } }));
    });
  }
  if (question) {
    const start = coverMs + (offers.length ? offerSpan : 0);
    text.clips.push(textClip(question, start, actEnd - start, lower, { font: 'coolvetica', size: format === 'landscape' ? 0.032 : 0.056, weight: 700, ...card },
      { in: { type: 'fade', ms: 400 }, out: { type: 'fade', ms: 300 } }));
  }

  // Act 3 — the full spotlight page, held to be read, with a slow drift so it is not a freeze-frame.
  const detailsAsset = stills.details ? 'details' : 'cover';
  const detailsEnd = actEnd + detailsMs;
  video.clips.push(mediaClip(detailsAsset, actEnd, detailsMs, {
    keyframes: [
      { prop: 'w', tMs: 0, value: 1.03, ease: 'easeOut' }, { prop: 'w', tMs: detailsMs, value: 1, ease: 'easeOut' },
      { prop: 'h', tMs: 0, value: 1.03, ease: 'easeOut' }, { prop: 'h', tMs: detailsMs, value: 1, ease: 'easeOut' },
      { prop: 'x', tMs: 0, value: -0.015, ease: 'easeOut' }, { prop: 'x', tMs: detailsMs, value: 0, ease: 'easeOut' },
      { prop: 'y', tMs: 0, value: -0.015, ease: 'easeOut' }, { prop: 'y', tMs: detailsMs, value: 0, ease: 'easeOut' },
    ],
  }));
  if (!stills.details && headline) {
    // The cover still has no headline (it animates in over act 1): put it back while the page is held.
    text.clips.push(textClip(headline, actEnd, detailsMs, hb, { font: 'coolvetica', size: hb.size, weight: 700, lineHeight: 1.15, letterSpacing: -0.01 },
      { in: { type: 'fade', ms: 300 }, out: { type: 'fade', ms: 300 } }));
  }

  // Act 4 — the outro card.
  video.clips.push(mediaClip('end', detailsEnd, total - detailsEnd));

  // The footage's own sound is mixed from its media clip by the exporter; no
  // separate audio track (that would play it twice).

  return {
    schemaVersion: VIDEO_SCHEMA_VERSION,
    title: `Spotlight — ${factText(p.facts, 'name') || p.title} (${seconds}s ${format})`,
    width: spec.width,
    height: spec.height,
    fps: 30,
    tracks: [video, text],
    assets,
  };
}
