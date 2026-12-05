// deno-lint-ignore-file no-explicit-any
// brand-social-insights — collects what Facebook and Instagram report for NowOpen Africa's own posts
// into brand_social_post_metrics, then links each post to the Brand Social variant it came from.
//
// POST { action: "collect", days?: 1..90 (default 30), maxPosts?: per platform (default 150) }
//   Also (5 Dec 2026, Growth Engine phase 1): reel retention (avg/total watch time, 3-second skip rate),
//   follows + profile visits per feed post, and one brand_social_account_daily row per platform per
//   Lagos day for the last `accountDays` (default 7) days.
// POST { action: "probe" }  → which reads and insights the Meta token is allowed (no writes)
// Caller: pg_cron with x-automation-key (fails closed without AUTOMATION_SECRET), or a signed-in admin.
// Read-only towards Meta: it never posts, edits or deletes anything there.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name, x-automation-key",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const META_TOKEN = Deno.env.get("META_PAGE_ACCESS_TOKEN") ?? "";
const GRAPH = "https://graph.facebook.com/v20.0";
const TIME_BUDGET_MS = 120_000;
const FB_METRIC_CANDIDATES = [
  "post_impressions_unique", "post_impressions", "post_total_media_view_unique", "post_media_view",
  "post_impressions_organic_unique", "post_clicks", "post_reactions_by_type_total", "post_video_views",
];
const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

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

/** Same rule as public.brand_social_fingerprint(): letters and digits, lower case, first 60. */
export const fingerprint = (t: string | null | undefined) =>
  ((t ?? "").replace(/[^a-zA-Z0-9]+/g, "").toLowerCase().slice(0, 60)) || null;

