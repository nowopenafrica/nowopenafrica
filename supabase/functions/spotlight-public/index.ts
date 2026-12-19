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
import { research } from "../_shared/spotlightResearch.ts";
import { fileFromSearch } from "../_shared/spotlightFiling.ts";
import { hasContact, ownWordsFacts, type IgResult, type ListingRow, type PageResult } from "../_shared/spotlight/facts.ts";
import { PATIENT_RETRY } from "../_shared/llm.ts";
import { taskAgent } from "../_shared/nowopenAi.ts";
import { handleCandidates } from "../_shared/spotlightHandles.ts";
import { noteSearchFinds } from "../_shared/instagramLeads.ts";
import { webFind } from "../_shared/webFind.ts";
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
const LIMITS = { find: 25, web: 10, research: 5, write: 10, request: 3, video: 15, image: 80 } as const;
type Action = keyof typeof LIMITS;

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
    return { ok: false, message: `You have used today’s ${LIMITS[action]} ${action === "find" ? "Instagram searches" : action === "web" ? "web searches" : action === "video" ? "video downloads" : action === "image" ? "image fetches" : action === "research" ? "spotlight lookups" : action === "write" ? "AI writes" : "feature requests"}. It resets at midnight UTC.` };
  }
  const { error: upErr } = await service.from("rate_limit_buckets").upsert(
    { scope, subject: userId, window_start, hits: hits + 1 }, { onConflict: "scope,subject,window_start" },
  );
  if (upErr) return { ok: false, message: "The daily allowance could not be recorded. Try again shortly." };
  return { ok: true, left: LIMITS[action] - hits - 1 };
}

const sanitiseObject = (v: unknown, maxLen = 40_000) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const s = JSON.stringify(v);
  return s.length > maxLen ? {} : JSON.parse(s);
};

/**
 * The same look-up Spotlight Studio gets. When the first read finds no phone,
 * WhatsApp, email or hours, read once more with EVERY source it discovered
 * (the listing, the Instagram handle and the website together), as Studio's
 * "Fetch contact details" does, and keep whichever read of each source
 * worked. Then add any contacts the WhatsApp contact finder has already
 * recorded for the listing. One allowance is spent, not two.
 */
async function researchWithContacts(body: Record<string, unknown>) {
  const first = await research(service, body);
  let { listing, instagram, website, problems, owner, listingOwnerId } = first;
  const contactsOf = () => ownWordsFacts({
    instagram: instagram as IgResult | null, website: website as PageResult | null, listing: listing as unknown as ListingRow | null,
  });

  if (!hasContact(contactsOf())) {
    const igWebsite = (instagram as { profile?: { website?: string | null } } | null)?.profile?.website ?? null;
    const sources: Record<string, unknown> = {
      businessId: (listing as { id?: string } | null)?.id ?? body.businessId,
      handle: first.handle || body.handle,
      website: (website as { url?: string } | null)?.url ?? igWebsite ?? (listing as { website?: string | null } | null)?.website ?? body.website,
    };
    const learned = (sources.businessId && !body.businessId) || (sources.handle && !body.handle) || (sources.website && !body.website);
    const igFailed = !!sources.handle && !(instagram as { ok?: boolean } | null)?.ok;
    if (learned || igFailed) {
      const second = await research(service, sources);
      if (!(instagram as { ok?: boolean } | null)?.ok && second.instagram) instagram = second.instagram;
      if (!(website as { ok?: boolean } | null)?.ok && second.website) website = second.website;
      if (!listing && second.listing) { listing = second.listing; owner = second.owner; listingOwnerId = second.listingOwnerId; }
      problems = [...new Set([...problems, ...second.problems])];
    }
  }

  let findings: unknown[] = [];
  const id = (listing as { id?: string } | null)?.id;
  if (id) {
    const { data, error } = await service.from("business_contact_findings")
      .select("kind, value, wa_id, source, source_url").eq("business_id", id).limit(20);
    if (!error) {
      findings = (data ?? []).map((f) => ({ kind: f.kind, value: f.value, waId: f.wa_id, source: f.source, sourceUrl: f.source_url }));
    }
  }
  return { listing, instagram, website, problems, owner, listingOwnerId, findings };
}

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
    // Accounts not on NowOpen become Autopilot leads; the Instagram Autopilot files them into the Review queue.
    const leads = await noteSearchFinds(service, accounts.filter((a) => (a.name ?? "").trim()).map((a) => a.handle), q, "spotlight")
      .catch(() => ({ status: {} as Record<string, string> }));
    const withStatus = accounts.map((a) => ({ ...a, status: leads.status[a.handle] ?? null }));
    return json({ ok: true, accounts: withStatus, checked: candidates, busy, left: allowance.left });
  }

  if (action === "web") {
    // The same search across the open web; new businesses go to the Review queue (see _shared/webFind.ts).
    const q = typeof body.q === "string" ? body.q.slice(0, 120).trim() : "";
    if (q.length < 2) return json({ ok: true, results: [] });
    const allowance = await spend(who.id, "web", who.staff);
    if (!allowance.ok) return json({ ok: false, reason: allowance.message, limit: true });
    const r = await webFind(service, q, { id: who.id, staff: who.staff }, "spotlight");
    return json({ ok: r.ok, results: r.results, problem: r.problem, reason: r.problem, cached: r.cached, left: allowance.left });
  }

  if (action === "research") {
    if (!body.handle && !body.website && !body.businessId) return json({ ok: false, reason: "Give a business, an @handle or a website." }, 400);
    const allowance = await spend(who.id, "research", who.staff);
    if (!allowance.ok) return json({ ok: false, reason: allowance.message, limit: true });
    const r = await researchWithContacts(body);
    const owner = r.owner && r.listingOwnerId === who.id;
    // Not on NowOpen yet: file it in the Review queue for a person to approve (never published from here).
    const filed = r.listing ? null : await fileFromSearch(service, r, { id: who.id, staff: who.staff }).catch(() => null);
    return json({
      ok: true, listing: r.listing, owner, instagram: r.instagram, website: r.website, problems: r.problems,
      findings: r.findings, filed, left: allowance.left,
    });
  }

  if (action === "write") {
    const facts = sanitiseFacts(body.facts);
    if (!facts.name) return json({ ok: false, reason: "A business name is needed before anything can be written." }, 400);
    const allowance = await spend(who.id, "write", who.staff);
    if (!allowance.ok) return json({ ok: false, reason: allowance.message, limit: true });
    const outcome = await taskAgent("media.spotlight_public")(SPOTLIGHT_SYSTEM, [{ role: "user", content: spotlightUserPrompt(facts, null, null) }], [], undefined, { maxTokens: SPOTLIGHT_MAX_TOKENS, retry: PATIENT_RETRY });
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
