// Admin side of the homepage engine (NIDE Phase 7): reading the library and the
// current selection, recognising pasted media, uploading files, searching
// businesses to link. Every write goes through the database functions wrapped
// in homepageEngine.ts; the database decides who may do what.

import { supabase } from './supabase';
import { parsePlaylist, type HomepageSlide, type HomepageFamily, type HomepageMediaKind, type HomepageStatus, type HomepageTemplate } from './homepageEngine';
import { youTubeId, vimeoId, youTubeThumbnail } from './heroSlides';
import { isStockPlaceholder } from './stockImage';

export interface HomepageItemRow {
  id: string;
  family: HomepageFamily;
  source_kind: string;
  source_id: string | null;
  business_id: string | null;
  template: HomepageTemplate;
  media_kind: HomepageMediaKind;
  media_url: string | null;
  poster_url: string | null;
  media_provider: string | null;
  media_meta: Record<string, unknown> | null;
  logo_url: string | null;
  headline: string;
  body: string | null;
  cta_label: string | null;
  cta_url: string | null;
  category: string | null;
  location: string | null;
  sponsored: boolean;
  sponsor_label: string | null;
  origin: 'engine' | 'admin' | 'ai_draft' | 'external_url' | 'business_submission';
  status: HomepageStatus;
  auto_managed: boolean;
  eligible: boolean;
  ineligible_reason: string | null;
  starts_at: string | null;
  ends_at: string | null;
  pinned_position: number | null;
  priority: number;
  editorial_weight: number;
  score: number;
  score_reasons: Record<string, number | string> | null;
  times_selected: number;
  last_selected_at: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface SelectionEntry { item_id: string; family: HomepageFamily; score: number; pinned: number | null; why: string }

export interface SelectionRow {
  id: string;
  item_ids: string[];
  entries: SelectionEntry[];
  mix_target: Partial<Record<HomepageFamily, number>>;
  mix_actual: Partial<Record<HomepageFamily, number>>;
  built_by: string;
  reason: string | null;
  created_at: string;
  checked_at: string;
}

export async function loadHomepageItems(): Promise<HomepageItemRow[]> {
  const { data, error } = await supabase
    .from('homepage_items')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []) as HomepageItemRow[];
}

export async function loadCurrentSelection(): Promise<SelectionRow | null> {
  const { data, error } = await supabase
    .from('homepage_selections')
    .select('*')
    .eq('is_current', true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as SelectionRow | null) ?? null;
}

export interface EngineRun { id: number; ran_at: string; ok: boolean; result: Record<string, unknown> | null; error: string | null; duration_ms: number | null }

/** The scheduler's recent runs (newest first). Ticks that were not due are not logged. */
export async function loadEngineRuns(): Promise<EngineRun[]> {
  const { data, error } = await supabase
    .from('homepage_engine_runs')
    .select('id, ran_at, ok, result, error, duration_ms')
    .order('id', { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as EngineRun[];
}

export interface ItemStats { views: number; clicks: number }

/** Views and clicks per slide over the last 14 days, as counted by homepage_record_stats(). */
export async function loadItemStats(days = 14, today = new Date()): Promise<Map<string, ItemStats>> {
  const since = new Date(today.getTime() - (days - 1) * 86400_000).toISOString().slice(0, 10);
  // One request returns at most 1000 rows, so read in pages until a short one.
  const rows: { item_id: string; views: number; clicks: number }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('homepage_item_stats')
      .select('item_id, views, clicks')
      .gte('day', since)
      .order('item_id').order('day')
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as typeof rows));
    if (!data || data.length < 1000) break;
  }
  return sumStats(rows);
}

export function sumStats(rows: { item_id: string; views: number; clicks: number }[]): Map<string, ItemStats> {
  const out = new Map<string, ItemStats>();
  for (const r of rows) {
    const s = out.get(r.item_id) ?? { views: 0, clicks: 0 };
    s.views += r.views; s.clicks += r.clicks;
    out.set(r.item_id, s);
  }
  return out;
}

