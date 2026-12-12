// NowOpen Intelligent Discovery Engine (NIDE): the browser side.
//
// Visitors read ONE thing, `homepage_current()`: the playlist the engine already
// built. Nothing here ranks, scores or calls an AI on a page view. If the read
// fails or comes back empty the caller keeps the existing hero, so the homepage
// works with the engine switched off or broken.
//
// Everything else (save, approve, pin, rules, refresh) is admin-only and is
// enforced in the database (supabase/migrations/20261212200000_homepage_engine.sql),
// not here. These wrappers only shape the calls and report errors honestly.

import { supabase } from './supabase';

export const HOMEPAGE_FAMILIES = [
  'business', 'campaign', 'product', 'opportunity', 'creative', 'announcement', 'editorial',
] as const;
export type HomepageFamily = (typeof HOMEPAGE_FAMILIES)[number];

export const HOMEPAGE_TEMPLATES = [
  'cinematic_video', 'image_banner', 'split_discovery', 'product_showcase',
  'opportunity', 'creative_showcase', 'announcement', 'sponsored',
] as const;
export type HomepageTemplate = (typeof HOMEPAGE_TEMPLATES)[number];

export type HomepageMediaKind = 'image' | 'video' | 'embed' | 'none';
export type HomepageStatus = 'pending' | 'approved' | 'paused' | 'rejected' | 'expired' | 'archived';
export type HomepageAction = 'approve' | 'reject' | 'pause' | 'resume' | 'expire' | 'archive';

/** One slide as visitors receive it. Internal fields (score, notes) never leave the database. */
export interface HomepageSlide {
  id: string;
  family: HomepageFamily;
  template: HomepageTemplate;
  mediaKind: HomepageMediaKind;
  mediaUrl: string | null;
  posterUrl: string | null;
  mediaProvider: string | null;
  aspect: string | null;
  logoUrl: string | null;
  headline: string;
  body: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  location: string | null;
  sponsored: boolean;
  sponsorLabel: string | null;
}

export interface HomepagePlaylist {
  selectionId: string | null;
  builtAt: string | null;
  slides: HomepageSlide[];
}

export const EMPTY_PLAYLIST: HomepagePlaylist = { selectionId: null, builtAt: null, slides: [] };

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

// A slide link may only go to one of our own paths or an https page. The database
// refuses anything else too; checking again here means a bad row can never become
// a javascript: link even if that rule is loosened by mistake.
export function safeHref(url: string | null): string | null {
  if (!url) return null;
  if (/^\/(?!\/)/.test(url)) return url;
  return /^https:\/\//i.test(url) ? url : null;
}

const safeMedia = (url: string | null): string | null =>
  url && (/^\/(?!\/)/.test(url) || /^https:\/\//i.test(url)) ? url : null;

/**
 * Turn the RPC's JSON into slides, dropping anything malformed rather than
 * rendering half a slide. A sponsored slide with no label is dropped too:
 * showing paid content without saying so is the one failure we will not risk.
 */
export function parsePlaylist(raw: unknown): HomepagePlaylist {
  if (!raw || typeof raw !== 'object') return EMPTY_PLAYLIST;
  const r = raw as Record<string, unknown>;
  const items = Array.isArray(r.items) ? r.items : [];
  const slides: HomepageSlide[] = [];

  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const o = it as Record<string, unknown>;
    const id = str(o.id);
    const headline = str(o.headline);
    const family = o.family as HomepageFamily;
    const template = o.template as HomepageTemplate;
    if (!id || !headline) continue;
    if (!HOMEPAGE_FAMILIES.includes(family) || !HOMEPAGE_TEMPLATES.includes(template)) continue;

    const mediaKind: HomepageMediaKind =
      o.media_kind === 'image' || o.media_kind === 'video' || o.media_kind === 'embed' ? o.media_kind : 'none';
    const mediaUrl = safeMedia(str(o.media_url));
    if (mediaKind !== 'none' && !mediaUrl) continue;

    const sponsored = o.sponsored === true;
    const sponsorLabel = str(o.sponsor_label);
    if (sponsored && !sponsorLabel) continue;

    slides.push({
      id, family, template, headline,
      mediaKind: mediaUrl ? mediaKind : 'none',
      mediaUrl,
      posterUrl: safeMedia(str(o.poster_url)),
      mediaProvider: str(o.media_provider),
      aspect: str(o.aspect),
      logoUrl: safeMedia(str(o.logo_url)),
      body: str(o.body),
      ctaLabel: str(o.cta_label),
      ctaUrl: safeHref(str(o.cta_url)),
      location: str(o.location),
      sponsored,
      sponsorLabel: sponsored ? sponsorLabel : null,
    });
  }
  return { selectionId: str(r.selection_id), builtAt: str(r.built_at), slides };
}

