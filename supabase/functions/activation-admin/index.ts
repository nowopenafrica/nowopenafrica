// activation-admin
// ----------------
// The admin screen's server half for Business Activation. ADMIN ONLY.
//
//   status     what is configured and switched on, per channel (booleans and
//              names only, never a secret)
//   preview    render a campaign message for one business on one channel;
//              sends nothing. A claimed business gets the owner version.
//   test_send  send that message to the signed-in admin's OWN account only:
//              email to their login address (with the WhatsApp, SMS and
//              in-app versions printed underneath), or an in-app
//              notification to themselves.
//
// A test never goes to an address in the request. A staff endpoint that
// messages any address from our own domain would be a spam tool (same rule
// as selftest-email). At most 20 tests per admin per day.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  type Channel, CHANNELS, renderEmail, renderShort, type TemplateKey, TEMPLATE_KEYS,
} from "../_shared/activation.ts";
import { SAMPLE_TEMPLATE } from "../_shared/whatsappBulk.ts";
import { smsConfig } from "../_shared/sms.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RESEND_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const RESEND_FROM = Deno.env.get("RESEND_FROM") ?? "NowOpen Africa <hello@nowopenafrica.com>";
const REPLY_TO = Deno.env.get("ACTIVATION_REPLY_TO") ?? "hello@nowopenafrica.com";
const TESTS_PER_DAY = 20;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

async function caller(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth) return null;
  const db = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
  const { data: u, error: ue } = await db.auth.getUser();
  if (ue || !u.user) return null;
  const { data, error } = await db.rpc("is_admin");
  if (error || data !== true) return null;
  return { userId: u.user.id, email: u.user.email ?? null };
}

const serviceClient = () => createClient(SUPABASE_URL, SERVICE_KEY);
type Svc = ReturnType<typeof serviceClient>;