/** "120 views · 6 clicks · 5.0%"; the rate only once there are 50 views, as in the score. */
export function statsLine(s: ItemStats | undefined): string {
  if (!s || s.views === 0) return 'no views counted yet';
  const base = `${s.views} view${s.views === 1 ? '' : 's'} · ${s.clicks} click${s.clicks === 1 ? '' : 's'}`;
  return s.views >= 50 ? `${base} · ${((s.clicks / s.views) * 100).toFixed(1)}%` : base;
}

/** Plain words for where the schedule stands. */
export function describeSchedule(runs: EngineRun[], refreshMinutes: number, autoSelect: boolean, now = Date.now()): { text: string; bad: boolean } {
  const last = runs[0];
  if (!last) return { text: `Scheduled every ${refreshMinutes} minutes; it has not run yet.`, bad: false };
  const mins = Math.round((now - Date.parse(last.ran_at)) / 60000);
  const when = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
  if (!last.ok) return { text: `The last scheduled run failed ${when}: ${last.error ?? 'unknown error'}`, bad: true };
  // Ticks come every 5 minutes; a run older than the interval plus two ticks means the job is not running.
  if (mins > refreshMinutes + 10) return { text: `The schedule last ran ${when}, longer ago than its ${refreshMinutes}-minute interval. Check the nowopen-homepage-refresh cron job.`, bad: true };
  return { text: `Scheduled every ${refreshMinutes} minutes${autoSelect ? '' : ' (checks only: automatic selection is off)'}. Last run ${when}.`, bad: false };
}

/** A library row as the homepage would draw it (same safety filter as visitors get). */
export function toPreviewSlide(row: HomepageItemRow): HomepageSlide | null {
  const aspect = row.media_meta && typeof row.media_meta.aspect === 'string' ? row.media_meta.aspect : null;
  return parsePlaylist({ items: [{ ...row, aspect }] }).slides[0] ?? null;
}

// ---------------------------------------------------------------------------
// Overview numbers. Counted from rows we actually read, never estimated.
// ---------------------------------------------------------------------------

export interface LibraryCounts {
  live: number;        // approved, eligible, inside its dates
  pending: number;
  scheduled: number;   // approved, starts in the future
  paused: number;
  blocked: number;     // approved but ineligible: will not show until fixed
  endingSoon: number;  // approved, ends within 7 days
  videos: number;      // live items with video or embed media
  engine: number;      // live items the engine found by itself
}

export function countLibrary(items: HomepageItemRow[], now = new Date()): LibraryCounts {
  const t = now.getTime();
  const week = t + 7 * 86400_000;
  const c: LibraryCounts = { live: 0, pending: 0, scheduled: 0, paused: 0, blocked: 0, endingSoon: 0, videos: 0, engine: 0 };
  for (const i of items) {
    if (i.status === 'pending') c.pending += 1;
    if (i.status === 'paused') c.paused += 1;
    if (i.status !== 'approved') continue;
    const starts = i.starts_at ? Date.parse(i.starts_at) : null;
    const ends = i.ends_at ? Date.parse(i.ends_at) : null;
    if (!i.eligible) { c.blocked += 1; continue; }
    if (starts !== null && starts > t) { c.scheduled += 1; continue; }
    if (ends !== null && ends <= t) continue;
    c.live += 1;
    if (i.media_kind === 'video' || i.media_kind === 'embed') c.videos += 1;
    if (i.origin === 'engine') c.engine += 1;
    if (ends !== null && ends <= week) c.endingSoon += 1;
  }
  return c;
}

// ---------------------------------------------------------------------------
// Media recognition for a pasted link.
// ---------------------------------------------------------------------------

export type MediaGuess =
  | { ok: true; media_kind: HomepageMediaKind; media_provider: string; poster_url: string | null; note?: string }
  | { ok: false; reason: string };

