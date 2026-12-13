// activation-run
// --------------
// Sends the next due step of every RUNNING, admin-approved activation
// campaign, on every channel the step names. Called by pg_cron every 15
// minutes (tick_activation).
//
// It refuses to send unless:
//   1. x-automation-key matches AUTOMATION_SECRET          (fails closed)
//   2. feature flag activation_outreach is on              (off by default)
// and each channel has its own gate, checked in the database when steps are
// reserved: email_outreach_enabled, activation_channel_whatsapp,
// activation_channel_sms (in-app and hand-sent tasks need only #2).
//
// It never chooses recipients itself: activation_reserve picks them in the
// database, re-checking claims, opt-outs on every channel, WhatsApp consent,
// sources, the 48-hour gap, quiet hours (08:00-18:59 Lagos, not Sundays) and
// each campaign's daily cap, under a row lock. Every reserved message is
// reported back, sent or failed.
//
// "sent" means the provider ACCEPTED the message. Email delivery comes from
// resend-webhook; WhatsApp receipts from whatsapp-webhook (via
// whatsapp_outbound). An in-app notification is delivered when it is written.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  countryCodeFor, renderEmail, renderShort, TEMPLATE_KEYS, type TemplateKey, whatsappTemplateParams,
  type MessageContext,
} from "../_shared/activation.ts";
import { sendWhatsAppTemplate, sendWhatsAppText } from "../_shared/notify.ts";
import { readSmsResponse, smsConfig, smsRequest } from "../_shared/sms.ts";
import { normalizePhone, SAMPLE_TEMPLATE } from "../_shared/whatsappBulk.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const RESEND_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const RESEND_FROM = Deno.env.get("RESEND_FROM") ?? "NowOpen Africa <hello@nowopenafrica.com>";
const REPLY_TO = Deno.env.get("ACTIVATION_REPLY_TO") ?? "hello@nowopenafrica.com";
const WA_TEMPLATE = (Deno.env.get("ACTIVATION_WA_TEMPLATE") ?? "").trim();
const WA_LANG = (Deno.env.get("ACTIVATION_WA_LANG") ?? "en").trim();
const ONE_CLICK = `${SUPABASE_URL}/functions/v1/outreach-unsubscribe`;

/** A request is cut off at ~150 s; start no new send after this. */
const TIME_BUDGET_MS = 110_000;

const serviceClient = () => createClient(SUPABASE_URL, SERVICE_KEY);
type Db = ReturnType<typeof serviceClient>;
type Row = {
  out_outreach_id: string; out_token: string; out_business_name: string; out_category: string | null;
  out_location: string | null; out_path: string; out_contact: string; out_template: string;
  out_channel: "email" | "inapp" | "whatsapp" | "sms"; out_claimed: boolean; out_wa_mode: "template" | "session" | null;
};
type Outcome = { ok: true; id: string | null; delivered?: boolean } | { ok: false; error: string };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function sendEmail(row: Row, ctx: MessageContext, template: TemplateKey): Promise<Outcome> {
  if (!RESEND_KEY) return { ok: false, error: "RESEND_API_KEY is not configured." };
  const m = renderEmail(template, ctx);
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
  if (!res.ok) return { ok: false, error: `resend ${res.status}: ${String(payload?.message ?? "").slice(0, 300)}` };
  return { ok: true, id: payload?.id ?? null };
}

async function sendInApp(db: Db, row: Row, ctx: MessageContext, template: TemplateKey): Promise<Outcome> {
  const m = renderShort(template, "inapp", ctx);
  const { data, error } = await db.from("notifications")
    .insert({ user_id: row.out_contact, title: m.title.slice(0, 200), body: m.text, type: "info", link: m.link })
    .select("id").single();
  if (error) return { ok: false, error: `in-app: ${error.message}` };
  return { ok: true, id: data?.id ? `notification:${data.id}` : null, delivered: true };
}

async function sendWhatsApp(db: Db, row: Row, ctx: MessageContext, template: TemplateKey): Promise<Outcome> {
  const phone = row.out_contact;
  let kind: "template" | "text";
  let body: string;
  let send: () => ReturnType<typeof sendWhatsAppText>;
  if (row.out_wa_mode === "template") {
    if (!WA_TEMPLATE) return { ok: false, error: "No approved WhatsApp template is set (ACTIVATION_WA_TEMPLATE)." };
    if (SAMPLE_TEMPLATE.test(WA_TEMPLATE)) return { ok: false, error: `${WA_TEMPLATE} is a Meta sample template, never sent to a business.` };
    const params = whatsappTemplateParams(template, ctx);
    kind = "template";
    body = `[${WA_TEMPLATE}] ${params.join(" | ")}`;
    send = () => sendWhatsAppTemplate(phone, { template: WA_TEMPLATE, lang: WA_LANG, params });
  } else {
    // They wrote to NowOpen in the last 24 hours: WhatsApp allows a normal reply.
    kind = "text";
    body = renderShort(template, "whatsapp", ctx).text;
    send = () => sendWhatsAppText(phone, body);
  }

  // Into the WhatsApp inbox too: the thread shows it, and Meta's receipts reach it.
  const { data: ob, error: obErr } = await db.from("whatsapp_outbound").insert({
    phone, kind, body, template_name: kind === "template" ? WA_TEMPLATE : null,
    template_language: kind === "template" ? WA_LANG : null,
    idempotency_key: row.out_token, sent_by: null, status: "sending",
  }).select("id").single();
  if (obErr || !ob) return { ok: false, error: obErr?.code === "23505" ? "Already sent on WhatsApp." : `whatsapp ledger: ${obErr?.message}` };

  const r = await send();
  const now = new Date().toISOString();
  if (!r.ok) {
    const error = r.skipped ? "WhatsApp is not configured on the server."
      : [r.error, (r as { providerMessage?: string }).providerMessage].filter(Boolean).join(": ");
    await db.from("whatsapp_outbound").update({ status: "failed", error }).eq("id", ob.id);
    return { ok: false, error: `whatsapp: ${error}`.slice(0, 400) };
  }
  await db.from("whatsapp_outbound").update({
    status: "sent", provider_message_id: r.messageId ?? null, delivery_status: "accepted", delivery_updated_at: now,
  }).eq("id", ob.id);
  await db.from("whatsapp_threads").update({ last_outbound_at: now, last_message_preview: body.slice(0, 160) }).eq("phone", phone);
  return { ok: true, id: r.messageId ?? null };
}

