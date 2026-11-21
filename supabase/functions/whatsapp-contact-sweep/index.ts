// whatsapp-contact-sweep: every 15 minutes (pg_cron → tick_contact_sweep),
// look up the next few businesses that have a website or Instagram but no
// number, and record what they publish about how to reach them.
//
// It only FINDS. It writes business_contact_findings and
// business_contact_sweeps, and nothing else: no message, no listing edit.
//
// Instagram's hourly allowance is shared with the Spotlight and Instagram
// autopilots, so the run stops at 70% reported usage, and a rate-limited
// business is retried an hour later rather than marked "nothing".
//
// Auth: x-automation-key must equal AUTOMATION_SECRET. Fails closed.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { enrichBusiness } from "../_shared/contactEnrich.ts";

const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});

const BATCH = 8;
const QUOTA_STOP = 70;
/** A request is cut off at ~150 s; start no new lookup after this. */
const TIME_BUDGET_MS = 90_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (!AUTOMATION_SECRET) return json({ ok: false, reason: "AUTOMATION_SECRET is not configured; refusing to run." }, 500);
  if (req.headers.get("x-automation-key") !== AUTOMATION_SECRET) return json({ ok: false, reason: "Unauthorised." }, 401);

  const started = Date.now();
  const { data: candidates, error } = await db.rpc("whatsapp_sweep_candidates", { p_limit: BATCH });
  if (error) return json({ ok: false, reason: `Candidates unreadable: ${error.message}` }, 500);

  const results: Array<{ id: string; outcome: string; found: number }> = [];
  let stoppedForQuota = false;
  for (const c of (candidates ?? []) as Array<{ id: string; has_instagram: boolean }>) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    const r = await enrichBusiness(db, c.id, "sweep");
    results.push({ id: c.id, outcome: r.outcome, found: r.findings.length });
    if (r.outcome === "rate_limited" || (r.igSpent ?? 0) >= QUOTA_STOP) { stoppedForQuota = true; break; }
  }

  return json({
    ok: true,
    checked: results.length,
    withContacts: results.filter((r) => r.outcome === "found").length,
    findings: results.reduce((n, r) => n + r.found, 0),
    ...(stoppedForQuota ? { paused: "Instagram's hourly allowance is nearly used; the next run continues." } : {}),
  });
});
