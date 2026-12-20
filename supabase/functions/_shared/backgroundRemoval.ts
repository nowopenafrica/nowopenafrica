// Background removal for NowOpen Create (Create 2.0 stage 2): the pure rules.
//
// Kept free of Deno and network imports so vitest can test every decision
// here; supabase/functions/remove-background/index.ts does the I/O.
//
// ── PROVIDER ─────────────────────────────────────────────────────────────
//
// fal.ai `fal-ai/birefnet/v2`, i.e. BiRefNet, whose weights are MIT-licensed
// (commercial use allowed). Chosen over the alternatives on licence first:
//   · BRIA RMBG 1.4 / 2.0 — CC BY-NC weights; not for a commercial product.
//   · @imgly/background-removal (in-browser) — AGPL; would oblige NowOpen to
//     publish its own source. Also needs 'wasm-unsafe-eval' in the CSP.
// Server-side also means no new CSP host, no 40-100 MB model download on a
// customer's phone data, and one secret (FAL_KEY) to swap providers later.
// The provider list is an array so a second one can be added behind it.

export const OPERATION = "remove-background" as const;
/** credit_actions slug. Unpriced or disabled = paid removals refused, never free. */
export const CREDIT_ACTION = "create.ai.remove-background";
export const FAL_ENDPOINT = "https://fal.run/fal-ai/birefnet/v2";
/** Default free removals per user in any rolling 24 hours (env BG_REMOVE_FREE_PER_DAY overrides). */
export const DEFAULT_FREE_PER_DAY = 3;
/** Provider output larger than this is refused rather than stored. */
export const MAX_RESULT_BYTES = 25 * 1024 * 1024;

export type Subject = "general" | "portrait";

export const FAL_MODEL: Record<Subject, string> = {
  general: "General Use (Light)",
  portrait: "Portrait",
};

export interface RemoveRequest {
  /** Storage path in the studio bucket, or an allowed https URL. */
  source: string;
  /** Client-made idempotency key: a retry with the same key is never run or charged twice. */
  reference: string;
  subject: Subject;
}

const REF = /^[A-Za-z0-9_-]{8,64}$/;
const IMAGE_EXT = /\.(png|jpe?g|webp)$/i;

/**
 * Hosts whose pictures may be sent for removal besides the caller's own
 * uploads. Pexels' licence allows modification; anything else is refused so
 * the function cannot be used to process arbitrary images off the web.
 */
export const ALLOWED_REMOTE_HOSTS = ["images.pexels.com"];

export function parseRequest(raw: unknown): RemoveRequest | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Body must be a JSON object." };
  const b = raw as Record<string, unknown>;
  const source = typeof b.source === "string" ? b.source.trim() : "";
  const reference = typeof b.reference === "string" ? b.reference.trim() : "";
  if (!source) return { error: "Missing source." };
  if (!REF.test(reference)) return { error: "Missing or malformed reference." };
  const subject: Subject = b.subject === "portrait" ? "portrait" : "general";
  return { source, reference, subject };
}

export type SourceCheck =
  | { ok: true; kind: "storage"; path: string }
  | { ok: true; kind: "remote"; url: string }
  | { ok: false; reason: string };

/**
 * A storage path must be the caller's OWN folder (`<user id>/...`), as the
 * editor uploads put them. Anything with `..`, a backslash or a leading slash
 * is refused rather than normalised.
 */
export function checkSource(source: string, userId: string): SourceCheck {
  if (/^https?:\/\//i.test(source)) {
    let url: URL;
    try { url = new URL(source); } catch { return { ok: false, reason: "That link is not a valid address." }; }
    if (url.protocol !== "https:" || !ALLOWED_REMOTE_HOSTS.includes(url.hostname)) {
      return { ok: false, reason: "Only your own uploads and NowOpen's stock photos can have their background removed." };
    }
    return { ok: true, kind: "remote", url: url.toString() };
  }
  if (source.includes("..") || source.includes("\\") || source.startsWith("/") || source.includes("//")) {
    return { ok: false, reason: "That is not a picture in your uploads." };
  }
  if (!source.startsWith(`${userId}/`)) {
    return { ok: false, reason: "You can only remove the background from your own pictures." };
  }
  if (!IMAGE_EXT.test(source)) {
    return { ok: false, reason: "Background removal works on PNG, JPG and WebP pictures." };
  }
  return { ok: true, kind: "storage", path: source };
}