async function sendSms(row: Row, ctx: MessageContext, template: TemplateKey): Promise<Outcome> {
  const cfg = smsConfig((k) => Deno.env.get(k));
  if ("error" in cfg) return { ok: false, error: cfg.error };
  const n = normalizePhone(row.out_contact, countryCodeFor(row.out_location));
  if (!n.ok) return { ok: false, error: `Phone number not usable for SMS: ${n.reason}` };
  const m = renderShort(template, "sms", ctx);
  const req = smsRequest(cfg, n.waId, m.text);
  const res = await fetch(req.url, req.init);
  const payload = await res.json().catch(() => ({}));
  const r = readSmsResponse(cfg, res.ok, payload);
  return r.ok ? { ok: true, id: r.id } : { ok: false, error: r.error };
}

Deno.serve(async (req) => {
  const started = Date.now();
  if (!AUTOMATION_SECRET) return json({ ok: false, reason: "AUTOMATION_SECRET is not set." }, 503);
  if ((req.headers.get("x-automation-key") ?? "") !== AUTOMATION_SECRET) {
    return json({ ok: false, reason: "Not authorised." }, 403);
  }

  const db = serviceClient();

  const { data: flag, error: flagErr } = await db.from("feature_flags").select("enabled").eq("key", "activation_outreach").maybeSingle();
  if (flagErr) return json({ ok: false, reason: `Could not read the switches: ${flagErr.message}` }, 503);
  if (flag?.enabled !== true) return json({ ok: true, sent: 0, reason: "Switched off: activation_outreach." });

  const { data: batch, error: resErr } = await db.rpc("activation_reserve", { p_limit: 20 });
  if (resErr) return json({ ok: false, reason: `Could not reserve: ${resErr.message}` }, 500);
  const rows = (batch ?? []) as Row[];

  const tally: Record<string, { sent: number; failed: number }> = {};
  const notes: string[] = [];

  for (const row of rows) {
    const t = (tally[row.out_channel] ??= { sent: 0, failed: 0 });
    if (Date.now() - started > TIME_BUDGET_MS) {
      // Out of time: report as a failure so the step retries in an hour, never left queued.
      await db.rpc("activation_report", { p_outreach: row.out_outreach_id, p_ok: false, p_error: "Not sent: run ran out of time; will retry." });
      t.failed += 1;
      continue;
    }
    if (!(TEMPLATE_KEYS as string[]).includes(row.out_template)) {
      await db.rpc("activation_report", { p_outreach: row.out_outreach_id, p_ok: false, p_error: `Unknown template ${row.out_template}` });
      t.failed += 1;
      continue;
    }
    const template = row.out_template as TemplateKey;
    const ctx: MessageContext = {
      businessName: row.out_business_name, category: row.out_category, location: row.out_location,
      profilePath: row.out_path, token: row.out_token, oneClickUnsubscribeUrl: ONE_CLICK, claimed: row.out_claimed,
    };

    let outcome: Outcome;
    try {
      outcome = row.out_channel === "email" ? await sendEmail(row, ctx, template)
        : row.out_channel === "inapp" ? await sendInApp(db, row, ctx, template)
        : row.out_channel === "whatsapp" ? await sendWhatsApp(db, row, ctx, template)
        : row.out_channel === "sms" ? await sendSms(row, ctx, template)
        : { ok: false, error: `Unknown channel ${row.out_channel}` };
    } catch (e) {
      outcome = { ok: false, error: (e instanceof Error ? e.message : "send threw").slice(0, 300) };
    }

    if (outcome.ok) {
      t.sent += 1;
      await db.rpc("activation_report", {
        p_outreach: row.out_outreach_id, p_ok: true, p_provider_id: outcome.id, p_delivered: outcome.delivered === true,
      });
    } else {
      t.failed += 1;
      if (notes.length < 8) notes.push(`${row.out_channel}: ${outcome.error}`);
      await db.rpc("activation_report", { p_outreach: row.out_outreach_id, p_ok: false, p_error: outcome.error });
    }
    // Providers allow a few requests a second; stay well under it.
    if (row.out_channel !== "inapp") await new Promise((r) => setTimeout(r, 600));
  }

  return json({ ok: true, reserved: rows.length, byChannel: tally, notes });
});