/** The current playlist. Never throws; an empty playlist means "keep the existing hero". */
export async function fetchHomepagePlaylist(): Promise<HomepagePlaylist> {
  try {
    const { data, error } = await supabase.rpc('homepage_current');
    if (error) return EMPTY_PLAYLIST;
    return parsePlaylist(data);
  } catch {
    return EMPTY_PLAYLIST;
  }
}

// ---------------------------------------------------------------------------
// Admin wrappers. The database checks the caller; these only report results.
// ---------------------------------------------------------------------------

export type EngineResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Turn a database refusal into something an admin can act on. */
export function explainEngineError(message: string): string {
  if (/Admins only/i.test(message)) return 'Only admins can change the homepage.';
  const notEligible = /Not eligible: (\w+)/.exec(message);
  if (notEligible) return INELIGIBLE_REASONS[notEligible[1]] ?? `Not eligible (${notEligible[1]}).`;
  if (/homepage_\w+.*does not exist|schema cache/i.test(message)) {
    return 'The homepage engine is not installed on this database yet (migration 20261212200000).';
  }
  if (/sponsor_label|sponsored/i.test(message) && /check/i.test(message)) {
    return 'A sponsored slide needs a sponsor label.';
  }
  return message;
}

/** Plain words for each reason homepage_ineligible_reason() can give. */
export const INELIGIBLE_REASONS: Record<string, string> = {
  no_headline: 'It needs a headline.',
  ended: 'Its end date has passed.',
  no_media: 'It needs an image or video (only announcements can go without).',
  stock_media: 'Stock photos cannot be used on the homepage.',
  insecure_media: 'Media must be an https link or one of our own files.',
  bad_cta: 'The button link must be one of our own pages or an https page.',
  sponsor_unlabelled: 'A sponsored slide needs a sponsor label.',
  business_unavailable: 'The business is closed, removed or inactive.',
  unclaimed: 'The engine only promotes listings their owner has claimed.',
  product_unavailable: 'The product is not published.',
  placement_unavailable: 'The placement is not listed publicly by its owner.',
};

async function call<T>(fn: string, args: Record<string, unknown>): Promise<EngineResult<T>> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { ok: false, error: explainEngineError(error.message) };
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, error: explainEngineError(e instanceof Error ? e.message : String(e)) };
  }
}

export interface HomepageItemInput {
  id?: string;
  family?: HomepageFamily;
  template?: HomepageTemplate;
  source_kind?: 'business' | 'product' | 'advert' | 'template' | 'video' | 'external_url' | 'manual';
  source_id?: string;
  business_id?: string | null;
  media_kind?: HomepageMediaKind;
  media_url?: string | null;
  poster_url?: string | null;
  media_provider?: string | null;
  media_meta?: Record<string, unknown>;
  logo_url?: string | null;
  headline?: string;
  body?: string | null;
  cta_label?: string | null;
  cta_url?: string | null;
  category?: string | null;
  location?: string | null;
  country_code?: string | null;
  sponsored?: boolean;
  sponsor_label?: string | null;
  origin?: 'admin' | 'ai_draft' | 'external_url';
  starts_at?: string | null;
  ends_at?: string | null;
  priority?: number;
  editorial_weight?: number;
  source_url?: string | null;
}

export const saveHomepageItem = (item: HomepageItemInput) =>
  call<string>('homepage_save_item', { p: item });

export const setHomepageItemStatus = (id: string, action: HomepageAction, note?: string) =>
  call<HomepageStatus>('homepage_set_status', { p_id: id, p_action: action, p_note: note ?? null });

export const pinHomepageItem = (id: string, position: number | null) =>
  call<null>('homepage_pin', { p_id: id, p_position: position });

export interface HomepageRules {
  auto_select: boolean;
  playlist_size: number;
  refresh_minutes: number;
  min_score: number;
  max_per_business: number;
  max_per_category: number;
  max_sponsored_share: number;
  mix: Record<HomepageFamily, number>;
  weights: Record<string, number>;
}

export const loadHomepageRules = () => call<HomepageRules>('homepage_rules', {});

export const saveHomepageRules = (rules: Partial<HomepageRules>) =>
  call<HomepageRules>('homepage_save_rules', { p: rules });

/** Run a full cycle now (expire, discover, rescore, rebuild), even with auto-select off. */
export const refreshHomepageNow = () =>
  call<Record<string, unknown>>('homepage_refresh', { p_force: true });

/** Does a mix add up to 100? The database refuses one that does not; say so before saving. */
export function mixTotal(mix: Partial<Record<HomepageFamily, number>>): number {
  return HOMEPAGE_FAMILIES.reduce((sum, f) => sum + (Number(mix[f]) || 0), 0);
}
