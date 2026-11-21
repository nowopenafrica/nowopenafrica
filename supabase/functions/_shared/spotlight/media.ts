/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/spotlight/media.ts by scripts/sync-spotlight-edge.mjs.
 * Edit the source and run `npm run sync:spotlight-edge`; `npm run verify`
 * fails if this file and its source have drifted.
 */

/**
 * The business's own media. Never Instagram post media (Meta does not permit
 * storing it and the addresses expire); never a stock placeholder presented as
 * the business.
 */
import { isStockPlaceholder } from './stockImage.ts';
import { parseVideoEmbed } from './videoEmbeds.ts';
import { heroOf, type MediaEmbed, type MediaItem, type MediaProvenance, type MediaRole } from './types.ts';

export interface GalleryRow { id: string; image_url: string; content_status: string | null; source_type: string | null }

const isInstagram = (u: string) => /(^|\.)instagram\.com|cdninstagram\.com|fbcdn\.net/i.test(u);

function mediaId(): string {
  return `m_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function newMedia(p: {
  role: MediaRole; kind: MediaItem['kind']; provenance: MediaProvenance;
  storagePath?: string | null; url?: string | null; width?: number | null; height?: number | null;
  durationMs?: number | null; note?: string | null; posterOf?: string | null; addedBy?: string | null;
}, now = new Date()): MediaItem {
  return {
    id: mediaId(), focalX: 50, focalY: 50, addedAt: now.toISOString(),
    role: p.role, kind: p.kind, provenance: p.provenance,
    storagePath: p.storagePath ?? null, url: p.url ?? null, width: p.width ?? null, height: p.height ?? null,
    durationMs: p.durationMs ?? null, note: p.note ?? null, posterOf: p.posterOf ?? null, addedBy: p.addedBy ?? null,
  };
}

/**
 * A photo the owner put on their own listing, or nothing.
 *
 * Only `owner_confirmed` gallery rows qualify, then the cover when its source
 * is recorded as the owner. Imported, Wikidata, stock and Instagram imagery
 * are refused: none of it is the business's own picture to republish.
 */
/** A video file by its address (galleries hold owners' uploaded clips next to their photos). */
export const isVideoFile = (url: string | null | undefined): boolean => /\.(mp4|m4v|mov|webm|ogv)(\?|#|$)/i.test(String(url ?? ''));

export function pickListingHero(
  gallery: GalleryRow[],
  listing: { image_url: string | null; image_source: string | null } | null,
): MediaItem | null {
  // A photo, never a clip: a video in an <img> slot draws nothing and breaks the image capture.
  const g = gallery.find((r) => r.content_status === 'owner_confirmed' && r.image_url
    && !isInstagram(r.image_url) && !isStockPlaceholder(r.image_url) && !isVideoFile(r.image_url));
  if (g) return newMedia({ role: 'hero', kind: 'image', provenance: 'listing', url: g.image_url, note: 'Owner’s own listing photo' });
  if (listing?.image_url && listing.image_source === 'owner' && !isStockPlaceholder(listing.image_url) && !isInstagram(listing.image_url) && !isVideoFile(listing.image_url)) {
    return newMedia({ role: 'hero', kind: 'image', provenance: 'listing', url: listing.image_url, note: 'Owner’s own cover photo' });
  }
  return null;
}

/** An Instagram post or Reel link, normalised; a profile or anything else is refused. */
export function reelLink(raw: string | null | undefined): string | null {
  const m = String(raw ?? '').trim().match(/^https?:\/\/(?:www\.)?instagram\.com\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,})/i);
  if (!m) return null;
  const kind = m[1].toLowerCase() === 'p' ? 'p' : 'reel';
  return `https://www.instagram.com/${kind}/${m[2]}/`;
}

export function setHero(media: MediaItem[], id: string): MediaItem[] {
  const target = media.find((m) => m.id === id);
  if (!target || target.kind !== 'image') return media;
  return media.map((m) => {
    if (m.id === id) return { ...m, role: 'hero' };
    if (m.role === 'hero' && m.kind === 'image') return { ...m, role: 'gallery' };
    return m;
  });
}

