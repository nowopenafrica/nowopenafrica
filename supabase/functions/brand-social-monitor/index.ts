// brand-social-monitor
// --------------------
// Watches the media engine and emails the founder when something needs them.
// Runs every 15 minutes (pg_cron, x-automation-key); an admin can also call
// it, with { dry: true } to see what it would send without sending.
//
// What it watches (rules in _shared/brandMonitor.ts, pinned by tests):
//   * a channel that needs reconnecting, 3+ failures in an hour,
//   * coverage under the reserve (once the planner reports coverage),
//   * an access token within 7 days of expiry,
//   * the publisher not having run for 20 minutes (unless stopped on purpose).
// The same alert is emailed at most once a day. Once per Lagos day, at or after
// 07:00, it sends a summary of yesterday.
//
// It also pings HEARTBEAT_URL (healthchecks.io) on every run, stopped or not:
// if Supabase itself dies, the silence is what reaches the founder.

// deno-lint-ignore-file no-explicit-any
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { alertsFor, isSummaryTime, shouldSend, type Alert, type MonitorSnapshot } from "../_shared/brandMonitor.ts";
import { providerForChannel } from "../_shared/brandPublish.ts";
import { emailShell, sendEmail } from "../_shared/notify.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const HEARTBEAT_URL = Deno.env.get("HEARTBEAT_URL") ?? "";
const ALERT_EMAIL = Deno.env.get("BRAND_ALERT_EMAIL") ?? "";
const ADMIN_LINK = "https://www.nowopenafrica.com/admin?tab=brand-social";

const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-automation-key",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function callerIsAdmin(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth) return false;
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
  const { data: u, error: ue } = await asCaller.auth.getUser();
  if (ue || !u.user) return false;
  const { data, error } = await asCaller.rpc("is_admin");
  return !error && data === true;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

async function snapshot(now: Date): Promise<{ snap: MonitorSnapshot; settings: any; errors: string[] }> {
  const errors: string[] = [];
  const { data: settings, error: se } = await db.from("brand_social_settings").select("*").eq("id", true).maybeSingle();
  if (se) errors.push(`settings: ${se.message}`);
  const { data: chRows, error: ce } = await db.from("brand_social_channels").select("id, label, active, publish_route")
    .in("publish_route", ["meta_direct", "direct"]);
  if (ce) errors.push(`channels: ${ce.message}`);
  const hourAgo = new Date(now.getTime() - 3_600_000).toISOString();
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const { data: attempts, error: ae } = await db.from("brand_social_attempts")
    .select("channel, outcome, error, started_at").gte("started_at", dayAgo).order("started_at", { ascending: false }).limit(1000);
  if (ae) errors.push(`attempts: ${ae.message}`);
  const { data: conns, error: ke } = await db.from("brand_social_connections").select("provider, token_expires_at");
  if (ke) errors.push(`connections: ${ke.message}`);
  const coverage: Record<string, number> = settings?.planner_last_result?.coverage ?? {};

  const channels = (chRows ?? []).map((c: any) => {
    const mine = (attempts ?? []).filter((a: any) => a.channel === c.id);
    // A reconnect stands until a later attempt on the channel succeeded.
    const latestDecisive = mine.find((a: any) => a.outcome === "sent" || a.outcome === "auth");
    const provider = providerForChannel(c.id);
    const conn = provider ? (conns ?? []).find((k: any) => k.provider === provider) : null;
    return {
      id: c.id, label: c.label ?? c.id, active: Boolean(c.active),
      reconnect: latestDecisive?.outcome === "auth" ? String(latestDecisive.error ?? "RECONNECT") : null,
      failuresLastHour: mine.filter((a: any) => a.started_at >= hourAgo && ["failed", "retry", "auth", "uncertain"].includes(a.outcome)).length,
      coverageDays: typeof coverage[c.id] === "number" ? coverage[c.id] : null,
      tokenExpiresAt: conn?.token_expires_at ?? null,
    };
  });
  return {
    snap: {
      now, channels, lastTickAt: settings?.direct_publish_last_tick ?? null,
      stopped: !settings?.direct_publish_enabled, reserveAlertDays: settings?.reserve_alert_days ?? 14,
    },
    settings, errors,
  };
}

async function recipients(): Promise<{ emails: string[]; adminIds: string[] }> {
  const { data, error } = await db.from("users").select("id, email").eq("role", "admin");
  if (error) console.error("admins:", error.message);
  const adminIds = (data ?? []).map((u: any) => u.id);
  const emails = ALERT_EMAIL ? [ALERT_EMAIL] : (data ?? []).map((u: any) => u.email).filter(Boolean);
  return { emails, adminIds };
}

