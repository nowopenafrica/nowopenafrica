/**
 * What a business publishes about itself, gathered for a spotlight.
 *
 * Shared by spotlight-public (a signed-in person asks) and spotlight-autopilot
 * (the scheduled queue builder), so both read exactly the same sources the same
 * way: the live NowOpen listing, the Instagram account's own profile and recent
 * posts (official API), and the business's own website (robots.txt honoured,
 * SSRF-guarded, its Contact page when the homepage lacks details). Facts and
 * names of services only: never a website's authored copy or photos.
 */
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { lookupInstagramBusiness, normalizeHandle } from "./discovery/instagram.ts";
import { assertSafeToFetch, checkFetchUrl } from "./discovery/safeUrl.ts";
import { robotsAllowUrl } from "./discovery/robots.ts";
import {
  parseWebsitePage, WEBSITE_USER_AGENT, WEBSITE_FETCH_TIMEOUT_MS, WEBSITE_ROBOTS_TIMEOUT_MS, WEBSITE_MAX_BYTES,
} from "./discovery/officialWebsite.ts";
import { termsRefusedBy } from "./discovery/platformTerms.ts";

export const LISTING_COLUMNS =
  "id,name,category,location,address,phone,email,website,whatsapp,opening_hours,hours,description,about,tagline,username,"
  + "claim_status,is_listable,profile_state,removal_status,social_links,logo_url,image_url,image_source,user_id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResearchResult = Awaited<ReturnType<typeof research>>;

