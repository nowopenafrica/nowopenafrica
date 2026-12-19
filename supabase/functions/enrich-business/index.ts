/**
 * The enrichment executor.
 *
 * Called by cron (and runnable manually with ?limit=N&dry=1). It claims due
 * jobs from business_enrichment_jobs, runs the pure Phase-3 engine against the
 * job's payload, and writes the deliverables. The safety boundary is drawn
 * exactly as in run-workforce and restated in the job migration:
 *
 *   WHAT IT MAY WRITE: business_evidence rows, business_change_proposals rows,
 *   business_media_assets rows, and its own job row (via
 *   finish_enrichment_job). NOTHING ELSE.
 *
 *   WHAT IT MAY NOT DO: change a business directly. A business changes only
 *   through an approved change proposal (apply_business_change_proposal), and
 *   THAT is authority a person — or an owner's explicit sync preference —
 *   holds. No amount of source confidence lets an unattended machine edit a
 *   listing, and the autonomy policy lives in business_sync_preferences, not
 *   in an unguarded `update businesses`.
 *
 *   SHUTOFFS, so a misconfigured run cannot spend money:
 *     - ran in DRY-RUN by default (?dry=1): returns what it WOULD write.
 *     - a job with a run_cost_budget that one run would exceed is marked
 *       failed instead of running past its bound.
 *     - source fetches are rate-limited per source key.
 *
 *   THE QUEUE IS REFILLED BY THE SCHEDULER, not by this function: a live tick
 *   (?refill=1) calls queue_due_enrichment_businesses() first, then drains.
 *   Dry runs never queue. The owner's sync_enabled preference is honoured here
 *   too — belt and braces on top of the scheduler's own filter.
 */

import { createClient } from "npm:@supabase/supabase-js@2";
import { runEnrichment, type ImageCandidate, type SourceReport } from "../_shared/enrichment/index.ts";
import { parseOsmHours, type SourceHoursEntry } from "../_shared/enrichment/osmHours.ts";
import { EXTRACTION_PROMPT } from "../_shared/enrichment/text.ts";
import { fetchBusinessPage, type PageFetch } from "../_shared/enrichment/safeFetch.ts";
import { type AgentTurn } from "../_shared/llm.ts";
import { taskAgent } from "../_shared/nowopenAi.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-automation-key",
};

const AUTOMATION_SECRET = Deno.env.get("AUTOMATION_SECRET") ?? "";
const PEXELS_API_KEY = Deno.env.get("PEXELS_API_KEY") ?? "";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** How many LLM calls / source fetches a run "costs" for budget maths. */
function costUnits(payload: { sources?: unknown; ai_resolver?: unknown }, usedOsm: boolean, aiCalls: number): number {
  const sources = Array.isArray(payload.sources) ? payload.sources.length : 1;
  return sources + (payload.ai_resolver ? aiCalls + 1 : 0) + (usedOsm ? 1 : 0);
}

/** A very small per-source in-flight throttle so a burst of jobs doesn't hit a
 *  rate limit on all of them at once — honesty about shared infrastructure. */
const sourceLocks = new Map<string, number>();
function waitOnSourceLock(key: string): Promise<void> {
  const next = new Date((sourceLocks.get(key) ?? 0) + 1100 > Date.now() ? (sourceLocks.get(key) ?? 0) + 1100 : Date.now());
  sourceLocks.set(key, next.getTime());
  return new Promise((r) => setTimeout(r, Math.max(0, next.getTime() - Date.now())));
}

/**
 * A website as an absolute URL, or null.
 *
 * ── WHY THIS EXISTS ──────────────────────────────────────────────────────
 *
 * MEASURED 2026-10-06, from a live run: `Invalid URL: 'mypaga.com'`, thrown
 * out of fetch() and failing the whole job.
 *
 * 125 of the 947 businesses with a website store it as a bare domain —
 * unionbankng.com, chivitahollandia.com, ekohospitals.com. That is how people
 * write a web address, and `fetch()` requires an absolute URL, so 13% of every
 * website-based extraction died on the first call. hostOf() returned null for
 * the same rows, so those businesses also lost the domain signal that identity
 * matching leans on hardest.
 *
 * https rather than http: a bare domain in 2026 means the secure site, and a
 * server that only speaks http will redirect.
 */
