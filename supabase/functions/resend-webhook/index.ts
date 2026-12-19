// resend-webhook
// --------------
// Receives Resend's delivery events (delivered, bounced, complained, opened,
// clicked) and records them against the message they belong to. A bounce or
// a complaint adds the address to the opt-out list for every campaign.
//
// Public endpoint (verify_jwt = false): Resend presents no Supabase JWT, so
// the Svix signature IS the authentication. Inert until RESEND_WEBHOOK_SECRET
// is set: 503 means "no secret, nothing trusted"; 403 means "secret set, this
// caller failed the check". Same rule as whatsapp-webhook.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { mapResendEvent, verifySvix } from "../_shared/resendWebhook.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SECRET = Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  if (!SECRET) return json({ ok: false, reason: "RESEND_WEBHOOK_SECRET is not set; nothing is trusted." }, 503);

  const raw = await req.text();
  const ok = await verifySvix(SECRET, {
    id: req.headers.get("svix-id"),
    timestamp: req.headers.get("svix-timestamp"),
    signature: req.headers.get("svix-signature"),
  }, raw);
  if (!ok) return json({ ok: false, reason: "Bad signature." }, 403);

  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return json({ ok: false, reason: "Not JSON." }, 400); }

  const ev = mapResendEvent(payload);
  if (!ev) return json({ ok: true, applied: false });   // a type we do not record; acknowledge so Resend stops retrying

  const db = createClient(SUPABASE_URL, SERVICE_KEY);
  const { data, error } = await db.rpc("activation_delivery_event", {
    p_provider_id: ev.providerId, p_kind: ev.kind, p_detail: ev.detail,
  });
  if (error) return json({ ok: false, reason: error.message }, 500);   // 5xx: Resend retries
  // NowOpen Pay messages (phase E) carry their own Resend ids.
  const pay = await db.rpc("pay_notification_delivery", {
    p_provider_id: ev.providerId, p_kind: ev.kind, p_detail: ev.detail,
  });
  if (pay.error) return json({ ok: false, reason: pay.error.message }, 500);
  return json({ ok: true, applied: data === true || pay.data === true });
});
