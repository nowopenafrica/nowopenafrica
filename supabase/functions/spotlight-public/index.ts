// spotlight-public
// ----------------
// The public NowOpen Spotlight page (/spotlight), for signed-in people.
//
// Actions:
//   research — { handle?, website?, businessId? } → what the business publishes
//              about itself: its live NowOpen listing, its Instagram account's
//              own name/bio/website and recent posts, its website's own
//              structured details (JSON-LD/meta). Never caption scraps, never
//              a website's authored copy or photos.
//   write    — { facts } → editorial copy from those facts (the same prompt as
//              Spotlight Studio; the browser guards the answer).
//   request  — { spotlight } → files the spotlight in Spotlight Studio as a
//              "Request a NowOpen feature" (needs_review) for the team.
//
// Signed in only (verify_jwt admits the anon key, so the user is resolved
// here). Daily limits per account, counted in rate_limit_buckets BEFORE the
// work so a crash cannot buy a free call. Staff are not limited.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { lookupInstagramBusiness, normalizeHandle } from "../_shared/discovery/instagram.ts";
import { assertSafeToFetch, checkFetchUrl } from "../_shared/discovery/safeUrl.ts";
import { robotsAllowUrl } from "../_shared/discovery/robots.ts";
import {
  parseWebsitePage, WEBSITE_USER_AGENT, WEBSITE_FETCH_TIMEOUT_MS, WEBSITE_ROBOTS_TIMEOUT_MS, WEBSITE_MAX_BYTES,
} from "../_shared/discovery/officialWebsite.ts";
import { termsRefusedBy } from "../_shared/discovery/platformTerms.ts";
import { runAgent } from "../_shared/llm.ts";
import { handleCandidates } from "../_shared/spotlightHandles.ts";
import { sanitiseFacts, SPOTLIGHT_MAX_TOKENS, SPOTLIGHT_SYSTEM, spotlightUserPrompt } from "../_shared/spotlightWriter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const service = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

/** Per account per UTC day. */
const LIMITS = { find: 25, research: 5, write: 10, request: 3, video: 15, image: 80 } as const;
type Action = keyof typeof LIMITS;

const LISTING_COLUMNS =
  "id,name,category,location,address,phone,email,website,whatsapp,opening_hours,hours,description,about,tagline,username,"
  + "claim_status,is_listable,profile_state,removal_status,social_links,logo_url,image_url,image_source,user_id";
const IG_MEDIA_HOST = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;
const VIDEO_MAX_BYTES = 120 * 1024 * 1024;
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function caller(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth) return null;
  const db = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
  const { data: u, error } = await db.auth.getUser();
  if (error || !u.user) return null;
  const { data: staff, error: staffErr } = await db.rpc("is_staff");
  return { id: u.user.id, email: u.user.email ?? null, staff: !staffErr && staff === true };
}