const VIDEO_EXT = /\.(mp4|m4v|webm|mov|ogv)([?#]|$)/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif)([?#]|$)/i;

/**
 * What a pasted link is. Only YouTube and Vimeo play as embeds (their official
 * players are what frame-src allows); any other page link is refused rather
 * than guessed at, because a page is not a picture.
 */
export function guessMedia(raw: string): MediaGuess {
  const url = (raw || '').trim();
  if (!url) return { ok: false, reason: 'Paste a link first.' };
  const yt = youTubeId(url);
  if (yt) return { ok: true, media_kind: 'embed', media_provider: 'youtube', poster_url: youTubeThumbnail(yt) };
  if (vimeoId(url)) {
    return { ok: true, media_kind: 'embed', media_provider: 'vimeo', poster_url: null,
      note: 'Vimeo does not give us a poster image. Add one so the slide is not blank while the player loads.' };
  }
  let parsed: URL;
  try { parsed = new URL(url); } catch { return { ok: false, reason: 'That is not a full link. Include https://' }; }
  if (parsed.protocol !== 'https:') return { ok: false, reason: 'Use an https link.' };
  if (isStockPlaceholder(url)) return { ok: false, reason: 'Stock photos cannot be used on the homepage.' };
  if (VIDEO_EXT.test(parsed.pathname)) return { ok: true, media_kind: 'video', media_provider: 'file', poster_url: null,
    note: 'Add a poster image: it shows while the video loads and on slow connections.' };
  if (IMAGE_EXT.test(parsed.pathname) || /\/storage\/v1\/object\/public\//.test(parsed.pathname)) {
    return { ok: true, media_kind: 'image', media_provider: 'file', poster_url: null };
  }
  return { ok: false, reason: 'That link is a page, not an image or video file. Use a direct image or video link, or a YouTube or Vimeo link. (Brand pages from a URL come in Phase 4.)' };
}

// ---------------------------------------------------------------------------
// Uploads go to the public hero-videos bucket under homepage/, which the hero
// background playlist never lists (it reads only the bucket's top level).
// ---------------------------------------------------------------------------

export const UPLOAD_BUCKET = 'hero-videos';
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const VIDEO_TYPES = ['video/mp4', 'video/webm'];
/** The homepage is a first impression on mobile data: keep files small. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;

export function uploadBlocker(file: { type: string; size: number }): string | null {
  if (IMAGE_TYPES.includes(file.type)) {
    return file.size > MAX_IMAGE_BYTES ? 'Images must be 5 MB or smaller. Export it at 1920px wide as WebP or JPEG.' : null;
  }
  if (VIDEO_TYPES.includes(file.type)) {
    return file.size > MAX_VIDEO_BYTES ? 'Videos must be 40 MB or smaller. Trim it to under 20 seconds or export at 1080p.' : null;
  }
  return 'Use a JPEG, PNG or WebP image, or an MP4 or WebM video.';
}

export async function uploadHomepageMedia(file: File): Promise<{ url: string; kind: 'image' | 'video' }> {
  const blocked = uploadBlocker(file);
  if (blocked) throw new Error(blocked);
  const ext = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '') || (file.type.split('/')[1] ?? 'bin');
  const path = `homepage/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(UPLOAD_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(error.message);
  const url = supabase.storage.from(UPLOAD_BUCKET).getPublicUrl(path).data.publicUrl;
  return { url, kind: file.type.startsWith('video/') ? 'video' : 'image' };
}

// ---------------------------------------------------------------------------
// Reading a pasted link on the server (homepage-ingest edge function): oEmbed
// for YouTube and Vimeo, a HEAD check for files, address checks on every hop.
// ---------------------------------------------------------------------------

// ---- Phase 4: a brand's own web page -> a slide draft -------------------------------

export type BrandFieldSource = 'open_graph' | 'twitter' | 'structured_data' | 'meta' | 'title' | 'icon';
export interface BrandField { value: string; source: BrandFieldSource }
export interface BrandAnswer {
  ok: true; page_url: string; domain: string;
  name: BrandField | null; description: BrandField | null; images: BrandField[]; logo: BrandField | null;
  video: BrandField | null; location: BrandField | null; theme_color: string | null; same_as: string[]; notes: string[];
}

export const BRAND_SOURCE_LABEL: Record<BrandFieldSource, string> = {
  open_graph: 'its share card', twitter: 'its X card', structured_data: 'its structured data',
  meta: 'its page description', title: 'its page title', icon: 'its app icon',
};

/** Read a brand's page on the server (robots.txt respected). Nothing is saved. */
export async function readBrandSite(url: string): Promise<BrandAnswer | { ok: false; reason: string }> {
  const r = await invokeIngest({ url, action: 'brand' });
  return r as BrandAnswer | { ok: false; reason: string };
}

/** The draft fields a brand page gives, exactly as the page states them. Empty where it says nothing. */
export function brandDraftFields(b: BrandAnswer) {
  const image = b.images[0]?.value ?? '';
  return {
    headline: b.name?.value ?? '',
    body: b.description?.value ?? '',
    media_url: image,
    media_kind: (image ? 'image' : 'none') as HomepageMediaKind,
    media_provider: image ? 'external' : null,
    logo_url: b.logo?.value ?? '',
    location: b.location?.value ?? '',
    cta_url: b.page_url,
    cta_label: 'Visit website',
    source_url: b.page_url,
    meta: {
      brand_page: b.page_url,
      credit: b.domain,
      read_at: new Date().toISOString(),
      fields: Object.fromEntries(
        (['name', 'description', 'logo', 'location'] as const)
          .filter((k) => b[k]).map((k) => [k, b[k]!.source]),
      ),
      ...(image ? { image_source: b.images[0].source } : {}),
    } as Record<string, unknown>,
  };
}

export interface IngestAnswer {
  ok: true;
  media_kind: 'embed' | 'video' | 'image';
  media_provider: 'youtube' | 'vimeo' | 'file';
  media_url: string;
  poster_url: string | null;
  title: string | null;
  credit: { author: string | null; author_url: string | null; provider: string } | null;
  aspect: string | null;
  width: number | null;
  height: number | null;
  duration_s: number | null;
  content_type: string | null;
  bytes: number | null;
  notes: string[];
}

export async function readMediaLink(url: string): Promise<IngestAnswer | { ok: false; reason: string }> {
  return invokeIngest({ url }) as Promise<IngestAnswer | { ok: false; reason: string }>;
}

async function invokeIngest(body: Record<string, string>): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('homepage-ingest', { body });
    if (error) {
      // A 403 body still says why; prefer it over the generic transport message.
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        try { const b = await ctx.json(); if (b && typeof b.reason === 'string') return { ok: false, reason: b.reason }; } catch { /* fall through */ }
      }
      return { ok: false, reason: error.message || 'Could not read that link.' };
    }
    if (data && data.ok === true) return data as { ok: true };
    return { ok: false, reason: (data && typeof data.reason === 'string') ? data.reason : 'Could not read that link.' };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** What to keep from a link reading in media_meta: credit, title and size. Never the notes. */
export function metaFromIngest(a: IngestAnswer, sourceUrl: string): Record<string, unknown> {
  const m: Record<string, unknown> = { source_url: sourceUrl };
  if (a.credit) m.credit = a.credit;
  if (a.title) m.source_title = a.title;
  if (a.aspect) m.aspect = a.aspect;
  if (a.width && a.height) { m.width = a.width; m.height = a.height; }
  if (a.duration_s) m.duration_s = a.duration_s;
  if (a.bytes) m.bytes = a.bytes;
  if (a.content_type) m.content_type = a.content_type;
  return m;
}

/** A credit line an admin can read: "Studio on Vimeo", "cdn.example.org". */
export function creditLine(meta: Record<string, unknown> | null | undefined): string | null {
  const c = meta && typeof meta.credit === 'object' && meta.credit ? meta.credit as { author?: unknown; provider?: unknown } : null;
  if (!c || typeof c.provider !== 'string') return null;
  return typeof c.author === 'string' && c.author ? `${c.author} on ${c.provider}` : c.provider;
}

/**
 * Grab one frame of a video as a poster image, in the browser. Works for our
 * own storage (it allows cross-origin reads); a server that does not will taint
 * the canvas, and then the admin is asked to upload a poster instead.
 */
export function captureVideoFrame(src: string, atSeconds = 1, maxWidth = 1280): Promise<{ file: File; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const timer = window.setTimeout(() => done(new Error('The video took too long to load.')), 20000);
    const done = (e: Error | null, out?: { file: File; width: number; height: number }) => {
      window.clearTimeout(timer);
      v.removeAttribute('src'); v.load();
      if (e) reject(e); else resolve(out!);
    };
    v.addEventListener('error', () => done(new Error('The browser could not open that video.')), { once: true });
    v.addEventListener('loadedmetadata', () => {
      const t = Number.isFinite(v.duration) && v.duration > 0 ? Math.min(atSeconds, v.duration / 3) : 0;
      v.currentTime = t;
    }, { once: true });
    v.addEventListener('seeked', () => {
      try {
        const scale = Math.min(1, maxWidth / (v.videoWidth || maxWidth));
        const w = Math.round((v.videoWidth || 1280) * scale);
        const h = Math.round((v.videoHeight || 720) * scale);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d')!.drawImage(v, 0, 0, w, h);
        c.toBlob((blob) => {
          if (!blob) { done(new Error('Could not make an image from that frame.')); return; }
          done(null, { file: new File([blob], 'poster.webp', { type: 'image/webp' }), width: v.videoWidth, height: v.videoHeight });
        }, 'image/webp', 0.85);
      } catch {
        done(new Error('That video\'s server does not allow capturing a frame. Upload a poster image instead.'));
      }
    }, { once: true });
    v.src = src;
  });
}