async function messageFor(svc: Svc, businessId: unknown, template: unknown) {
  if (typeof businessId !== "string" || !/^[0-9a-f-]{36}$/i.test(businessId)) return { error: "Choose a business." };
  if (!(TEMPLATE_KEYS as string[]).includes(String(template))) return { error: "Choose a message." };
  const { data: b, error } = await svc.from("businesses")
    .select("id,name,category,location,username,is_listable,claim_status").eq("id", businessId).maybeSingle();
  if (error) return { error: `Could not read the business: ${error.message}` };
  if (!b || !b.is_listable) return { error: "That business is not on the public directory." };
  const path = b.username ? `/business/${b.username}` : `/businesses/${b.id}`;
  const ctx = {
    businessName: b.name, category: b.category, location: b.location, profilePath: path, token: null,
    claimed: b.claim_status === "claimed",
  };
  const t = template as TemplateKey;
  return {
    business: { id: b.id, name: b.name, claimed: ctx.claimed },
    message: renderEmail(t, ctx),
    short: {
      inapp: ctx.claimed ? renderShort(t, "inapp", ctx) : null,
      whatsapp: renderShort(t, "whatsapp", ctx),
      sms: renderShort(t, "sms", ctx),
      social: renderShort(t, "social", ctx),
    },
  };
}

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c] ?? c));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "Method not allowed" }, 405);

  const who = await caller(req);
  if (!who) return json({ ok: false, reason: "Admins only." }, 401);

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const svc = serviceClient();

  if (body.action === "status") {
    const keys = ["activation_outreach", "email_outreach_enabled", "activation_channel_whatsapp", "activation_channel_sms"];
    const { data: flags } = await svc.from("feature_flags").select("key,enabled").in("key", keys);
    const on = new Map((flags ?? []).map((f) => [f.key, f.enabled === true]));
    const waTemplate = (Deno.env.get("ACTIVATION_WA_TEMPLATE") ?? "").trim();
    const sms = smsConfig((k) => Deno.env.get(k));
    return json({
      ok: true,
      emailProvider: Boolean(RESEND_KEY),
      automation: Boolean(Deno.env.get("AUTOMATION_SECRET")),
      deliveryWebhook: Boolean(Deno.env.get("RESEND_WEBHOOK_SECRET")),
      whatsapp: {
        connected: Boolean(Deno.env.get("WHATSAPP_TOKEN") && Deno.env.get("WHATSAPP_PHONE_ID")),
        // Needed only for businesses that opted in but have not written in the last 24 hours.
        template: waTemplate && !SAMPLE_TEMPLATE.test(waTemplate) ? waTemplate : null,
      },
      sms: "error" in sms ? { provider: null, problem: sms.error } : { provider: sms.provider, problem: null },
      flags: Object.fromEntries(keys.map((k) => [k, on.get(k) === true])),
    });
  }

  if (body.action === "preview") {
    const r = await messageFor(svc, body.businessId, body.template);
    if ("error" in r) return json({ ok: false, reason: r.error }, 400);
    return json({
      ok: true, business: r.business, subject: r.message.subject, text: r.message.text, html: r.message.html, short: r.short,
    });
  }

  if (body.action === "test_send") {
    const channel = (body.channel ?? "email") as Channel;
    if (!(CHANNELS as string[]).includes(channel)) return json({ ok: false, reason: "Unknown channel." }, 400);
    if (channel !== "email" && channel !== "inapp") {
      return json({
        ok: false,
        reason: "Tests go only to your own account: by email (which shows the WhatsApp, SMS and social versions too) or in-app.",
      }, 400);
    }
    if (channel === "email" && !RESEND_KEY) return json({ ok: false, reason: "The email provider is not configured." }, 503);
    if (channel === "email" && !who.email) return json({ ok: false, reason: "Your login has no email address to send the test to." }, 400);
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count } = await svc.from("activation_events").select("id", { count: "exact", head: true })
      .eq("kind", "test_sent").eq("actor", who.userId).gte("created_at", since);
    if ((count ?? 0) >= TESTS_PER_DAY) return json({ ok: false, reason: `You have sent ${TESTS_PER_DAY} tests in the last day.` }, 429);

    const r = await messageFor(svc, body.businessId, body.template);
    if ("error" in r) return json({ ok: false, reason: r.error }, 400);

    if (channel === "inapp") {
      const m = r.short.inapp ?? renderShort(body.template as TemplateKey, "inapp", {
        businessName: r.business.name, profilePath: "/dashboard", token: null, claimed: true,
      });
      const { error } = await svc.from("notifications").insert({
        user_id: who.userId, title: `[Test] ${m.title}`.slice(0, 200), body: m.text, type: "info", link: m.link,
      });
      if (error) return json({ ok: false, reason: `Could not write the notification: ${error.message}` }, 500);
      await svc.from("activation_events").insert({
        business_id: r.business.id, kind: "test_sent", channel: "inapp", actor: who.userId,
        detail: { template: body.template, to: "the admin's own account" },
      });
      return json({ ok: true, to: "your own notifications", note: "Written to your notifications (the bell)." });
    }

    const others = [
      ["WhatsApp", r.short.whatsapp.text],
      ["SMS", r.short.sms.text],
      ["Social (sent by hand)", r.short.social.text],
      ...(r.short.inapp ? [["In-app", `${r.short.inapp.title}\n${r.short.inapp.text}`]] : []),
    ] as Array<[string, string]>;
    const othersText = others.map(([k, v]) => `--- ${k} ---\n${v}`).join("\n\n");
    const othersHtml = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:13px;color:#374151;max-width:560px;margin:24px auto">${
      others.map(([k, v]) => `<p style="margin:16px 0 4px;font-weight:bold">${esc(k)}</p><pre style="white-space:pre-wrap;background:#f3f4f6;padding:10px 12px;border-radius:8px;font-family:inherit">${esc(v)}</pre>`).join("")
    }</div>`;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: RESEND_FROM,
        to: who.email,
        reply_to: REPLY_TO,
        subject: `[Test] ${r.message.subject}`,
        text: `TEST: this is how the message to ${r.business.name} will read. Its links open the real profile but record nothing.\n\n${r.message.text}\n\n${othersText}`,
        html: `<p style="font-family:Helvetica,Arial,sans-serif;font-size:13px;background:#eff6ff;color:#111827;padding:10px 14px;border-radius:10px;max-width:560px;margin:16px auto 0">Test: this is how the message to ${esc(r.business.name)} will read. Its links open the real profile but record nothing. The other channels' versions are below the email.</p>${r.message.html}${othersHtml}`,
        tags: [{ name: "kind", value: "activation_test" }],
      }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      return json({ ok: false, reason: `The email provider refused it (${res.status}): ${String(payload?.message ?? "").slice(0, 200)}` }, 502);
    }
    await svc.from("activation_events").insert({
      business_id: r.business.id, kind: "test_sent", channel: "email", actor: who.userId,
      detail: { template: body.template, to: "the admin's own address" },
    });
    return json({ ok: true, to: who.email, note: "Accepted by the email provider. Check your inbox." });
  }

  return json({ ok: false, reason: "Unknown action." }, 400);
});
