/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/spotlight/facts.ts by scripts/sync-spotlight-edge.mjs.
 * Edit the source and run `npm run sync:spotlight-edge`; `npm run verify`
 * fails if this file and its source have drifted.
 */

/**
 * Facts from research, each carrying where it came from.
 *
 * The writer only ever sees CONFIRMED facts, and a confirmation is a person's
 * decision except where the source is the business speaking about itself in a
 * structured field (its own Instagram name, bio and website, or a listing the
 * owner has claimed). Caption scraps and website extractions start unticked:
 * a phone number in a two-year-old caption is evidence, not a fact.
 */
import { readCaptions } from './instagramCaptions.ts';
import { profileUrl } from './profileUrl.ts';
import type { Fact, FactSource, SpotlightFacts, TextFactKey } from './types.ts';

export interface IgMedia { caption: string | null; permalink: string | null; mediaType?: string | null; likeCount?: number | null; commentsCount?: number | null; timestamp?: string | null }
export interface IgResult {
  ok: boolean;
  handle?: string;
  url?: string;
  reason?: string;
  profile?: {
    name: string | null;
    biography: string | null;
    website: string | null;
    followersCount?: number | null;
    mediaCount?: number | null;
    profilePictureUrl?: string | null;
    media?: IgMedia[];
  };
  duplicate?: { id: string; name: string; claimStatus: string | null } | null;
}

export interface PageResult {
  ok: boolean;
  url?: string;
  reason?: string;
  candidate?: {
    name?: string | null; category?: string | null; phone?: string | null; email?: string | null;
    website?: string | null; address?: string | null; city?: string | null; description?: string | null;
  } | null;
  details?: {
    facts?: { openingHours?: string | null; phones?: string[]; whatsapp?: string | null };
    owned?: { services?: string[]; products?: string[]; about?: string | null };
  } | null;
}

/** Columns read from `businesses`. Every name here was checked against the live table. */
export const LISTING_SELECT =
  'id,name,category,location,address,phone,email,website,whatsapp,opening_hours,hours,description,about,'
  + 'tagline,username,claim_status,is_listable,removal_status,social_links,logo_url,image_url,image_source';

export interface ListingRow {
  id: string;
  name: string;
  category: string | null;
  location: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  whatsapp: string | null;
  opening_hours: string | null;
  hours: string | null;
  description: string | null;
  about: string | null;
  tagline: string | null;
  username: string | null;
  claim_status: string | null;
  is_listable: boolean | null;
  removal_status: string | null;
  social_links: Record<string, string> | null;
  logo_url: string | null;
  image_url: string | null;
  image_source: string | null;
}

