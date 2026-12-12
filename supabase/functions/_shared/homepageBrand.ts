// A brand's own web page, read for a homepage slide draft (NIDE Phase 4).
//
// Only what the page itself declares is taken: its name (Open Graph site name,
// structured data, title), its own description, the images it offers for
// sharing, its logo and icon, its city when its structured data gives one, and
// its colour. Nothing is written, summarised or improved here, and no AI is
// involved: the draft says exactly what the brand says about itself, every
// field names where it came from, and the admin edits it before anything is
// saved. Saved drafts start waiting for review (origin external_url).
//
// The page is fetched once, politely: robots.txt is read first and a page it
// disallows for us is not read; every request goes through safeFetch (address
// checks on every redirect, https only, timeouts); at most 1.5 MB is read.

import { robotsAllowUrl } from './discovery/robots.ts';
import { safeFetch, type SafeFetchDeps } from './homepageIngest.ts';

export const BRAND_UA_TOKEN = 'NowOpenAfricaHomepage';
const MAX_HTML = 1_500_000;

export type FieldSource = 'open_graph' | 'twitter' | 'structured_data' | 'meta' | 'title' | 'icon';

export interface BrandField<T = string> { value: T; source: FieldSource }

export interface BrandDraft {
  ok: true;
  page_url: string;
  domain: string;
  name: BrandField | null;
  description: BrandField | null;
  images: BrandField[];
  logo: BrandField | null;
  video: BrandField | null;
  location: BrandField | null;
  theme_color: string | null;
  same_as: string[];
  notes: string[];
}

export type BrandRefusal = { ok: false; reason: string };

// Same host list as src/lib/stockImage.ts STOCK_HOSTS.
const STOCK_HOSTS = ['images.pexels.com', 'pexels.com', 'images.unsplash.com', 'unsplash.com', 'cdn.pixabay.com', 'pixabay.com',
  'picsum.photos', 'placehold.co', 'via.placeholder.com'];

function isStock(url: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return STOCK_HOSTS.some((s) => h === s || h.endsWith(`.${s}`));
  } catch { return false; }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const clean = (s: string | null | undefined, max: number): string | null => {
  if (!s) return null;
  const t = decodeEntities(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return t ? (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t) : null;
};

/** Absolute https URL, or null (http, data:, javascript: and junk are dropped). */
function absolute(raw: string | null | undefined, base: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(decodeEntities(raw.trim()), base);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch { return null; }
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  }
  return out;
}

/** All <meta> tags as property/name -> content (first one wins, as crawlers do). */
function metas(html: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property ?? a.name ?? a.itemprop ?? '').toLowerCase();
    if (key && a.content !== undefined && !map.has(key)) map.set(key, a.content);
  }
  return map;
}

interface LdThing { [k: string]: unknown }

function ldThings(html: string): LdThing[] {
  const out: LdThing[] = [];
  const walk = (v: unknown) => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (v && typeof v === 'object') {
      const o = v as LdThing;
      if (Array.isArray(o['@graph'])) (o['@graph'] as unknown[]).forEach(walk);
      out.push(o);
    }
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1].trim())); } catch { /* a broken block is skipped, not guessed at */ }
  }
  return out;
}

const ORG_TYPES = /^(Organization|Corporation|LocalBusiness|Store|Restaurant|Brand|Hotel|ProfessionalService|.*Business|.*Store|Website|WebSite)$/i;
const typeOf = (t: LdThing): string[] => (Array.isArray(t['@type']) ? t['@type'] as string[] : [t['@type'] as string]).filter((x) => typeof x === 'string');

function ldUrl(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return ldUrl(v[0]);
  if (v && typeof v === 'object') return ldUrl((v as LdThing).url ?? (v as LdThing).contentUrl);
  return null;
}

