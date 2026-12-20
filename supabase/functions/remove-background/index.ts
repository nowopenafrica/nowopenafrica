import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import { callerClient, canAfford, chargeFor } from "../_shared/credits.ts";
import { isPaused, pngSize, failureForSegment,
  allowance, checkSource, CREDIT_ACTION, FAILURE_TEXT, FAL_ENDPOINT, FAL_MODEL, falBody, failureForStatus,
  MAX_RESULT_BYTES, OPERATION, parseRequest, readFalResponse, readFreePerDay, resultPath, type Failure,
} from "../_shared/backgroundRemoval.ts";

// Background removal for the Design Studio (Create 2.0 stage 2).
//
//   GET   { configured, freePerDay, freeLeft? }   freeLeft only when signed in
//   POST  { source, reference, subject? }  →  { ok, path, width, height, freeLeft, charged }
//
// Rules live in _shared/backgroundRemoval.ts. The order below is the point:
//   1. signed in, rate limited, request and source checked (own uploads or
//      Pexels only — never an open image proxy);
//   2. same reference seen before → the first answer, never a second run;
//   3. inside the free allowance, or able to pay (credit_actions row on);
//   4. run, store the PNG in the caller's own folder;
//   5. only THEN charge (paid runs), with the reference as idempotency key.
// A failure at any step is recorded and never charged.
//
// Secrets: FAL_KEY. Optional: BG_REMOVE_FREE_PER_DAY (default 3).

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  /*
   * Every header the site's Supabase client sends must be listed, or the
   * browser blocks the call before it arrives (x-application-name did exactly
   * that on launch day). Guarded by src/lib/studio/removeBackgroundCors.test.ts.
   */
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const FAL_KEY = Deno.env.get("FAL_KEY") ?? "";
/* Cloudflare Images through our bg-segment Worker: free first choice. */
const SEGMENT_URL = Deno.env.get("BG_SEGMENT_URL") ?? "";
const SEGMENT_KEY = Deno.env.get("BG_SEGMENT_KEY") ?? "";
const HAS_CLOUDFLARE = /^https:\/\//.test(SEGMENT_URL) && SEGMENT_KEY.length >= 32;
const CONFIGURED = HAS_CLOUDFLARE || !!FAL_KEY;
const FREE_PER_DAY = readFreePerDay(Deno.env.get("BG_REMOVE_FREE_PER_DAY"));
const BUCKET = "business-images";
const TIMEOUT_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const svc = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const fail = (reason: Failure, status = 200, extra: Record<string, unknown> = {}) =>
  json({ ok: false, reason, message: FAILURE_TEXT[reason], ...extra }, status);

async function signedInUser(req: Request): Promise<{ id: string; auth: string } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(auth)) return null;
  const { data, error } = await svc.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (error || !data?.user) return null;
  return { id: data.user.id, auth };
}

async function usedToday(userId: string): Promise<number> {
  const { count, error } = await svc
    .from("studio_ai_operations")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("operation", OPERATION)
    .eq("status", "succeeded")
    .eq("paid", false)
    .gte("created_at", new Date(Date.now() - DAY_MS).toISOString());
  /* Unknown usage is treated as the allowance spent: never free by accident. */
  if (error) { console.error("usage count failed:", error.message); return Number.MAX_SAFE_INTEGER; }
  return count ?? 0;
}

/** The most recent provider attempt by anyone: was it refused moments ago? */
async function providerPaused(): Promise<boolean> {
  const { data, error } = await svc.from("studio_ai_operations")
    .select("status, failure, created_at")
    .eq("operation", OPERATION).in("status", ["succeeded", "failed"])
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) { console.error("pause check failed:", error.message); return false; }
  return isPaused(data);
}

async function finish(id: string, patch: Record<string, unknown>) {
  const { error } = await svc.from("studio_ai_operations")
    .update({ ...patch, finished_at: new Date().toISOString() }).eq("id", id);
  if (error) console.error("operation update failed:", error.message);
}

async function sourceUrl(kind: "storage" | "remote", value: string): Promise<string> {
  if (kind === "remote") return value;
  /* A short-lived signed URL: fal can fetch it, nobody can keep it. */
  const { data, error } = await svc.storage.from(BUCKET).createSignedUrl(value, 600);
  if (error || !data?.signedUrl) throw new Error(`source unreadable: ${error?.message ?? "no url"}`);
  return data.signedUrl;
}

