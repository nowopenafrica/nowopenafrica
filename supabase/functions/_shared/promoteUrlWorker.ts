/**
 * The Promote URL-import worker, shared by promote-url-import (admin pastes
 * links) and intelligent-importer (pages it discovered and routed to Promote).
 *
 * A row with importer_page_id was already fetched by the importer (robots
 * checked there); its stored page text and HTML are used instead of a second
 * request to the vendor, then cleared.
 */

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { fetchBusinessPage } from "./enrichment/safeFetch.ts";
import { robotsAllowUrl } from "./discovery/robots.ts";
import { PATIENT_RETRY, resolveProviders } from "./llm.ts";
import { taskAgent, taskAtDailyCap } from "./nowopenAi.ts";
import { isDailyCapRefusal } from "./aiGateway.ts";

/** The AI task that drafts a placement; capped per Lagos day in ai_task_routes. */
const EXTRACT_TASK = "importer.extract_placement";
import {
  buildDraft, buildPageMessage, buildPrompt, groundExtraction, overallConfidence, parseModelJson,
  readStructured, MAX_URLS_PER_BATCH,
} from "./promoteExtract.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const DAILY_AI_CAP = Number(Deno.env.get("PROMOTE_URL_IMPORT_DAILY_AI_CAP") ?? "200");
const ROBOTS_UA = "NowOpenAfricaPromote";
const TIME_BUDGET_MS = 110_000;
const SAME_DOMAIN_GAP_MS = 1500;
const PAGE_CHARS = 7000;

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface ImportRow { id: string; url: string; domain: string; attempts: number; importer_page_id?: string | null }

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

async function processOne(row: ImportRow, aiAllowed: boolean): Promise<boolean | "capped"> {
  await db.from("promote_url_imports").update({ status: "fetching", attempts: row.attempts + 1, error: null }).eq("id", row.id);

  let origin: string;
  try { origin = new URL(row.url).origin; } catch { await finish(row.id, { status: "failed", error: "Not a valid web address." }); return false; }

  // Already fetched by the Intelligent Importer: use its copy, then clear it.
  let pre: { ok: true; text: string; html: string; finalUrl: string } | null = null;
  if (row.importer_page_id) {
    const { data: ip } = await db.from("importer_pages").select("page_html, page_text, final_url").eq("id", row.importer_page_id).maybeSingle();
    if (ip?.page_html && ip?.page_text) pre = { ok: true, html: ip.page_html, text: ip.page_text, finalUrl: ip.final_url ?? row.url };
    await db.from("importer_pages").update({ page_html: null }).eq("id", row.importer_page_id);
  }

  const robots = pre ? null : await robotsFor(origin);
  if (robots) {
    const verdict = robotsAllowUrl(robots, row.url, ROBOTS_UA);
    if (!verdict.allow) {
      await finish(row.id, { status: "blocked", error: "The site's robots.txt asks automated readers not to open this page. Ask the provider for a feed or their rate card and upload it instead." });
      return false;
    }
  }

  const page = pre ?? await fetchBusinessPage(row.url, 12000);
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
    const outcome = await taskAgent(EXTRACT_TASK, { ref: row.id })(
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
    if (isDailyCapRefusal(outcome)) {
      // Today's AI allowance for drafts is used up. A draft from structured
      // data alone would be weaker and look finished; wait for tomorrow.
      await finish(row.id, { status: "queued" });
      return "capped";
    }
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

export async function processQueued(filter: { batchId?: string; ids?: string[] }, budgetMs = TIME_BUDGET_MS) {
  const started = Date.now();
  // Re-queue rows a previous worker left half-done.
  await db.from("promote_url_imports").update({ status: "queued" })
    .eq("status", "fetching").lt("updated_at", new Date(Date.now() - 5 * 60_000).toISOString());

  let q = db.from("promote_url_imports").select("id, url, domain, attempts, importer_page_id").eq("status", "queued").order("created_at").limit(MAX_URLS_PER_BATCH * 4);
  if (filter.batchId) q = q.eq("batch_id", filter.batchId);
  if (filter.ids?.length) q = q.in("id", filter.ids);
  const { data, error } = await q;
  if (error) { console.error("promote-url-import: queue read failed", error.message); return; }

  let used = await aiCallsToday();
  const hasAi = resolveProviders().length > 0;
  // At the daily cap: leave every row queued and do not touch the vendor's
  // site at all; the cron picks them up after midnight Lagos time.
  if (hasAi && (data ?? []).length && await taskAtDailyCap(EXTRACT_TASK)) return;
  const lastHit = new Map<string, number>();
  for (const row of (data ?? []) as ImportRow[]) {
    if (Date.now() - started > budgetMs) break; // the rest stay queued for "process"
    const wait = (lastHit.get(row.domain) ?? 0) + SAME_DOMAIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastHit.set(row.domain, Date.now());
    try {
      const r = await processOne(row, hasAi && used < DAILY_AI_CAP);
      if (r === "capped") break; // the rest stay queued for tomorrow
      if (r) used++;
    } catch (e) {
      await finish(row.id, { status: "failed", error: `Unexpected error: ${String((e as Error)?.message ?? e).slice(0, 200)}` });
    }
  }
}