/** Read the brand facts a page declares about itself. Pure: no network. */
export function parseBrandPage(html: string, pageUrl: string): Omit<BrandDraft, 'ok' | 'notes'> & { notes: string[] } {
  const head = html.slice(0, MAX_HTML);
  const m = metas(head);
  const things = ldThings(head);
  const org = things.find((t) => typeOf(t).some((x) => ORG_TYPES.test(x)) && !typeOf(t).some((x) => /^web ?site$/i.test(x)))
    ?? things.find((t) => typeOf(t).some((x) => ORG_TYPES.test(x)));
  const domain = new URL(pageUrl).hostname.replace(/^www\./, '');
  const notes: string[] = [];

  const title = clean(head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1], 120);
  let name: BrandField | null = null;
  const ogSite = clean(m.get('og:site_name'), 80);
  // An organisation's own name in its structured data beats a share card's
  // site name, which some sites fill with a slogan ("Endless possibilities - Brand").
  const isOrg = org && !typeOf(org).some((x) => /^web ?site$/i.test(x));
  const ldName = clean(isOrg && typeof org?.name === 'string' ? org.name : null, 80);
  if (ldName) name = { value: ldName, source: 'structured_data' };
  else if (ogSite) name = { value: ogSite, source: 'open_graph' };
  else if (title) name = { value: title.split(/\s[|\-–—:]\s/)[0].trim() || title, source: 'title' };

  let description: BrandField | null = null;
  const ogDesc = clean(m.get('og:description'), 280);
  const metaDesc = clean(m.get('description'), 280);
  const ldDesc = clean(typeof org?.description === 'string' ? org.description : null, 280);
  if (ogDesc) description = { value: ogDesc, source: 'open_graph' };
  else if (metaDesc) description = { value: metaDesc, source: 'meta' };
  else if (ldDesc) description = { value: ldDesc, source: 'structured_data' };

  const images: BrandField[] = [];
  const seen = new Set<string>();
  const addImage = (raw: string | null | undefined, source: FieldSource) => {
    const u = absolute(raw, pageUrl);
    if (!u || seen.has(u)) return;
    seen.add(u);
    if (isStock(u)) { notes.push('The page shares a stock photo; it was left out (stock photos cannot be used on the homepage).'); return; }
    if (/\.svg([?#]|$)/i.test(u)) return;
    images.push({ value: u, source });
  };
  addImage(m.get('og:image:secure_url') ?? m.get('og:image'), 'open_graph');
  addImage(m.get('og:image:url'), 'open_graph');
  addImage(m.get('twitter:image') ?? m.get('twitter:image:src'), 'twitter');
  if (org) {
    const imgs = Array.isArray(org.image) ? org.image : [org.image];
    for (const i of imgs.slice(0, 4)) addImage(ldUrl(i), 'structured_data');
  }

  let logo: BrandField | null = null;
  const ldLogo = absolute(ldUrl(org?.logo), pageUrl);
  if (ldLogo && !isStock(ldLogo)) logo = { value: ldLogo, source: 'structured_data' };
  if (!logo) {
    let best: { href: string; size: number } | null = null;
    for (const l of head.matchAll(/<link\b[^>]*>/gi)) {
      const a = attrs(l[0]);
      const rel = (a.rel ?? '').toLowerCase();
      if (!/(apple-touch-icon|icon)/.test(rel) || !a.href) continue;
      const size = Number((a.sizes ?? '').split('x')[0]) || (rel.includes('apple-touch-icon') ? 180 : 32);
      if (!best || size > best.size) best = { href: a.href, size };
    }
    const icon = best && best.size >= 96 ? absolute(best.href, pageUrl) : null;
    if (icon) logo = { value: icon, source: 'icon' };
  }

  let video: BrandField | null = null;
  const ogVideo = absolute(m.get('og:video:secure_url') ?? m.get('og:video:url') ?? m.get('og:video'), pageUrl);
  if (ogVideo) video = { value: ogVideo, source: 'open_graph' };

  let location: BrandField | null = null;
  const addr = org?.address;
  const a0 = (Array.isArray(addr) ? addr[0] : addr) as LdThing | string | undefined;
  if (a0 && typeof a0 === 'object') {
    const city = clean(typeof a0.addressLocality === 'string' ? a0.addressLocality : null, 60);
    const country = clean(typeof a0.addressCountry === 'string' ? a0.addressCountry : (a0.addressCountry as LdThing | undefined)?.name as string | undefined, 40);
    const v = [city, country].filter(Boolean).join(', ');
    if (v) location = { value: v, source: 'structured_data' };
  }

  const theme = m.get('theme-color');
  const theme_color = theme && /^#[0-9a-f]{3,8}$/i.test(theme.trim()) ? theme.trim() : null;

  const sameAs = (Array.isArray(org?.sameAs) ? org!.sameAs as unknown[] : typeof org?.sameAs === 'string' ? [org.sameAs] : [])
    .map((s) => absolute(typeof s === 'string' ? s : null, pageUrl)).filter((s): s is string => Boolean(s)).slice(0, 8);

  if (!name) notes.push('The page does not say its own name clearly. Type the brand name yourself.');
  if (!description) notes.push('The page has no description of itself. Write the supporting line yourself, using only what you know to be true.');
  if (images.length === 0) notes.push('The page offers no share image. Upload one the brand has given you.');

  return { page_url: pageUrl, domain, name, description, images: images.slice(0, 6), logo, video, location, theme_color, same_as: sameAs, notes };
}

/** Fetch a brand's page politely and read it. */
export async function readBrandPage(raw: string, deps: SafeFetchDeps): Promise<BrandDraft | BrandRefusal> {
  const url = String(raw ?? '').trim();
  let u: URL;
  try { u = new URL(url); } catch { return { ok: false, reason: 'That is not a full web address. Include https://' }; }
  if (u.protocol !== 'https:') return { ok: false, reason: 'Use the https address of the brand’s site.' };

  // robots.txt first. Unreachable or missing means no objection; a rule against us means we stop.
  const robots = await safeFetch(`${u.origin}/robots.txt`, 'GET', { Accept: 'text/plain' }, deps);
  if (robots.ok && robots.res.ok) {
    const text = (await robots.res.text()).slice(0, 200_000);
    if (!robotsAllowUrl(text, u.toString(), BRAND_UA_TOKEN).allow) {
      return { ok: false, reason: 'This site’s robots.txt asks automated readers not to read that page, so NowOpen will not. Ask the brand for their details and images instead.' };
    }
  } else if (robots.ok) {
    try { await robots.res.body?.cancel(); } catch { /* nothing to read */ }
  }

  const r = await safeFetch(u.toString(), 'GET', { Accept: 'text/html,application/xhtml+xml' }, deps);
  if (!r.ok) return { ok: false, reason: r.reason };
  if (!r.res.ok) return { ok: false, reason: `The site answered ${r.res.status}.` };
  const type = (r.res.headers.get('content-type') ?? '').toLowerCase();
  if (type && !/text\/html|application\/xhtml/.test(type)) {
    return { ok: false, reason: `That address is not a web page (${type.split(';')[0]}). For an image or video file, use the media link field instead.` };
  }
  let html = '';
  try { html = (await r.res.text()).slice(0, MAX_HTML); } catch { return { ok: false, reason: 'The page could not be read.' }; }
  return { ok: true, ...parseBrandPage(html, r.finalUrl) };
}
