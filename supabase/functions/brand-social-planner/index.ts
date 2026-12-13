// brand-social-planner
// --------------------
// Gives approved channel versions a time, using the slot grid
// (brand_social_slots). Runs hourly at :40 (pg_cron, x-automation-key); an
// admin can call it too, which is a dry run unless { dry: false } is sent.
//
// It never approves anything and never writes captions: it only fills
// brand_social_variants.planned_at for versions an admin already approved
// that have no time (or were handed back after a missed slot). A slot with
// nothing suitable stays empty. Rules: _shared/brandPlanner.ts (tested).
//
// Recycling: when a channel has fewer posts in stock than open slots over
// the next 14 days, brand_social_recycle() copies sent evergreen posts that
// last ran there at least recycle_after_days ago (at most 20 a run).
//
// Coverage (days of filled slots from today) is written to
// settings.planner_last_result.coverage, only for channels with slots on;
// brand-social-monitor alerts from it.
//
// Dry runs may pass { assume_active: ["facebook", ...] } to preview a channel
// whose slots are still switched off. Nothing is written in a dry run.

// deno-lint-ignore-file no-explicit-any
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { coverageDays, expandSlots, type OpenSlot, type PlanRules, planSlots, type Slot, type StockItem, type Taken } from "../_shared/brandPlanner.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";

const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

const HORIZON_DAYS = 90;
const LEAD_MINUTES = 10;        // never fill a slot that is about to fire
const RECYCLE_WINDOW_DAYS = 14;
const MAX_RECYCLE_PER_RUN = 20;
const CLOUD_ROUTES = ["meta_direct", "direct"];
const DAY_MS = 86_400_000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-automation-key",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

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

/** Read every row of a query past PostgREST's 1000-row cap. */
async function all(build: () => any): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

const iso = (v: string | null | undefined) => (v ? new Date(v).toISOString() : null);
const isConversion = (objective: string | null) => /conversion|sign.?up|claim|list your/i.test(objective ?? "");

async function loadStock(channels: string[]): Promise<StockItem[]> {
  if (!channels.length) return [];
  const rows = await all(() => db.from("brand_social_variants")
    .select("id, channel, format, last_error, brand_social_content!inner(id, pillar, objective, status, approved_by, approved_at, planned_at, expires_at)")
    .in("channel", channels).eq("dispatch_status", "pending").is("planned_at", null)
    .in("brand_social_content.status", ["approved", "sent"]).not("brand_social_content.approved_by", "is", null)
    .order("id"));
  return rows
    .filter((r: any) => r.brand_social_content.planned_at == null || String(r.last_error ?? "").startsWith("MISSED"))
    .map((r: any) => {
      const c = r.brand_social_content;
      return {
        contentId: c.id, variantId: r.id, channel: r.channel, format: r.format ?? "post", pillar: c.pillar ?? "community",
        conversion: isConversion(c.objective), datedFor: null, expiresAt: c.expires_at, lastRunOnChannel: null,
        approvedAt: c.approved_at ?? "",
      };
    });
}

async function loadTaken(channels: string[], now: Date): Promise<Taken[]> {
  if (!channels.length) return [];
  const from = now.getTime() - 30 * DAY_MS, to = now.getTime() + (HORIZON_DAYS + 1) * DAY_MS;
  const rows = await all(() => db.from("brand_social_variants")
    .select("id, channel, planned_at, published_at, dispatch_status, brand_social_content!inner(id, pillar, objective, planned_at)")
    .in("channel", channels).in("dispatch_status", ["pending", "sending", "sent"])
    .order("id"));
  const out: Taken[] = [];
  for (const r of rows) {
    const at = iso(r.published_at) ?? iso(r.planned_at) ?? iso(r.brand_social_content.planned_at);
    if (!at) continue;
    const ms = new Date(at).getTime();
    if (ms < from || ms > to) continue;
    out.push({ channel: r.channel, at, contentId: r.brand_social_content.id, pillar: r.brand_social_content.pillar ?? "community",
      conversion: isConversion(r.brand_social_content.objective) });
  }
  return out;
}

