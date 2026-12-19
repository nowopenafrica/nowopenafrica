// pay-notify
// ----------
// Retries NowOpen Pay messages (phase E). pay-order and pay-manage send what
// they queue straight away; this sends whatever is still due: a Resend
// outage, a function that died mid-send, a message waiting out its backoff.
//
// Called only by pg_cron through tick_pay_notifications(), which wakes it
// only when something is due. Auth: x-automation-key must equal
// AUTOMATION_SECRET. Fails closed: no secret, no sending.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { drainPayNotifications } from "../_shared/pay/outbox.ts";

const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

/** Rounds per call, 25 messages each; the next tick picks up anything left. */
const MAX_ROUNDS = 4;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  if (!AUTOMATION_SECRET) return json({ ok: false, reason: "AUTOMATION_SECRET is not set." }, 503);
  if (!sameSecret(req.headers.get("x-automation-key") ?? "", AUTOMATION_SECRET)) return json({ ok: false }, 403);

  const total = { claimed: 0, sent: 0, failed: 0, retrying: 0, skipped: 0 };
  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const r = await drainPayNotifications(db, { limit: 25 });
      for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += r[k];
      if (r.claimed < 25) break;
    }
  } catch (err) {
    console.error("pay-notify:", err instanceof Error ? err.message : String(err));
    return json({ ok: false, ...total }, 500);
  }
  return json({ ok: true, ...total });
});
