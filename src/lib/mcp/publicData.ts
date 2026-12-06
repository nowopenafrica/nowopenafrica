/**
 * NowOpen AI Connect: the public data reads behind the MCP tools.
 *
 * WHAT THIS IS
 *
 * The MCP server (api/mcp.ts) is a thin, typed adapter over the same public
 * reads the website already makes. It never holds the service-role key: every
 * request here goes to PostgREST with the ANON key, so Row Level Security is
 * the one place that decides what is public, exactly as for the sitemap,
 * /llms.txt and the crawler discovery pages.
 *
 * RULES THIS FILE ENFORCES (each one has a test in src/test/mcpPublicData.test.ts)
 *
 * - Businesses: `is_listable = true` AND `profile_state = 'published'`.
 *   is_listable keeps the synthetic prospects and suspended rows out, but it
 *   does NOT consider review state, so the second filter is required too.
 * - Creative services come from `businesses` in creative categories. Never
 *   from `media_services`: its rows were invented and are flagged is_sample.
 * - Placements: never the UNLISTED_LIFECYCLES (rejected, archived,
 *   pending_review). Every price is described with its basis; a price from a
 *   published rate card is "indicative", never a quote. Stock photos are
 *   labelled as stock.
 * - Only whitelisted fields leave this file. A new column on a table never
 *   reaches an AI assistant by accident.
 * - Page size <= 25 and offset <= 100: discovery, not bulk extraction.
 * - A failed read is an error, never an empty list. "Nothing found" is a claim
 *   about the directory; "we could not ask" is not.
 *
 * Text written by businesses (names, descriptions) is returned as data,
 * length-capped and stripped of control characters. It is never an
 * instruction to the assistant, and the tool descriptions say so.
 *
 * Import-free apart from other import-free modules, with .js extensions,
 * because api/ runs as Node ESM (scripts/check-api-imports.mjs).
 */

import { UNLISTED_LIFECYCLES } from '../promote/listing.js';
import { profileUrl, BRAND_ORIGIN } from '../profileUrl.js';
import { isStockPlaceholder } from '../stockImage.js';
import { publicOpenState } from '../openingHours.js';

export const MAX_PAGE_SIZE = 25;
export const DEFAULT_PAGE_SIZE = 10;
/** The deepest a cursor may go. Enough to browse; not enough to walk the table. */
export const MAX_OFFSET = 100;

