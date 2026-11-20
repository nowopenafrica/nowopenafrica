/**
 * The business's own media. Never Instagram post media (Meta does not permit
 * storing it and the addresses expire); never a stock placeholder presented as
 * the business.
 */
import { isStockPlaceholder } from '../stockImage';
import type { MediaItem, MediaProvenance, MediaRole } from './types';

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
export function pickListingHero(
  gallery: GalleryRow[],
  listing: { image_url: string | null; image_source: string | null } | null,
): MediaItem | null {
  const g = gallery.find((r) => r.content_status === 'owner_confirmed' && r.image_url
    && !isInstagram(r.image_url) && !isStockPlaceholder(r.image_url));
  if (g) return newMedia({ role: 'hero', kind: 'image', provenance: 'listing', url: g.image_url, note: 'Owner’s own listing photo' });
  if (listing?.image_url && listing.image_source === 'owner' && !isStockPlaceholder(listing.image_url) && !isInstagram(listing.image_url)) {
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
