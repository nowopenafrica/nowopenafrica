// instagram-autopilot
// -------------------
// Runs every 15 minutes (pg_cron -> tick_autopilot). Onboards new Instagram
// businesses into the Review queue on its own, the same way /instagram does
// for a handle a visitor types:
//
//   1. Leads. Instagram has no search, so leads come from where businesses
//      point at each other, and from people's searches on /instagram and
//      /spotlight (accounts found there that NowOpen does not list yet): @handles mentioned in businesses' own posts
//      (noted by the Spotlight Autopilot and by this job), and posts that tag
//      @nowopenafrica (read from our own account's tags).
//   2. Check. Each lead is looked up through the official API. Only a public
//      Business or Creator account with a name is filed; anything already
//      listed, already filed or recently found not to be a business is
//      skipped without spending a call.
//   3. File. A pending radar_candidates row with what Instagram returned
//      (permalinks only, never media), the category the account gives itself,
//      and a duplicate flag when the name matches an existing listing. A
//      person reviews every candidate; nothing is published here.
//
// Rights gate: runs only while the 'instagram_autopilot' source is active with
// automated access permitted (authorised by the founder 2026-12-06, recorded in
// radar_sources). Setting it inactive stops the next run.
//
// Auth: x-automation-key must equal AUTOMATION_SECRET. Fails closed.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { lookupInstagramBusiness, normalizeHandle, readCredentials } from "../_shared/discovery/instagram.ts";
import { usageFromHeaders } from "../_shared/quota.ts";
import { probableDuplicate, tokens } from "../_shared/nameMatch.ts";
import { categoryFromSelfDescription } from "../_shared/selfCategory.ts";
import { mentionedHandles } from "../_shared/instagramMentions.ts";

const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const GRAPH = "https://graph.facebook.com/v21.0";
// Candidates are filed under the Autopilot's own source, whose row records the founder's
// authorisation (2026-12-06). instagram_graph stays as Meta's terms describe it.
const SOURCE = "instagram_autopilot";
const QUOTA_STOP = 70;
const NOT_BUSINESS_DAYS = 30;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function finish(runId: number | null, ok: boolean, summary: Record<string, unknown>) {
  const now = new Date().toISOString();
  if (runId) await db.from("autopilot_runs").update({ finished_at: now, ok, summary }).eq("id", runId);
  await db.from("autopilot_settings").update({ last_run_at: now, last_result: { ok, ...summary } }).eq("key", "instagram");
  return json({ ok, ...summary });
}

/** Posts that tag @nowopenafrica: their authors are businesses pointing at us. One call. */
async function harvestTags(): Promise<number> {
  const creds = readCredentials((k) => Deno.env.get(k));
  if ("missing" in creds) return 0;
  try {
    const url = `${GRAPH}/${creds.igUserId}/tags?fields=username,permalink,caption&limit=25&access_token=${encodeURIComponent(creds.accessToken)}`;
    const res = await fetch(url);
    if (!res.ok) return 0;
    const body = await res.json() as { data?: Array<{ username?: string; permalink?: string; caption?: string }> };
    let n = 0;
    for (const post of body.data ?? []) {
      const author = normalizeHandle(post.username ?? null);
      if (author) { await db.rpc("note_instagram_handle", { p_handle: author, p_via: "tagged_us", p_in: post.permalink ?? null }); n++; }
      for (const h of mentionedHandles(post.caption ?? "", author)) {
        await db.rpc("note_instagram_handle", { p_handle: h, p_via: "mention", p_in: post.permalink ?? null });
        n++;
      }
    }
    return n;
  } catch {
    return 0; // tags need their own permission on some apps; mentions still work without it
  }
}

