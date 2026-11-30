import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import {
  generateImage,
  healthFromOutcome,
  parseModelRef,
  probeImageProvider,
  type ImageHealth,
  type ImageOutcome,
} from "../_shared/imagegen.ts";
import {
  clampSize,
  decideModel,
  estimateCostUsd,
  MODEL_COLUMNS,
  pickDefaultModel,
  type ModelRow,
} from "../_shared/aiRegistry.ts";

// Key art and AI clip generation for Studio.
//
// STAGE 1 (2026-11-30): the ai_models registry decides what runs. Only ACTIVE
// models serve people; a model becomes active only after an admin's test
// generation here succeeds (test:true), which records last_verified_at, and an
// admin then switches it on. Every call writes an ai_generation_jobs row
// (model, endpoint, version, cost estimate, outcome) and a successful image is
// stored privately in create-artwork/<user>/ai/<job>.<ext>.
//
// SIGN-IN REQUIRED (Stage 0): the anon key is a valid JWT and passes the
// gateway, so the user is resolved here.
//
// Charging NOC is Stage 2 and needs founder approval; until then the per-model
// daily_limit_per_user (rolling 24 h) bounds what each person can spend.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const USER_LIMIT_MAX = 24;
const IP_LIMIT_MAX = 48;
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_PROMPT = 800;
const OUTPUT_BUCKET = "create-artwork";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const svc = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});

async function loadModels(): Promise<ModelRow[]> {
  const { data, error } = await svc.from("ai_models").select(MODEL_COLUMNS);
  if (error) {
    console.error("ai_models read failed:", error.message);
    return [];
  }
  return (data ?? []) as ModelRow[];
}

// --- health ------------------------------------------------------------------
//
// A real call, not "which key is set": the default ACTIVE model is probed at
// most every 10 minutes per isolate, and every real default-model call
// refreshes it for free. No active model means state "none" and no spend.

const HEALTH_TTL_MS = 10 * 60_000;
let health: ImageHealth | null = null;
let probing: Promise<ImageHealth> | null = null;

async function currentHealth(): Promise<ImageHealth> {
  if (health && Date.now() - Date.parse(health.checkedAt) < HEALTH_TTL_MS) return health;
  if (!probing) {
    probing = (async () => {
      const row = pickDefaultModel(await loadModels(), "image");
      if (!row) {
        return {
          ok: false, state: "none", provider: "none", model: null,
          label: "No image model is active yet", checkedAt: new Date().toISOString(),
        } as ImageHealth;
      }
      const side = row.params?.sizes === "fixed" ? 256 : clampSize(row, 256, 256).width;
      return probeImageProvider(row.id, row.label, side);
    })()
      .then((h) => (health = h))
      .finally(() => { probing = null; });
  }
  return probing;
}

// --- helpers -----------------------------------------------------------------

function userClient(req: Request): SupabaseClient {
  return createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false },
  });
}

async function signedInUser(req: Request): Promise<{ id: string; client: SupabaseClient } | null> {
  if (!/^Bearer\s+\S+/i.test(req.headers.get("Authorization") ?? "")) return null;
  const client = userClient(req);
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user) return null;
  return { id: data.user.id, client };
}

async function isAdmin(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc("is_admin");
  if (error) return false;
  return data === true;
}

function dataUrlBytes(dataUrl: string): { bytes: Uint8Array; contentType: string } | null {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, contentType: m[1] };
}

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "video/mp4": "mp4" };

async function recordEvent(providerId: string | null, jobId: string | null, kind: string, outcome: ImageOutcome) {
  if (outcome.ok) return;
  const { error } = await svc.from("ai_provider_events").insert({
    provider_id: providerId, job_id: jobId, kind,
    http_status: outcome.status ?? null,
    detail: `${outcome.reason}${outcome.detail ? `: ${outcome.detail}` : ""}`.slice(0, 500),
  });
  if (error) console.error("ai_provider_events insert failed:", error.message);
}