/** `@Name`, `instagram.com/name/?igsh=…` and `name` are one account. Same rules as the edge adapter. */
export function handleFromInput(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let v = String(raw).trim();
  const urlish = v.match(/instagram\.com\/([^/?#\s]+)/i);
  if (urlish) v = urlish[1];
  v = v.replace(/^@+/, '').split(/[?#]/)[0].replace(/\/+$/, '').trim();
  if (!/^[A-Za-z0-9._]{1,30}$/.test(v)) return null;
  if (/^(p|reel|reels|stories|explore|accounts|direct)$/i.test(v)) return null;
  return v.toLowerCase();
}

export function isClaimed(listing: Pick<ListingRow, 'claim_status'> | null | undefined): boolean {
  return listing?.claim_status === 'claimed';
}

/** The public profile, or null when the listing is hidden or being removed. */
export function profileUrlFor(listing: Pick<ListingRow, 'id' | 'username' | 'is_listable' | 'removal_status'> | null | undefined): string | null {
  if (!listing || listing.is_listable !== true) return null;
  if (listing.removal_status && listing.removal_status !== 'none') return null;
  return profileUrl({ id: listing.id, username: listing.username ?? undefined } as Parameters<typeof profileUrl>[0]);
}

const clean = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

const RANK: Record<FactSource, number> = { admin: 5, listing: 4, website: 3, instagram: 2, caption: 1 };

function put(out: SpotlightFacts, key: TextFactKey, value: unknown, source: FactSource, confirmed: boolean, sourceUrl?: string | null) {
  const v = clean(value);
  if (!v) return;
  const prev = out[key];
  if (prev && RANK[prev.source] >= RANK[source]) return;
  if (prev && prev.confirmed && !confirmed) return;
  out[key] = { value: v, source, sourceUrl: sourceUrl ?? null, confirmed };
}

function putList(out: SpotlightFacts, key: 'services' | 'products', values: unknown, source: FactSource, confirmed: boolean, sourceUrl?: string | null) {
  const list = Array.isArray(values) ? [...new Set(values.map(clean).filter(Boolean))].slice(0, 12) : [];
  if (!list.length) return;
  const prev = out[key];
  if (prev && RANK[prev.source] >= RANK[source]) return;
  if (prev && prev.confirmed && !confirmed) return;
  out[key] = { value: list, source, sourceUrl: sourceUrl ?? null, confirmed };
}

/** City from a free-text location such as "Lekki, Lagos, Nigeria". */
export function cityFrom(location: string | null | undefined): string {
  const parts = clean(location).split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return '';
  if (parts.length >= 2 && /nigeria|ghana|kenya|south africa|rwanda|uganda|egypt/i.test(parts[parts.length - 1])) {
    return parts[parts.length - 2];
  }
  return parts[parts.length - 1];
}

export function factsFromResearch(input: {
  instagram?: IgResult | null;
  website?: PageResult | null;
  listing?: ListingRow | null;
}): SpotlightFacts {
  const out: SpotlightFacts = {};
  const ig = input.instagram?.ok ? input.instagram : null;
  const page = input.website?.ok ? input.website : null;
  const listing = input.listing ?? null;

  if (ig?.profile) {
    const url = ig.url ?? (ig.handle ? `https://www.instagram.com/${ig.handle}/` : null);
    put(out, 'name', ig.profile.name, 'instagram', true, url);
    put(out, 'bio', ig.profile.biography, 'instagram', true, url);
    put(out, 'website', ig.profile.website, 'instagram', true, url);
    if (ig.handle) put(out, 'instagram', `@${ig.handle}`, 'instagram', true, url);

    // The bio is the business's own profile text: its contacts, location and service list outrank post captions.
    const bio = readBio(ig.profile.biography);
    put(out, 'phone', bio.phone, 'instagram', false, url);
    put(out, 'email', bio.email, 'instagram', false, url);
    put(out, 'whatsapp', bio.whatsapp, 'instagram', false, url);
    put(out, 'address', bio.location, 'instagram', false, url);
    putList(out, 'services', bio.services, 'instagram', false, url);

    const found = readCaptions((ig.profile.media ?? []).map((m) => ({ caption: m.caption, permalink: m.permalink })));
    put(out, 'phone', found.phones[0], 'caption', false, url);
    put(out, 'email', found.emails[0], 'caption', false, url);
    put(out, 'whatsapp', found.whatsapp[0], 'caption', false, url);
    const services = found.offerings.filter((o) => !found.productOfferings.includes(o));
    putList(out, 'services', services, 'caption', false, url);
    putList(out, 'products', found.productOfferings, 'caption', false, url);
  }

  if (page) {
    const c = page.candidate ?? {};
    const u = page.url ?? null;
    put(out, 'name', c.name, 'website', false, u);
    put(out, 'category', c.category, 'website', false, u);
    put(out, 'phone', c.phone ?? page.details?.facts?.phones?.[0], 'website', false, u);
    put(out, 'email', c.email, 'website', false, u);
    put(out, 'address', c.address ? dedupeAddressParts(c.address) : c.address, 'website', false, u);
    put(out, 'city', c.city, 'website', false, u);
    put(out, 'whatsapp', page.details?.facts?.whatsapp, 'website', false, u);
    put(out, 'hours', page.details?.facts?.openingHours, 'website', false, u);
    put(out, 'website', c.website ?? u, 'website', true, u);
    putList(out, 'services', page.details?.owned?.services, 'website', false, u);
    putList(out, 'products', page.details?.owned?.products, 'website', false, u);
  }

  if (listing) {
    const confirmed = isClaimed(listing);
    const u = profileUrlFor(listing);
    put(out, 'name', listing.name, 'listing', confirmed, u);
    put(out, 'category', listing.category, 'listing', confirmed, u);
    put(out, 'city', cityFrom(listing.location), 'listing', confirmed, u);
    put(out, 'address', listing.address, 'listing', confirmed, u);
    put(out, 'phone', listing.phone, 'listing', confirmed, u);
    put(out, 'email', listing.email, 'listing', confirmed, u);
    put(out, 'whatsapp', listing.whatsapp, 'listing', confirmed, u);
    put(out, 'website', listing.website, 'listing', confirmed, u);
    put(out, 'hours', listing.opening_hours ?? listing.hours, 'listing', confirmed, u);
    if (confirmed) put(out, 'bio', listing.about ?? listing.description ?? listing.tagline, 'listing', true, u);
  }

  // A WhatsApp chat link is a phone number, not a website: businesses often put wa.me/... in their website field.
  const wa = whatsappFromLink(out.website?.value as string | undefined);
  if (wa && out.website) {
    if (!out.whatsapp) out.whatsapp = { ...out.website, value: wa };
    delete out.website;
  }
  return out;
}

/** Only what a person (or the business's own structured profile) has vouched for. */
export function confirmedFacts(facts: SpotlightFacts): SpotlightFacts {
  const out: SpotlightFacts = {};
  for (const [k, f] of Object.entries(facts) as Array<[keyof SpotlightFacts, Fact<string> | Fact<string[]> | undefined]>) {
    if (f && f.confirmed) (out as Record<string, unknown>)[k] = f;
  }
  return out;
}

/** Stores what was typed as typed (spaces and all) so editing works; readers trim. */
export function setFact(facts: SpotlightFacts, key: TextFactKey, value: string, confirmed = true): SpotlightFacts {
  const v = value;
  const next = { ...facts };
  if (!v.trim()) { delete next[key]; return next; }
  const prev = facts[key];
  next[key] = prev && prev.value === v
    ? { ...prev, confirmed }
    : { value: v, source: 'admin', sourceUrl: null, confirmed };
  return next;
}

export function setListFact(facts: SpotlightFacts, key: 'services' | 'products', values: string[], confirmed = true): SpotlightFacts {
  const list = [...new Set(values.map(clean).filter(Boolean))];
  const next = { ...facts };
  if (!list.length) { delete next[key]; return next; }
  const prev = facts[key];
  const same = prev && prev.value.join('\n') === list.join('\n');
  next[key] = same ? { ...prev, confirmed } : { value: list, source: 'admin', sourceUrl: null, confirmed };
  return next;
}

export function toggleConfirmed(facts: SpotlightFacts, key: keyof SpotlightFacts): SpotlightFacts {
  const f = facts[key];
  if (!f) return facts;
  return { ...facts, [key]: { ...f, confirmed: !f.confirmed } };
}

export function confirmFromSource(facts: SpotlightFacts, source: FactSource): SpotlightFacts {
  const next: SpotlightFacts = { ...facts };
  for (const k of Object.keys(next) as Array<keyof SpotlightFacts>) {
    const f = next[k];
    if (f && f.source === source) (next as Record<string, unknown>)[k] = { ...f, confirmed: true };
  }
  return next;
}

/** Lowercase word sets equal — "MeatClub NG" vs "Meatclub Ng" match, "Paystack" vs "Paystack Calhoun" do not. */
export function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  const set = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !['ltd', 'limited', 'the', 'ng', 'nigeria', 'co'].includes(w)));
  const x = set(clean(a)); const y = set(clean(b));
  if (!x.size || !y.size) return true;
  if (x.size !== y.size) return false;
  for (const w of x) if (!y.has(w)) return false;
  return true;
}

export type ContactKind = 'instagram' | 'phone' | 'whatsapp' | 'website' | 'email' | 'address' | 'hours';

/** Contact lines to print: confirmed facts only, in reading order. */
export function contactLines(facts: SpotlightFacts, limit = 7): Array<{ kind: ContactKind; text: string }> {
  // Where and when first (that is what sends a customer through the door), then how to reach them.
  const order: ContactKind[] = ['address', 'hours', 'phone', 'whatsapp', 'instagram', 'website', 'email'];
  const out: Array<{ kind: ContactKind; text: string }> = [];
  for (const k of order) {
    const f = facts[k];
    if (!f || !f.confirmed || !f.value.trim()) continue;
    let text = f.value.trim();
    if (k === 'website') {
      text = text.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
      // Their NowOpen profile is printed beside the QR code already.
      if (/^nowopenafrica\.com(\/|$)/i.test(text)) continue;
    }
    if (k === 'whatsapp') {
      const digits = text.match(/wa\.me\/(\d+)/)?.[1];
      text = digits ? `+${digits}` : text;
      if (facts.phone?.confirmed && phoneKey(facts.phone.value) === phoneKey(text)) continue;
    }
    out.push({ kind: k, text });
    if (out.length >= limit) break;
  }
  return out;
}

/** The last nine digits, which is what two spellings of one Nigerian number share. */
export function phoneKey(s: string): string {
  const d = s.replace(/\D/g, '');
  return d.length >= 9 ? d.slice(-9) : d;
}

/** "Almadies, Dakar, Dakar, 16144" → "Almadies, Dakar, 16144": structured data often repeats city and region. */
export function dedupeAddressParts(address: string): string {
  const parts = address.split(',').map((x) => x.trim()).filter(Boolean);
  return parts.filter((x, i) => i === 0 || x.toLowerCase() !== parts[i - 1].toLowerCase()).join(', ');
}

export interface BioFindings { phone: string | null; email: string | null; whatsapp: string | null; location: string | null; services: string[] }

/**
 * What an Instagram bio says about the business, in its own words.
 *
 * Bios are short and formulaic: a pin line for the location, a phone number,
 * and often a dotted list of what they do ("Steaks • Ribs • Burgers"). Only
 * those shapes are read; free prose is left to the writer.
 */
export function readBio(raw: string | null | undefined): BioFindings {
  const text = String(raw ?? '');
  const out: BioFindings = { phone: null, email: null, whatsapp: null, location: null, services: [] };
  if (!text.trim()) return out;
  const found = readCaptions([{ caption: text, permalink: null }]);
  out.phone = found.phones[0] ?? null;
  out.email = found.emails[0] ?? null;
  out.whatsapp = found.whatsapp[0] ?? null;

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const pin = line.match(/^(?:\u{1F4CD}|\u{1F4CC}|\u{1F3E0}|\u{1F3EA}|(?:location|address|find us|visit us)\s*[:-])\s*(.+)$/iu);
    if (pin && !out.location) {
      const loc = pin[1].replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ').replace(/\s+/g, ' ').trim();
      if (loc.length >= 3 && loc.length <= 120 && !/https?:|www\./i.test(loc)) out.location = loc;
    }
    if (!out.services.length && /[\u2022\u00B7|]/.test(line)) {
      const items = line.split(/\s*[\u2022\u00B7|]\s*/)
        .map((x) => x.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\uFE0F/g, '').trim())
        .filter((x) => x.length >= 2 && x.length <= 30 && !/\d{4,}|@|https?:|www\./i.test(x));
      if (items.length >= 2 && items.length <= 10) out.services = items;
    }
  }
  return out;
}