/** Where the cut-out is stored: the caller's own folder, named by the reference. */
export const resultPath = (userId: string, reference: string) => `${userId}/studio/cutouts/${reference}.png`;

export function falBody(imageUrl: string, subject: Subject) {
  return {
    image_url: imageUrl,
    model: FAL_MODEL[subject],
    operating_resolution: "1024x1024",
    output_format: "png",
    refine_foreground: true,
  };
}

export interface FalImage { url: string; width: number | null; height: number | null }

/** The cut-out from fal's response, or null when the shape is not what the docs promise. */
export function readFalResponse(raw: unknown): FalImage | null {
  const image = (raw as { image?: Record<string, unknown> } | null)?.image;
  if (!image || typeof image.url !== "string" || !/^https:\/\//i.test(image.url)) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
  return { url: image.url, width: num(image.width), height: num(image.height) };
}

/**
 * Free or paid?
 *
 * `usedToday` counts the caller's SUCCEEDED removals in the last 24 hours.
 * A failed removal never uses up the allowance and is never charged.
 */
export function allowance(usedToday: number, freePerDay: number): { free: boolean; freeLeft: number } {
  const left = Math.max(0, freePerDay - Math.max(0, usedToday));
  return { free: left > 0, freeLeft: left };
}

export function readFreePerDay(env: string | undefined): number {
  const n = Number(env);
  return Number.isInteger(n) && n >= 0 && n <= 1000 ? n : DEFAULT_FREE_PER_DAY;
}

export type Failure =
  | "not_configured" | "provider_unavailable" | "auth_required" | "rate_limited" | "bad_request" | "forbidden_source"
  | "in_progress" | "payment_required" | "provider_error" | "timeout" | "too_large" | "storage_error";

/** What the customer reads for each failure. Never a provider's raw text. */
export const FAILURE_TEXT: Record<Failure, string> = {
  not_configured: "Background removal is not switched on yet.",
  /* The provider refused us (account locked, balance used up, key revoked).
   * Ours to fix, not the customer's: say paused, keep the reason for admins. */
  provider_unavailable: "Background removal is paused for now. Nothing was charged.",
  auth_required: "Sign in to remove backgrounds.",
  rate_limited: "Too many requests at once. Wait a minute and try again.",
  bad_request: "That request could not be read.",
  forbidden_source: "That picture cannot be used.",
  in_progress: "This picture is already being processed.",
  payment_required: "You have used today's free removals.",
  provider_error: "The background could not be removed this time. Nothing was charged.",
  timeout: "That took too long and was stopped. Nothing was charged.",
  too_large: "The result was too large to keep. Try a smaller picture.",
  storage_error: "The result could not be saved. Nothing was charged.",
};

/** Map a provider HTTP status to a failure. */
/**
 * After the provider refuses us, every further press would fail the same way.
 * The status check says "paused" until a quiet spell has passed, then lets one
 * attempt through to find out; a success ends the pause at once.
 */
export const PAUSE_MS = 15 * 60 * 1000;
export function isPaused(last: { failure: string | null; status: string; created_at: string } | null, now = Date.now()): boolean {
  if (!last || last.status !== "failed" || last.failure !== "provider_unavailable") return false;
  return now - Date.parse(last.created_at) < PAUSE_MS;
}

export function failureForStatus(status: number): Failure {
  if (status === 401 || status === 402 || status === 403) return "provider_unavailable";
  if (status === 429) return "rate_limited";
  if (status === 408 || status === 504) return "timeout";
  return "provider_error";
}

/* ── Cloudflare Images route (free: 5,000 a month) ────────────────────── */

/**
 * Width and height from a PNG's header (IHDR), since Cloudflare returns bare
 * bytes. Null when the bytes are not a PNG, which also catches a transform
 * that quietly handed back the original JPEG.
 */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || sig.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16), height = view.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * What a refusal from the bg-segment Worker means. 9422 is the free plan's
 * monthly limit (refused, never billed): the route is paused, not broken.
 */
export function failureForSegment(status: number, cfResized: string): Failure {
  if (/err=9422/.test(cfResized) || status === 403 || status === 401) return "provider_unavailable";
  if (status === 408 || status === 504) return "timeout";
  return "provider_error";
}
