// Sends what is due in pay_notifications (phase E).
//
// pay-order and pay-manage call drainPayNotifications for the one order they
// just changed, so messages go out within the same request. pay-notify calls
// it for everything due (retries), woken by tick_pay_notifications.
//
// pay_notifications_claim hands each row to exactly one sender (SKIP LOCKED)
// and counts the attempt; this file only renders, sends and records.
//
// deno-lint-ignore-file no-explicit-any

import { emailShell, sendWhatsAppTemplate } from "../notify.ts";
import { formatMinor } from "./money.ts";
import { businessOrdersPath, escapeHtml, orderPagePath } from "./links.ts";
import { renderEmail, renderInApp, type Audience, type EmailCopy, type MessageFacts, type PayMessageKind } from "./messages.ts";

export const MAX_ATTEMPTS = 5;
const RETRY_MINUTES = [1, 5, 30, 120, 360];

/** Minutes to wait after a failed attempt (attempts counts the one that failed); null = give up. */
export function retryDelayMinutes(attempts: number): number | null {
  if (attempts >= MAX_ATTEMPTS) return null;
  return RETRY_MINUTES[Math.max(0, attempts - 1)] ?? RETRY_MINUTES[RETRY_MINUTES.length - 1];
}

/** Resend statuses that will fail the same way again: a bad address or a refused payload. */
export function isPermanentEmailFailure(status: number): boolean {
  return status === 400 || status === 422;
}

export interface EmailResult {
  ok: boolean;
  id?: string;
  error?: string;
  permanent?: boolean;
}

/**
 * Send one email through Resend. The outbox key goes in Idempotency-Key, so
 * a retry after a timeout (Resend accepted it, we never heard) is not a
 * second email.
 */