async function run(dry: boolean, assumeActive: string[]) {
  const now = new Date();
  const { data: settings, error: se } = await db.from("brand_social_settings").select("*").eq("id", true).maybeSingle();
  if (se || !settings) return json({ ok: false, error: `settings: ${se?.message ?? "missing"}` }, 500);
  if (!settings.direct_publish_enabled && !dry) return json({ ok: true, skipped: "Publishing is stopped." });

  const { data: chRows, error: ce } = await db.from("brand_social_channels").select("id, active, publish_route").in("publish_route", CLOUD_ROUTES);
  if (ce) return json({ ok: false, error: `channels: ${ce.message}` }, 500);
  const cloud = new Set((chRows ?? []).filter((c: any) => c.active).map((c: any) => c.id as string));

  const { data: slotRows, error: le } = await db.from("brand_social_slots").select("channel, time_lagos, weekdays, formats, active");
  if (le) return json({ ok: false, error: `slots: ${le.message}` }, 500);
  const slots: Slot[] = (slotRows ?? [])
    .filter((s: any) => cloud.has(s.channel) && (s.active || (dry && assumeActive.includes(s.channel))))
    .map((s: any) => ({ channel: s.channel, time: s.time_lagos, weekdays: s.weekdays, formats: s.formats }));
  const channels = [...new Set(slots.map((s) => s.channel))];
  const open: OpenSlot[] = expandSlots(slots, new Date(now.getTime() + LEAD_MINUTES * 60_000).toISOString(), HORIZON_DAYS);

  const rules: PlanRules = {
    mix: settings.pillar_mix ?? { business: 35, advertise: 20, create: 20, africa: 15, community: 10 },
    sameChannelGapDays: settings.recycle_after_days ?? 30,
    maxConversionPerDay: 2,
  };

  try {
    let taken = await loadTaken(channels, now);
    let stock = await loadStock(channels);

    // Recycle where the next 14 days would run dry.
    const soon = now.getTime() + RECYCLE_WINDOW_DAYS * DAY_MS;
    const recycle: Record<string, number> = {};
    let budget = MAX_RECYCLE_PER_RUN;
    for (const ch of channels) {
      const busy = new Set(taken.filter((t) => t.channel === ch).map((t) => t.at));
      const openSoon = open.filter((s) => s.channel === ch && new Date(s.at).getTime() < soon && !busy.has(s.at)).length;
      const have = stock.filter((s) => s.channel === ch).length;
      const want = Math.min(budget, Math.max(0, openSoon - have));
      if (!want) continue;
      if (dry) { recycle[ch] = want; budget -= want; continue; }
      const { data: n, error: re } = await db.rpc("brand_social_recycle", { p_channel: ch, p_limit: want, p_after_days: rules.sameChannelGapDays });
      if (re) throw new Error(`recycle ${ch}: ${re.message}`);
      recycle[ch] = n ?? 0;
      budget -= n ?? 0;
    }
    if (!dry && Object.values(recycle).some((n) => n > 0)) stock = await loadStock(channels);

    const assigned = planSlots(open, stock, taken, rules, now);

    if (!dry) {
      for (let i = 0; i < assigned.length; i += 20) {
        const batch = assigned.slice(i, i + 20);
        const results = await Promise.all(batch.map((a) =>
          db.from("brand_social_variants").update({ planned_at: a.at, last_error: null })
            .eq("id", a.variantId).eq("dispatch_status", "pending").is("planned_at", null)));
        const bad = results.find((r) => r.error);
        if (bad?.error) throw new Error(`write: ${bad.error.message}`);
      }
    }

    const byId = new Map(stock.map((s) => [s.variantId, s]));
    taken = [...taken, ...assigned.map((a) => {
      const s = byId.get(a.variantId)!;
      return { channel: s.channel, at: a.at, contentId: s.contentId, pillar: s.pillar, conversion: s.conversion };
    })];
    const filled = new Set(taken.map((t) => `${t.channel}|${t.at}`));
    const coverage: Record<string, number> = {};
    for (const ch of channels) coverage[ch] = coverageDays(open, filled, ch);

    const result = {
      at: now.toISOString(), dry, assigned: assigned.length, recycled: recycle, coverage,
      stock: Object.fromEntries(channels.map((ch) => [ch, stock.filter((s) => s.channel === ch).length])),
      openSlots: Object.fromEntries(channels.map((ch) => [ch, open.filter((s) => s.channel === ch).length])),
    };
    if (!dry) {
      const { error: we } = await db.from("brand_social_settings").update({ planner_last_result: result }).eq("id", true);
      if (we) throw new Error(`result: ${we.message}`);
    }
    return json({
      ok: true, ...result,
      preview: dry ? assigned.slice(0, 40).map((a) => ({ ...a, channel: byId.get(a.variantId)?.channel, pillar: byId.get(a.variantId)?.pillar })) : undefined,
    });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only." }, 405);
  let body: any = {};
  try { body = await req.json(); } catch { /* empty body is a tick */ }
  const assume = Array.isArray(body?.assume_active) ? body.assume_active.map(String) : [];
  const key = req.headers.get("x-automation-key") ?? "";
  if (key) {
    if (!AUTOMATION_SECRET || !sameSecret(key, AUTOMATION_SECRET)) return json({ error: "Forbidden." }, 403);
    return await run(Boolean(body?.dry), assume);
  }
  if (!(await callerIsAdmin(req))) return json({ error: "Admins only." }, 403);
  return await run(body?.dry !== false, assume);
});
