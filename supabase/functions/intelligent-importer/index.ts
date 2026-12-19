/**
 * intelligent-importer: admin pastes a link or a whole website; this finds the
 * pages worth reading, works out what each one is, and routes it into the
 * module that already exists for it:
 *
 *   advertising placement -> promote_url_imports (the Promote URL-import
 *                            worker extracts it, grounded in the page)
 *   company / vendor      -> radar_candidates (the existing business review)
 *   service offer         -> importer_pages.service_draft (admin approves it
 *                            into business_services)
 *   product               -> counted only (no product marketplace yet)
 *
 * Callers: an admin (JWT + is_admin) or pg_cron's tick_importer
 * (x-automation-key == AUTOMATION_SECRET). Fails closed.
 *
 * The crawler rules (design 5.3). extract-page stays "one page, never a
 * crawler"; this is a separate, bounded exception:
 *   - same registrable site only; never off-site
 *   - robots.txt honoured. 404 = no rules; any other failure to read it is a
 *     refusal (the site's wishes are unknown)
 *   - sitemap first, then pagination and listing links, depth <= 2
 *   - page cap per job (150 default, 500 max)
 *   - one request at a time per site, >= 3 s apart, 12 s timeout, size cap
 *     (fetchBusinessPage: SSRF guard, redirects re-checked)
 *   - three 401/403/429 answers stop the job: "blocked, ask for a feed"
 *   - no logins, cookies, forms, JavaScript or CAPTCHA handling
 *
 * Body:
 *   {"action":"start","url":"https://...","mode":"site"|"urls","urls":[...],"name":"...","page_cap":150}
 *   {"action":"work"}            (cron, or the page's "continue" button)
 */

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { fetchBusinessPage, htmlToText } from "../_shared/enrichment/safeFetch.ts";
import { assertSafeToFetch } from "../_shared/discovery/safeUrl.ts";
import { robotsAllowUrl } from "../_shared/discovery/robots.ts";
import { anchorsOf } from "../_shared/discovery/officialWebsite.ts";
import { resolveProviders } from "../_shared/llm.ts";
import { taskAgent } from "../_shared/nowopenAi.ts";
import { readStructured } from "../_shared/promoteExtract.ts";
import { processQueued as extractPlacements } from "../_shared/promoteUrlWorker.ts";
import {
  buildClassifyMessage, buildClassifyPrompt, buildServicePrompt, canonicalUrl, classifyStructured, groundService,
  ldTypes, linkAllowed, linksToFollow, MAX_DEPTH, needsChoice, parseClassification, parseSitemap,
  rankSitemapUrls, siteDomain, sitemapsFromRobots, type Classification, type PageSignals,
} from "../_shared/importer.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const DAILY_AI_CAP = Number(Deno.env.get("IMPORTER_DAILY_AI_CAP") ?? "300");
const UA = "NowOpenAfricaImporter";
const TIME_BUDGET_MS = 120_000;
const SAME_SITE_GAP_MS = 3000;
const PAGES_PER_PASS = 40;
const MAX_CHILD_SITEMAPS = 5;
const PAGE_TEXT_CHARS = 20_000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name, x-automation-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function asCaller(auth: string): SupabaseClient {
  return createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
}

async function adminClient(req: Request): Promise<SupabaseClient | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const c = asCaller(auth);
  const { data: u, error: ue } = await c.auth.getUser();
  if (ue || !u.user) return null;
  const { data, error } = await c.rpc("is_admin");
  return !error && data === true ? c : null;
}

/* ── per-site politeness ─────────────────────────────────────────────────── */

const lastHit = new Map<string, number>();
async function politeFetch(url: string, timeoutMs = 12000) {
  const site = siteDomain(url);
  const wait = (lastHit.get(site) ?? 0) + SAME_SITE_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(site, Date.now());
  return fetchBusinessPage(url, timeoutMs);
}

type RobotsRead = { status: "allowed" | "none" | "unreadable"; body: string | null };
const robotsCache = new Map<string, RobotsRead>();