export async function sendResendEmail(
  input: { to: string; subject: string; html: string; idempotencyKey: string },
  env: { apiKey?: string; from?: string } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<EmailResult> {
  const apiKey = env.apiKey ?? Deno.env.get("RESEND_API_KEY") ?? "";
  const from = env.from ?? Deno.env.get("RESEND_FROM") ?? "NowOpen Africa <hello@nowopenafrica.com>";
  if (!apiKey) return { ok: false, error: "Email is not set up (RESEND_API_KEY is missing)." };
  try {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify({ from, to: [input.to], subject: input.subject, html: input.html }),
    });
    const text = await res.text().catch(() => "");
    let parsed: { id?: string; message?: string; error?: string } = {};
    try { parsed = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok) {
      return {
        ok: false,
        permanent: isPermanentEmailFailure(res.status),
        error: `resend ${res.status}: ${(parsed.message ?? parsed.error ?? text).slice(0, 300)}`,
      };
    }
    return { ok: true, id: typeof parsed.id === "string" ? parsed.id : undefined };
  } catch (err) {
    return { ok: false, error: `resend unreachable: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
  }
}

interface Row {
  id: string;
  order_id: string;
  event_id: string | null;
  kind: PayMessageKind;
  audience: Audience;
  channel: "email" | "in_app" | "whatsapp";
  business_id: string;
  recipient_user_id: string | null;
  recipient_email: string | null;
  recipient_phone: string | null;
  idempotency_key: string;
  attempts: number;
}

const BRAND = () => Deno.env.get("BRAND_ORIGIN") ?? "https://nowopenafrica.com";

async function loadFacts(db: any, row: Row, cache: Map<string, MessageFacts | null>): Promise<MessageFacts | null> {
  const key = `${row.order_id}:${row.event_id ?? ""}:${row.kind}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  const { data: o, error } = await db.from("pay_orders")
    .select("id,reference,business_id,amount_minor,currency,customer_name,description")
    .eq("id", row.order_id).maybeSingle();
  if (error) throw error;
  if (!o) { cache.set(key, null); return null; }
  const [{ data: biz }, ev, receipt] = await Promise.all([
    db.from("businesses").select("name").eq("id", o.business_id).maybeSingle(),
    row.event_id
      ? db.from("pay_order_events").select("note").eq("id", row.event_id).maybeSingle()
      : Promise.resolve({ data: null }),
    row.kind === "receipt_sent"
      ? db.from("pay_order_receipts").select("payer_name,amount_minor,paid_on")
        .eq("order_id", o.id).order("created_at", { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const teamPath = businessOrdersPath(o.business_id, o.reference);
  const orderPath = orderPagePath(o.reference);
  const r = receipt?.data as { payer_name?: string; amount_minor?: number | null; paid_on?: string | null } | null;
  const facts: MessageFacts = {
    reference: o.reference,
    amount: formatMinor(o.amount_minor, o.currency),
    businessName: biz?.name ?? "The business",
    customerName: o.customer_name ?? "The customer",
    description: o.description ?? null,
    note: (ev?.data as { note?: string | null } | null)?.note ?? null,
    payerName: r?.payer_name ?? null,
    sentAmount: r?.amount_minor ? formatMinor(r.amount_minor, o.currency) : null,
    paidOn: r?.paid_on ?? null,
    orderUrl: `${BRAND()}${orderPath}`,
    teamUrl: `${BRAND()}${teamPath}`,
    teamPath,
    orderPath,
  };
  cache.set(key, facts);
  return facts;
}

type Outcome =
  | { status: "sent"; providerId?: string }
  | { status: "skipped"; reason: string }
  | { status: "failed"; error: string; permanent?: boolean };

type Overrides = Map<string, Partial<EmailCopy>>;

/**
 * Admin-edited subjects and intros (phase F). A missing table or a failed
 * read falls back to the default wording: an edit is never worth a lost email.
 */
async function loadOverrides(db: any): Promise<Overrides> {
  const map: Overrides = new Map();
  try {
    const { data, error } = await db.from("pay_message_templates").select("kind,audience,subject,intro").eq("enabled", true);
    if (error) return map;
    for (const t of (data ?? []) as { kind: string; audience: string; subject: string | null; intro: string | null }[]) {
      map.set(`${t.audience}:${t.kind}`, { subject: t.subject ?? undefined, intro: t.intro ?? undefined });
    }
  } catch { /* defaults */ }
  return map;
}

/** The template params of PAY_WA_TEMPLATE, in order (see nowopen_pay_receipt_v1). */
export function payWhatsAppParams(f: MessageFacts): string[] {
  return [f.reference, f.amount, f.businessName, f.teamUrl];
}

/** Meta's own samples: never sent to a real business. */
const SAMPLE_TEMPLATE = /^(hello_world|jaspers_market_)/;

export type WhatsAppSender = typeof sendWhatsAppTemplate;

/**
 * Phase G. Every gate is checked again at send time, because the row may
 * have waited: the switch, the template, the person's own alert setting
 * (same number still), and a STOP sent after they turned alerts on.
 */
async function deliverWhatsApp(db: any, row: Row, facts: MessageFacts, sendWa: WhatsAppSender): Promise<Outcome> {
  const template = Deno.env.get("PAY_WA_TEMPLATE") ?? "";
  const lang = Deno.env.get("PAY_WA_TEMPLATE_LANG") ?? "en";
  const { data: flag } = await db.from("feature_flags").select("enabled").eq("key", "pay_whatsapp_alerts").maybeSingle();
  if (!flag?.enabled) return { status: "skipped", reason: "WhatsApp alerts are switched off." };
  if (!template) return { status: "skipped", reason: "No approved WhatsApp template is set (PAY_WA_TEMPLATE)." };
  if (SAMPLE_TEMPLATE.test(template)) return { status: "skipped", reason: `${template} is a Meta sample template.` };

  const phone = row.recipient_phone ?? "";
  const { data: alert } = await db.from("pay_whatsapp_alerts").select("phone,updated_at")
    .eq("business_id", row.business_id).eq("user_id", row.recipient_user_id).maybeSingle();
  if (!alert || alert.phone !== phone) return { status: "skipped", reason: "WhatsApp alerts were turned off for this person." };
  const { data: thread } = await db.from("whatsapp_threads").select("marketing_consent,consent_at").eq("phone", phone).maybeSingle();
  if (thread?.marketing_consent === "opted_out" && thread.consent_at && thread.consent_at > alert.updated_at) {
    return { status: "skipped", reason: "They replied STOP on WhatsApp." };
  }

  // Into the WhatsApp inbox too, so the thread shows it and Meta's receipts reach it.
  const params = payWhatsAppParams(facts);
  const key = `pay:${row.idempotency_key}`;
  let outboundId: string;
  const ins = await db.from("whatsapp_outbound").insert({
    phone, kind: "template", body: `[${template}] ${params.join(" | ")}`, template_name: template,
    template_language: lang, idempotency_key: key, sent_by: null, status: "sending",
  }).select("id").single();
  if (ins.error?.code === "23505") {
    // An earlier attempt got this far. If Meta took it, don't send twice.
    const { data: prev } = await db.from("whatsapp_outbound").select("id,status,provider_message_id").eq("idempotency_key", key).maybeSingle();
    if (prev?.status === "sent") return { status: "sent", providerId: prev.provider_message_id ?? undefined };
    if (!prev) return { status: "failed", error: "whatsapp ledger: row vanished" };
    outboundId = prev.id;
  } else if (ins.error || !ins.data) {
    return { status: "failed", error: `whatsapp ledger: ${ins.error?.message ?? "no row"}`.slice(0, 300) };
  } else {
    outboundId = ins.data.id;
  }

  const r = await sendWa(phone, { template, lang, params });
  const now = new Date().toISOString();
  if (!r.ok) {
    if (r.skipped) {
      await db.from("whatsapp_outbound").update({ status: "failed", error: "WhatsApp is not set up on the server." }).eq("id", outboundId);
      return { status: "skipped", reason: "WhatsApp is not set up on the server, or the number is not valid." };
    }
    const error = [r.error, (r as { providerMessage?: string }).providerMessage].filter(Boolean).join(": ").slice(0, 300);
    await db.from("whatsapp_outbound").update({ status: "failed", error }).eq("id", outboundId);
    // A 4xx (bad template, bad number, policy) fails the same way again; 429 and 5xx are worth a retry.
    const permanent = /^whatsapp 4\d\d/.test(r.error ?? "") && !/^whatsapp 429/.test(r.error ?? "");
    return { status: "failed", error, permanent };
  }
  await db.from("whatsapp_outbound").update({
    status: "sent", provider_message_id: r.messageId ?? null, delivery_status: "accepted", delivery_updated_at: now,
  }).eq("id", outboundId);
  await db.from("whatsapp_threads").update({ last_outbound_at: now, last_message_preview: `Payment alert ${facts.reference}` }).eq("phone", phone);
  return { status: "sent", providerId: r.messageId };
}

async function deliver(db: any, row: Row, facts: MessageFacts, sendEmail: typeof sendResendEmail, overrides: Overrides, sendWa: WhatsAppSender): Promise<Outcome> {
  if (row.channel === "whatsapp") return deliverWhatsApp(db, row, facts, sendWa);
  if (row.channel === "in_app") {
    const msg = renderInApp(row.kind, row.audience, facts);
    if (!msg) return { status: "skipped", reason: "No in-app message for this event." };
    const { error } = await db.from("notifications").insert({
      user_id: row.recipient_user_id, title: msg.title.slice(0, 200), body: msg.body, type: "booking", link: msg.link,
    });
    return error ? { status: "failed", error: `in-app: ${error.message}`.slice(0, 300) } : { status: "sent" };
  }
  const msg = renderEmail(row.kind, row.audience, facts, overrides.get(`${row.audience}:${row.kind}`));
  if (!msg) return { status: "skipped", reason: "No email for this event." };
  const res = await sendEmail({
    to: row.recipient_email ?? "",
    subject: msg.subject,
    html: emailShell(escapeHtml(msg.title), msg.html),
    idempotencyKey: `pay:${row.idempotency_key}`,
  });
  return res.ok
    ? { status: "sent", providerId: res.id }
    : { status: "failed", error: res.error ?? "Email failed.", permanent: res.permanent };
}

export interface DrainResult { claimed: number; sent: number; failed: number; retrying: number; skipped: number }

/** Send what is due: for one order (right after a change) or everything due (the cron sender). */
export async function drainPayNotifications(
  db: any,
  opts: { orderId?: string; limit?: number; sendEmail?: typeof sendResendEmail; sendWhatsApp?: WhatsAppSender } = {},
): Promise<DrainResult> {
  const out: DrainResult = { claimed: 0, sent: 0, failed: 0, retrying: 0, skipped: 0 };
  const { data, error } = await db.rpc("pay_notifications_claim", { p_limit: opts.limit ?? 25, p_order: opts.orderId ?? null });
  if (error) throw error;
  const rows = (data ?? []) as Row[];
  out.claimed = rows.length;
  const cache = new Map<string, MessageFacts | null>();
  const send = opts.sendEmail ?? sendResendEmail;
  const sendWa = opts.sendWhatsApp ?? sendWhatsAppTemplate;
  const overrides = rows.some((r) => r.channel === "email") ? await loadOverrides(db) : new Map();

  for (const row of rows) {
    let outcome: Outcome;
    try {
      const facts = await loadFacts(db, row, cache);
      outcome = facts ? await deliver(db, row, facts, send, overrides, sendWa) : { status: "skipped", reason: "The order no longer exists." };
    } catch (err) {
      outcome = { status: "failed", error: (err instanceof Error ? err.message : String(err)).slice(0, 300) };
    }

    const now = new Date();
    let patch: Record<string, unknown>;
    if (outcome.status === "sent") {
      patch = { status: "sent", sent_at: now.toISOString(), last_error: null, provider_message_id: outcome.providerId ?? null };
      out.sent++;
    } else if (outcome.status === "skipped") {
      patch = { status: "skipped", last_error: outcome.reason };
      out.skipped++;
    } else {
      const wait = outcome.permanent ? null : retryDelayMinutes(row.attempts);
      if (wait === null) {
        patch = { status: "failed", last_error: outcome.error };
        out.failed++;
      } else {
        patch = { status: "queued", last_error: outcome.error, next_attempt_at: new Date(now.getTime() + wait * 60_000).toISOString() };
        out.retrying++;
      }
    }
    const { error: uErr } = await db.from("pay_notifications").update({ ...patch, updated_at: now.toISOString() }).eq("id", row.id);
    if (uErr) console.error("pay outbox: could not record result", row.id, uErr.message);
  }
  return out;
}

/** For the request flow: queue the customer's payment-request email (the trigger doesn't, by design). */
export async function queueRequestEmail(db: any, order: { id: string; business_id: string; email: string }): Promise<void> {
  const { error } = await db.from("pay_notifications").insert({
    order_id: order.id,
    business_id: order.business_id,
    kind: "request_sent",
    audience: "customer",
    channel: "email",
    recipient_email: order.email.toLowerCase(),
    idempotency_key: `request:${order.id}:email:customer`,
  });
  if (error && error.code !== "23505") throw error;
}
