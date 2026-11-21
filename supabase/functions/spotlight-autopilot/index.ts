// spotlight-autopilot
// -------------------
// Runs every 15 minutes (pg_cron -> tick_autopilot). Picks the next few
// businesses (claimed listings, then unclaimed, then new Instagram businesses
// waiting in the Review queue), researches each from what it publishes about
// itself, builds the spotlight exactly as the Studio does, and files it in
// Spotlight Studio's Autopilot queue as needs_review.
//
// Boundaries: it never approves, publishes, sends or changes a business. It
// stores no Instagram media (posts are links; the MP4's video and stills are
// fetched when an admin downloads). It stops when switched off, when the
// review queue is full, and before Instagram's hourly quota runs out.
//
// While reading a business's recent posts it also notes @handles those posts
// mention, for the Instagram Autopilot to check (no extra Instagram calls).
//
// Auth: x-automation-key must equal AUTOMATION_SECRET. Fails closed.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { research } from "../_shared/spotlightResearch.ts";
import { buildSpotlight } from "../_shared/spotlightBuild.ts";
import { usageFromHeaders } from "../_shared/quota.ts";
import { mentionedHandles } from "../_shared/instagramMentions.ts";
import type { GalleryRow } from "../_shared/spotlight/media.ts";
import type { IgResult, ListingRow, PageResult } from "../_shared/spotlight/facts.ts";

const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

/** Stop before Meta refuses: a refused call still counts against the hour. */
const QUOTA_STOP = 70;
const SKIP_DAYS = 14;
/** A request is cut off at ~150 s: start no new spotlight after this, so the run always records its result. */
const TIME_BUDGET_MS = 90_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

interface Candidate { origin: "claimed" | "unclaimed" | "online"; candidate_key: string; business_id: string | null; handle: string | null; website: string | null; name: string | null }

async function finish(runId: number | null, ok: boolean, summary: Record<string, unknown>) {
  const now = new Date().toISOString();
  if (runId) await db.from("autopilot_runs").update({ finished_at: now, ok, summary }).eq("id", runId);
  await db.from("autopilot_settings").update({ last_run_at: now, last_result: { ok, ...summary } }).eq("key", "spotlight");
  return json({ ok, ...summary });
}