/** 404 = no rules. Anything else that is not a readable file = refusal. */
async function readRobots(origin: string): Promise<RobotsRead> {
  const hit = robotsCache.get(origin);
  if (hit) return hit;
  let out: RobotsRead;
  try {
    const safe = assertSafeToFetch(`${origin}/robots.txt`);
    const site = siteDomain(safe);
    const wait = (lastHit.get(site) ?? 0) + SAME_SITE_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(site, Date.now());
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(safe, { redirect: "follow", signal: ctl.signal, headers: { "User-Agent": `${UA}/1.0 (+https://www.nowopenafrica.com)` } });
    clearTimeout(t);
    if (res.status === 404 || res.status === 410) { await res.body?.cancel(); out = { status: "none", body: null }; }
    else if (res.ok) out = { status: "allowed", body: (await res.text()).slice(0, 200_000) };
    else { await res.body?.cancel(); out = { status: "unreadable", body: null }; }
  } catch {
    out = { status: "unreadable", body: null };
  }
  robotsCache.set(origin, out);
  return out;
}

function robotsAllows(r: RobotsRead, url: string): boolean {
  if (r.status === "unreadable") return false;
  if (!r.body) return true;
  return robotsAllowUrl(r.body, url, UA).allow;
}

/* ── AI budget ───────────────────────────────────────────────────────────── */

let aiUsed: number | null = null;
async function aiAllowed(): Promise<boolean> {
  if (resolveProviders().length === 0) return false;
  if (aiUsed === null) {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count } = await db.from("importer_pages").select("id", { count: "exact", head: true })
      .not("ai_provider", "is", null).gte("processed_at", since);
    aiUsed = count ?? 0;
  }
  return aiUsed < DAILY_AI_CAP;
}

/* ── discovery ───────────────────────────────────────────────────────────── */

interface Job { id: string; source_id: string; mode: string; status: string; page_cap: number }
interface Source { id: string; domain: string; name: string; include_patterns: string[]; exclude_patterns: string[]; business_id: string | null }

async function source(id: string): Promise<Source> {
  const { data, error } = await db.from("importer_sources")
    .select("id, domain, name, include_patterns, exclude_patterns, business_id").eq("id", id).single();
  if (error) throw new Error(`source ${id}: ${error.message}`);
  return data as Source;
}

async function pageCount(jobId: string): Promise<number> {
  const { count } = await db.from("importer_pages").select("id", { count: "exact", head: true }).eq("job_id", jobId);
  return count ?? 0;
}

async function enqueue(job: Job, src: Source, urls: { url: string; via: string; depth: number }[]): Promise<number> {
  const room = job.page_cap - await pageCount(job.id);
  if (room <= 0 || urls.length === 0) return 0;
  const rows = urls.slice(0, room).map((u) => ({
    job_id: job.id, source_id: src.id, url: u.url.slice(0, 2000), canonical_url: canonicalUrl(u.url),
    depth: u.depth, found_via: u.via,
  }));
  const { data, error } = await db.from("importer_pages").upsert(rows, { onConflict: "job_id,canonical_url", ignoreDuplicates: true }).select("id");
  if (error) console.error("importer: enqueue failed", error.message);
  return data?.length ?? 0;
}

async function finishJob(jobId: string, status: "done" | "failed", message: string | null) {
  await db.from("importer_jobs").update({ status, message, finished_at: new Date().toISOString() }).eq("id", jobId);
}