/** Yesterday (Lagos) per channel: published, failed attempts; plus what is parked now. */
async function summaryHtml(now: Date, snap: MonitorSnapshot): Promise<{ subject: string; html: string }> {
  const lagosToday = new Date(now.getTime() + 3_600_000).toISOString().slice(0, 10);
  const start = new Date(new Date(`${lagosToday}T00:00:00+01:00`).getTime() - 86_400_000);
  const end = new Date(`${lagosToday}T00:00:00+01:00`);
  const yday = new Date(start.getTime() + 3_600_000).toISOString().slice(0, 10);
  const rows: string[] = [];
  let total = 0;
  for (const c of snap.channels) {
    const [{ count: pub }, { count: failed }] = await Promise.all([
      db.from("brand_social_variants").select("id", { count: "exact", head: true }).eq("channel", c.id).eq("dispatch_status", "sent")
        .gte("published_at", start.toISOString()).lt("published_at", end.toISOString()),
      db.from("brand_social_attempts").select("id", { count: "exact", head: true }).eq("channel", c.id)
        .in("outcome", ["failed", "retry", "auth", "uncertain"]).gte("started_at", start.toISOString()).lt("started_at", end.toISOString()),
    ]);
    total += pub ?? 0;
    rows.push(`<tr><td style="padding:4px 12px 4px 0">${esc(c.label)}${c.active ? "" : " (paused)"}</td><td style="padding:4px 12px">${pub ?? 0}</td><td style="padding:4px 12px">${failed ?? 0}</td><td style="padding:4px 0">${c.coverageDays ?? "–"}</td></tr>`);
  }
  const { count: parked } = await db.from("brand_social_variants").select("id", { count: "exact", head: true })
    .or("dispatch_status.eq.missed,last_error.like.UNCERTAIN%");
  const { count: toApprove } = await db.from("brand_social_content").select("id", { count: "exact", head: true }).eq("status", "in_review");
  const html = emailShell(`Publishing on ${yday}`, `
    <p>${snap.stopped ? "<strong>Publishing is stopped.</strong> " : ""}${total} post${total === 1 ? "" : "s"} went out yesterday.</p>
    <table style="border-collapse:collapse;font-size:14px"><tr><th align="left" style="padding:4px 12px 4px 0">Channel</th><th align="left" style="padding:4px 12px">Published</th><th align="left" style="padding:4px 12px">Failed tries</th><th align="left">Days filled</th></tr>${rows.join("")}</table>
    <p>${parked ?? 0} post${parked === 1 ? "" : "s"} need a decision (missed or uncertain). ${toApprove ?? 0} waiting for approval.</p>
    <p><a href="${ADMIN_LINK}">Open Brand Social</a></p>`);
  return { subject: `NowOpen publishing: ${total} out on ${yday}`, html };
}

async function run(dry: boolean) {
  const now = new Date();
  const { snap, errors } = await snapshot(now);
  const alerts = alertsFor(snap);
  const { data: sent } = await db.from("brand_social_alerts").select("key, last_sent_at");
  const lastSent = new Map((sent ?? []).map((r: any) => [r.key, r.last_sent_at]));
  const fresh: Alert[] = alerts.filter((a) => shouldSend(a.key, lastSent.get(a.key) ?? null, now));
  const summaryDue = isSummaryTime(now, lastSent.get("summary") ?? null);

  const out: any = { at: now.toISOString(), alerts, sending: fresh.map((a) => a.key), summary: summaryDue, errors, dry };
  if (dry) return json({ ok: true, ...out });

  const { emails, adminIds } = await recipients();
  if (fresh.length) {
    const urgent = fresh.some((a) => a.severity === "urgent");
    const html = emailShell(urgent ? "Publishing needs you" : "Publishing heads-up",
      `<ul>${fresh.map((a) => `<li>${esc(a.text)}</li>`).join("")}</ul><p><a href="${ADMIN_LINK}">Open Brand Social</a></p>`);
    const subject = `${urgent ? "Action needed" : "Heads-up"}: ${fresh[0].text.slice(0, 80)}${fresh.length > 1 ? ` (+${fresh.length - 1})` : ""}`;
    out.email = await Promise.all(emails.map((to) => sendEmail(to, subject, html)));
    for (const id of adminIds) {
      for (const a of fresh) {
        const { error } = await db.from("notifications").insert({ user_id: id, title: a.severity === "urgent" ? "Publishing needs you" : "Publishing heads-up", body: a.text, type: a.severity === "urgent" ? "warning" : "info", link: "/admin?tab=brand-social" });
        if (error) { out.notifyError = error.message; break; }
      }
    }
    const { error } = await db.from("brand_social_alerts")
      .upsert(fresh.map((a) => ({ key: a.key, last_sent_at: now.toISOString(), payload: a })));
    if (error) out.alertLogError = error.message;
  }
  if (summaryDue) {
    const { subject, html } = await summaryHtml(now, snap);
    out.summaryEmail = await Promise.all(emails.map((to) => sendEmail(to, subject, html)));
    const { error } = await db.from("brand_social_alerts").upsert({ key: "summary", last_sent_at: now.toISOString(), payload: { subject } });
    if (error) out.alertLogError = error.message;
  }
  return json({ ok: true, ...out });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only." }, 405);
  let body: any = {};
  try { body = await req.json(); } catch { /* empty body is a tick */ }

  const key = req.headers.get("x-automation-key") ?? "";
  if (key) {
    if (!AUTOMATION_SECRET || !sameSecret(key, AUTOMATION_SECRET)) return json({ error: "Forbidden." }, 403);
    if (HEARTBEAT_URL) { try { await fetch(HEARTBEAT_URL, { signal: AbortSignal.timeout(5000) }); } catch { /* silence is the signal */ } }
    return await run(Boolean(body?.dry));
  }
  if (!(await callerIsAdmin(req))) return json({ error: "Admins only." }, 403);
  return await run(body?.dry !== false);
});
