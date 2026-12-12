/**
 * promote-sync: fetch provider inventory feeds and hand them to the database.
 *
 * Called by pg_cron (tick_promote_sync, every 15 min, ONLY when a source is
 * due) with x-automation-key, or by an admin's "Run now" in the Integration
 * Centre with their own JWT.
 *
 * It fetches and parses. Every decision (what to create, update, hold or
 * reject; backoff; dead letters) is made by the database functions
 * promote_begin_run / promote_stage_records / promote_apply_run /
 * promote_fail_run, so a feed and an admin upload go through one path.
 *
 * Honest by construction:
 *   - Only sources an admin marked active with a callable kind are fetched.
 *     The six seeded providers are prospects or directory references and are
 *     never contacted.
 *   - A run is staged and left for an admin to review unless the source's
 *     config has auto_apply: true (set after a first run was reviewed).
 *   - Credentials come from PROMOTE_FEED_* function secrets named by the
 *     source row; the row never holds the credential.
 *   - https only, no private addresses, 10 MB and 30 s per fetch.
 *
 * Body: {"mode":"due"} | {"mode":"source","source_id":"<uuid>"}
 */

import { createClient } from "npm:@supabase/supabase-js@2";
import { feedUrlProblem, parseFeed, type FeedFormat, type SourceConfig } from "../_shared/promoteFeed.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";

const FETCH_TIMEOUT_MS = 30_000;
const MAX_BYTES = 10 * 1024 * 1024;
const TIME_BUDGET_MS = 45_000;
const UA = "NowOpenPromoteSync/1.0 (+https://www.nowopenafrica.com)";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-automation-key",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function isAdmin(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
  const { data: u, error: ue } = await asCaller.auth.getUser();
  if (ue || !u.user) return false;
  const { data, error } = await asCaller.rpc("is_admin");
  return !error && data === true;
}

interface Source {
  id: string;
  name: string;
  kind: string;
  status: string;
  config: SourceConfig & { url?: string; auth_header?: string; full_snapshot?: boolean; auto_apply?: boolean };
  secret_name: string | null;
}

/** Fetch with a timeout and a byte cap; redirects must stay public https too. */
async function fetchFeed(src: Source): Promise<string> {
  const url = src.config.url;
  if (!url) throw new Error("No feed URL set (config.url)");
  const bad = feedUrlProblem(url);
  if (bad) throw new Error(`Feed URL refused: ${bad}`);

  const headers: Record<string, string> = { "User-Agent": UA, Accept: "application/json, application/xml, text/xml, */*" };
  if (src.secret_name) {
    const secret = Deno.env.get(src.secret_name);
    if (!secret) throw new Error(`Secret ${src.secret_name} is not set on the promote-sync function: awaiting provider credentials`);
    const name = src.config.auth_header || "Authorization";
    headers[name] = name.toLowerCase() === "authorization" && !/^(Bearer|Basic|Token) /i.test(secret) ? `Bearer ${secret}` : secret;
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    let res = await fetch(url, { headers, signal: ctl.signal, redirect: "manual" });
    for (let hops = 0; res.status >= 300 && res.status < 400 && hops < 3; hops++) {
      const next = res.headers.get("location");
      if (!next) break;
      const abs = new URL(next, url).toString();
      const why = feedUrlProblem(abs);
      if (why) throw new Error(`Redirect refused: ${why}`);
      res = await fetch(abs, { headers, signal: ctl.signal, redirect: "manual" });
    }
    if (!res.ok) throw new Error(`Provider answered HTTP ${res.status}`);
    const len = Number(res.headers.get("content-length") ?? "0");
    if (len > MAX_BYTES) throw new Error(`Feed is ${len} bytes; the limit is ${MAX_BYTES}`);
    const reader = res.body?.getReader();
    if (!reader) return "";
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_BYTES) throw new Error(`Feed exceeds ${MAX_BYTES} bytes`);
      chunks.push(value);
    }
    const all = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) { all.set(c, o); o += c.length; }
    return new TextDecoder().decode(all);
  } finally {
    clearTimeout(timer);
  }
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

