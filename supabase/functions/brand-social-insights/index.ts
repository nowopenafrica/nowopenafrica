// deno-lint-ignore-file no-explicit-any
// brand-social-insights — collects what Facebook and Instagram report for NowOpen Africa's own posts
// into brand_social_post_metrics, then links each post to the Brand Social variant it came from.
//
// POST { action: "collect", days?: 1..90 (default 30), maxPosts?: per platform (default 150) }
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

async function collectInstagram(igId: string, since: number, maxPosts: number, deadline: number) {
  if (!META_TOKEN) return { rows: [] as Row[], error: "META_PAGE_ACCESS_TOKEN is not set.", insightsOk: 0, insightsErr: 0 };
  const rows: Row[] = [];
  let next: string | null = `${GRAPH}/${igId}/media`;
  let params: Record<string, string> = {
    fields: "id,caption,timestamp,permalink,media_type,media_product_type,like_count,comments_count", limit: "50",
  };
  let insightsOk = 0, insightsErr = 0, withViews = true, insightsBlocked: string | null = null;
  outer: while (next && rows.length < maxPosts && Date.now() < deadline) {
    const r = await graph(next, META_TOKEN, params);
    if (!r.ok) return { rows, error: `Instagram media: ${errText(r.body)}`, insightsOk, insightsErr };
    for (const m of r.body?.data ?? []) {
      if (Date.parse(m.timestamp) / 1000 < since) break outer;   // newest first: everything after is older
      if (rows.length >= maxPosts || Date.now() > deadline) break outer;
      let ins: Record<string, number> = {}, insErr: string | null = insightsBlocked;
      if (!insightsBlocked) {
        let i = await graph(`/${m.id}/insights`, META_TOKEN, { metric: withViews ? "reach,saved,shares,total_interactions,views" : "reach,saved,shares,total_interactions" });
        if (!i.ok && withViews && Number(i.body?.error?.code) === 100) {   // older API: no "views" for this media
          i = await graph(`/${m.id}/insights`, META_TOKEN, { metric: "reach,saved,shares,total_interactions" });
          if (i.ok) withViews = false;
        }
        if (i.ok) { ins = readInsights(i.body); insightsOk++; }
        else {
          insErr = errText(i.body); insightsErr++;
          if ([10, 200, 190].includes(Number(i.body?.error?.code))) insightsBlocked = insErr;
        }
      }
      rows.push({
        platform: "instagram", platform_post_id: m.id, permalink: m.permalink ?? null, posted_at: m.timestamp,
        media_type: m.media_product_type === "REELS" ? "REEL" : m.media_type ?? null,
        caption_head: (m.caption ?? "").slice(0, 300), fingerprint: fingerprint(m.caption),
        reach: ins.reach ?? null, views: ins.views ?? null, likes: m.like_count ?? null, comments: m.comments_count ?? null,
        shares: ins.shares ?? null, saves: ins.saved ?? null, clicks: null, insights_error: insErr,
        raw: { insights: ins }, fetched_at: new Date().toISOString(),
      });
    }
    next = r.body?.paging?.next ?? null; params = {};
  }
  return { rows, error: null as string | null, insightsOk, insightsErr };
}

async function collect(days: number, maxPosts: number) {
  const deadline = Date.now() + TIME_BUDGET_MS;
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const { pageId, igId } = await accountIds();
  const fb = pageId ? await collectFacebook(pageId, since, maxPosts, deadline) : { rows: [], error: "No Facebook Page id recorded.", insightsOk: 0, insightsErr: 0 };
  const ig = igId ? await collectInstagram(igId, since, maxPosts, deadline) : { rows: [], error: "No Instagram account id recorded.", insightsOk: 0, insightsErr: 0 };
  const all = [...fb.rows, ...ig.rows];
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
    return json(await collect(days, maxPosts));
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message ?? e) }, 500);
  }
});