Deno.serve(async (req) => {
  if (!AUTOMATION_SECRET) return json({ ok: false, reason: "AUTOMATION_SECRET is not configured; refusing to run." }, 500);
  if (req.headers.get("x-automation-key") !== AUTOMATION_SECRET) return json({ ok: false, reason: "Unauthorised." }, 401);

  const { data: settings, error: setErr } = await db.from("autopilot_settings").select("*").eq("key", "instagram").maybeSingle();
  if (setErr || !settings) return json({ ok: false, reason: `Settings unreadable: ${setErr?.message ?? "missing"}` }, 500);
  if (!settings.enabled) return json({ ok: true, skipped: "switched off" });

  const { data: run } = await db.from("autopilot_runs").insert({ key: "instagram" }).select("id").single();
  const runId = (run as { id: number } | null)?.id ?? null;

  // The rights gate, checked on every run (rights can be withdrawn).
  const { data: source, error: srcErr } = await db.from("radar_sources").select("active,automated_access").eq("key", SOURCE).maybeSingle();
  if (srcErr) return finish(runId, false, { reason: `Source unreadable: ${srcErr.message}` });
  if (!source?.active || source.automated_access !== "permitted") {
    return finish(runId, true, { skipped: "waiting for authorisation: the instagram_autopilot source is not active with automated access permitted", filed: 0 });
  }

  const { count: pending, error: cErr } = await db.from("radar_candidates")
    .select("id", { count: "exact", head: true }).eq("source_key", SOURCE).in("status", ["pending", "review"]);
  if (cErr) return finish(runId, false, { reason: `Review queue unreadable: ${cErr.message}` });
  if ((pending ?? 0) >= settings.queue_cap) {
    return finish(runId, true, { skipped: `review queue full (${pending} waiting, cap ${settings.queue_cap})`, filed: 0 });
  }

  const harvested = await harvestTags();

  const { data: leads, error: lErr } = await db.from("instagram_discovery_queue").select("handle,found_via,found_in,seen_count")
    .eq("status", "queued").order("seen_count", { ascending: false }).order("last_seen_at", { ascending: false }).limit(settings.batch_size * 3);
  if (lErr) return finish(runId, false, { reason: `Leads unreadable: ${lErr.message}` });

  const results: Array<{ handle: string; outcome: string }> = [];
  let lookups = 0;
  let paused: string | null = null;
  const mark = async (handle: string, status: string, note: string | null = null) => {
    results.push({ handle, outcome: status });
    await db.from("instagram_discovery_queue").update({ status, checked_at: new Date().toISOString(), note: note?.slice(0, 300) ?? null }).eq("handle", handle);
  };
  const ledger = async (handle: string, outcome: string, reason: string | null) => {
    await db.from("instagram_handle_checks").upsert({
      handle, outcome, reason: reason?.slice(0, 500) ?? null, last_checked_at: new Date().toISOString(), list_source: "instagram autopilot",
    }, { onConflict: "handle" });
  };

  for (const lead of (leads ?? []) as Array<{ handle: string; found_via: string; found_in: string | null; seen_count: number }>) {
    if (lookups >= settings.batch_size) break;
    const handle = lead.handle;
    const profileUrl = `https://www.instagram.com/${handle}/`;

    // Free checks first: listed, filed, or recently found not to be a business.
    const [listed, filed, checked] = await Promise.all([
      db.from("businesses").select("id,social_links").ilike("social_links->>instagram", `%${handle}%`).limit(20),
      db.from("radar_candidates").select("id").eq("source_record_id", profileUrl).limit(1),
      db.from("instagram_handle_checks").select("outcome,last_checked_at").eq("handle", handle).maybeSingle(),
    ]);
    const exact = ((listed.data ?? []) as Array<{ social_links: Record<string, string> | null }>)
      .some((b) => normalizeHandle(String(b.social_links?.instagram ?? "")) === handle);
    if (exact) { await mark(handle, "listed"); continue; }
    if ((filed.data ?? []).length) { await mark(handle, "already_filed"); continue; }
    const last = checked.data as { outcome?: string; last_checked_at?: string } | null;
    if (last?.outcome === "not_business" && last.last_checked_at && Date.now() - Date.parse(last.last_checked_at) < NOT_BUSINESS_DAYS * 86_400_000) {
      await mark(handle, "not_business", "checked recently"); continue;
    }

    lookups++;
    const result = await lookupInstagramBusiness(handle, undefined, undefined, { mediaLimit: 12 });
    if (!result.ok) {
      if (result.reason === "rate_limited") { paused = "Instagram's hourly allowance is used; the next run continues."; break; }
      if (result.reason === "not_found") { await ledger(handle, "not_business", result.message); await mark(handle, "not_business", result.message); }
      else if (result.reason === "not_configured") { return finish(runId, false, { reason: result.message, results }); }
      else { await ledger(handle, "error", result.message); await mark(handle, "error", result.message); }
      continue;
    }

    const p = result.profile;
    const name = (p.name ?? "").trim();
    // A name with no letter or digit ("&") is not a business name.
    if (!/[\p{L}\p{N}]/u.test(name)) { await ledger(handle, "no_name", "no business name on the profile"); await mark(handle, "no_name"); continue; }

    // Snowball: the accounts this business mentions are leads too.
    for (const m of p.media ?? []) {
      for (const h of mentionedHandles(m.caption ?? "", handle)) {
        await db.rpc("note_instagram_handle", { p_handle: h, p_via: "mention", p_in: m.permalink ?? profileUrl });
      }
    }

    // Already on NowOpen under another name? Flag it; never touch the live listing.
    let duplicateOf: string | null = null;
    let duplicateName: string | null = null;
    const nameTokens = tokens(name);
    if (nameTokens.length >= 2) {
      const probe = nameTokens.reduce((a, b) => (b.length > a.length ? b : a));
      const { data: similar } = await db.from("businesses").select("id,name").eq("is_listable", true).eq("profile_state", "published").ilike("name", `%${probe}%`).limit(200);
      const hit = probableDuplicate(name, (similar ?? []) as { id: string; name: string | null }[]);
      if (hit) { duplicateOf = hit.listing.id; duplicateName = hit.listing.name; }
    }

    // Permalinks only: media addresses expire and may not be re-hosted.
    const recentPosts = (p.media ?? []).map((m) => (m.permalink ?? "").trim()).filter(Boolean).slice(0, 12);
    const staged: Record<string, unknown> = { instagram: profileUrl, instagram_username: p.username, retrieved_at: p.retrievedAt };
    if (recentPosts.length) staged.instagram_recent_posts = recentPosts;
    if (typeof p.followersCount === "number") staged.instagram_followers = p.followersCount;
    if (typeof p.mediaCount === "number") staged.instagram_media_count = p.mediaCount;
    if (p.profilePictureUrl) staged.instagram_profile_picture_url = p.profilePictureUrl;
    const readCategory = categoryFromSelfDescription(p.biography ?? null, name);
    const via = lead.found_via === "tagged_us" ? "tagged @nowopenafrica"
      : lead.found_via === "search" ? "came up when someone searched NowOpen"
      : "was mentioned in a business's own post";

    const { error: insErr } = await db.from("radar_candidates").insert({
      duplicate_of: duplicateOf,
      source_key: SOURCE,
      source_record_id: profileUrl,
      source_url: profileUrl,
      name: name.slice(0, 200),
      description: (p.biography ?? "").trim() || null,
      website: (p.website ?? "").trim() || null,
      status: "pending",
      category: readCategory?.category ?? null,
      profile: staged,
      decision_reason:
        `Found by the Instagram Autopilot on ${new Date().toISOString().slice(0, 10)}: @${handle} ${via}`
        + (lead.found_in ? ` (${lead.found_in})` : "") + `, seen ${lead.seen_count} time(s). `
        + "Fields are as Instagram returned them for a public Business/Creator account; nothing was inferred."
        + (duplicateName ? ` Name matches an existing listing, "${duplicateName}" — check before publishing.` : ""),
    });
    if (insErr) { await ledger(handle, "error", insErr.message); await mark(handle, "error", insErr.message); continue; }
    await ledger(handle, "extracted", null);
    await mark(handle, "filed", duplicateName ? `possible duplicate of ${duplicateName}` : null);

    const u = usageFromHeaders(result.usage);
    const spent = Math.max(u.callCount ?? 0, u.totalTime ?? 0, u.totalCpuTime ?? 0);
    if (spent >= QUOTA_STOP) { paused = "Instagram's hourly allowance is nearly used; the next run continues."; break; }
  }

  return finish(runId, true, {
    harvested, lookups, filed: results.filter((r) => r.outcome === "filed").length, results,
    ...(paused ? { paused } : {}),
  });
});
