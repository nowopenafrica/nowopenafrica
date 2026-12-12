// activation-admin
// ----------------
// The admin screen's server half for Business Activation. ADMIN ONLY.
//
//   status     what is configured and switched on (booleans only, never a secret)
//   preview    render a campaign message for one business; sends nothing
//   test_send  send that message to the signed-in admin's OWN address only
//
// A test goes only to the email on the caller's verified login, never to an
// address in the request. A staff endpoint that mails any address from our
// own domain would be a spam tool (same rule as selftest-email). At most 20
// tests per admin per day.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { renderEmail, type TemplateKey, TEMPLATE_KEYS } from "../_shared/activation.ts";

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
    .select("id,name,category,location,username,is_listable").eq("id", businessId).maybeSingle();
  if (error) return { error: `Could not read the business: ${error.message}` };
  if (!b || !b.is_listable) return { error: "That business is not on the public directory." };
  const path = b.username ? `/business/${b.username}` : `/businesses/${b.id}`;
  return {
    business: { id: b.id, name: b.name },
    message: renderEmail(template as TemplateKey, {
      businessName: b.name, category: b.category, location: b.location, profilePath: path, token: null,
    }),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, reason: "Method not allowed" }, 405);

  const who = await caller(req);
  if (!who) return json({ ok: false, reason: "Admins only." }, 401);

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const svc = serviceClient();

  if (body.action === "status") {
    const { data: flags } = await svc.from("feature_flags").select("key,enabled")
      .in("key", ["activation_outreach", "email_outreach_enabled"]);
    const on = new Map((flags ?? []).map((f) => [f.key, f.enabled === true]));
    return json({
      ok: true,
      emailProvider: Boolean(RESEND_KEY),
      automation: Boolean(Deno.env.get("AUTOMATION_SECRET")),
      deliveryWebhook: Boolean(Deno.env.get("RESEND_WEBHOOK_SECRET")),
      flags: {
        activation_outreach: on.get("activation_outreach") === true,
        email_outreach_enabled: on.get("email_outreach_enabled") === true,
      },
    });
  }

  if (body.action === "preview") {
    const r = await messageFor(svc, body.businessId, body.template);
    if ("error" in r) return json({ ok: false, reason: r.error }, 400);
    return json({ ok: true, business: r.business, subject: r.message.subject, text: r.message.text, html: r.message.html });
  }

  if (body.action === "test_send") {
    if (!RESEND_KEY) return json({ ok: false, reason: "The email provider is not configured." }, 503);
    if (!who.email) return json({ ok: false, reason: "Your login has no email address to send the test to." }, 400);
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count } = await svc.from("activation_events").select("id", { count: "exact", head: true })
      .eq("kind", "test_sent").eq("actor", who.userId).gte("created_at", since);
    if ((count ?? 0) >= TESTS_PER_DAY) return json({ ok: false, reason: `You have sent ${TESTS_PER_DAY} tests in the last day.` }, 429);

    const r = await messageFor(svc, body.businessId, body.template);
    if ("error" in r) return json({ ok: false, reason: r.error }, 400);

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: RESEND_FROM,
        to: who.email,
        reply_to: REPLY_TO,
        subject: `[Test] ${r.message.subject}`,
        text: `TEST: this is how the message to ${r.business.name} will read. Its links open the real profile but record nothing.\n\n${r.message.text}`,
        html: `<p style="font-family:Helvetica,Arial,sans-serif;font-size:13px;background:#eff6ff;color:#111827;padding:10px 14px;border-radius:10px;max-width:560px;margin:16px auto 0">Test: this is how the message to ${r.business.name.replace(/[<>&"]/g, "")} will read. Its links open the real profile but record nothing.</p>${r.message.html}`,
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