async function discover(job: Job) {
  const src = await source(job.source_id);
  const origin = `https://${src.domain}`;
  let robots = await readRobots(origin);
  if (robots.status === "unreadable") robots = await readRobots(`https://www.${src.domain}`);
  await db.from("importer_sources").update({ robots_status: robots.status === "allowed" ? "allowed" : robots.status, robots_checked_at: new Date().toISOString() }).eq("id", src.id);

  if (robots.status === "unreadable") {
    await db.from("importer_pages").update({ status: "blocked", error: "robots.txt could not be read, so the site's wishes are unknown." })
      .eq("job_id", job.id).eq("status", "queued");
    await finishJob(job.id, "failed", "The site's robots.txt could not be read. NowOpen does not import a site whose wishes are unknown: ask the vendor for a feed or a file.");
    return;
  }

  // Sitemaps: from robots.txt, else the usual places.
  const candidates = sitemapsFromRobots(robots.body).filter((u) => siteDomain(u) === src.domain);
  if (candidates.length === 0) candidates.push(`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`);
  const found: string[] = [];
  const queue = [...new Set(candidates)];
  let children = 0;
  while (queue.length && found.length < job.page_cap * 4) {
    const sm = queue.shift()!;
    if (!robotsAllows(robots, sm)) continue;
    const r = await politeFetch(sm, 12000);
    if (!r.ok) continue;
    const parsed = parseSitemap(r.html);
    found.push(...parsed.urls);
    for (const child of parsed.sitemaps) {
      if (children >= MAX_CHILD_SITEMAPS || siteDomain(child) !== src.domain) continue;
      children++;
      queue.push(child);
    }
  }
  const ranked = rankSitemapUrls(found.filter((u) => robotsAllows(robots, u)), src.domain, src.include_patterns, src.exclude_patterns, job.page_cap);
  const added = await enqueue(job, src, ranked.map((u) => ({ url: u, via: "sitemap", depth: 1 })));
  await db.from("importer_jobs").update({
    status: "processing",
    message: found.length ? `Sitemap: ${found.length} links, ${added} queued.` : "No sitemap; following links from the start page.",
  }).eq("id", job.id);
}

/* ── classification and routing ──────────────────────────────────────────── */

async function classify(page: { id: string }, signals: PageSignals): Promise<{ c: Classification | null; structured: Classification | null; ai?: { provider?: string; model?: string } }> {
  const structured = classifyStructured(signals);
  if (structured && structured.confidence >= 0.8) return { c: structured, structured };
  if (!(await aiAllowed())) return { c: structured, structured };
  const out = await taskAgent("importer.classify", { ref: page.id })(
    buildClassifyPrompt(), [{ role: "user", content: buildClassifyMessage(signals) }], [], undefined, { maxTokens: 600 });
  if (!out.ok) return { c: structured, structured };
  aiUsed = (aiUsed ?? 0) + 1;
  const ai = parseClassification(out.text);
  return { c: ai ?? structured, structured, ai: { provider: out.provider, model: out.model } };
}

async function routeBusiness(pageId: string, src: Source, url: string, html: string, title: string, text: string): Promise<string | null> {
  const st = readStructured(html, url);
  const name = (src.name && src.name !== src.domain ? src.name : null) ?? st.title ?? title;
  if (!name) return null;
  const phone = text.match(/(\+?\d[\d\s-]{8,16}\d)/)?.[1] ?? null;
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? null;
  const row = {
    source_key: "intelligent_importer",
    source_record_id: src.domain,
    source_url: url,
    name: name.slice(0, 200),
    city: st.locality ?? null,
    address: st.street ?? null,
    phone, email,
    website: `https://${src.domain}`,
    latitude: st.latitude ?? null,
    longitude: st.longitude ?? null,
    description: (st.description ?? null)?.slice(0, 1000) ?? null,
    domain: src.domain,
    confidence: 60,
    status: "review",
  };
  const { data: existing } = await db.from("radar_candidates").select("id").eq("source_key", "intelligent_importer").eq("source_record_id", src.domain).maybeSingle();
  if (existing?.id) return existing.id as string;
  const { data, error } = await db.from("radar_candidates").insert(row).select("id").single();
  if (error) { console.error("importer: radar insert", pageId, error.message); return null; }
  return data.id as string;
}

async function routeService(pageId: string, text: string, title: string) {
  if (!(await aiAllowed())) return groundService(null, text, title);
  const out = await taskAgent("importer.extract_service", { ref: pageId })(
    buildServicePrompt(), [{ role: "user", content: `<page_title>${title}</page_title>\n<page_text>\n${text.slice(0, 5000)}\n</page_text>` }],
    [], undefined, { maxTokens: 800 });
  if (out.ok) aiUsed = (aiUsed ?? 0) + 1;
  return groundService(out.ok ? out.text : null, text, title);
}