export interface RestConfig {
  supabaseUrl: string;
  anonKey: string;
  /** Injected so tests never touch the network. Defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

/** A read that could not be completed. Tools turn this into an MCP error. */
export class PublicDataUnavailable extends Error {
  constructor(message = 'NowOpen data is temporarily unavailable. Please try again shortly.') {
    super(message);
    this.name = 'PublicDataUnavailable';
  }
}

// ---------------------------------------------------------------------------
// Text hygiene
// ---------------------------------------------------------------------------

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Business-written text as safe, bounded data. Null for empty or placeholder values. */
export function cleanText(v: unknown, max = 500): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(CONTROL, '').replace(/\s+/g, ' ').trim();
  if (!s || /^(unknown|n\/a|null|none|-)$/i.test(s)) return null;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** An http(s) URL or null. Never javascript:, data: or anything else. */
export function cleanUrl(v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim()) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * A search term safe to place inside a quoted PostgREST filter value.
 * Letters, numbers, spaces and a little punctuation survive; everything that
 * means something to PostgREST (`,()"\*:%`) does not. Max 80 characters.
 */
export function cleanTerm(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s&'.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .trim();
  return s.length >= 1 ? s : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string): boolean => UUID.test(v);

/** A profile handle as the site uses it in nowopenafrica.com/<handle>. */
export function cleanHandle(v: string): string | null {
  const s = v.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?nowopenafrica\.com\//i, '').split(/[/?#]/)[0];
  return /^[A-Za-z0-9_.-]{1,64}$/.test(s) ? s : null;
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export function pageSize(limit: number | undefined): number {
  const n = Math.floor(Number(limit ?? DEFAULT_PAGE_SIZE));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(n, MAX_PAGE_SIZE);
}

/** The cursor is the next offset, as a string. Anything else starts at 0. */
export function offsetFromCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  const n = Number(cursor);
  if (!Number.isInteger(n) || n < 0) return 0;
  return Math.min(n, MAX_OFFSET);
}

export function nextCursor(offset: number, size: number, returned: number, total: number | null): string | null {
  const next = offset + returned;
  if (returned < size) return null;
  if (total !== null && next >= total) return null;
  if (next > MAX_OFFSET) return null;
  return String(next);
}

// ---------------------------------------------------------------------------
// PostgREST
// ---------------------------------------------------------------------------

interface RestResult<T> {
  rows: T[];
  total: number | null;
}

async function rest<T>(cfg: RestConfig, path: string, opts: { count?: boolean } = {}): Promise<RestResult<T>> {
  if (!cfg.supabaseUrl || !cfg.anonKey) throw new PublicDataUnavailable('NowOpen data is not configured on this server.');
  const doFetch = cfg.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${cfg.supabaseUrl.replace(/\/$/, '')}/rest/v1/${path}`, {
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`,
        Accept: 'application/json',
        ...(opts.count ? { Prefer: 'count=exact' } : {}),
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new PublicDataUnavailable();
  }
  if (!res.ok) throw new PublicDataUnavailable();
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new PublicDataUnavailable();
  }
  if (!Array.isArray(body)) throw new PublicDataUnavailable();
  let total: number | null = null;
  if (opts.count) {
    const n = Number(res.headers.get('content-range')?.split('/')[1]);
    total = Number.isFinite(n) ? n : null;
  }
  return { rows: body as T[], total };
}

const enc = encodeURIComponent;
/** A quoted PostgREST value: "…" with the term already cleaned of quotes and backslashes. */
const q = (s: string) => `"${s}"`;

// ---------------------------------------------------------------------------
// Businesses
// ---------------------------------------------------------------------------

/** The two filters every public business read carries. */
export const PUBLIC_BUSINESS_FILTER = 'is_listable=eq.true&profile_state=eq.published';

const SEARCH_SELECT = [
  'id', 'name', 'username', 'category', 'location', 'tagline', 'description',
  'claim_status', 'verification_status', 'listing_score',
  'opening_hours', 'hours', 'timezone', 'open_status', 'open_status_set_at',
].join(',');

const PROFILE_SELECT = [
  SEARCH_SELECT, 'subcategory', 'about', 'address', 'phone', 'whatsapp', 'website',
  'social_links', 'founded_year', 'languages', 'payment_methods', 'service_area',
  'source_name', 'source_url', 'data_status', 'image_url', 'logo_url', 'updated_at',
].join(',');

interface BusinessRow {
  id: string;
  name: string | null;
  username: string | null;
  category: string | null;
  location: string | null;
  tagline: string | null;
  description: string | null;
  claim_status: string | null;
  verification_status: string | null;
  listing_score: number | null;
  opening_hours: string | null;
  hours: string | null;
  timezone: string | null;
  open_status: 'open' | 'closed' | null;
  open_status_set_at: string | null;
  // profile only
  subcategory?: string | null;
  about?: string | null;
  address?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  website?: string | null;
  social_links?: unknown;
  founded_year?: number | null;
  languages?: unknown;
  payment_methods?: unknown;
  service_area?: unknown;
  source_name?: string | null;
  source_url?: string | null;
  data_status?: string | null;
  image_url?: string | null;
  logo_url?: string | null;
  updated_at?: string | null;
}

export interface BusinessSummary {
  id: string;
  name: string;
  category: string | null;
  location: string | null;
  summary: string | null;
  claimed_by_owner: boolean;
  open_now: string | null;
  profile_url: string;
}

