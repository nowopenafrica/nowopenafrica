/**
 * ai-jobs: the worker for the NowOpen AI job queue (ai_jobs).
 *
 * Callers:
 *   - pg_cron's tick_ai_jobs, every minute when a job is due:
 *     x-automation-key == AUTOMATION_SECRET (fails closed), action "work".
 *   - An admin (JWT + is_admin) from the AI control panel: "enqueue" a job,
 *     "retry" a failed one, "cancel" a queued one, or "work" now.
 *
 * Nobody else can put work on the queue from outside. Other edge functions use
 * enqueueTask() from _shared/aiJobs.ts with the service role. A public enqueue
 * would be a free text-model proxy paid for by NowOpen.
 */

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { enqueueTask, workQueue } from "../_shared/aiJobs.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name, x-automation-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

/** The admin's user id, or null for anyone who is not an admin. */
async function adminId(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const c: SupabaseClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: u, error: ue } = await c.auth.getUser();
  if (ue || !u.user) return null;
  const { data, error } = await c.rpc("is_admin");
  return !error && data === true ? u.user.id : null;
}

function background(p: Promise<unknown>) {
  const guarded = p.catch((e) => console.error("ai-jobs: background work failed:", e));
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(guarded);
}

/** The test prompt an admin can send without writing one. */
const TEST_SYSTEM =
  "You are a test of NowOpen Africa's AI job queue. Answer in one short sentence of plain English.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const automationKey = req.headers.get("x-automation-key");
  let automation = false;
  let admin: string | null = null;
  if (automationKey !== null) {
    if (!AUTOMATION_SECRET) return json({ error: "AUTOMATION_SECRET is not set." }, 503);
    automation = automationKey === AUTOMATION_SECRET;
  } else {
    admin = await adminId(req);
  }
  if (!automation && !admin) return json({ error: "Admins only" }, 403);

  const body = await req.json().catch(() => ({})) as {
    action?: string; id?: string; task?: string; prompt?: string; system?: string; maxTokens?: number;
  };

  // Drain the queue. The scheduler's request returns at once; the work goes on
  // in the background, inside the function's time limit.
  if (body.action === "work") {
    if (automation) {
      background(workQueue(db).then((s) => console.log("ai-jobs: work", JSON.stringify(s))));
      return json({ ok: true });
    }
    // An admin pressing "Run now" waits for one short pass and sees what happened.
    return json({ ok: true, summary: await workQueue(db, 45_000) });
  }

  if (!admin) return json({ error: "Admins only" }, 403);

  if (body.action === "enqueue") {
    const prompt = String(body.prompt ?? "").trim();
    if (!prompt) return json({ error: "Write what the job should ask." }, 400);
    if (prompt.length > 8000) return json({ error: "Keep a test prompt under 8,000 characters." }, 400);
    const r = await enqueueTask(db, {
      task: String(body.task ?? ""),
      system: String(body.system ?? "").trim() || TEST_SYSTEM,
      turns: [{ role: "user", content: prompt }],
      maxTokens: typeof body.maxTokens === "number" ? body.maxTokens : undefined,
      userId: admin,
      ref: "admin-test",
    }, "admin");
    return r.ok ? json({ ok: true, id: r.id }) : json({ error: r.error }, 400);
  }

  if (body.action === "retry" || body.action === "cancel") {
    if (!/^[0-9a-f-]{36}$/i.test(body.id ?? "")) return json({ error: "A job id is needed." }, 400);
    const patch = body.action === "retry"
      ? { status: "queued", attempts: 0, run_after: new Date().toISOString(), error: null, finished_at: null, lease_until: null }
      : { status: "cancelled", finished_at: new Date().toISOString(), lease_until: null };
    const from = body.action === "retry" ? ["failed", "cancelled"] : ["queued"];
    const { data, error } = await db.from("ai_jobs")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", body.id!).in("status", from).select("id, status");
    if (error) return json({ error: error.message }, 500);
    if (!data?.length) {
      return json({ error: body.action === "retry" ? "Only a failed or cancelled job can be retried." : "Only a queued job can be cancelled." }, 409);
    }
    return json({ ok: true, job: data[0] });
  }

  return json({ error: "Unknown action" }, 400);
});