async function fetchText(url: string, timeoutMs: number, maxBytes: number) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "User-Agent": WEBSITE_USER_AGENT, Accept: "text/html,application/xhtml+xml" } });
    const after = checkFetchUrl(res.url || url);
    if (!after.safe) return { ok: false as const, reason: "The site redirected somewhere NowOpen will not read.", status: res.status };
    if (!res.ok) return { ok: false as const, reason: `The site answered ${res.status}.`, status: res.status };
    const type = res.headers.get("content-type") ?? "";
    if (type && !/text\/html|application\/xhtml|text\/plain/i.test(type)) return { ok: false as const, reason: "That is not a web page.", status: res.status };
    const raw = await res.text();
    return { ok: true as const, body: raw.slice(0, maxBytes), finalUrl: res.url || url, status: res.status };
  } catch (e) {
    return { ok: false as const, reason: (e as Error)?.name === "AbortError" ? "The site did not answer in time." : "The site could not be reached.", status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

/** One page, the business's own structured details only. Robots.txt honoured; social platforms refused. */
export async function readWebsite(raw: string) {
  let target = raw.trim();
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
  let safe: string;
  try { safe = assertSafeToFetch(target); } catch (e) { return { ok: false as const, reason: (e as Error).message }; }
  const host = new URL(safe).hostname;
  if (termsRefusedBy(host)) return { ok: false as const, reason: "That platform does not allow automated reading." };
  const robots = await fetchText(new URL("/robots.txt", safe).toString(), WEBSITE_ROBOTS_TIMEOUT_MS, 512_000);
  if (!robots.ok && robots.status !== 404) return { ok: false as const, reason: `The site’s rules (robots.txt) could not be read.` };
  const verdict = robotsAllowUrl(robots.ok ? robots.body : "", safe, WEBSITE_USER_AGENT);
  if (!verdict.allow) return { ok: false as const, reason: "The site asks automated readers not to read this page." };
  const page = await fetchText(safe, WEBSITE_FETCH_TIMEOUT_MS, WEBSITE_MAX_BYTES);
  if (!page.ok) return { ok: false as const, reason: page.reason };
  const parsed = parseWebsitePage(page.body, page.finalUrl);
  const candidate = { ...(parsed.candidate ?? {}) } as Record<string, unknown>;
  const facts = { ...parsed.details.facts, phones: [...parsed.details.facts.phones] };
  let services = [...parsed.details.owned.services];
  let products = [...parsed.details.owned.products];
  const pages = [page.finalUrl];

  // Contact details often live one click away: the site's homepage (when the link was a deeper page, such as a
  // product) and its own Contact page. Same site, same robots rules, at most two more pages.
  const missing = () => !candidate.address || !(candidate.phone || facts.phones.length) || !candidate.email || !facts.openingHours;
  const absorb = (html: string, url: string) => {
    const more = parseWebsitePage(html, url);
    const c = (more.candidate ?? {}) as Record<string, unknown>;
    for (const k of ["address", "city", "phone", "email", "category", "name"]) if (!candidate[k] && c[k]) candidate[k] = c[k];
    for (const ph of more.details.facts.phones) if (!facts.phones.includes(ph)) facts.phones.push(ph);
    if (!facts.whatsapp) facts.whatsapp = more.details.facts.whatsapp;
    if (!facts.openingHours) facts.openingHours = more.details.facts.openingHours;
    if (!services.length) services = more.details.owned.services;
    if (!products.length) products = more.details.owned.products;
    pages.push(url);
  };
  const allowed = (u: string) => robotsAllowUrl(robots.ok ? robots.body : "", u, WEBSITE_USER_AGENT).allow;
  let linksFrom = { body: page.body, url: page.finalUrl };
  const home = new URL("/", page.finalUrl).href;
  if (missing() && home !== page.finalUrl && checkFetchUrl(home).safe && allowed(home)) {
    const h = await fetchText(home, WEBSITE_FETCH_TIMEOUT_MS, WEBSITE_MAX_BYTES);
    if (h.ok) { absorb(h.body, h.finalUrl); linksFrom = { body: h.body, url: h.finalUrl }; }
  }
  if (missing()) {
    const next = contactPageUrl(linksFrom.body, linksFrom.url);
    if (next && !pages.includes(next) && allowed(next)) {
      const extra = await fetchText(next, WEBSITE_FETCH_TIMEOUT_MS, WEBSITE_MAX_BYTES);
      if (extra.ok) absorb(extra.body, extra.finalUrl);
    }
  }
  // Facts and the NAMES of services/products only: authored copy, logos and photos are the business's, not ours.
  return { ok: true as const, url: page.finalUrl, pages, candidate, details: { facts, owned: { services: services.slice(0, 12), products: products.slice(0, 12) } } };
}

/** The site's own Contact (or Find us / Location) page: a same-site link, else /contact. */
function contactPageUrl(html: string, base: string): string | null {
  const home = new URL(base);
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
    const href = m[1]; const text = m[2].replace(/<[^>]+>/g, " ");
    if (!/contact|find[-\s]?us|location|visit[-\s]?us|reach[-\s]?us/i.test(`${href} ${text}`)) continue;
    try {
      const u = new URL(href, home);
      if (u.hostname.replace(/^www\./, "") !== home.hostname.replace(/^www\./, "") || u.href === home.href) continue;
      if (!checkFetchUrl(u.href).safe) continue;
      return u.href;
    } catch { /* not a URL */ }
  }
  const fallback = new URL("/contact", home).href;
  return checkFetchUrl(fallback).safe ? fallback : null;
}

export async function research(
  service: SupabaseClient,
  body: Record<string, unknown>,
  opts: { mediaLimit?: number; liveMedia?: boolean } = {},
) {
  const problems: string[] = [];
  let listing: Record<string, unknown> | null = null;
  const businessId = typeof body.businessId === "string" && UUID.test(body.businessId) ? body.businessId : null;
  let handle = normalizeHandle(typeof body.handle === "string" ? body.handle : null);

  if (businessId) {
    const { data, error } = await service.from("businesses").select(LISTING_COLUMNS).eq("id", businessId).maybeSingle();
    if (error) problems.push("The NowOpen listing could not be read.");
    listing = (data as Record<string, unknown> | null) ?? null;
  }
  if (!listing && handle) {
    const { data, error } = await service.from("businesses").select(LISTING_COLUMNS)
      .ilike("social_links->>instagram", `%${handle}%`).eq("is_listable", true).eq("profile_state", "published").limit(20);
    if (error) problems.push("Matching a NowOpen listing failed.");
    // The same account only: @meatclub must not match a listing whose Instagram is @meatclubng.
    const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
    listing = rows.find((r) => normalizeHandle(String((r.social_links as Record<string, string> | null)?.instagram ?? "")) === handle) ?? null;
  }
  if (!listing && typeof body.website === "string" && body.website.trim()) {
    // A website search still finds the business's NowOpen listing, by the site's host.
    let host = "";
    try { host = new URL(/^https?:\/\//i.test(body.website.trim()) ? body.website.trim() : `https://${body.website.trim()}`).hostname.replace(/^www\./i, ""); } catch { host = ""; }
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) {
      const { data, error } = await service.from("businesses").select(LISTING_COLUMNS)
        .ilike("website", `%${host}%`).eq("is_listable", true).eq("profile_state", "published").limit(1);
      if (error) problems.push("Matching a NowOpen listing failed.");
      listing = ((data ?? [])[0] as unknown as Record<string, unknown> | undefined) ?? null;
    }
  }
  // Only a live, listable listing is shown; a hidden or removed one is treated as absent.
  if (listing && (listing.is_listable !== true || listing.profile_state !== "published" || (listing.removal_status && listing.removal_status !== "none"))) listing = null;
  const owner = !!listing && listing.claim_status === "claimed";
  if (!handle && listing) handle = normalizeHandle(String((listing.social_links as Record<string, string> | null)?.instagram ?? ""));

  let instagram: unknown = null;
  let igUsage: Record<string, string> | null = null;
  let igReason: string | null = null;
  if (handle) {
    const r = await lookupInstagramBusiness(handle, undefined, undefined, { mediaLimit: opts.mediaLimit ?? 25, liveMedia: opts.liveMedia ?? true });
    igUsage = (r as { usage?: Record<string, string> }).usage ?? null;
    igReason = r.ok ? null : r.reason;
    if (r.ok) {
      const p = r.profile;
      instagram = {
        ok: true, handle, url: `https://www.instagram.com/${handle}/`,
        profile: { name: p.name, biography: p.biography, website: p.website, followersCount: p.followersCount, mediaCount: p.mediaCount, profilePictureUrl: p.profilePictureUrl, media: p.media ?? [] },
      };
    } else problems.push(r.reason === "not_found" ? `@${handle} is not a public Instagram business or creator account.` : r.reason === "rate_limited" ? "Instagram is busy right now; try again in a few minutes." : "Instagram could not be read just now.");
  }

  let website: unknown = null;
  const site = (typeof body.website === "string" && body.website.trim()) || (instagram as { profile?: { website?: string | null } } | null)?.profile?.website || (listing?.website as string | null) || "";
  if (site && !/instagram\.com|facebook\.com|tiktok\.com|linktr\.ee|nowopenafrica\.com/i.test(site)) {
    const w = await readWebsite(site);
    if (w.ok) website = { ok: true, url: w.url, candidate: w.candidate, details: w.details };
    else problems.push(`Website: ${w.reason}`);
  }

  // The owner flag is decided here, against the signed-in user, not by the browser.
  return { listing: listing ? { ...listing, user_id: undefined } : null, listingOwnerId: listing?.user_id ?? null, owner, handle, instagram, website, problems, igUsage, igReason };
}