export interface BusinessProfile extends BusinessSummary {
  subcategory: string | null;
  about: string | null;
  address: string | null;
  opening_hours: string | null;
  contact: { phone: string | null; whatsapp: string | null; website: string | null };
  social_links: Record<string, string>;
  founded_year: number | null;
  languages: string[];
  payment_methods: string[];
  service_area: string[];
  /** Cover photo. is_stock_photo: a library image, not a photograph of this business. */
  cover_photo: { url: string | null; is_stock_photo: boolean };
  logo_url: string | null;
  /** Where the listing's information came from, so an assistant can say how much to trust it. */
  provenance: {
    claimed_by_owner: boolean;
    verification_status: string | null;
    imported_from: string | null;
    source_url: string | null;
    last_updated: string | null;
  };
}

const isClaimed = (r: Pick<BusinessRow, 'claim_status'>) => r.claim_status === 'claimed';

function openNow(r: BusinessRow, now: Date): string | null {
  try {
    const s = publicOpenState(r, now);
    if (s.kind === 'unknown') return null;
    return [s.label, s.detail].filter(Boolean).join(' · ');
  } catch {
    return null;
  }
}

function strList(v: unknown, max = 12): string[] {
  const arr = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  return arr.map((x) => cleanText(x, 60)).filter((x): x is string => !!x).slice(0, max);
}

function socialLinks(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    const key = cleanText(k, 30);
    const url = cleanUrl(raw);
    if (key && url) out[key.toLowerCase()] = url;
    if (Object.keys(out).length >= 10) break;
  }
  return out;
}

export function toSummary(r: BusinessRow, now: Date = new Date()): BusinessSummary {
  return {
    id: r.id,
    name: cleanText(r.name, 120) ?? 'Unnamed business',
    category: cleanText(r.category, 80),
    location: cleanText(r.location, 120),
    summary: cleanText(r.tagline, 160) ?? cleanText(r.description, 240),
    claimed_by_owner: isClaimed(r),
    open_now: openNow(r, now),
    profile_url: profileUrl({ id: r.id, username: r.username }),
  };
}

export function toProfile(r: BusinessRow, now: Date = new Date()): BusinessProfile {
  const base = toSummary(r, now);
  return {
    ...base,
    summary: cleanText(r.tagline, 200),
    subcategory: cleanText(r.subcategory, 80),
    about: cleanText(r.about, 1200) ?? cleanText(r.description, 1200),
    address: cleanText(r.address, 200),
    opening_hours: cleanText(r.opening_hours ?? r.hours, 300),
    contact: {
      phone: cleanText(r.phone, 40),
      whatsapp: cleanText(r.whatsapp, 40),
      website: cleanUrl(r.website),
    },
    social_links: socialLinks(r.social_links),
    founded_year: typeof r.founded_year === 'number' ? r.founded_year : null,
    languages: strList(r.languages),
    payment_methods: strList(r.payment_methods),
    service_area: strList(r.service_area),
    cover_photo: { url: cleanUrl(r.image_url), is_stock_photo: isStockPlaceholder(r.image_url) },
    logo_url: cleanUrl(r.logo_url),
    provenance: {
      claimed_by_owner: isClaimed(r),
      verification_status: cleanText(r.verification_status, 40),
      imported_from: cleanText(r.source_name, 80),
      source_url: cleanUrl(r.source_url),
      last_updated: cleanText(r.updated_at, 40),
    },
  };
}

/** Claimed listings first within a page, otherwise the order the database gave. Stable. */
export function claimedFirst<T extends { claimed_by_owner: boolean }>(rows: T[]): T[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => Number(b.r.claimed_by_owner) - Number(a.r.claimed_by_owner) || a.i - b.i)
    .map((x) => x.r);
}

export interface BusinessSearchInput {
  query?: string;
  category?: string;
  location?: string;
  /** Restrict to these exact category names (used by creative search). */
  categoriesIn?: readonly string[];
  limit?: number;
  cursor?: string;
}

export interface Page<T> {
  results: T[];
  total_matches: number | null;
  next_cursor: string | null;
}