async function graph(path: string, token: string, params: Record<string, string> = {}) {
  const url = new URL(path.startsWith("http") ? path : `${GRAPH}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (!url.searchParams.has("access_token")) url.searchParams.set("access_token", token);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(25_000) });
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok && !body?.error, status: r.status, body };
  } catch (e) {
    return { ok: false, status: 0, body: { error: { message: String(e) } } };
  }
}
const errText = (b: any) => String(b?.error?.message ?? "Unknown error").slice(0, 300);

/** insights → { metric: number } for both Graph shapes (values[0].value and total_value.value). */
function readInsights(body: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of body?.data ?? []) {
    const v = m?.total_value?.value ?? m?.values?.[0]?.value;
    if (typeof v === "number") out[m.name] = v;
  }
  return out;
}

async function pageToken(pageId: string): Promise<string | { error: string }> {
  if (!META_TOKEN) return { error: "META_PAGE_ACCESS_TOKEN is not set." };
  const r = await graph("/me/accounts", META_TOKEN, { fields: "id,access_token", limit: "100" });
  if (!r.ok) return { error: `Could not read the Page token: ${errText(r.body)}` };
  const page = (r.body?.data ?? []).find((p: any) => p.id === pageId);
  return page?.access_token ?? { error: `The Meta token cannot manage Page ${pageId}.` };
}

async function accountIds() {
  const { data, error } = await db.from("brand_social_channels").select("id, external_account_id").in("id", ["facebook", "instagram"]);
  if (error) throw new Error(error.message);
  const by = Object.fromEntries((data ?? []).map((r: any) => [r.id, r.external_account_id]));
  return { pageId: by.facebook as string | undefined, igId: by.instagram as string | undefined };
}

type Row = Record<string, unknown>;

async function collectFacebook(pageId: string, since: number, maxPosts: number, deadline: number) {
  const tok = await pageToken(pageId);
  if (typeof tok !== "string") return { rows: [] as Row[], error: tok.error, insightsOk: 0, insightsErr: 0 };
  const rows: Row[] = [];
  let next: string | null = `${GRAPH}/${pageId}/posts`;
  let params: Record<string, string> = {
    fields: "id,message,created_time,permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)",
    since: String(since), limit: "50",
  };
  let insightsOk = 0, insightsErr = 0, insightsBlocked: string | null = null;
  while (next && rows.length < maxPosts && Date.now() < deadline) {
    const r = await graph(next, tok, params);
    if (!r.ok) return { rows, error: `Page posts: ${errText(r.body)}`, insightsOk, insightsErr };
    for (const p of r.body?.data ?? []) {
      if (rows.length >= maxPosts || Date.now() > deadline) break;
      let ins: Record<string, number> = {}, insErr: string | null = insightsBlocked;
      if (!insightsBlocked) {
        // Meta retired post_impressions*; checked 30 Nov 2026 by the probe: these three answer.
        const i = await graph(`/${p.id}/insights`, tok, { metric: "post_total_media_view_unique,post_media_view,post_clicks" });
        if (i.ok) { ins = readInsights(i.body); insightsOk++; }
        else {
          insErr = errText(i.body); insightsErr++;
          if ([10, 200, 190].includes(Number(i.body?.error?.code))) insightsBlocked = insErr; // permission: stop asking
        }
      }
      rows.push({
        platform: "facebook", platform_post_id: p.id, permalink: p.permalink_url ?? null, posted_at: p.created_time,
        media_type: null, caption_head: (p.message ?? "").slice(0, 300), fingerprint: fingerprint(p.message),
        reach: ins.post_total_media_view_unique ?? null, views: ins.post_media_view ?? null, clicks: ins.post_clicks ?? null,
        likes: p.reactions?.summary?.total_count ?? null, comments: p.comments?.summary?.total_count ?? null,
        shares: p.shares?.count ?? 0, saves: null, insights_error: insErr,
        raw: { insights: ins }, fetched_at: new Date().toISOString(),
      });
    }
    next = r.body?.paging?.next ?? null; params = {};
  }
  return { rows, error: null as string | null, insightsOk, insightsErr };
}

const IG_BASE = ["reach", "saved", "shares", "total_interactions", "views"];
const IG_REEL_EXTRA = ["ig_reels_avg_watch_time", "ig_reels_video_view_total_time", "reels_skip_rate"];
const IG_FEED_EXTRA = ["follows", "profile_visits"];
/** Metrics Meta refused in this run, per product type, so we stop asking for them. */
const refused = new Map<string, Set<string>>();

/** Asks for every metric at once; when Meta rejects one by name, drops it and asks again. */
export async function mediaInsights(id: string, kind: string, wanted: string[], token: string) {
  const skip = refused.get(kind) ?? new Set<string>();
  refused.set(kind, skip);
  let metrics = wanted.filter((m) => !skip.has(m));
  for (let attempt = 0; attempt < 6 && metrics.length; attempt++) {
    const i = await graph(`/${id}/insights`, token, { metric: metrics.join(",") });
    if (i.ok) return { ins: readInsights(i.body), error: null as string | null, code: 0 };
    const msg = errText(i.body), code = Number(i.body?.error?.code);
    if (code !== 100) return { ins: {}, error: msg, code };
    const bad = metrics.filter((m) => msg.includes(m));
    if (!bad.length) {
      // Unnamed rejection: fall back to the base set once.
      if (metrics.some((m) => !IG_BASE.includes(m))) { metrics.filter((m) => !IG_BASE.includes(m)).forEach((m) => skip.add(m)); metrics = metrics.filter((m) => IG_BASE.includes(m)); continue; }
      if (metrics.includes("views")) { skip.add("views"); metrics = metrics.filter((m) => m !== "views"); continue; }
      return { ins: {}, error: msg, code };
    }
    bad.forEach((m) => skip.add(m));
    metrics = metrics.filter((m) => !bad.includes(m));
  }
  return { ins: {}, error: "No metric was accepted for this media.", code: 100 };
}

/** Runs fn over items, at most `limit` at a time, keeping order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const k = next++; out[k] = await fn(items[k]); }
  }));
  return out;
}

async function collectInstagram(igId: string, since: number, maxPosts: number, deadline: number) {
  if (!META_TOKEN) return { rows: [] as Row[], error: "META_PAGE_ACCESS_TOKEN is not set.", insightsOk: 0, insightsErr: 0 };
  const rows: Row[] = [];
  let next: string | null = `${GRAPH}/${igId}/media`;
  let params: Record<string, string> = {
    fields: "id,caption,timestamp,permalink,media_type,media_product_type,like_count,comments_count", limit: "50",
  };
  let insightsOk = 0, insightsErr = 0, insightsBlocked: string | null = null;
  const media: any[] = [];
  outer: while (next && media.length < maxPosts && Date.now() < deadline) {
    const r = await graph(next, META_TOKEN, params);
    if (!r.ok) return { rows, error: `Instagram media: ${errText(r.body)}`, insightsOk, insightsErr };
    for (const m of r.body?.data ?? []) {
      if (Date.parse(m.timestamp) / 1000 < since) break outer;   // newest first: everything after is older
      if (media.length >= maxPosts) break outer;
      media.push(m);
    }
    next = r.body?.paging?.next ?? null; params = {};
  }
  const built = await mapLimit(media, 6, async (m) => {
    const isReel = m.media_product_type === "REELS";
    let ins: Record<string, number> = {}, insErr: string | null = insightsBlocked;
    if (!insightsBlocked && Date.now() < deadline) {
      const kind = isReel ? "REELS" : `FEED_${m.media_type}`;
      const res = await mediaInsights(m.id, kind, [...IG_BASE, ...(isReel ? IG_REEL_EXTRA : IG_FEED_EXTRA)], META_TOKEN);
      if (!res.error) { ins = res.ins; insightsOk++; }
      else {
        insErr = res.error; insightsErr++;
        if ([10, 200, 190].includes(res.code)) insightsBlocked = insErr;
      }
    } else if (!insightsBlocked) insErr = "Not asked: the run ran out of time.";
    const skipRaw = ins.reels_skip_rate;
    return {
      platform: "instagram", platform_post_id: m.id, permalink: m.permalink ?? null, posted_at: m.timestamp,
      media_type: isReel ? "REEL" : m.media_type ?? null,
      caption_head: (m.caption ?? "").slice(0, 300), fingerprint: fingerprint(m.caption),
      reach: ins.reach ?? null, views: ins.views ?? null, likes: m.like_count ?? null, comments: m.comments_count ?? null,
      shares: ins.shares ?? null, saves: ins.saved ?? null, clicks: null, insights_error: insErr,
      avg_watch_ms: ins.ig_reels_avg_watch_time ?? null, total_watch_ms: ins.ig_reels_video_view_total_time ?? null,
      // Meta reports the skip rate as a percentage (0-100); store a 0..1 share.
      skip_rate: typeof skipRaw === "number" ? (skipRaw > 1 ? skipRaw / 100 : skipRaw) : null,
      follows: ins.follows ?? null, profile_visits: ins.profile_visits ?? null,
      raw: { insights: ins }, fetched_at: new Date().toISOString(),
    } as Row;
  });
  rows.push(...built);
  return { rows, error: null as string | null, insightsOk, insightsErr };
}

/** Lagos calendar day (UTC+1, no DST) of a unix time, as YYYY-MM-DD. */
export const lagosDay = (unix: number) => new Date((unix + 3600) * 1000).toISOString().slice(0, 10);
/** Unix seconds of 00:00 Lagos on the given YYYY-MM-DD. */
const lagosMidnight = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000 - 3600;

type Daily = Record<string, unknown> & { platform: string; day: string; source: string; errors: Record<string, string>; raw: Record<string, unknown> };

async function instagramDaily(igId: string, accountDays: number, deadline: number): Promise<Daily[]> {
  const out: Daily[] = [];
  const today = lagosDay(Math.floor(Date.now() / 1000));
  const prof = await graph(`/${igId}`, META_TOKEN, { fields: "followers_count,follows_count,media_count" });
  const todayRow: Daily = { platform: "instagram", day: today, source: "instagram_graph", errors: {}, raw: {} };
  if (prof.ok) Object.assign(todayRow, { followers: prof.body.followers_count ?? null, following: prof.body.follows_count ?? null, media_count: prof.body.media_count ?? null });
  else todayRow.errors.profile = errText(prof.body);
  // Completed days only (yesterday back), plus today's follower snapshot.
  for (let k = 1; k <= accountDays && Date.now() < deadline; k++) {
    const day = lagosDay(Math.floor(Date.now() / 1000) - k * 86400);
    const since = lagosMidnight(day), until = since + 86400;
    const row: Daily = { platform: "instagram", day, source: "instagram_graph", errors: {}, raw: {} };
    const split = await graph(`/${igId}/insights`, META_TOKEN, { metric: "reach", period: "day", metric_type: "total_value", breakdown: "follow_type", since: String(since), until: String(until) });
    if (split.ok) {
      const m = (split.body?.data ?? [])[0];
      row.reach = m?.total_value?.value ?? null;
      for (const b of m?.total_value?.breakdowns?.[0]?.results ?? []) {
        const v = b?.value, t = b?.dimension_values?.[0];
        if (t === "FOLLOWER") row.reach_followers = v; else if (t === "NON_FOLLOWER") row.reach_non_followers = v;
      }
    } else row.errors.reach = errText(split.body);
    const tot = await graph(`/${igId}/insights`, META_TOKEN, { metric: "views,total_interactions,accounts_engaged,profile_links_taps", period: "day", metric_type: "total_value", since: String(since), until: String(until) });
    if (tot.ok) {
      const v = readInsights(tot.body);
      Object.assign(row, { views: v.views ?? null, interactions: v.total_interactions ?? null, accounts_engaged: v.accounts_engaged ?? null, profile_link_taps: v.profile_links_taps ?? null });
      row.raw.totals = v;
    } else row.errors.totals = errText(tot.body);
    out.push(row);
  }
  // New followers per day: Meta only reports it for accounts with 100+ followers.
  const fc = await graph(`/${igId}/insights`, META_TOKEN, { metric: "follower_count", period: "day", since: String(Math.floor(Date.now() / 1000) - accountDays * 86400), until: String(Math.floor(Date.now() / 1000)) });
  if (fc.ok) {
    for (const v of (fc.body?.data ?? [])[0]?.values ?? []) {
      const day = lagosDay(Date.parse(v.end_time) / 1000 - 1);
      const row = out.find((r) => r.day === day);
      if (row) row.new_followers = v.value ?? null;
    }
  } else for (const r of out) r.errors.new_followers = errText(fc.body);
  out.push(todayRow);
  return out;
}

async function facebookDaily(pageId: string): Promise<Daily[]> {
  const today = lagosDay(Math.floor(Date.now() / 1000));
  const row: Daily = { platform: "facebook", day: today, source: "facebook_graph", errors: {}, raw: {} };
  const tok = await pageToken(pageId);
  if (typeof tok !== "string") { row.errors.page = tok.error; return [row]; }
  const p = await graph(`/${pageId}`, tok, { fields: "followers_count,fan_count" });
  if (p.ok) { row.followers = p.body.followers_count ?? null; row.raw.fan_count = p.body.fan_count ?? null; }
  else row.errors.page = errText(p.body);
  return [row];
}

/** Upserts one row at a time so a column a row lacks (e.g. followers on a past day) keeps its stored value. */
async function saveDaily(rows: Daily[]) {
  let saved = 0; const errors: string[] = [];
  for (const r of rows) {
    const clean = Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined));
    const { error } = await db.from("brand_social_account_daily").upsert({ ...clean, fetched_at: new Date().toISOString() }, { onConflict: "platform,day" });
    if (error) errors.push(`${r.platform} ${r.day}: ${error.message}`); else saved++;
  }
  return { saved, errors };
}

async function collect(days: number, maxPosts: number, accountDays = 7) {
  const deadline = Date.now() + TIME_BUDGET_MS;
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const { pageId, igId } = await accountIds();
  const fb = pageId ? await collectFacebook(pageId, since, maxPosts, deadline) : { rows: [], error: "No Facebook Page id recorded.", insightsOk: 0, insightsErr: 0 };
  const ig = igId ? await collectInstagram(igId, since, maxPosts, deadline) : { rows: [], error: "No Instagram account id recorded.", insightsOk: 0, insightsErr: 0 };
  const all = [...fb.rows, ...ig.rows];
  const daily: Daily[] = [];
  if (igId && META_TOKEN) daily.push(...(await instagramDaily(igId, accountDays, deadline + 20_000)));
  if (pageId) daily.push(...(await facebookDaily(pageId)));
  const dailySaved = await saveDaily(daily);
  let saveError: string | null = null;
  for (let i = 0; i < all.length; i += 100) {
    const { error } = await db.from("brand_social_post_metrics").upsert(all.slice(i, i + 100), { onConflict: "platform,platform_post_id" });
    if (error) { saveError = error.message; break; }
  }
  const { data: matched, error: me } = await db.rpc("brand_social_match_metrics");
  return {
    ok: !saveError && !me,
    days,
    facebook: { posts: fb.rows.length, insightsOk: fb.insightsOk, insightsFailed: fb.insightsErr, error: fb.error },
    instagram: { posts: ig.rows.length, insightsOk: ig.insightsOk, insightsFailed: ig.insightsErr, error: ig.error },
    newlyMatched: me ? null : matched,
    accountDaily: { saved: dailySaved.saved, errors: dailySaved.errors, refusedMetrics: Object.fromEntries([...refused].map(([k, v]) => [k, [...v]])),
      platformErrors: daily.filter((d) => Object.keys(d.errors).length).map((d) => ({ platform: d.platform, day: d.day, errors: d.errors })).slice(0, 4) },
    saveError: saveError ?? me?.message ?? null,
    timedOut: Date.now() > deadline,
  };
}

async function probe() {
  const { pageId, igId } = await accountIds();
  const out: Record<string, unknown> = { pageId, igId, tokenSet: Boolean(META_TOKEN) };
  if (META_TOKEN) {
    const perms = await graph("/me/permissions", META_TOKEN);
    out.permissions = perms.ok ? (perms.body?.data ?? []).filter((p: any) => p.status === "granted").map((p: any) => p.permission) : errText(perms.body);
  }
  if (pageId) {
    const tok = await pageToken(pageId);
    if (typeof tok === "string") {
      const posts = await graph(`/${pageId}/posts`, tok, { fields: "id", limit: "1" });
      out.facebookPosts = posts.ok ? "ok" : errText(posts.body);
      const id = posts.body?.data?.[0]?.id;
      if (id) {
        // Meta retired several post metrics in 2025; report each candidate on its own.
        const each: Record<string, string> = {};
        for (const m of FB_METRIC_CANDIDATES) {
          const i = await graph(`/${id}/insights`, tok, { metric: m });
          each[m] = i.ok ? `ok ${JSON.stringify(readInsights(i.body))}` : errText(i.body);
        }
        out.facebookInsights = each;
      }
    } else out.facebookPosts = tok.error;
  }
  if (igId && META_TOKEN) {
    const media = await graph(`/${igId}/media`, META_TOKEN, { fields: "id", limit: "1" });
    out.instagramMedia = media.ok ? "ok" : errText(media.body);
    const id = media.body?.data?.[0]?.id;
    if (id) { const i = await graph(`/${id}/insights`, META_TOKEN, { metric: "reach,saved" }); out.instagramInsights = i.ok ? "ok" : errText(i.body); }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const viaCron = sameSecret(req.headers.get("x-automation-key") ?? "", AUTOMATION_SECRET);
  if (!viaCron && !(await callerIsAdmin(req))) return json({ error: "Admins only." }, 403);
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "probe") return json({ ok: true, ...(await probe()) });
    const days = Math.min(90, Math.max(1, Number(body.days) || 30));
    const maxPosts = Math.min(400, Math.max(1, Number(body.maxPosts) || 150));
    const accountDays = Math.min(30, Math.max(1, Number(body.accountDays) || 7));
    return json(await collect(days, maxPosts, accountDays));
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message ?? e) }, 500);
  }
});