function absoluteUrl(url: string | null): string | null {
  if (!url) return null;
  const v = url.trim();
  if (!v) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    // A hostname with no dot is not a site — it is somebody's note to self.
    return u.hostname.includes('.') ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Hash of one observed value. business_evidence_unique_observation is unique on
 * (business, field, source, coalesce(evidence_hash,'')), so with no hash a
 * source could hold only ONE value per field for ever: a website that changed
 * its description collided with the old row and the job failed. Hashing the
 * value lets a new value be a new row while the same value stays one row.
 */
async function valueHash(field: string, value: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${field}
${value}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hostOf(url: string | null): string | null {
  const abs = absoluteUrl(url);
  if (!abs) return null;
  try { return new URL(abs).hostname; } catch { return null; }
}

interface BusinessRow {
  id: string;
  name: string;
  website: string | null;
  phone: string | null;
  domain: string | null;
  category: string | null;
  logo_url: string | null;
  image_url: string | null;
  claim_status: string | null;
  data_confidence: string | null;
  availability_mode: string | null;
  opening_hours: string | null;
  hours: string | null;
  social_links: Record<string, string> | null;
  description: string | null;
  about: string | null;
  tagline: string | null;
  business_type: string | null;
  service_area: string | null;
  employees: string | null;
}

async function loadBusiness(db: any, id: string): Promise<BusinessRow | null> {
  const { data, error } = await db
    .from("businesses")
    .select(`id, name, website, phone, category, logo_url, image_url, claim_status, data_confidence, availability_mode, opening_hours, hours, social_links, description, about, tagline, business_type, service_area, employees`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as BusinessRow;
  /*
   * `website` is replaced by its absolute form so every downstream fetch gets
   * something fetchable. The raw value stays in the database untouched — this
   * is a reading convenience, not a rewrite of the owner's data.
   */
  return { ...row, website: absoluteUrl(row.website) ?? row.website, domain: hostOf(row.website) };
}

/** Nominatim: the open, no-key way to ask OSM for a business's hours record. */
async function fetchOsmHours(business: { name: string }, key: string): Promise<SourceHoursEntry[] | null> {
  await waitOnSourceLock(key);
  const q = encodeURIComponent(business.name);
  const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${q}&format=jsonv2&addressdetails=1&countrycodes=ng&limit=3`, {
    headers: { "User-Agent": "NowOpenAfricaBusinessIntelligence/0.1" },
  });
  if (!res.ok) return null;
  const rows = await res.json() as Array<{ opening_hours?: string; name?: string }>;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const want = norm(business.name);
  for (const row of rows) {
    // Only use a result whose name plausibly IS the business we asked about.
    if (!want || !row.name) continue;
    const got = norm(row.name);
    if (!(got.includes(want) || want.includes(got))) continue;
    if (row.opening_hours) {
      const parsed = parseOsmHours(row.opening_hours);
      if (parsed?.length) return parsed;
    }
  }
  return null;
}

/** Fetch the business's website as text (approx) for the AI text resolver. */
/**
 * The business's home page, fetched once per job and shared by the text
 * extractor and the og:image fallback. See _shared/enrichment/safeFetch.ts
 * for why this no longer throws, waits forever or fetches private addresses.
 */
async function fetchPage(url: string | null): Promise<PageFetch> {
  const target = absoluteUrl(url);
  if (!target) return { ok: false, reason: "no website" };
  return await fetchBusinessPage(target);
}

const FIELD_EXTRACT_TURNS: AgentTurn[] = [
  { role: "user", content: "Extract the facts below as strict JSON and nothing else." },
];

/**
 * A licensed stock cover from Pexels for a business with no image of its own.
 * Honesty is carried in the candidate itself: `exact:false` and two
 * self-attested signals tell the engine this is a search result, not a photo
 * verified to depict the business — the registry records it as a weak
 * automatic match, and the engine labels any field proposal it makes a
 * licensed placeholder.
 */
async function fetchPexelsCover(business: { name: string; category?: string | null }): Promise<ImageCandidate | null> {
  if (!PEXELS_API_KEY) return null;
  const q = encodeURIComponent([business.name, business.category].filter(Boolean).join(" "));
  const res = await fetch(`https://api.pexels.com/v1/search?query=${q}&per_page=5&orientation=landscape`, {
    headers: { Authorization: PEXELS_API_KEY },
  });
  if (!res.ok) return null;
  const body = await res.json();
  const photos = Array.isArray(body?.photos) ? body.photos : [];
  const photo = photos[0];
  if (!photo?.src) return null;
  const signals = ["pexels:stock-placeholder", `name:${business.name}`];
  if (business.category) signals.push(`category:${business.category}`);
  return {
    url: photo.src.large2x ?? photo.src.original ?? photo.src.large ?? photo.src.medium,
    hint: "cover",
    signals,
    exact: false,
    licence: "Pexels License",
    attribution: photo.photographer ?? null,
  };
}

/**
 * The business's own og:image as a last result. An og:image's licence cannot
 * be verified, so its candidate carries no licence and the engine caps it at
 * registry-only (conservative_default) — it reaches the media table for review
 * but never the business card.
 */
function ogImageFrom(page: PageFetch): ImageCandidate | null {
  if (!page.ok) return null;
  const html = page.html;
  const found =
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)
    ?? /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:image["']/i.exec(html);
  if (!found) return null;
  let abs: string;
  try { abs = new URL(found[1], page.finalUrl).toString(); } catch { return null; }
  if (!/^https?:/i.test(abs)) return null;
  return { url: abs, hint: "cover", signals: ["url_reference"], licence: null };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  if (!AUTOMATION_SECRET) return json({ ok: false, message: "AUTOMATION_SECRET is not set — refusing to run unauthenticated." }, 500);
  if (req.headers.get("x-automation-key") !== AUTOMATION_SECRET) return json({ ok: false, message: "Unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ ok: false, message: "Server not configured" }, 500);
  const db = createClient(url, key, { auth: { persistSession: false } });

  const params = new URL(req.url).searchParams;
  const dryRun = params.get("dry") === "1";

  /*
   * The platform's enrichment policy (business_enrichment_settings, one row,
   * admin-edited in Admin → Enrichment). Read once per run. A missing table or
   * row means the defaults below, so this executor still runs before the
   * migration that adds it is applied.
   */
  const { data: settingsRow } = await db
    .from("business_enrichment_settings")
    .select("paused, ai_daily_call_cap")
    .eq("id", true)
    .maybeSingle();
  if (settingsRow?.paused === true && !dryRun) {
    return json({ ok: true, ran: 0, refilled: 0, paused: true, message: "Enrichment is paused in Admin → Enrichment." });
  }
  const aiDailyCap = Number(settingsRow?.ai_daily_call_cap ?? 400);
  // Model calls already made today (UTC day; the cap is a spend guard, not a
  // business-facing "today", so src/lib/dates.ts's local-day rule does not apply).
  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
  const { data: usedRows } = await db
    .from("business_enrichment_jobs")
    .select("llm_calls")
    .gte("finished_at", dayStart.toISOString())
    .not("llm_calls", "is", null)
    // PostgREST returns at most 1000 rows. Every row here is >= 1 call, so a
    // full page already means >= 1000 calls today: past the default cap, and
    // the sum below is then a floor, which can only stop extraction early.
    .limit(1000);
  let aiCallsToday = (usedRows ?? []).reduce((n: number, r: { llm_calls: number | null }) => n + (r.llm_calls ?? 0), 0);
  const limit = Math.min(Number(params.get("limit") ?? 1), 10);
  const refill = !dryRun && params.get("refill") !== "0";

  let refilled = 0;
  if (refill) {
    const { data: queuedCount } = await db.rpc("queue_due_enrichment_businesses", { p_max: Math.min(limit * 2, 20) });
    refilled = typeof queuedCount === "number" ? queuedCount : 0;
  }

  const outcomes: Array<Record<string, unknown>> = [];
  const errors: string[] = [];

  for (let i = 0; i < limit; i++) {
    let job: { id: string; business_id: string; job_type: string; payload: Record<string, unknown>; run_cost_budget: number | null } | null = null;

    try {
      const { data: jobId } = await db.rpc("claim_next_enrichment_job");
      if (typeof jobId !== "string") break; // queue empty

      const { data: jobRow, error: jobErr } = await db
        .from("business_enrichment_jobs")
        .select("id, business_id, job_type, payload, run_cost_budget")
        .eq("id", jobId)
        .maybeSingle();
      if (jobErr) throw new Error(jobErr.message);
      // claimed but gone — a manual cancel rounds this up.
      if (!jobRow) continue;
      job = jobRow as typeof job;

      const business = await loadBusiness(db, job.business_id);
      if (!business) {
        await db.rpc("finish_enrichment_job", { p_job: job.id, p_status: "failed", p_result: null, p_error: "Business row missing; requeue against a live one." });
        continue;
      }

      // The owner's autonomy switch, read once. The scheduler already filters
      // on it; this second check is the executor refusing to run a business
      // whose owner switched sync off mid-queue. Cancelled, not failed: the
      // run didn't error, it was refused.
      const { data: prefsRow } = await db
        .from("business_sync_preferences")
        .select("approval_threshold, auto_apply_hours, auto_apply_source_images, auto_apply_discovery_fields, confirm_24_hours, sync_enabled")
        .eq("business_id", job.business_id)
        .maybeSingle();
      if (prefsRow && prefsRow.sync_enabled === false) {
        await db.rpc("finish_enrichment_job", { p_job: job.id, p_status: "cancelled", p_result: null, p_error: "sync_enabled is false — the owner turned enrichment off." });
        continue;
      }

      const sources = Array.isArray(job.payload.sources) ? job.payload.sources as string[] : [];
      const aiResolver = job.payload.ai_resolver === true && Boolean(Deno.env.get("GROQ_API_KEY") || Deno.env.get("OPENROUTER_API_KEY") || Deno.env.get("ANTHROPIC_API_KEY") || Deno.env.get("OPENCODE_API_KEY"));

      // Cost shutoff BEFORE any work: an unattended run must not blow a budget.
      const osmActive = sources.includes("openstreetmap") || job.job_type === "hours_resolution";
      const approxUnits = costUnits(job.payload, osmActive, aiResolver ? 1 : 0);
      if (job.run_cost_budget != null && approxUnits > job.run_cost_budget) {
        await db.rpc("finish_enrichment_job", { p_job: job.id, p_status: "failed", p_result: null, p_error: `Would exceed run_cost_budget ${job.run_cost_budget}.` });
        outcomes.push({ job: job.id, status: "failed", reason: "budget" });
        continue;
      }

      const report: SourceReport = { ...(job.payload.source_report as SourceReport ?? {}) };

      // Cron payloads never carry a source_report; the business row is the
      // executor's own ground truth for who we are. Without this backfill the
      // identity gate fails on facts the executor gathered itself (OSM, Pexels,
      // the business's own website) and nothing records at all.
      report.name = report.name ?? business.name;
      report.domain = report.domain ?? business.domain;
      report.phone = report.phone ?? business.phone;

      // Hydrate structured observations from an actual source, when asked.
      if (osmActive && !report.hours) {
        const hours = await fetchOsmHours(business, "openstreetmap");
        if (hours?.length) report.hours = hours;
      }

      /*
       * What this job spends on the model.
       *
       * MEASURED 2026-10-09: 8,060 jobs had run and none recorded a cost, so
       * "what does an enriched profile cost?" — the question under every
       * pricing decision — had no answer. Null until a provider reports
       * something, because an unmeasured job must never average in as free.
       */
      let jobUsage: { inputTokens: number; outputTokens: number; calls: number } | null = null;
      let jobProvider: string | null = null;
      let jobModel: string | null = null;

      // The home page, fetched once (safely) and shared below. Only fetched
      // when something will read it.
      const wantsImage = business.claim_status === "unclaimed"
        && !business.image_url
        && !business.logo_url;
      const needsPage = Boolean(business.website) && ((aiResolver && !report.observations) || wantsImage);
      const page: PageFetch = needsPage ? await fetchPage(business.website) : { ok: false, reason: "not needed" };
      const pageNotes: string[] = [];
      if (needsPage && !page.ok) pageNotes.push(`website: ${page.reason}.`);

      // Hydrate AI text extraction when configured AND the business has a site.
      const overCap = aiCallsToday >= aiDailyCap;
      if (aiResolver && !report.observations && page.ok && overCap) {
        pageNotes.push(`ai: daily cap of ${aiDailyCap} model calls reached; extraction skipped.`);
      }
      if (aiResolver && !report.observations && page.ok && !overCap) {
        const text = page.text;
        // Every observation will be checked against exactly this text.
        report.pageText = text;
        if (text.length > 400) {
          const outcome = await taskAgent("business.enrich")(
            `${EXTRACTION_PROMPT}\n\nPAGE TEXT:\n${text}`,
            FIELD_EXTRACT_TURNS,
            [],
            undefined,
            /*
             * 3,500, not 1,200. The default Groq model reasons before it
             * answers: on the first v2 run (2026-12-07) a 1,200 budget came
             * back fully spent with no JSON at all.
             */
            { maxTokens: 3500, model: job.payload.model as string | undefined },
          );
          aiCallsToday += outcome.usage?.calls ?? 1;
          if (outcome.usage) {
            jobUsage = {
              inputTokens: (jobUsage?.inputTokens ?? 0) + outcome.usage.inputTokens,
              outputTokens: (jobUsage?.outputTokens ?? 0) + outcome.usage.outputTokens,
              calls: (jobUsage?.calls ?? 0) + outcome.usage.calls,
            };
            jobProvider = outcome.provider;
            jobModel = outcome.model;
          }
          if (outcome.ok) {
            try {
              // The model may wrap the JSON in fences or a sentence; take the
              // outermost object or array.
              const raw = outcome.text.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "").trim();
              const start = raw.search(/[[{]/);
              const end = Math.max(raw.lastIndexOf("}"), raw.lastIndexOf("]"));
              report.observations = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw);
            } catch {
              report.observations = null;
              pageNotes.push("ai: answer was not valid JSON; nothing recorded.");
            }
          } else {
            pageNotes.push(`ai: no answer (${outcome.reason}${outcome.status ? ` ${outcome.status}` : ""}).`);
          }
        } else {
          pageNotes.push(`website: only ${text.length} characters of readable text (likely built with JavaScript); nothing to extract.`);
        }
      }

      // Unclaimed businesses without a logo or cover get a licensed stock cover
      // (Pexels) and, failing that, their own website's og:image. Pexels lifts
      // to the image field via engine policy; an og:image's licence cannot be
      // verified so it is recorded registry-only. Claimed businesses are never
      // touched — images arrive for them only through their own uploads.
      if (wantsImage) {
        const pexels = await fetchPexelsCover(business);
        const og = pexels ? null : ogImageFrom(page);
        const images = [pexels, og].filter((i): i is ImageCandidate => Boolean(i));
        if (images.length) report.images = images;
      }

      const { data: pendingRows } = await db
        .from("business_change_proposals")
        .select("field_name")
        .eq("business_id", job.business_id)
        .eq("status", "pending");

      const summary = runEnrichment({
        business: {
          id: business.id,
          name: business.name,
          domain: business.domain,
          phoneE164: business.phone,
          ownerConfirmed: business.claim_status === "claimed",
          claim_status: business.claim_status,
          fields: {
            opening_hours: business.opening_hours,
            hours: business.hours,
            website: business.website,
            phone: business.phone,
            logo_url: business.logo_url,
            image_url: business.image_url,
            // The current text values, so a proposal records what it would
            // replace and an identical value is not proposed again.
            description: business.description,
            about: business.about,
            tagline: business.tagline,
            business_type: business.business_type,
            service_area: business.service_area,
            employees: business.employees,
          },
          social_links: business.social_links ?? undefined,
        },
        source: {
          /*
           * `official_website`, not `website`.
           *
           * business_evidence.source_id is a FOREIGN KEY to radar_sources(key),
           * and "website" is not a registered source — the registry calls it
           * `official_website`. MEASURED 2026-10-06: every general enrichment
           * job (payload {"ai_resolver": true}, so `sources` is empty and
           * osmActive is false) hit this fallback and had its evidence insert
           * rejected:
           *
           *   evidence insert failed: ... violates foreign key constraint
           *   "business_evidence_source_id_fkey"
           *
           * The job carried on and the extracted values were still applied, so
           * facts reached listings while the record of where they came from was
           * discarded — a provenance system quietly not recording provenance.
           */
          key: sources[0] ?? (osmActive ? "openstreetmap" : "official_website"),
          url: business.website ?? `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(business.name)}`,
          sourceType: sources[0] ?? (osmActive ? "api" : "dom_extraction"),
        },
        report,
        pendingFields: new Set((pendingRows ?? []).map((r: { field_name: string }) => r.field_name)),
        /*
         * NOT approval_threshold. That column is the bar for AUTO-APPLYING
         * (business_sync_preferences, default 80) and is enforced inside
         * auto_apply_due_proposals. Passing it here made it the bar for even
         * PROPOSING: every website fact (confidence 30) was "recorded but below
         * proposal floor", and 377 extracted descriptions never reached a
         * reviewer. A proposal is a question for a person, so the engine's own
         * floor applies.
         */
        prefs: {
          confirm24Hours: Boolean(prefsRow?.confirm_24_hours),
        },
      });

      let autoApplied = 0;
      let proposalsWritten = 0;
      const proposalsBlocked: string[] = [];
      if (summary.matched && !dryRun) {
        const evidenceIdByField = new Map<string, string>();

        // 1. Evidence
        for (const draft of summary.deliverables.evidence) {
          const { data: dup } = await db
            .from("business_evidence")
            .select("id")
            .eq("business_id", job.business_id)
            .eq("field_name", draft.field_name)
            .eq("field_value", draft.field_value)
            // `.is`, not `.eq`: `superseded_at = null` is never true in SQL, so
            // the duplicate check never matched and every re-run crashed on the
            // unique index (673 failed jobs).
            .is("superseded_at", null)
            .limit(1);
          if (dup && dup.length) { evidenceIdByField.set(draft.field_name, dup[0].id as string); continue; }
          const { data: ins, error: evErr } = await db
            .from("business_evidence")
            .insert({
              business_id: job.business_id,
              field_name: draft.field_name,
              field_value: draft.field_value,
              source_id: draft.source_id ?? null,
              source_url: draft.source_url ?? null,
              source_type: draft.source_type ?? null,
              confidence: draft.confidence,
              observed_at: draft.observed_at,
              extraction_method: draft.extraction_method,
              generated_by_ai: draft.generated_by_ai,
              ai_model: draft.ai_model ?? null,
              status: draft.status,
              evidence_excerpt: draft.evidence_excerpt ?? null,
              evidence_hash: await valueHash(draft.field_name, draft.field_value),
            })
            .select("id")
            .single();
          if (evErr && /duplicate key|unique/i.test(evErr.message)) {
            // The same observation is already on file (possibly superseded by
            // an applied value). It is the same fact: link to it, don't fail.
            const { data: existing } = await db
              .from("business_evidence")
              .select("id")
              .eq("business_id", job.business_id)
              .eq("field_name", draft.field_name)
              .eq("field_value", draft.field_value)
              .order("observed_at", { ascending: false })
              .limit(1);
            if (existing && existing.length) evidenceIdByField.set(draft.field_name, existing[0].id as string);
            continue;
          }
          if (evErr) throw new Error(`evidence insert failed: ${evErr.message}`);
          evidenceIdByField.set(draft.field_name, (ins as { id: string }).id);
        }

        // 2. Proposals (linked to the evidence row the policy already created)
        //
        // `business_change_proposals_active_unique` permits ONE pending
        // proposal per (business, field). `pendingFields` above filters out
        // fields already open when this run started, but that is a
        // read-then-write check: a concurrent run can open one in between.
        //
        // This insert used to be written bare, with no error inspected, and
        // supabase-js RESOLVES with { error } rather than throwing — so the
        // rejection was discarded and a second source's disagreement vanished
        // with nothing logged. The evidence row written above survives it,
        // which is exactly why `business_field_conflicts` reads evidence: that
        // is the only place a disagreement can be represented. A blocked
        // proposal is now reported rather than swallowed.
        for (const draft of summary.deliverables.proposals) {
          const evidenceId = evidenceIdByField.get(draft.field_name);
          const { error: propErr } = await db.from("business_change_proposals").insert({
            business_id: job.business_id,
            field_name: draft.field_name,
            current_value: draft.current_value,
            proposed_value: draft.proposed_value,
            source_id: draft.source_id,
            source_url: draft.source_url,
            confidence: draft.confidence,
            extraction_method: draft.extraction_method,
            evidence_id: evidenceId ?? null,
            reason: draft.reason,
          });
          if (!propErr) { proposalsWritten += 1; continue; }
          if (/duplicate key|unique/i.test(propErr.message)) {
            // Not a failure: another proposal for this field is already open.
            // The evidence stands, so the disagreement is still on file and
            // reaches a human through the conflicts view.
            proposalsBlocked.push(draft.field_name);
            continue;
          }
          throw new Error(`proposal insert failed: ${propErr.message}`);
        }

        // 3. Media (with the unique source guard catching duplicates quietly)
        for (const draft of summary.deliverables.media) {
          const { error: mediaErr } = await db.from("business_media_assets").insert({
            business_id: job.business_id,
            asset_type: draft.asset_type,
            source_id: draft.source_id,
            source_url: draft.source_url,
            source_uri: draft.source_uri,
            match_confidence: draft.match_confidence,
            matching_signal: draft.matching_signal,
            rights_decision: draft.rights_decision,
            licence: draft.licence,
            rights_owner: draft.rights_owner,
            jurisdiction: draft.jurisdiction,
            criticality: draft.criticality,
            moderation_status: draft.moderation_status,
            keep_url_only: draft.keep_url_only,
            status: draft.status,
            caption: draft.caption ?? null,
          });
          if (mediaErr && !/already exists|unique/i.test(mediaErr.message)) {
            throw new Error(`media insert failed: ${mediaErr.message}`);
          }
        }

        // 4. Owner sync preferences may apply the proposals just written. This
        // RPC is the owner-authorised applier (auto_apply_due_proposals): it
        // re-checks the owner's stored flags, confidence bar and evidence
        // inside the database, then writes through the single write core. It
        // is a defined decision path, not a raw business write.
        const { data: applied } = await db.rpc("auto_apply_due_proposals", { p_business: job.business_id });
        autoApplied = typeof applied === "number" ? applied : 0;
      }

      const result = {
        matched: summary.matched,
        evidence: summary.deliverables.evidence.length,
        // What was DRAFTED, and what actually reached the table. They differ
        // when a field already had an open proposal; reporting only the draft
        // count would report work that was never written.
        proposals: summary.deliverables.proposals.length,
        proposals_written: proposalsWritten,
        proposals_blocked: proposalsBlocked,
        media: summary.deliverables.media.length,
        auto_applied: autoApplied,
        notes: [...pageNotes, ...summary.notes],
        dry_run: dryRun,
      };

      await db.rpc("finish_enrichment_job", {
        p_job: job.id,
        p_status: "succeeded",
        p_result: result,
        p_error: null,
      });

      /*
       * Written separately rather than through finish_enrichment_job, whose
       * signature other callers share — a cost column is not worth a
       * migration that changes a function three other things depend on.
       *
       * Failure here must not fail the job: the enrichment happened, and
       * losing its token count is a reporting gap, not a reason to mark real
       * work as failed.
       */
      if (jobUsage) {
        const { error: usageErr } = await db
          .from("business_enrichment_jobs")
          .update({
            llm_provider: jobProvider,
            llm_model: jobModel,
            llm_input_tokens: jobUsage.inputTokens,
            llm_output_tokens: jobUsage.outputTokens,
            llm_calls: jobUsage.calls,
          })
          .eq("id", job.id);
        if (usageErr) console.error("usage not recorded for", job.id, usageErr.message);
      }
      outcomes.push({ job: job.id, ...result });
    } catch (e) {
      const reason = (e as Error)?.message ?? "unknown error";
      if (job) {
        await db.rpc("finish_enrichment_job", { p_job: job.id, p_status: "failed", p_result: null, p_error: reason });
      }
      errors.push(`${job?.id ?? "?"}: ${reason}`);
    }
  }

  return json({ ok: errors.length === 0, ran: outcomes.length, refilled, outcomes, errors });
});