async function runFal(imageUrl: string, subject: "general" | "portrait") {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(FAL_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Key ${FAL_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(falBody(imageUrl, subject)),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const text = (await res.text()).slice(0, 300);
      return { ok: false as const, failure: failureForStatus(res.status), detail: `fal ${res.status}: ${text}` };
    }
    const image = readFalResponse(await res.json());
    if (!image) return { ok: false as const, failure: "provider_error" as Failure, detail: "fal response had no image" };

    const file = await fetch(image.url, { signal: ctrl.signal });
    if (!file.ok) return { ok: false as const, failure: "provider_error" as Failure, detail: `result fetch ${file.status}` };
    const declared = Number(file.headers.get("content-length") ?? 0);
    if (declared > MAX_RESULT_BYTES) return { ok: false as const, failure: "too_large" as Failure, detail: `declared ${declared}` };
    const bytes = new Uint8Array(await file.arrayBuffer());
    /* The declared size is the server's word; the bytes are the fact. */
    if (bytes.byteLength > MAX_RESULT_BYTES) return { ok: false as const, failure: "too_large" as Failure, detail: `${bytes.byteLength} bytes` };
    return { ok: true as const, bytes, width: image.width, height: image.height };
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === "AbortError";
    return { ok: false as const, failure: (aborted ? "timeout" : "provider_error") as Failure, detail: String(e).slice(0, 300) };
  } finally {
    clearTimeout(timer);
  }
}