interface PageRow { id: string; job_id: string; source_id: string; url: string; depth: number; attempts: number; status: string; module: string | null; classify_basis: string | null; page_html: string | null; page_text: string | null; final_url: string | null; title: string | null }

/** Route a fetched page whose module is known. */
async function route(p: PageRow, src: Source, html: string, text: string, title: string, finalUrl: string): Promise<Record<string, unknown>> {
  switch (p.module) {
    case "promote": {
      // A pass can die after queuing the draft but before marking the page
      // routed; the next pass must reuse that draft, not queue a second one
      // (unique index promote_url_imports_importer_page_uniq backs this up).
      const existing = async () => (await db.from("promote_url_imports").select("id").eq("importer_page_id", p.id).maybeSingle()).data?.id as string | undefined;
      let id = await existing();
      if (!id) {
        const { data, error } = await db.from("promote_url_imports").insert({
          batch_id: p.job_id, url: finalUrl.slice(0, 2000), domain: src.domain, status: "queued", importer_page_id: p.id,
        }).select("id").single();
        if (error && error.code === "23505") id = await existing();
        else if (error) return { status: "failed", error: `Could not queue the placement: ${error.message}` };
        else id = data.id;
      }
      return { status: "routed", promote_import_id: id, page_html: html, page_text: text };
    }
    case "business": {
      const id = await routeBusiness(p.id, src, finalUrl, html, title, text);
      return id ? { status: "routed", radar_candidate_id: id, page_html: null } : { status: "failed", error: "No business name on the page." };
    }
    case "service": {
      const d = await routeService(p.id, text, title);
      return d ? { status: "routed", service_draft: d, page_html: null } : { status: "skipped", error: "No service named on the page.", page_html: null };
    }
    case "product":
      return { status: "routed", page_html: null, error: "Products are counted only: NowOpen has no product marketplace yet." };
    default:
      return { status: "skipped", page_html: null };
  }
}

async function processPage(p: PageRow, job: Job, src: Source, blocks: Map<string, number>): Promise<void> {
  // A page the admin routed by hand: route from the stored copy.
  if (p.status === "fetched" && p.module && p.page_html && p.page_text) {
    const patch = await route(p, src, p.page_html, p.page_text, p.title ?? "", p.final_url ?? p.url);
    await db.from("importer_pages").update({ ...patch, processed_at: new Date().toISOString() }).eq("id", p.id);
    return;
  }

  await db.from("importer_pages").update({ status: "fetching", attempts: p.attempts + 1 }).eq("id", p.id);
  let origin: string;
  try { origin = new URL(p.url).origin; } catch { await db.from("importer_pages").update({ status: "failed", error: "Not a web address." }).eq("id", p.id); return; }
  const robots = await readRobots(origin);
  if (!robotsAllows(robots, p.url)) {
    await db.from("importer_pages").update({
      status: "blocked", processed_at: new Date().toISOString(),
      error: robots.status === "unreadable" ? "robots.txt could not be read: the site's wishes are unknown." : "robots.txt asks automated readers not to open this page.",
    }).eq("id", p.id);
    return;
  }

  const page = await politeFetch(p.url, 12000);
  if (!page.ok) {
    const blocked = /robots|http (401|403|429)/.test(page.reason);
    if (blocked) blocks.set(job.id, (blocks.get(job.id) ?? 0) + 1);
    await db.from("importer_pages").update({
      status: blocked ? "blocked" : "failed", processed_at: new Date().toISOString(),
      error: blocked ? `The site refused automated access (${page.reason}). NowOpen does not work round that.` : `Could not read the page: ${page.reason}.`,
    }).eq("id", p.id);
    return;
  }

  const html = page.html;
  const text = page.text.length >= 200 ? page.text : htmlToText(html, PAGE_TEXT_CHARS);
  const st = readStructured(html, page.finalUrl);
  const title = (st.title ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "").trim().slice(0, 300);
  const hrefs = anchorsOf(html, page.finalUrl).map((a) => a.href);
  const follow = (job.mode === "site" || job.mode === "sync") && p.depth < MAX_DEPTH
    ? linksToFollow(hrefs, page.finalUrl, src.domain, src.include_patterns, src.exclude_patterns) : [];
  const listingLinks = linksToFollow(hrefs, page.finalUrl, src.domain, src.include_patterns, src.exclude_patterns, 500).filter((l) => l.via === "link").length;
  if (follow.length) {
    await enqueue(job, src, follow.filter((l) => robotsAllows(robots, l.url)).map((l) => ({ url: l.url, via: l.via, depth: p.depth + 1 })));
  }

  const signals: PageSignals = { url: page.finalUrl, title, text, ldTypes: ldTypes(html), listingLinks };
  const { c, structured, ai } = await classify(p, signals);
  const choose = needsChoice(c, structured);
  const base: Record<string, unknown> = {
    final_url: page.finalUrl, title, structured: { ld_types: signals.ldTypes, images: st.images.slice(0, 8), reason: c?.reason ?? null },
    kind: c?.kind ?? null, module: c?.module ?? null, category: c?.category ?? null,
    confidence: c ? Number(c.confidence.toFixed(3)) : null, classify_basis: c?.basis ?? null,
    needs_choice: choose, ai_provider: ai?.provider ?? null, ai_model: ai?.model ?? null,
    processed_at: new Date().toISOString(), error: null,
  };

  if (choose) {
    // Keep the copy so routing needs no second request once the admin picks.
    await db.from("importer_pages").update({
      ...base, status: "fetched", page_html: html.slice(0, 200_000), page_text: text.slice(0, PAGE_TEXT_CHARS),
      error: c ? null : "Could not tell what this page is (no AI budget, or the page does not say). Pick a module.",
    }).eq("id", p.id);
    return;
  }
  if (c!.kind === "collection" || c!.kind === "other" || c!.module === "none") {
    await db.from("importer_pages").update({ ...base, status: "skipped", page_html: null }).eq("id", p.id);
    return;
  }
  const patch = await route({ ...p, module: c!.module }, src, html.slice(0, 200_000), text.slice(0, PAGE_TEXT_CHARS), title, page.finalUrl);
  await db.from("importer_pages").update({ ...base, ...patch }).eq("id", p.id);
}