// ---------------------------------------------------------------------------
// Link a slide to a business.
// ---------------------------------------------------------------------------

export interface BusinessOption {
  id: string; name: string; logo_url: string | null; image_url: string | null;
  location: string | null; category: string | null; claim_status: string | null;
}

/** PostgREST filter syntax uses , ( ) and % ; strip them from a typed search. */
export const cleanSearch = (term: string) => term.replace(/[%,()*\\]/g, ' ').trim().slice(0, 80);

export async function searchBusinesses(term: string): Promise<BusinessOption[]> {
  const q = cleanSearch(term);
  if (q.length < 2) return [];
  const { data, error } = await supabase
    .from('businesses')
    .select('id, name, logo_url, image_url, location, category, claim_status')
    .ilike('name', `%${q}%`)
    .order('name')
    .limit(8);
  if (error) throw new Error(error.message);
  return (data ?? []) as BusinessOption[];
}

/** Plain words for the score parts stored by homepage_compute_score(). */
export const SCORE_PART_LABEL: Record<string, string> = {
  media: 'Media', authenticity: 'Authentic source', verification: 'Verification', completeness: 'Profile completeness',
  freshness: 'Freshness', priority: 'Campaign priority', editorial: 'Editorial weight', sponsored: 'Sponsored',
  exposure: 'Recent exposure (subtracts)', engagement: 'Engagement',
};

export const FAMILY_LABEL: Record<HomepageFamily, string> = {
  business: 'Business', campaign: 'Campaign', product: 'Product', opportunity: 'Advertising space',
  creative: 'Creative', announcement: 'Announcement', editorial: 'Editorial',
};

export const TEMPLATE_LABEL: Record<HomepageTemplate, string> = {
  cinematic_video: 'Cinematic video', image_banner: 'Image banner', split_discovery: 'Split discovery',
  product_showcase: 'Product showcase', opportunity: 'Advertising opportunity', creative_showcase: 'Creative showcase',
  announcement: 'Announcement (no media)', sponsored: 'Sponsored campaign',
};

export const ORIGIN_LABEL: Record<HomepageItemRow['origin'], string> = {
  engine: 'Found by the engine', admin: 'Added by an admin', ai_draft: 'AI draft', external_url: 'From an outside link',
  business_submission: 'Submitted by a business',
};