Deno.serve(async (req) => {
  if (!AUTOMATION_SECRET) return json({ ok: false, reason: "AUTOMATION_SECRET is not configured; refusing to run." }, 500);
  if (req.headers.get("x-automation-key") !== AUTOMATION_SECRET) return json({ ok: false, reason: "Unauthorised." }, 401);

  const { data: settings, error: setErr } = await db.from("autopilot_settings").select("*").eq("key", "spotlight").maybeSingle();
  if (setErr || !settings) return json({ ok: false, reason: `Settings unreadable: ${setErr?.message ?? "missing"}` }, 500);
  if (!settings.enabled) return json({ ok: true, skipped: "switched off" });

  const { data: run } = await db.from("autopilot_runs").insert({ key: "spotlight" }).select("id").single();
  const runId = (run as { id: number } | null)?.id ?? null;

  // Do not flood the reviewer: wait while the queue is full.
  const { count: waiting, error: qErr } = await db.from("spotlight_projects")
    .select("id", { count: "exact", head: true }).eq("source", "autopilot").eq("status", "needs_review");
  if (qErr) return finish(runId, false, { reason: `Queue unreadable: ${qErr.message}` });
  if ((waiting ?? 0) >= settings.queue_cap) {
    return finish(runId, true, { skipped: `review queue full (${waiting} waiting, cap ${settings.queue_cap})`, filed: 0 });
  }

  const { data: picks, error: pErr } = await db.rpc("spotlight_autopilot_candidates", { p_limit: settings.batch_size });
  if (pErr) return finish(runId, false, { reason: `Candidates unreadable: ${pErr.message}` });
  const candidates = (picks ?? []) as Candidate[];
  if (!candidates.length) return finish(runId, true, { skipped: "nothing new to spotlight", filed: 0 });

  const filed: string[] = [];
  const skipped: Array<{ key: string; reason: string }> = [];
  let mentions = 0;
  let captions = 0;
  const writerNotes: string[] = [];
  let stoppedForQuota = false;

  // The AI writer's free allowance is shared with the public page and Brand Social: after a refusal, rest it.
  const cfg = (settings.config ?? {}) as { writerPausedUntil?: string };
  let writerPaused = !!cfg.writerPausedUntil && Date.parse(cfg.writerPausedUntil) > Date.now();
  const started = Date.now();
  let outOfTime = false;
  for (const c of candidates) {
    if (Date.now() - started > TIME_BUDGET_MS) { outOfTime = true; break; }
    const skip = async (reason: string, days = SKIP_DAYS) => {
      skipped.push({ key: c.candidate_key, reason });
      await db.from("autopilot_skips").upsert({
        key: "spotlight", candidate_key: c.candidate_key, reason: reason.slice(0, 300),
        retry_after: new Date(Date.now() + days * 86_400_000).toISOString(),
      }, { onConflict: "key,candidate_key" });
    };

    let r;
    try {
      // 15 recent posts is enough to find their best one; no live media URLs (they expire; resolved at download).
      r = await research(db, { businessId: c.business_id ?? undefined, handle: c.handle ?? undefined, website: c.website ?? undefined }, { mediaLimit: 15, liveMedia: false });
    } catch (e) {
      await skip(`Research failed: ${(e as Error).message}`, 2);
      continue;
    }
    if (r.igReason === "rate_limited") { stoppedForQuota = true; break; }
    if (c.origin !== "online" && c.business_id && !r.listing) { await skip("The listing is no longer live."); continue; }

    // Handles their own posts mention: leads for the Instagram Autopilot, found for free.
    const ig = r.instagram as IgResult | null;
    for (const m of ig?.profile?.media ?? []) {
      if (m.caption) captions++;
      for (const h of mentionedHandles(m.caption ?? "", ig?.handle ?? null)) {
        const { error } = await db.rpc("note_instagram_handle", { p_handle: h, p_via: "mention", p_in: m.permalink ?? ig?.handle ?? null });
        if (!error) mentions++;
        else writerNotes.push(`mention not recorded: ${error.message}`);
      }
    }

    let gallery: GalleryRow[] = [];
    if (r.listing) {
      const { data: g, error: gErr } = await db.from("business_gallery").select("id,image_url,content_status,source_type")
        .eq("business_id", (r.listing as unknown as { id: string }).id).range(0, 59);
      if (!gErr) gallery = (g ?? []) as GalleryRow[];
    }

    const built = await buildSpotlight({
      instagram: ig, website: r.website as PageResult | null, listing: r.listing as unknown as ListingRow | null, gallery,
      noWriter: writerPaused,
      // Retry the writer once only when there is time left in this run.
      retryWaitMs: Date.now() - started < 50_000 ? 15_000 : 0,
    });
    if (!writerPaused && built.writerNote?.includes("rate_limited")) {
      writerPaused = true;
      await db.from("autopilot_settings").update({ config: { ...cfg, writerPausedUntil: new Date(Date.now() + 30 * 60_000).toISOString() } }).eq("key", "spotlight");
    }
    if (!built.queueable) { await skip(built.reason ?? "Not enough to make a spotlight.", 30); continue; }

    const p = built.project;
    const { error: insErr } = await db.from("spotlight_projects").insert({
      id: p.id, title: p.title, status: "needs_review", source: "autopilot", origin: c.origin, candidate_key: c.candidate_key,
      business_id: p.businessId, instagram_handle: p.instagramHandle, website_url: p.websiteUrl,
      facts: p.facts, copy: p.copy, media: p.media,
      design: { ...p.design, autopilot: { origin: c.origin, writer: built.writer, writerNote: built.writerNote, builtAt: new Date().toISOString(), problems: r.problems } },
      quality: p.quality,
    });
    if (insErr) { await skip(`Could not be filed: ${insErr.message}`, 1); continue; }
    filed.push(p.title);
    if (built.writerNote) writerNotes.push(`${p.title}: ${built.writerNote}`);
    await db.from("spotlight_events").insert({ project_id: p.id, action: "autopilot_built", detail: { origin: c.origin, writer: built.writer, score: p.quality.score } });

    // Pace on what Meta reports: total_time binds long before call count.
    const u = usageFromHeaders(r.igUsage ?? undefined);
    const spent = Math.max(u.callCount ?? 0, u.totalTime ?? 0, u.totalCpuTime ?? 0);
    if (spent >= QUOTA_STOP) { stoppedForQuota = true; break; }
  }

  return finish(runId, true, {
    filed: filed.length, titles: filed, skipped, mentionsNoted: mentions, captionsRead: captions,
    ...(writerNotes.length ? { notes: [...new Set(writerNotes)].slice(0, 6) } : {}),
    ...(outOfTime ? { deferred: "time budget reached; the rest wait for the next run" } : {}),
    ...(stoppedForQuota ? { paused: "Instagram's hourly allowance is nearly used; the next run continues." } : {}),
  });
});
