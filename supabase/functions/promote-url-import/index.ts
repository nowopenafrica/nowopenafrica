/**
 * promote-url-import: admin pastes placement page links; this fetches each
 * page politely, reads its structured data, asks the model to copy facts out
 * of it, keeps only the facts the page supports, and leaves a draft for an
 * admin in public.promote_url_imports.
 *
 * Admins only (their JWT; is_admin checked). Nothing here creates a
 * placement: drafts reach advertisements only through
 * promote_url_imports_to_run (a source linked to a media owner) and then
 * promote_apply_run (pending_review).
 *
 * Polite and safe:
 *   - public http(s) hosts only; private, link-local and metadata addresses
 *     refused, redirects checked (fetchBusinessPage)
 *   - robots.txt rules for our user agent are honoured, path by path
 *   - a site that answers 401 / 403 / 429 is reported as blocked; nothing
 *     tries to get round it
 *   - one request at a time per domain, with a gap
 *   - a link imported in the last 24 hours is reused, not fetched again
 *
 * Asynchronous: "import" records each link as queued and answers at once;
 * the work continues in the background (EdgeRuntime.waitUntil) inside a time
 * budget. Links not reached stay queued; "process" continues them, and
 * "retry" re-queues failed or blocked ones. Rows stuck in "fetching" for more
 * than 5 minutes are re-queued by the next call.
 *
 * Body:
 *   {"action":"import","urls":["https://..."]}
 *   {"action":"process","batch_id":"<uuid>"}       (or no batch_id: all queued)
 *   {"action":"retry","ids":["<uuid>", ...]}
 */

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { fetchBusinessPage } from "../_shared/enrichment/safeFetch.ts";
import { robotsAllowUrl } from "../_shared/discovery/robots.ts";
import { PATIENT_RETRY, resolveProviders, runAgent } from "../_shared/llm.ts";
import {
  buildDraft, buildPageMessage, buildPrompt, domainOf, groundExtraction, overallConfidence, parseModelJson,
  parseUrlList, readStructured, MAX_URLS_PER_BATCH,
} from "../_shared/promoteExtract.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const DAILY_AI_CAP = Number(Deno.env.get("PROMOTE_URL_IMPORT_DAILY_AI_CAP") ?? "200");
const ROBOTS_UA = "NowOpenAfricaPromote";
const TIME_BUDGET_MS = 110_000;
const SAME_DOMAIN_GAP_MS = 1500;
const PAGE_CHARS = 7000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function adminId(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
  const { data: u, error: ue } = await asCaller.auth.getUser();
  if (ue || !u.user) return null;
  const { data, error } = await asCaller.rpc("is_admin");
  return !error && data === true ? u.user.id : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface ImportRow { id: string; url: string; domain: string; attempts: number }

let subcatCache: { code: string; name: string }[] | null = null;
async function subcategories(client: SupabaseClient) {
  if (subcatCache) return subcatCache;
  const { data, error } = await client.from("promote_media_subcategories").select("code, name").eq("active", true).order("code");
  if (error) throw new Error(`could not read subcategories: ${error.message}`);
  subcatCache = (data ?? []) as { code: string; name: string }[];
  return subcatCache;
}

async function aiCallsToday(): Promise<number> {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await db.from("promote_url_imports").select("id", { count: "exact", head: true })
    .not("ai_provider", "is", null).gte("processed_at", since);
  return count ?? 0;
}

const robotsCache = new Map<string, string | null>();
async function robotsFor(origin: string): Promise<string | null> {
  if (robotsCache.has(origin)) return robotsCache.get(origin)!;
  const r = await fetchBusinessPage(`${origin}/robots.txt`, 5000);
  const body = r.ok ? r.html : null; // raw body; unreachable or 404 = no objection
  robotsCache.set(origin, body);
  return body;
}

async function finish(id: string, patch: Record<string, unknown>) {
  const { error } = await db.from("promote_url_imports")
    .update({ ...patch, processed_at: new Date().toISOString() }).eq("id", id);
  if (error) console.error("promote-url-import: could not save", id, error.message);
}

async function processOne(row: ImportRow, aiAllowed: boolean): Promise<boolean> {
  await db.from("promote_url_imports").update({ status: "fetching", attempts: row.attempts + 1, error: null }).eq("id", row.id);

  let origin: string;
  try { origin = new URL(row.url).origin; } catch { await finish(row.id, { status: "failed", error: "Not a valid web address." }); return false; }

  const robots = await robotsFor(origin);
  if (robots) {
    const verdict = robotsAllowUrl(robots, row.url, ROBOTS_UA);
    if (!verdict.allow) {
      await finish(row.id, { status: "blocked", error: "The site's robots.txt asks automated readers not to open this page. Ask the provider for a feed or their rate card and upload it instead." });
      return false;
    }
  }

  const page = await fetchBusinessPage(row.url, 12000);
  if (!page.ok) {
    const blocked = /robots|http (401|403|429)/.test(page.reason);
    await finish(row.id, {
      status: blocked ? "blocked" : "failed",
      error: blocked
        ? `The site refused automated access (${page.reason}). NowOpen does not work round that: use the provider's feed, an upload, or enter it by hand.`
        : `Could not read the page: ${page.reason}.`,
    });
    return false;
  }

  const st = readStructured(page.html, page.finalUrl);
  const notes: string[] = [];
  try {
    const asked = new URL(row.url); const got = new URL(page.finalUrl);
    if (asked.hostname.replace(/^www\./, '') !== got.hostname.replace(/^www\./, '') || asked.pathname.replace(/\/$/, '') !== got.pathname.replace(/\/$/, '')) {
      notes.push(`The link redirected to a different page (${got.hostname}${got.pathname}). The listing may have expired: check it is still this placement.`);
    }
  } catch { /* both were parsed before */ }
  const codes = await subcategories(db);
  let model: Record<string, unknown> | null = null;
  let ai: { provider?: string; model?: string; tokens?: number } = {};

  if (aiAllowed && page.text.length >= 200) {
    const outcome = await runAgent(
      buildPrompt(codes),
      [{ role: "user", content: buildPageMessage(page.finalUrl, page.text.slice(0, PAGE_CHARS), st) }],
      [],
      undefined,
      // Reasoning models spend budget before answering (1,200 came back empty
      // elsewhere), but Groq's free tier counts max_tokens against a per-minute
      // token limit: MEASURED 2026-12-13, 12k chars of page + 3,500 was refused
      // as rate_limited on the first call. Nobody is waiting, so retry patiently.
      { maxTokens: 2500, retry: PATIENT_RETRY },
    );
    if (outcome.ok) {
      model = parseModelJson(outcome.text);
      ai = { provider: outcome.provider, model: outcome.model, tokens: outcome.usage ? outcome.usage.inputTokens + outcome.usage.outputTokens : undefined };
      if (!model) notes.push("The AI answer was not valid JSON; only structured data was used.");
    } else {
      notes.push(`AI unavailable (${outcome.reason}${outcome.status ? ` ${outcome.status}` : ""}${outcome.detail ? `: ${String(outcome.detail).slice(0, 220)}` : ""}); only structured data was used.`);
    }
  } else if (!aiAllowed) {
    notes.push(resolveProviders().length === 0 ? "No AI provider is configured." : `Daily AI limit (${DAILY_AI_CAP}) reached.`);
  } else {
    notes.push(`Only ${page.text.length} characters of readable text (the page is probably built with JavaScript).`);
  }

  const x = groundExtraction(model, page.text, st, codes.map((c) => c.code));
  x.notes.unshift(...notes);
  const draft = buildDraft(x, page.finalUrl);

  await finish(row.id, {
    status: "extracted",
    final_url: page.finalUrl,
    page_title: st.title?.slice(0, 300) ?? null,
    extraction: x,
    draft,
    confidence: overallConfidence(x),
    ai_provider: ai.provider ?? null,
    ai_model: ai.model ?? null,
    ai_tokens: ai.tokens ?? null,
  });
  return !!ai.provider;
}

async function processQueued(filter: { batchId?: string; ids?: string[] }) {
  const started = Date.now();
  // Re-queue rows a previous worker left half-done.
  await db.from("promote_url_imports").update({ status: "queued" })
    .eq("status", "fetching").lt("updated_at", new Date(Date.now() - 5 * 60_000).toISOString());

  let q = db.from("promote_url_imports").select("id, url, domain, attempts").eq("status", "queued").order("created_at").limit(MAX_URLS_PER_BATCH * 4);
  if (filter.batchId) q = q.eq("batch_id", filter.batchId);
  if (filter.ids?.length) q = q.in("id", filter.ids);
  const { data, error } = await q;
  if (error) { console.error("promote-url-import: queue read failed", error.message); return; }

  let used = await aiCallsToday();
  const hasAi = resolveProviders().length > 0;
  const lastHit = new Map<string, number>();
  for (const row of (data ?? []) as ImportRow[]) {
    if (Date.now() - started > TIME_BUDGET_MS) break; // the rest stay queued for "process"
    const wait = (lastHit.get(row.domain) ?? 0) + SAME_DOMAIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(row.domain, Date.now());
    try {
      if (await processOne(row, hasAi && used < DAILY_AI_CAP)) used++;
    } catch (e) {
      await finish(row.id, { status: "failed", error: `Unexpected error: ${String((e as Error)?.message ?? e).slice(0, 200)}` });
    }
  }
}

function background(p: Promise<unknown>) {
  const guarded = p.catch((e) => console.error("promote-url-import background:", e));
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(guarded);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const uid = await adminId(req);
    if (!uid) return json({ error: "Admins only" }, 403);
    const body = await req.json().catch(() => ({})) as { action?: string; urls?: unknown; batch_id?: string; ids?: unknown };

    if (body.action === "import") {
      const text = Array.isArray(body.urls) ? body.urls.map(String).join("\n") : String(body.urls ?? "");
      const { urls, rejected } = parseUrlList(text);
      if (urls.length === 0) return json({ error: "No usable links", rejected }, 400);

      const batchId = crypto.randomUUID();
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { data: recent } = await db.from("promote_url_imports").select("id, url, status")
        .in("url", urls).gte("created_at", since).in("status", ["queued", "fetching", "extracted", "staged"]);
      const reuse = new Map(((recent ?? []) as { id: string; url: string; status: string }[]).map((r) => [r.url, r]));

      const fresh = urls.filter((u) => !reuse.has(u)).map((u) => ({ batch_id: batchId, url: u, domain: domainOf(u), created_by: uid }));
      let inserted: { id: string; url: string; status: string }[] = [];
      if (fresh.length) {
        const { data, error } = await db.from("promote_url_imports").insert(fresh).select("id, url, status");
        if (error) return json({ error: `Could not queue the links: ${error.message}` }, 500);
        inserted = data ?? [];
      }
      if (inserted.length) background(processQueued({ batchId }));
      return json({
        batch_id: batchId,
        imports: [
          ...inserted.map((r) => ({ ...r, reused: false })),
          ...[...reuse.values()].map((r) => ({ ...r, reused: true })),
        ],
        rejected,
      });
    }

    if (body.action === "process") {
      background(processQueued({ batchId: typeof body.batch_id === "string" ? body.batch_id : undefined }));
      return json({ ok: true });
    }

    if (body.action === "retry") {
      const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, MAX_URLS_PER_BATCH * 4) : [];
      if (!ids.length) return json({ error: "No imports chosen" }, 400);
      const { data, error } = await db.from("promote_url_imports").update({ status: "queued", error: null })
        .in("id", ids).in("status", ["failed", "blocked"]).select("id");
      if (error) return json({ error: error.message }, 500);
      if (data?.length) background(processQueued({ ids: data.map((r) => r.id) }));
      return json({ requeued: data?.length ?? 0 });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e).slice(0, 300) }, 500);
  }
});