export function replaceMedia(media: MediaItem[], id: string, next: MediaItem): MediaItem[] {
  return media.map((m) => (m.id === id ? { ...next, id: m.id, role: m.role, focalX: 50, focalY: 50 } : m));
}

export function removeMedia(media: MediaItem[], id: string): MediaItem[] {
  return media.filter((m) => m.id !== id && m.posterOf !== id);
}

export function moveMedia(media: MediaItem[], id: string, delta: -1 | 1): MediaItem[] {
  const i = media.findIndex((m) => m.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= media.length) return media;
  const next = [...media];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export function setFocal(media: MediaItem[], id: string, x: number, y: number): MediaItem[] {
  const c = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  return media.map((m) => (m.id === id ? { ...m, focalX: c(x), focalY: c(y) } : m));
}

/** Images to show after the hero, in order, for the PDF gallery and the video. */
export function galleryImages(media: MediaItem[]): MediaItem[] {
  return media.filter((m) => m.kind === 'image' && (m.role === 'gallery' || m.role === 'hero'));
}

// ── shape ───────────────────────────────────────────────────────────────────

export type Orientation = 'portrait' | 'square' | 'landscape';
export type MediaFit = 'cover' | 'blur-fill';

/** Width ÷ height, or null when the size was never measured. */
export function aspectOf(m: Pick<MediaItem, 'width' | 'height'> | null | undefined): number | null {
  if (!m?.width || !m?.height || m.width <= 0 || m.height <= 0) return null;
  return m.width / m.height;
}

export function orientationOf(m: Pick<MediaItem, 'width' | 'height'> | null | undefined): Orientation | null {
  const a = aspectOf(m);
  if (a === null) return null;
  if (a < 0.9) return 'portrait';
  if (a > 1.15) return 'landscape';
  return 'square';
}

/**
 * How a picture fills its frame.
 *
 * Close in shape (within 25%): fill the frame, cropped around the focal point.
 * Far apart — a 9:16 Reel in a wide frame, a banner in a tall one — the whole
 * picture is shown over a blurred copy of itself, so the business's subject
 * is never cut off and there are no dead bars. Same rule as the video
 * exporter's `blur-fill`, so the stills and the MP4 agree.
 */
export function fitFor(mediaAspect: number | null, boxAspect: number): MediaFit {
  if (mediaAspect === null || boxAspect <= 0) return 'cover';
  const r = mediaAspect / boxAspect;
  return r >= 0.8 && r <= 1.25 ? 'cover' : 'blur-fill';
}

// ── platform video links ────────────────────────────────────────────────────

/** Nominal shape of a platform video, from its kind of link (the player does not tell us). */
function platformShape(platform: MediaEmbed['platform'], url: string): [number, number] {
  // Instagram's own player shows posts AND Reels at 4:5, whatever the original shape.
  if (platform === 'instagram') return [1080, 1350];
  const tall = /\/(shorts|reel|reels)\//i.test(url) || platform === 'tiktok';
  return tall ? [1080, 1920] : [1920, 1080];
}

/**
 * Any Instagram, YouTube, TikTok, Vimeo or Facebook video link as a video
 * that plays in the frame from the platform's own player — muted, looping,
 * with no controls. Nothing of the platform's is copied into our files.
 * Null for anything that is not one of those (a direct file goes to import).
 */
export function linkedVideo(raw: string, now = new Date()): MediaItem | null {
  const e = parseVideoEmbed(raw, { ambient: true });
  if (!e || !e.id) return null;
  // parseVideoEmbed treats any facebook.com/<page> as a video; only real video links count here.
  if (e.platform === 'facebook' && !/fb\.watch|\/videos?\/|\/reels?\/|\/watch/i.test(e.originalUrl)) return null;
  const [width, height] = platformShape(e.platform, e.originalUrl);
  // TikTok's embed player takes switches for every control; its v2 embed shows them all.
  const embedUrl = e.platform === 'tiktok'
    ? `https://www.tiktok.com/player/v1/${encodeURIComponent(e.id)}?autoplay=1&loop=1&muted=1&controls=0&progress_bar=0&play_button=0&volume_control=0&fullscreen_button=0&timestamp=0&music_info=0&description=0&rel=0&native_context_menu=0&closed_caption_button=0`
    : e.embedUrl;
  return {
    ...newMedia({ role: 'video', kind: 'video', provenance: 'platform_link', width, height, note: `${e.label} link`, url: null }, now),
    embed: { platform: e.platform, id: e.id, embedUrl, originalUrl: e.originalUrl },
  };
}

/**
 * The still YouTube itself publishes for a video (served with open CORS, so
 * it can be drawn into exports). Other platforms do not offer one that may
 * be used: their thumbnails are signed, expiring and not ours to keep.
 */
export function platformStill(video: MediaItem, now = new Date(), size: 'max' | 'hq' = 'hq', measured?: { width: number; height: number }): MediaItem | null {
  if (video.embed?.platform !== 'youtube') return null;
  // hqdefault (480×360) exists for every video; maxresdefault (1280×720) only for
  // some, and a missing one comes back as a 120×90 grey placeholder — so it is
  // used only once its real size has been measured.
  const file = size === 'max' ? 'maxresdefault' : 'hqdefault';
  return {
    ...newMedia({
      role: 'gallery', kind: 'image', provenance: 'platform_link',
      width: measured?.width ?? (size === 'max' ? 1280 : 480), height: measured?.height ?? (size === 'max' ? 720 : 360),
      url: `https://i.ytimg.com/vi/${encodeURIComponent(video.embed.id)}/${file}.jpg`, note: 'YouTube’s own still for this video', posterOf: video.id,
    }, now),
  };
}

export const isPlatformVideo = (m: MediaItem | null | undefined): boolean => !!m?.embed;

/**
 * The brand's best post from the ones Instagram returned (its 25 most
 * recent): videos and Reels first, then by engagement (likes + 3 × comments,
 * since a comment takes more than a tap). Meta's API does not say which posts
 * are pinned, so pinned cannot be preferred. Null when nothing has a link.
 */
export function bestInstagramPost<T extends { permalink: string | null; mediaType?: string | null; likeCount?: number | null; commentsCount?: number | null; mediaUrl?: string | null }>(media: T[]): T | null {
  const score = (m: T) => (m.likeCount ?? 0) + 3 * (m.commentsCount ?? 0);
  const usable = media.filter((m) => m.permalink && /instagram\.com\/(p|reel|reels|tv)\//i.test(m.permalink));
  if (!usable.length) return null;
  const isVideo = (m: T) => (m.mediaType ?? '').toUpperCase() === 'VIDEO' || /\/(reel|reels|tv)\//i.test(m.permalink ?? '');
  // Videos Meta lets us play (it withholds the file of Reels with licensed music) come first,
  // so the pick autoplays; then any video; then photos.
  const playable = usable.filter((m) => isVideo(m) && !!m.mediaUrl);
  const videos = usable.filter(isVideo);
  const pool = playable.length ? playable : videos.length ? videos : usable;
  return [...pool].sort((a, b) => score(b) - score(a))[0];
}

/**
 * What a layout is built around: the business's video when there is one
 * (a platform link or a file), else its main photo.
 */
export function featuredVisual(media: MediaItem[]): MediaItem | null {
  // A video file of ours first (the MP4 plays it), then the still the image
  // files show. A platform embed leads only when there is no still at all:
  // the exports can never draw it, so it must not choose their layout.
  return media.find((x) => x.kind === 'video' && !x.embed && (x.storagePath || x.url))
    ?? heroOf(media)
    ?? media.find((x) => x.kind === 'video' && !!x.embed)
    ?? null;
}
