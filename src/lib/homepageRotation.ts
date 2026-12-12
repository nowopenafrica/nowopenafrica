// Timing and media rules for the homepage hero rotation (NIDE Phase 6).
//
// The hero is a sequence: position 0 is always NowOpen's own brand slide (the
// existing headline over the hero videos), then the engine's playlist. With an
// empty playlist the sequence is just the brand slide, which is exactly the
// homepage as it was before the engine existed.

import type { HomepageSlide } from './homepageEngine';
import { youTubeId, vimeoId, youTubeEmbedUrl, vimeoEmbedUrl, youTubeThumbnail } from './heroSlides';

/** How long the brand slide stays up before the first engine slide. */
export const BRAND_SLIDE_MS = 12000;
/** Image and announcement slides: long enough to read a headline and a line. */
export const IMAGE_SLIDE_MS = 7000;
/** Embeds report nothing back (no IFrame API under our CSP), so they get a fixed turn. */
export const EMBED_SLIDE_MS = 12000;
/** A direct video plays to its end, but never holds the banner longer than this. */
export const VIDEO_SLIDE_MAX_MS = 20000;
/** Swipe distance that counts as a deliberate swipe rather than a wobbly tap. */
export const SWIPE_PX = 50;

/** How long a slide's turn lasts, before any video tells us its real length. */
export function slideDurationMs(slide: HomepageSlide | null, videoSeconds?: number): number {
  if (!slide) return BRAND_SLIDE_MS;
  if (slide.mediaKind === 'embed') return EMBED_SLIDE_MS;
  if (slide.mediaKind === 'video') {
    if (videoSeconds && Number.isFinite(videoSeconds) && videoSeconds > 0) {
      return Math.min(VIDEO_SLIDE_MAX_MS, Math.round(videoSeconds * 1000));
    }
    return VIDEO_SLIDE_MAX_MS;
  }
  return IMAGE_SLIDE_MS;
}

export const wrapIndex = (i: number, length: number): number =>
  length <= 0 ? 0 : ((i % length) + length) % length;

/** Which way a horizontal swipe moves the hero: -1 back, 1 forward, 0 none. */
export function swipeDirection(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

const VIDEO_FILE = /\.(mp4|m4v|webm|mov|ogv)([?#]|$)/i;

export type ResolvedMedia =
  | { kind: 'image'; src: string }
  | { kind: 'video'; src: string; poster: string | null }
  | { kind: 'embed'; src: string; poster: string | null }
  | { kind: 'none' };

/**
 * What to actually put on screen for a slide. Embeds are rebuilt from the
 * provider's id with our own muted, chrome-free parameters, so whatever URL
 * was stored, the iframe gets the official embed and nothing else. An embed we
 * cannot identify falls back to its poster image rather than an unknown iframe.
 */
export function resolveMedia(slide: HomepageSlide): ResolvedMedia {
  const url = slide.mediaUrl;
  if (!url || slide.mediaKind === 'none') return { kind: 'none' };
  // Some listings keep a video file in their image field; an <img> of an .mp4
  // is a broken picture, so trust the file over the label.
  if (slide.mediaKind === 'image') {
    return VIDEO_FILE.test(url) ? { kind: 'video', src: url, poster: slide.posterUrl } : { kind: 'image', src: url };
  }
  if (slide.mediaKind === 'video') return { kind: 'video', src: url, poster: slide.posterUrl };

  const yt = youTubeId(url);
  if (yt) return { kind: 'embed', src: youTubeEmbedUrl(yt), poster: slide.posterUrl ?? youTubeThumbnail(yt) };
  const vimeo = vimeoId(url);
  if (vimeo) return { kind: 'embed', src: vimeoEmbedUrl(vimeo), poster: slide.posterUrl };
  return slide.posterUrl ? { kind: 'image', src: slide.posterUrl } : { kind: 'none' };
}

/** The small label above a slide's headline, so a visitor knows what they are looking at. */
export const FAMILY_EYEBROW: Record<HomepageSlide['family'], string> = {
  business: 'Business on NowOpen',
  campaign: 'Campaign',
  product: 'Product',
  opportunity: 'Advertising space',
  creative: 'Made with NowOpen Create',
  announcement: 'From NowOpen',
  editorial: 'Discover',
};