async function work(budgetMs = TIME_BUDGET_MS) {
  const started = Date.now();
  const left = () => budgetMs - (Date.now() - started);

  const { data: jobs } = await db.from("importer_jobs").select("id, source_id, mode, status, page_cap")
    .in("status", ["queued", "discovering", "processing"]).order("created_at");
  const all = (jobs ?? []) as Job[];

  for (const job of all.filter((j) => j.status === "discovering" || j.status === "queued")) {
    if (left() < 30_000) return;
    try { await discover(job); job.status = "processing"; }
    catch (e) { await finishJob(job.id, "failed", `Discovery failed: ${String((e as Error)?.message ?? e).slice(0, 200)}`); }
  }

  const active = all.filter((j) => j.status === "processing");
  const jobById = new Map(active.map((j) => [j.id, j]));
  const sources = new Map<string, Source>();
  const blocks = new Map<string, number>();

  while (left() > 20_000 && active.length) {
    const { data: pages } = await db.from("importer_pages")
      .select("id, job_id, source_id, url, depth, attempts, status, module, classify_basis, page_html, page_text, final_url, title")
      .in("job_id", active.map((j) => j.id))
      .or("status.eq.queued,and(status.eq.fetched,needs_choice.eq.false,module.not.is.null)")
      .order("depth").order("created_at").limit(PAGES_PER_PASS);
    const batch = (pages ?? []) as PageRow[];
    if (batch.length === 0) break;
    for (const p of batch) {
      if (left() < 20_000) break;
      const job = jobById.get(p.job_id)!;
      if ((blocks.get(job.id) ?? 0) >= 3) continue;
      if (!sources.has(p.source_id)) sources.set(p.source_id, await source(p.source_id));
      try { await processPage(p, job, sources.get(p.source_id)!, blocks); }
      catch (e) {
        await db.from("importer_pages").update({ status: "failed", error: `Unexpected error: ${String((e as Error)?.message ?? e).slice(0, 200)}` }).eq("id", p.id);
      }
    }
    if (batch.every((p) => (blocks.get(p.job_id) ?? 0) >= 3)) break;
  }

  // Placement drafts: the Promote worker extracts them from the stored copies.
  // Every running job, not only those whose pages were read in this pass:
  // once all pages are read, later passes exist only to extract.
  if (left() > 25_000) {
    for (const { id } of active) {
      if (left() < 25_000) break;
      await extractPlacements({ batchId: id }, Math.max(10_000, left() - 15_000));
    }
  }

  // Jobs blocked by the site, or with nothing left, are finished.
  for (const job of active) {
    if ((blocks.get(job.id) ?? 0) >= 3) {
      await db.from("importer_pages").update({ status: "skipped", error: "Job stopped: the site refused automated access.", page_html: null })
        .eq("job_id", job.id).eq("status", "queued");
      await finishJob(job.id, "failed", "The site refused automated access three times. Ask the vendor for a feed or a file.");
      await db.from("importer_sources").update({ notes: "Blocked automated reading; ask for a feed." }).eq("id", job.source_id);
      continue;
    }
    const { count } = await db.from("importer_pages").select("id", { count: "exact", head: true })
      .eq("job_id", job.id).or("status.in.(queued,fetching),and(status.eq.fetched,needs_choice.eq.false,module.not.is.null)");
    const { count: drafts } = await db.from("promote_url_imports").select("id", { count: "exact", head: true })
      .eq("batch_id", job.id).in("status", ["queued", "fetching"]);
    if ((count ?? 0) === 0 && (drafts ?? 0) === 0) {
      await finishJob(job.id, "done", "Finished. Review the drafts below.");
    }
  }
}

