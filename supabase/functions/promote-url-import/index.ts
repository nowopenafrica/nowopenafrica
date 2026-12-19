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

import { createClient } from "npm:@supabase/supabase-js@2";
import { domainOf, parseUrlList, MAX_URLS_PER_BATCH } from "../_shared/promoteExtract.ts";
import { processQueued } from "../_shared/promoteUrlWorker.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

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