async function runCloudflare(imageUrl: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(SEGMENT_URL, {
      method: "POST",
      headers: { "x-segment-key": SEGMENT_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ url: imageUrl }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const text = (await res.text()).slice(0, 300);
      let cfResized = "";
      try { cfResized = String(JSON.parse(text)?.cfResized ?? ""); } catch { /* not json */ }
      return { ok: false as const, failure: failureForSegment(res.status, cfResized), detail: `cloudflare ${res.status}: ${text}` };
    }
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > MAX_RESULT_BYTES) return { ok: false as const, failure: "too_large" as Failure, detail: `declared ${declared}` };
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > MAX_RESULT_BYTES) return { ok: false as const, failure: "too_large" as Failure, detail: `${bytes.byteLength} bytes` };
    const size = pngSize(bytes);
    if (!size) return { ok: false as const, failure: "provider_error" as Failure, detail: "cloudflare returned something that is not a PNG" };
    return { ok: true as const, bytes, width: size.width, height: size.height };
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === "AbortError";
    return { ok: false as const, failure: (aborted ? "timeout" : "provider_error") as Failure, detail: String(e).slice(0, 300) };
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  if (req.method === "GET") {
    const user = await signedInUser(req);
    const freeLeft = user ? allowance(await usedToday(user.id), FREE_PER_DAY).freeLeft : undefined;
    return json({ ok: true, configured: CONFIGURED, paused: await providerPaused(), freePerDay: FREE_PER_DAY, ...(user ? { freeLeft } : {}) });
  }
  if (req.method !== "POST") return fail("bad_request", 405);

  if (!CONFIGURED || !SERVICE_KEY) return fail("not_configured", 503);

  const user = await signedInUser(req);
  if (!user) return fail("auth_required", 401);

  if (
    isRateLimited(`bg:user:${user.id}`, 10, 60_000) ||
    isRateLimited(`bg:ip:${getClientIp(req)}`, 30, 60_000)
  ) return fail("rate_limited", 429);

  let raw: unknown;
  try { raw = await req.json(); } catch { return fail("bad_request", 400); }
  const request = parseRequest(raw);
  if ("error" in request) return fail("bad_request", 400, { detail: request.error });

  const source = checkSource(request.source, user.id);
  if (!source.ok) return fail("forbidden_source", 403, { detail: source.reason });

  /* ── idempotency ─────────────────────────────────────────────────────── */
  const prior = await svc.from("studio_ai_operations")
    .select("id, status, result_path, charged")
    .eq("user_id", user.id).eq("reference", request.reference).maybeSingle();
  if (prior.data) {
    if (prior.data.status === "succeeded") {
      return json({ ok: true, path: prior.data.result_path, repeated: true, charged: prior.data.charged });
    }
    if (prior.data.status === "running") return fail("in_progress", 409);
    /* A failed attempt under this reference: the client must make a new one. */
    return fail("provider_error", 200, { detail: "This attempt already failed; try again." });
  }

  /* ── free or paid ────────────────────────────────────────────────────── */
  const { free, freeLeft } = allowance(await usedToday(user.id), FREE_PER_DAY);
  const credits: SupabaseClient = callerClient(user.auth);
  if (!free) {
    const afford = await canAfford(credits, CREDIT_ACTION);
    if (!afford.ok) {
      return fail("payment_required", 402, {
        detail: afford.cost === null
          ? `You have used today's ${FREE_PER_DAY} free removals. Paid removals are not switched on yet.`
          : afford.message,
        freeLeft: 0,
      });
    }
  }

  const insert = await svc.from("studio_ai_operations").insert({
    user_id: user.id, operation: OPERATION, reference: request.reference, status: "running",
    provider: HAS_CLOUDFLARE ? "cloudflare" : "fal",
    model: HAS_CLOUDFLARE ? "cloudflare-images segment (BiRefNet)" : `fal-ai/birefnet/v2 · ${FAL_MODEL[request.subject]}`,
    source: request.source.slice(0, 500), paid: !free,
  }).select("id").single();
  if (insert.error || !insert.data) {
    /* A unique violation means a parallel request with the same reference won the race. */
    if (insert.error?.code === "23505") return fail("in_progress", 409);
    console.error("operation insert failed:", insert.error?.message);
    return fail("storage_error", 500);
  }
  const opId = insert.data.id as string;

  /* ── run ─────────────────────────────────────────────────────────────── */
  let imageUrl: string;
  try {
    imageUrl = await sourceUrl(source.kind, source.kind === "storage" ? source.path : source.url);
  } catch (e) {
    await finish(opId, { status: "failed", failure: "forbidden_source", detail: String(e).slice(0, 500) });
    return fail("forbidden_source", 404, { detail: "That picture could not be found in your uploads." });
  }

  /*
   * Cloudflare first (free). If it is paused (monthly limit, key problem) and
   * fal is set up, fal gets the same picture; the row records who did it.
   */
  let result = HAS_CLOUDFLARE ? await runCloudflare(imageUrl) : await runFal(imageUrl, request.subject);
  if (HAS_CLOUDFLARE && !result.ok && result.failure === "provider_unavailable" && FAL_KEY) {
    const first = result.detail;
    result = await runFal(imageUrl, request.subject);
    const tag = { provider: "fal", model: `fal-ai/birefnet/v2 · ${FAL_MODEL[request.subject]}` };
    if (result.ok) await svc.from("studio_ai_operations").update(tag).eq("id", opId);
    else result = { ...result, detail: `cloudflare: ${first} | ${result.detail}` };
  }
  if (!result.ok) {
    await finish(opId, { status: "failed", failure: result.failure, detail: result.detail.slice(0, 500) });
    return fail(result.failure, result.failure === "not_configured" || result.failure === "provider_unavailable" ? 503 : 502);
  }

  const path = resultPath(user.id, request.reference);
  const stored = await svc.storage.from(BUCKET).upload(path, result.bytes, { contentType: "image/png", upsert: false });
  if (stored.error) {
    await finish(opId, { status: "failed", failure: "storage_error", detail: stored.error.message.slice(0, 500) });
    return fail("storage_error", 500);
  }

  /* ── charge only now ─────────────────────────────────────────────────── */
  let charged = false;
  if (!free) {
    const charge = await chargeFor(credits, CREDIT_ACTION, { reference: `bg:${request.reference}` });
    charged = charge.charged;
    /* The work is delivered; a failed ledger write is logged, not taken back. */
    if (!charge.charged) console.error("charge failed after delivery:", charge.message);
  }

  await finish(opId, { status: "succeeded", result_path: path, charged });
  return json({
    ok: true, path, width: result.width, height: result.height, charged,
    freeLeft: free ? Math.max(0, freeLeft - 1) : 0,
  });
});