function background(p: Promise<unknown>) {
  const guarded = p.catch((e) => console.error("intelligent-importer background:", e));
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(guarded);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const automationKey = req.headers.get("x-automation-key");
  let caller: SupabaseClient | null = null;
  let automation = false;
  if (automationKey !== null) {
    if (!AUTOMATION_SECRET) return json({ error: "AUTOMATION_SECRET is not set." }, 503);
    automation = automationKey === AUTOMATION_SECRET;
  } else {
    caller = await adminClient(req);
  }
  if (!automation && !caller) return json({ error: "Admins only" }, 403);

  try {
    const body = await req.json().catch(() => ({})) as {
      action?: string; url?: string; urls?: unknown; mode?: string; name?: string; page_cap?: number;
    };

    if (body.action === "work") {
      background(work());
      return json({ ok: true });
    }

    if (body.action === "start") {
      if (!caller) return json({ error: "Starting an import is for admins" }, 403);
      const urls = (Array.isArray(body.urls) ? body.urls.map(String) : [])
        .concat(body.url ? [String(body.url)] : [])
        .map((u) => u.trim()).filter(Boolean)
        .map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`));
      if (urls.length === 0) return json({ error: "Paste a website or a link." }, 400);
      for (const u of urls) {
        try { assertSafeToFetch(u); } catch { return json({ error: `Not a public web address: ${u.slice(0, 200)}` }, 400); }
      }
      const domains = [...new Set(urls.map(siteDomain))];
      if (domains.length !== 1) return json({ error: "One website at a time: these links are on different sites." }, 400);
      const mode = body.mode === "urls" ? "urls" : "site";

      const { data: sourceId, error: se } = await caller.rpc("importer_upsert_source", { p_url: urls[0], p_name: body.name ?? null });
      if (se) return json({ error: se.message }, 400);
      const keep = urls.filter((u) => linkAllowed(u, domains[0]) || mode === "site");
      const { data: jobId, error: je } = await caller.rpc("importer_start_job", {
        p_source_id: sourceId, p_mode: mode, p_urls: keep.length ? keep : urls,
        p_page_cap: typeof body.page_cap === "number" ? body.page_cap : null,
      });
      if (je) return json({ error: je.message, source_id: sourceId }, 400);
      background(work());
      return json({ source_id: sourceId, job_id: jobId });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e).slice(0, 300) }, 500);
  }
});