/** Count one use; refuse when the day's allowance is spent. */
async function spend(userId: string, action: Action, staff: boolean): Promise<{ ok: true; left: number } | { ok: false; message: string }> {
  if (staff) return { ok: true, left: 999 };
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  const scope = `spotlight_public_${action}`;
  const window_start = day.toISOString();
  const { data, error } = await service.from("rate_limit_buckets").select("hits")
    .eq("scope", scope).eq("subject", userId).eq("window_start", window_start).maybeSingle();
  if (error) return { ok: false, message: "The daily allowance could not be checked. Try again shortly." };
  const hits = Number((data as { hits?: number } | null)?.hits ?? 0);
  if (hits >= LIMITS[action]) {
    return { ok: false, message: `You have used today’s ${LIMITS[action]} ${action === "find" ? "Instagram searches" : action === "video" ? "video downloads" : action === "image" ? "image fetches" : action === "research" ? "spotlight lookups" : action === "write" ? "AI writes" : "feature requests"}. It resets at midnight UTC.` };
  }
  const { error: upErr } = await service.from("rate_limit_buckets").upsert(
    { scope, subject: userId, window_start, hits: hits + 1 }, { onConflict: "scope,subject,window_start" },
  );
  if (upErr) return { ok: false, message: "The daily allowance could not be recorded. Try again shortly." };
  return { ok: true, left: LIMITS[action] - hits - 1 };
}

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
async function readWebsite(raw: string) {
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

  // Contact details often live one click away. Read the site's own Contact page too (same site, same robots rules).
  const missing = () => !candidate.address || !(candidate.phone || facts.phones.length) || !facts.openingHours;
  if (missing()) {
    const next = contactPageUrl(page.body, page.finalUrl);
    if (next && robotsAllowUrl(robots.ok ? robots.body : "", next, WEBSITE_USER_AGENT).allow) {
      const extra = await fetchText(next, WEBSITE_FETCH_TIMEOUT_MS, WEBSITE_MAX_BYTES);
      if (extra.ok) {
        const more = parseWebsitePage(extra.body, extra.finalUrl);
        const c = (more.candidate ?? {}) as Record<string, unknown>;
        for (const k of ["address", "city", "phone", "email", "category", "name"]) if (!candidate[k] && c[k]) candidate[k] = c[k];
        for (const ph of more.details.facts.phones) if (!facts.phones.includes(ph)) facts.phones.push(ph);
        if (!facts.whatsapp) facts.whatsapp = more.details.facts.whatsapp;
        if (!facts.openingHours) facts.openingHours = more.details.facts.openingHours;
        if (!services.length) services = more.details.owned.services;
        if (!products.length) products = more.details.owned.products;
        pages.push(extra.finalUrl);
      }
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

async function research(body: Record<string, unknown>) {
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
  if (handle) {
    const r = await lookupInstagramBusiness(handle, undefined, undefined, { mediaLimit: 25, liveMedia: true });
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
  return { listing: listing ? { ...listing, user_id: undefined } : null, listingOwnerId: listing?.user_id ?? null, owner, instagram, website, problems };
}

const sanitiseObject = (v: unknown, maxLen = 40_000) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const s = JSON.stringify(v);
  return s.length > maxLen ? {} : JSON.parse(s);
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, reason: "Method not allowed" }, 405);
  const who = await caller(req);
  if (!who) return json({ ok: false, reason: "Sign in to create a spotlight." }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ ok: false, reason: "Invalid request." }, 400); }
  const action = body.action as Action;
  if (!(action in LIMITS)) return json({ ok: false, reason: "Unknown action." }, 400);

  if (action === "video" || action === "image") {
    // The post's own video file, for the MP4 being made on the person's device. Passed straight through:
    // nothing is stored. Only Instagram's media hosts, so this cannot be used to fetch anything else.
    let u: URL;
    try { u = new URL(typeof body.url === "string" ? body.url : ""); } catch { return json({ ok: false, reason: "Invalid video link." }, 400); }
    if (u.protocol !== "https:" || !IG_MEDIA_HOST.test(u.hostname)) return json({ ok: false, reason: "Only a business’s own Instagram media can be fetched." }, 400);
    const allowance = await spend(who.id, action, who.staff);
    if (!allowance.ok) return json({ ok: false, reason: allowance.message, limit: true });
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 45_000);
    try {
      const res = await fetch(u.href, { signal: ctl.signal, redirect: "follow" });
      const final = new URL(res.url || u.href);
      if (final.protocol !== "https:" || !IG_MEDIA_HOST.test(final.hostname)) return json({ ok: false, reason: "The video moved somewhere NowOpen will not read." }, 502);
      if (!res.ok || !res.body) return json({ ok: false, reason: `Instagram answered ${res.status}; the link may have expired. Search the business again.` }, 502);
      const size = Number(res.headers.get("content-length") ?? 0);
      if (size > (action === "image" ? IMAGE_MAX_BYTES : VIDEO_MAX_BYTES)) return json({ ok: false, reason: "That file is too large to add." }, 413);
      return new Response(res.body, { headers: { ...corsHeaders, "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    } catch (e) {
      return json({ ok: false, reason: (e as Error)?.name === "AbortError" ? "Instagram took too long to send the video." : "The video could not be fetched." }, 502);
    } finally {
      clearTimeout(timer);
    }
  }

  if (action === "find") {
    // Instagram cannot be searched by name, so likely usernames are checked live; only real accounts come back.
    const q = typeof body.q === "string" ? body.q.slice(0, 80) : "";
    const candidates = handleCandidates(q);
    if (!candidates.length) return json({ ok: true, accounts: [] });
    const allowance = await spend(who.id, "find", who.staff);
    if (!allowance.ok) return json({ ok: false, reason: allowance.message, limit: true });
    const results = await Promise.all(candidates.map((h) => lookupInstagramBusiness(h, undefined, undefined, { mediaLimit: 1 })));
    const accounts = results.flatMap((r) => r.ok ? [{
      handle: r.profile.username.toLowerCase(), name: r.profile.name, biography: (r.profile.biography ?? "").slice(0, 160),
      followersCount: r.profile.followersCount, profilePictureUrl: r.profile.profilePictureUrl, website: r.profile.website,
    }] : []);
    const busy = !accounts.length && results.some((r) => !r.ok && (r.reason === "rate_limited" || r.reason === "error"));
    return json({ ok: true, accounts, checked: candidates, busy, left: allowance.left });
  }

  if (action === "research") {
    if (!body.handle && !body.website && !body.businessId) return json({ ok: false, reason: "Give a business, an @handle or a website." }, 400);
    const allowance = await spend(who.id, "research", who.staff);
    if (!allowance.ok) return json({ ok: false, reason: allowance.message, limit: true });
    const r = await research(body);
    const owner = r.owner && r.listingOwnerId === who.id;
    return json({ ok: true, listing: r.listing, owner, instagram: r.instagram, website: r.website, problems: r.problems, left: allowance.left });
  }

  if (action === "write") {
    const facts = sanitiseFacts(body.facts);
    if (!facts.name) return json({ ok: false, reason: "A business name is needed before anything can be written." }, 400);
    const allowance = await spend(who.id, "write", who.staff);
    if (!allowance.ok) return json({ ok: false, reason: allowance.message, limit: true });
    const outcome = await runAgent(SPOTLIGHT_SYSTEM, [{ role: "user", content: spotlightUserPrompt(facts, null, null) }], [], undefined, { maxTokens: SPOTLIGHT_MAX_TOKENS });
    if (!outcome.ok) return json({ ok: false, reason: outcome.reason === "rate_limited" ? "The writer is busy; plain copy is shown instead." : "The writer did not answer; plain copy is shown instead.", fallback: true });
    return json({ ok: true, text: outcome.text, left: allowance.left });
  }

  // request
  const s = sanitiseObject(body.spotlight);
  const title = String(s.title ?? "").slice(0, 120).trim() || "Spotlight request";
  const businessId = typeof s.businessId === "string" && UUID.test(s.businessId) ? s.businessId : null;
  const handle = normalizeHandle(typeof s.instagramHandle === "string" ? s.instagramHandle : null);
  const media = Array.isArray(s.media)
    ? (s.media as Array<Record<string, unknown>>).filter((m) => (m.provenance === "platform_link" || m.provenance === "listing") && !m.storagePath && !String(m.url ?? "").startsWith("data:")).slice(0, 6)
    : [];
  const allowance = await spend(who.id, "request", who.staff);
  if (!allowance.ok) return json({ ok: false, reason: allowance.message, limit: true });
  const id = crypto.randomUUID();
  const { error } = await service.from("spotlight_projects").insert({
    id, title, status: "needs_review", business_id: businessId, instagram_handle: handle,
    website_url: typeof s.websiteUrl === "string" ? s.websiteUrl.slice(0, 300) : null,
    facts: sanitiseObject(s.facts), copy: sanitiseObject(s.copy), media,
    design: { headlineFace: "editorial", showClaimCta: true, publicRequest: { userId: who.id, email: who.email, at: new Date().toISOString() } },
    created_by: who.id,
  });
  if (error) return json({ ok: false, reason: "The request could not be filed. Try again shortly." }, 500);
  const { error: evErr } = await service.from("spotlight_events").insert({ project_id: id, actor_id: who.id, action: "public_request", detail: { title, handle, businessId } });
  return json({ ok: true, id, left: allowance.left, logError: evErr?.message ?? null });
});