/** One source, one run. Returns a summary; never throws past the run's own failure record. */
async function syncSource(src: Source, trigger: "schedule" | "manual" | "retry", runId?: string) {
  const key = runId ? null : `${trigger}:${src.id}:${new Date().toISOString().slice(0, 16)}`;
  const run = runId ?? await rpc<string>("promote_begin_run", { p_source_id: src.id, p_trigger: trigger, p_idempotency_key: key });
  try {
    const body = await fetchFeed(src);
    const format: FeedFormat = src.kind === "xml_feed" ? "xml" : "json";
    const records = await parseFeed(format, body, src.config);
    if (records.length === 0) throw new Error("The feed returned no records");
    const staged = await rpc<Record<string, unknown>>("promote_stage_records", {
      p_run_id: run, p_records: records, p_full_snapshot: src.config.full_snapshot === true,
    });
    if (src.config.auto_apply === true) {
      return { source: src.name, run, ...(await rpc<Record<string, unknown>>("promote_apply_run", { p_run_id: run })) };
    }
    return { source: src.name, run, ...staged, note: "Staged for review: apply it in the Integration Centre (auto_apply is off)." };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const failed = await rpc<Record<string, unknown>>("promote_fail_run", { p_run_id: run, p_error: message }).catch(() => null);
    return { source: src.name, run, status: "failed", error: message, ...(failed ?? {}) };
  }
}

async function loadSource(id: string): Promise<Source | null> {
  const { data, error } = await db.from("promote_sources")
    .select("id, name, kind, status, config, secret_name").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Source | null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "POST only" }, 405);

  // Fail closed: no secret configured means no automation access at all.
  const automationKey = req.headers.get("x-automation-key");
  let caller: "automation" | "admin" | null = null;
  if (automationKey !== null) {
    if (!AUTOMATION_SECRET) return json({ ok: false, reason: "AUTOMATION_SECRET is not set." }, 503);
    if (automationKey === AUTOMATION_SECRET) caller = "automation";
  } else if (await isAdmin(req)) {
    caller = "admin";
  }
  if (!caller) return json({ ok: false, reason: "Not allowed" }, 401);

  let body: { mode?: string; source_id?: string } = {};
  try { body = await req.json(); } catch { /* empty body = due */ }
  const started = Date.now();

  try {
    if (body.mode === "source") {
      if (caller !== "admin") return json({ ok: false, reason: "Run now is for admins" }, 403);
      if (!body.source_id) return json({ ok: false, reason: "source_id is required" }, 400);
      const src = await loadSource(body.source_id);
      if (!src) return json({ ok: false, reason: "No such source" }, 404);
      if (src.status !== "active" || !["json_feed", "xml_feed", "partner_api"].includes(src.kind)) {
        return json({ ok: false, reason: `${src.name} is ${src.status} (${src.kind}): only an active feed can be fetched` }, 409);
      }
      return json({ ok: true, results: [await syncSource(src, "manual")] });
    }

    const due = await rpc<{ source_id: string; retry_run_id: string | null }[]>("promote_due_sources", {});
    const results: unknown[] = [];
    for (const d of due ?? []) {
      if (Date.now() - started > TIME_BUDGET_MS) {
        results.push({ source_id: d.source_id, skipped: "time budget used; next tick" });
        continue;
      }
      const src = await loadSource(d.source_id);
      if (!src) continue;
      if (d.retry_run_id) {
        const retry = await rpc<string>("promote_retry_run", { p_run_id: d.retry_run_id });
        results.push(await syncSource(src, "retry", retry));
      } else {
        results.push(await syncSource(src, "schedule"));
      }
    }
    return json({ ok: true, due: due?.length ?? 0, results });
  } catch (e) {
    return json({ ok: false, reason: e instanceof Error ? e.message : String(e) }, 500);
  }
});