/** Facts from a business's own posts are used only for marked lists and contact details. */
const CAPTION_KEYS = new Set<string>(['phone', 'whatsapp', 'email', 'services', 'products']);

/**
 * What a business states about itself, ready to print without an editor
 * ticking each fact: the public Spotlight page and the Spotlight Autopilot.
 * Every fact is the business's own (listing, Instagram profile, website, its
 * posts' contact details and marked lists), so each is marked confirmed; a
 * reviewer still checks the whole spotlight before anything is published.
 */
export function ownWordsFacts(r: { instagram: IgResult | null; website: PageResult | null; listing: ListingRow | null }): SpotlightFacts {
  const f = factsFromResearch(r);
  const out: SpotlightFacts = {};
  for (const [k, v] of Object.entries(f) as Array<[keyof SpotlightFacts, SpotlightFacts[keyof SpotlightFacts]]>) {
    if (!v) continue;
    // From their own posts, only marked lists and contact details (and only when nothing better has them: ranking already ensures that).
    if (v.source === 'caption' && !CAPTION_KEYS.has(k)) continue;
    (out as Record<string, unknown>)[k] = { ...v, confirmed: true };
  }
  // An Instagram bio is written for Instagram: drop its emoji and the address (printed on its own line).
  const bio = out.bio;
  if (bio && bio.source === 'instagram') {
    let text = String(bio.value);
    const addr = out.address ? String(out.address.value) : '';
    if (addr) text = text.split(addr).join(' ');
    text = text.replace(/\p{Extended_Pictographic}/gu, ' ').replace(/\uFE0F/g, '').replace(/\s+/g, ' ').trim();
    out.bio = { ...bio, value: text };
  }
  return out;
}

