// activation-run
// --------------
// Sends the next due messages of every RUNNING, admin-approved activation
// campaign. Called by pg_cron every 15 minutes (tick_activation).
//
// It refuses to send unless ALL of these hold:
//   1. x-automation-key matches AUTOMATION_SECRET          (fails closed)
//   2. feature flag activation_outreach is on              (off by default)
//   3. feature flag email_outreach_enabled is on
//   4. RESEND_API_KEY is configured
// and then it never chooses recipients itself: activation_reserve picks them
// in the database, re-checking claims, opt-outs, sources, the 48-hour gap,
// quiet hours (08:00-18:59 Lagos, not Sundays) and each campaign's daily cap
// under a row lock. Every reserved message is reported back, sent or failed.
//
// "sent" means Resend ACCEPTED the message. Delivery, bounces and complaints
// arrive later through resend-webhook.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { renderEmail, type TemplateKey, TEMPLATE_KEYS } from "../_shared/activation.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const RESEND_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const RESEND_FROM = Deno.env.get("RESEND_FROM") ?? "NowOpen Africa <hello@nowopenafrica.com>";
const REPLY_TO = Deno.env.get("ACTIVATION_REPLY_TO") ?? "hello@nowopenafrica.com";
const ONE_CLICK = `${SUPABASE_URL}/functions/v1/outreach-unsubscribe`;

const FLAGS = ["activation_outreach", "email_outreach_enabled"];
/** A request is cut off at ~150 s; start no new send after this. */
const TIME_BUDGET_MS = 110_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  const started = Date.now();
  if (!AUTOMATION_SECRET) return json({ ok: false, reason: "AUTOMATION_SECRET is not set." }, 503);
  if ((req.headers.get("x-automation-key") ?? "") !== AUTOMATION_SECRET) {
    return json({ ok: false, reason: "Not authorised." }, 403);
  }

  const db = createClient(SUPABASE_URL, SERVICE_KEY);

  const { data: flags, error: flagErr } = await db.from("feature_flags").select("key,enabled").in("key", FLAGS);
  if (flagErr) return json({ ok: false, reason: `Could not read the switches: ${flagErr.message}` }, 503);
  const on = new Set((flags ?? []).filter((f) => f.enabled).map((f) => f.key));
  const off = FLAGS.filter((f) => !on.has(f));
  if (off.length) return json({ ok: true, sent: 0, reason: `Switched off: ${off.join(", ")}.` });
  if (!RESEND_KEY) return json({ ok: false, sent: 0, reason: "RESEND_API_KEY is not configured." }, 503);

  const { data: batch, error: resErr } = await db.rpc("activation_reserve", { p_limit: 20 });
  if (resErr) return json({ ok: false, reason: `Could not reserve: ${resErr.message}` }, 500);

  const rows = (batch ?? []) as Array<{
    out_outreach_id: string; out_token: string; out_business_name: string; out_category: string | null;
    out_location: string | null; out_path: string; out_contact: string; out_template: string;
  }>;

  let sent = 0;
  let failed = 0;
  let released = 0;
  const notes: string[] = [];

  for (const row of rows) {
    if (Date.now() - started > TIME_BUDGET_MS) {
      // Out of time: report as a failure so the enrollment retries in an hour, never left queued.
      await db.rpc("activation_report", { p_outreach: row.out_outreach_id, p_ok: false, p_error: "Not sent: run ran out of time; will retry." });
      released += 1;
      continue;
    }
    const template = (TEMPLATE_KEYS as string[]).includes(row.out_template) ? row.out_template as TemplateKey : null;
    if (!template) {
      await db.rpc("activation_report", { p_outreach: row.out_outreach_id, p_ok: false, p_error: `Unknown template ${row.out_template}` });
      failed += 1;
      continue;
    }
    const m = renderEmail(template, {
      businessName: row.out_business_name,
      category: row.out_category,
      location: row.out_location,
      profilePath: row.out_path,
      token: row.out_token,
      oneClickUnsubscribeUrl: ONE_CLICK,
    });
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${RESEND_KEY}`,
          "Content-Type": "application/json",
          // Resend de-duplicates on this for 24 hours: a retried request cannot send twice.
          "Idempotency-Key": row.out_token.slice(0, 256),
        },
        body: JSON.stringify({
          from: RESEND_FROM,
          to: row.out_contact,
          reply_to: REPLY_TO,
          subject: m.subject,
          text: m.text,
          html: m.html,
          headers: m.listUnsubscribe
            ? { "List-Unsubscribe": `<${m.listUnsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
            : undefined,
          tags: [{ name: "kind", value: "activation" }],
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        failed += 1;
        const reason = `resend ${res.status}: ${String(payload?.message ?? "").slice(0, 300)}`;
        await db.rpc("activation_report", { p_outreach: row.out_outreach_id, p_ok: false, p_error: reason });
        if (notes.length < 6) notes.push(reason);
        continue;
      }
      sent += 1;
      await db.rpc("activation_report", { p_outreach: row.out_outreach_id, p_ok: true, p_provider_id: payload?.id ?? null });
    } catch (e) {
      failed += 1;
      await db.rpc("activation_report", {
        p_outreach: row.out_outreach_id, p_ok: false,
        p_error: (e instanceof Error ? e.message : "send threw").slice(0, 300),
      });
    }
    // Resend allows a few requests a second; stay well under it.
    await new Promise((r) => setTimeout(r, 600));
  }

  return json({ ok: true, reserved: rows.length, sent, failed, released, notes });
});