/** The PostgREST path for a business search. Exported so the filters can be tested. */
export function businessSearchPath(input: BusinessSearchInput, size: number, offset: number): string {
  const parts = [`select=${SEARCH_SELECT}`, PUBLIC_BUSINESS_FILTER];
  const term = cleanTerm(input.query);
  if (term) {
    const like = q(`*${term}*`);
    parts.push(`or=${enc(`(name.ilike.${like},tagline.ilike.${like},description.ilike.${like},category.ilike.${like})`)}`);
  }
  const cat = cleanTerm(input.category);
  if (cat) parts.push(`category=ilike.${enc(`*${cat}*`)}`);
  const loc = cleanTerm(input.location);
  if (loc) parts.push(`location=ilike.${enc(`*${loc}*`)}`);
  if (input.categoriesIn?.length) {
    parts.push(`category=in.${enc(`(${input.categoriesIn.map((c) => q(c.replace(/["\\]/g, ''))).join(',')})`)}`);
  }
  // listing_score first, id as the tiebreaker: bulk imports share timestamps and
  // scores, and without a unique key page boundaries are undefined.
  parts.push('order=listing_score.desc.nullslast,id.asc', `limit=${size}`, `offset=${offset}`);
  return `businesses?${parts.join('&')}`;
}

export async function searchBusinesses(
  cfg: RestConfig,
  input: BusinessSearchInput,
  now: Date = new Date(),
): Promise<Page<BusinessSummary>> {
  const size = pageSize(input.limit);
  const offset = offsetFromCursor(input.cursor);
  const { rows, total } = await rest<BusinessRow>(cfg, businessSearchPath(input, size, offset), { count: true });
  const results = claimedFirst(rows.map((r) => toSummary(r, now)));
  return { results, total_matches: total, next_cursor: nextCursor(offset, size, rows.length, total) };
}

/** One public profile by id or handle, or null when no public listing matches. */
export async function getBusinessProfile(
  cfg: RestConfig,
  idOrHandle: string,
  now: Date = new Date(),
): Promise<BusinessProfile | null> {
  const raw = idOrHandle.trim();
  let filter: string;
  if (isUuid(raw)) filter = `id=eq.${raw}`;
  else {
    const handle = cleanHandle(raw);
    if (!handle) return null;
    filter = `username=eq.${enc(handle)}`;
  }
  const { rows } = await rest<BusinessRow>(cfg, `businesses?select=${PROFILE_SELECT}&${PUBLIC_BUSINESS_FILTER}&${filter}&limit=1`);
  return rows[0] ? toProfile(rows[0], now) : null;
}

// ---------------------------------------------------------------------------
// Creative services
// ---------------------------------------------------------------------------

/**
 * Categories that count as creative and marketing services. Names from
 * src/data/categories.ts, plus labels found on imported live rows
 * ("Photography & Creative") that are not in that list.
 * src/test/mcpPublicData.test.ts checks every name either is in the canonical
 * list or is one of the known imported labels below.
 */
// 'Arts & Culture' is deliberately NOT here: on live rows it is museums and
// heritage sites, not service providers.
export const IMPORTED_CREATIVE_LABELS = ['Photography & Creative'] as const;

export const CREATIVE_CATEGORIES: readonly string[] = [
  'Photography & Video',
  'Film & Video Production',
  'Animation & Motion Graphics',
  'Podcast & Audio Production',
  'Digital Marketing',
  'Media & Publishing',
  'Printing & Signage',
  'Printing Press',
  'Art & Design',
  'Architecture & Design',
  'Interior Decoration',
  'Public Relations',
  'Broadcasting & Radio',
  'Web & App Development',
  'Drone Services',
  'Talent & Modelling Agency',
  'Makeup Artist',
  'DJ & MC',
  'Event Planning',
  ...IMPORTED_CREATIVE_LABELS,
];

// ---------------------------------------------------------------------------
// Advertising placements
// ---------------------------------------------------------------------------

const PLACEMENT_SELECT = [
  'id', 'title', 'description', 'type', 'category', 'location', 'country_code',
  'dimensions', 'size_spec', 'traffic_density', 'pricing', 'image_url', 'lifecycle', 'created_at',
].join(',');

interface PlacementRow {
  id: string;
  title: string | null;
  description: string | null;
  type: string | null;
  category: string | null;
  location: string | null;
  country_code: string | null;
  dimensions: string | null;
  size_spec: unknown;
  traffic_density: string | null;
  pricing: number | string | null;
  image_url: string | null;
  lifecycle: string | null;
}

interface TrustRow {
  advert_id: string;
  trust_label: string | null;
  availability: string | null;
  availability_confirmed_at: string | null;
  period_from?: string | null;
  period_to: string | null;
  confirmed_by_name?: string | null;
  owner_name: string | null;
  price_basis: string | null;
  price_as_of: string | null;
}

export interface Placement {
  id: string;
  title: string;
  medium: string | null;
  location: string | null;
  country_code: string | null;
  size: string | null;
  traffic: string | null;
  description: string | null;
  price: {
    /** USD per day, as stored. Null when the placement has no price. */
    usd_per_day: number | null;
    /** How far to trust the number. "indicative" means: not a quote. */
    basis: string;
  };
  /** Source listed, Partner supplied or Partner verified. */
  listing_trust: string;
  availability: string;
  media_owner: string | null;
  photo: { url: string | null; is_stock_photo: boolean };
  placement_url: string;
}

const TRUST_TEXT: Record<string, string> = {
  partner_verified: 'Partner verified',
  partner_supplied: 'Partner supplied',
  source_listed: 'Source listed',
};

const REQUIRES_CONFIRMATION = 'Availability requires confirmation';
const day = (iso: string) => iso.slice(0, 10);

/**
 * The same wording rules as src/lib/promote/trust.ts (availabilityText,
 * priceBasisText), restated here because trust.ts imports the browser
 * Supabase client. src/test/mcpPublicData.test.ts compares the two on every
 * case, so they cannot drift.
 */
export function availabilityWords(t: TrustRow | undefined): string {
  if (!t) return REQUIRES_CONFIRMATION;
  switch (t.availability) {
    case 'confirmed_available': {
      if (!t.availability_confirmed_at) return REQUIRES_CONFIRMATION;
      const when = `Available · confirmed ${day(t.availability_confirmed_at)}`;
      return t.confirmed_by_name ? `${when} by ${t.confirmed_by_name}` : when;
    }
    case 'available_from':
      if (!t.period_from || !t.availability_confirmed_at) return REQUIRES_CONFIRMATION;
      return `Available from ${day(t.period_from)} · confirmed ${day(t.availability_confirmed_at)}`;
    case 'booked':
      return t.period_to ? `Booked until ${day(t.period_to)}` : 'Booked';
    case 'unavailable':
      return 'Unavailable';
    case 'maintenance':
      return 'Under maintenance';
    default:
      return REQUIRES_CONFIRMATION;
  }
}

export function priceBasisWords(t: TrustRow | undefined): string {
  const basis = t?.price_basis ?? null;
  if (basis === 'partner_supplied' || basis === 'verified') {
    return t?.price_as_of ? `partner price · ${day(t.price_as_of)}` : 'partner price';
  }
  if (basis === 'source_listed') return 'indicative · published rate card';
  return 'indicative';
}

function sizeText(r: PlacementRow): string | null {
  const dims = cleanText(r.dimensions, 120);
  if (dims) return dims;
  if (r.size_spec && typeof r.size_spec === 'object') {
    const s = r.size_spec as Record<string, unknown>;
    const w = Number(s.width), h = Number(s.height);
    const unit = cleanText(s.unit, 10) ?? '';
    if (w > 0 && h > 0) return `${w} × ${h}${unit ? ` ${unit}` : ''}`;
  }
  return null;
}

export function toPlacement(r: PlacementRow, t: TrustRow | undefined): Placement {
  const usd = Number(r.pricing);
  const image = cleanUrl(r.image_url);
  return {
    id: r.id,
    title: cleanText(r.title, 160) ?? 'Advertising placement',
    medium: cleanText(r.category ?? r.type, 60),
    location: cleanText(r.location, 120),
    country_code: cleanText(r.country_code, 3),
    size: sizeText(r),
    traffic: cleanText(r.traffic_density, 30),
    description: cleanText(r.description, 600),
    // pricing <= 0 is "unpriced" (the owner form saves a blank as 0).
    price: { usd_per_day: Number.isFinite(usd) && usd > 0 ? Math.round(usd * 100) / 100 : null, basis: priceBasisWords(t) },
    listing_trust: TRUST_TEXT[t?.trust_label ?? ''] ?? 'Source listed',
    availability: availabilityWords(t),
    // The linked owner only when the listing is partner verified, as on the site.
    media_owner: t?.trust_label === 'partner_verified' ? cleanText(t.owner_name, 120) : null,
    photo: { url: image, is_stock_photo: !image || isStockPlaceholder(image) },
    placement_url: `${BRAND_ORIGIN}/adverts/${r.id}`,
  };
}

export const PUBLIC_PLACEMENT_FILTER = `lifecycle=not.in.(${UNLISTED_LIFECYCLES.join(',')})`;

export interface PlacementSearchInput {
  query?: string;
  city?: string;
  medium?: string;
  limit?: number;
  cursor?: string;
}

export function placementSearchPath(input: PlacementSearchInput, size: number, offset: number): string {
  const parts = [`select=${PLACEMENT_SELECT}`, PUBLIC_PLACEMENT_FILTER];
  // Free text and medium are each an OR across columns, and must both hold.
  // PostgREST takes one `or` parameter, so both go inside one `and=(…)`.
  const groups: string[] = [];
  const term = cleanTerm(input.query);
  if (term) {
    const like = q(`*${term}*`);
    groups.push(`or(title.ilike.${like},description.ilike.${like},category.ilike.${like},type.ilike.${like})`);
  }
  const medium = cleanTerm(input.medium);
  if (medium) {
    const like = q(`*${medium}*`);
    groups.push(`or(category.ilike.${like},type.ilike.${like})`);
  }
  if (groups.length) parts.push(`and=${enc(`(${groups.join(',')})`)}`);
  const city = cleanTerm(input.city);
  if (city) parts.push(`location=ilike.${enc(`*${city}*`)}`);
  parts.push('order=created_at.desc,id.asc', `limit=${size}`, `offset=${offset}`);
  return `advertisements?${parts.join('&')}`;
}

async function trustFor(cfg: RestConfig, ids: string[]): Promise<Map<string, TrustRow>> {
  const map = new Map<string, TrustRow>();
  if (!ids.length) return map;
  const { rows } = await rest<TrustRow>(cfg, `placement_trust?select=*&advert_id=in.(${ids.join(',')})`);
  for (const r of rows) map.set(r.advert_id, r);
  return map;
}

export async function searchPlacements(cfg: RestConfig, input: PlacementSearchInput): Promise<Page<Placement>> {
  const size = pageSize(input.limit);
  const offset = offsetFromCursor(input.cursor);
  const { rows, total } = await rest<PlacementRow>(cfg, placementSearchPath(input, size, offset), { count: true });
  const trust = await trustFor(cfg, rows.map((r) => r.id).filter(isUuid));
  return {
    results: rows.map((r) => toPlacement(r, trust.get(r.id))),
    total_matches: total,
    next_cursor: nextCursor(offset, size, rows.length, total),
  };
}

export async function getPlacement(cfg: RestConfig, id: string): Promise<Placement | null> {
  if (!isUuid(id.trim())) return null;
  const { rows } = await rest<PlacementRow>(
    cfg,
    `advertisements?select=${PLACEMENT_SELECT}&${PUBLIC_PLACEMENT_FILTER}&id=eq.${id.trim()}&limit=1`,
  );
  if (!rows[0]) return null;
  const trust = await trustFor(cfg, [rows[0].id]);
  return toPlacement(rows[0], trust.get(rows[0].id));
}