/** The contact fields a spotlight prints, in the order they matter. */
export const CONTACT_KEYS = ['phone', 'whatsapp', 'email', 'address', 'hours', 'website', 'instagram'] as const;

export const hasContact = (facts: SpotlightFacts): boolean =>
  CONTACT_KEYS.some((k) => k !== 'website' && k !== 'instagram' && !!clean((facts as Record<string, { value?: unknown } | undefined>)[k]?.value));

/**
 * Fill the empty facts of a spotlight from a fresh read of the business.
 * Never overwrites: anything already there, typed or confirmed by an editor,
 * stays exactly as it is. Returns the merged facts and the keys it filled.
 */
export function fillMissingFacts(current: SpotlightFacts, fresh: SpotlightFacts): { facts: SpotlightFacts; filled: string[] } {
  const out: SpotlightFacts = { ...current };
  const filled: string[] = [];
  for (const [k, v] of Object.entries(fresh) as Array<[keyof SpotlightFacts, SpotlightFacts[keyof SpotlightFacts]]>) {
    if (!v) continue;
    const have = (current as Record<string, { value?: unknown } | undefined>)[k]?.value;
    const empty = Array.isArray(have) ? have.length === 0 : !clean(have);
    if (!empty) continue;
    (out as Record<string, unknown>)[k] = v;
    filled.push(String(k));
  }
  return { facts: out, filled };
}

/** "https://wa.me/2348037023785" or api.whatsapp.com/send?phone=... → "+2348037023785". */
export function whatsappFromLink(raw: string | null | undefined): string | null {
  const v = String(raw ?? '').trim();
  const m = v.match(/^(?:https?:\/\/)?(?:www\.)?(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?(?:.*&)?phone=|whatsapp\.com\/send\/?\?(?:.*&)?phone=)\+?(\d{8,15})/i);
  return m ? `+${m[1]}` : null;
}