// --- handler -----------------------------------------------------------------

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  if (req.method === "GET") {
    try {
      return json(await currentHealth());
    } catch (e) {
      console.error("Health probe threw:", e);
      return json({
        ok: false, state: "failing", provider: "none", model: null,
        label: "Health check failed", checkedAt: new Date().toISOString(),
      });
    }
  }

  const user = await signedInUser(req);
  if (!user) return json({ ok: false, reason: "auth_required" }, 401);

  if (
    isRateLimited(`user:${user.id}`, USER_LIMIT_MAX, RATE_LIMIT_WINDOW_MS) ||
    isRateLimited(`ip:${getClientIp(req)}`, IP_LIMIT_MAX, RATE_LIMIT_WINDOW_MS)
  ) {
    return json({ ok: false, reason: "rate_limited" }, 429);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, reason: "error", detail: "Body must be JSON." }, 400);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, MAX_PROMPT) : "";
  if (!prompt) return json({ ok: false, reason: "error", detail: "Missing prompt." }, 400);

  const kind = body.kind === "video" ? "video" : "image";
  const requested = typeof body.model === "string" && body.model.trim() ? body.model.trim().slice(0, 200) : undefined;
  const ownKey = typeof body.apiKey === "string" && body.apiKey.trim() ? body.apiKey.trim() : undefined;
  const test = body.test === true;
  const seed = Number.isFinite(Number(body.seed)) ? Number(body.seed) : undefined;
  const duration = Number.isFinite(Number(body.duration)) ? Number(body.duration) : undefined;

  const admin = test ? await isAdmin(user.client) : false;
  if (test && !admin) return json({ ok: false, reason: "auth", detail: "Model tests are for administrators." }, 403);

  // --- choose the model ------------------------------------------------------
  //
  // A personal key pays for its own call, so it may reach any model ref the
  // provider layer understands (the Custom option). Everything else must be a
  // registry model the decision allows.
  const rows = await loadModels();
  let row: ModelRow | null = null;
  let ref: string | undefined;

  if (ownKey) {
    row = requested ? rows.find((r) => r.id === requested) ?? null : null;
    ref = requested;
    if (!ref || !parseModelRef(ref).provider) {
      return json({ ok: false, reason: "model_unavailable", detail: "With your own key, name a model like fal:owner/name." });
    }
  } else {
    const decision = decideModel(rows, requested, { test, admin, modality: kind });
    if (!decision.ok) return json({ ok: false, reason: decision.reason, detail: decision.detail });
    row = decision.row;
    ref = row.id;
  }

  // --- daily allowance (until NOC charging, Stage 2) -------------------------
  if (row && !ownKey && !test) {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { count, error } = await svc
      .from("ai_generation_jobs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("model_id", row.id)
      .eq("is_test", false)
      .neq("status", "failed")
      .gte("created_at", since);
    if (error) {
      console.error("daily count failed:", error.message);
      return json({ ok: false, reason: "error", detail: "Could not check today's allowance." });
    }
    if ((count ?? 0) >= row.daily_limit_per_user) {
      return json({
        ok: false, reason: "daily_limit",
        detail: `${row.label} allows ${row.daily_limit_per_user} a day while in preview.`,
      });
    }
  }

  const size = clampSize(row, Number(body.width), Number(body.height));
  const provider = parseModelRef(ref).provider ?? null;

  // --- job row ---------------------------------------------------------------
  const { data: job, error: jobError } = await svc.from("ai_generation_jobs").insert({
    user_id: user.id,
    model_id: row?.id ?? null,
    provider_id: provider,
    endpoint: row?.endpoint ?? parseModelRef(ref).model ?? null,
    model_version: row?.version ?? null,
    modality: kind,
    status: "processing",
    is_test: test,
    own_key: Boolean(ownKey),
    prompt,
    params: { ...size, seed, duration },
    est_cost_usd: ownKey ? null : estimateCostUsd(row, size.width, size.height),
    started_at: new Date().toISOString(),
  }).select("id").single();
  if (jobError || !job) {
    console.error("job insert failed:", jobError?.message);
    return json({ ok: false, reason: "error", detail: "Could not start the job." });
  }

  const started = Date.now();
  let result: ImageOutcome;
  try {
    result = await generateImage({
      prompt, ...size, seed, model: ref,
      apiKey: ownKey, // used for this request only, never stored
      kind, duration,
    });
  } catch (e) {
    result = { ok: false, reason: "error", detail: String(e).slice(0, 300) };
  }

  // --- store the output ------------------------------------------------------
  let outputPath: string | null = null;
  if (result.ok) {
    const decoded = dataUrlBytes(result.dataUrl);
    if (decoded) {
      const ext = EXT[decoded.contentType] ?? "bin";
      outputPath = `${user.id}/ai/${job.id}.${ext}`;
      const { error: upErr } = await svc.storage.from(OUTPUT_BUCKET)
        .upload(outputPath, decoded.bytes, { contentType: decoded.contentType, upsert: false });
      if (upErr) {
        console.error("output upload failed:", upErr.message);
        outputPath = null;
      } else {
        const { error: outErr } = await svc.from("ai_generation_outputs").insert({
          job_id: job.id, user_id: user.id, bucket: OUTPUT_BUCKET, path: outputPath,
          content_type: decoded.contentType, bytes: decoded.bytes.length,
        });
        if (outErr) console.error("output row insert failed:", outErr.message);
      }
    }
  }

  const { error: updErr } = await svc.from("ai_generation_jobs").update({
    status: result.ok ? "succeeded" : "failed",
    error_reason: result.ok ? null : result.reason,
    error_detail: result.ok ? null : (result.detail ?? null)?.slice(0, 500) ?? null,
    finished_at: new Date().toISOString(),
    duration_ms: Date.now() - started,
  }).eq("id", job.id);
  if (updErr) console.error("job update failed:", updErr.message);

  if (!result.ok) {
    console.warn(`Generation failed: ${result.reason}`, result.status ?? "", result.detail ?? "");
    await recordEvent(provider, job.id, test ? "test_failure" : "failure", result);
  }

  // --- test bookkeeping ------------------------------------------------------
  if (test && row) {
    const now = new Date().toISOString();
    const { error: testErr } = await svc.from("ai_models").update({
      last_test_at: now,
      last_test_ok: result.ok,
      last_test_detail: result.ok
        ? `Generated ${size.width}x${size.height} in ${Date.now() - started} ms${outputPath ? ` (${outputPath})` : ""}`
        : `${result.reason}${result.detail ? `: ${result.detail}` : ""}`.slice(0, 500),
      ...(result.ok ? { last_verified_at: now } : {}),
      // A failed test takes an active model out of service: it must not keep
      // serving people on the strength of an old pass.
      ...(!result.ok && row.lifecycle === "active" ? { lifecycle: "testing" } : {}),
    }).eq("id", row.id);
    if (testErr) console.error("model test update failed:", testErr.message);
  }

  // A real call on the default model is a free health reading.
  const defaultRow = pickDefaultModel(rows, "image");
  if (!ownKey && !test && defaultRow && row?.id === defaultRow.id) {
    const parsed = parseModelRef(row.id);
    health = healthFromOutcome(
      { name: parsed.provider ?? "none", model: parsed.model ?? "", label: row.label },
      result,
    );
  }

  return json({ ...result, jobId: job.id, modelLabel: row?.label ?? ref, outputPath });
});
