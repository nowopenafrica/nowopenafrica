// Provider-agnostic image generation for NowOpen Studio.
//
// WHY THIS IS SERVER-SIDE, like _shared/llm.ts:
//   1. The API key stays a Supabase secret. A VITE_* key ships in the bundle —
//      the mistake already made once with VITE_PEXELS_API_KEY.
//   2. The browser only ever talks to the Supabase function, so no new host has
//      to be added to the CSP allowlist for each provider.
//   3. Swapping providers needs no web deploy and no mobile release.
//
// PROVIDERS, best-free-first (see resolveImageProvider):
//
//   CLOUDFLARE_API_TOKEN Cloudflare Workers AI — FLUX.1-schnell and SDXL on a
//   + CLOUDFLARE_ACCOUNT_ID  daily free allowance, no card. The only provider
//                        here that is free to CALL rather than merely free to
//                        download, which is why it is picked first. Images
//                        only: Workers AI has no text-to-video model.
//
//   HUGGINGFACE_API_KEY  Hugging Face Inference — FLUX.1-schnell, genuinely
//                        open-weight, free tier. Returns image bytes directly.
//                        Caveat: a cold model answers 503 "loading" for the
//                        first ~20s, which is handled below.
//   REPLICATE_API_TOKEN  Replicate — same open models, paid but reliable and
//                        without cold starts. Async: create a prediction, poll.
//   POLLINATIONS_API_KEY Pollinations — Flux/Z-Image/Seedream stills and
//                        Wan/Veo/Seedance clips, billed per Pollen. Requires a
//                        key since it stopped being free; it originally shipped
//                        keyless here and went inert overnight when that ended.
//
// A NOTE ON "FREE": there are two different claims and they get conflated.
// Open-weight means the WEIGHTS are free to download. Free to CALL is a
// property of the host, and it changes without warning — Pollinations was
// integrated here precisely because it needed no key, and it now returns 401
// with the whole AI Art Director inert.
//
// Of the four providers below, exactly one is free to call today, and only for
// images: Cloudflare Workers AI. Hugging Face's free credits are small and its
// good models route away from hf-inference; Replicate and Pollinations are
// billed. Nothing here generates VIDEO for free — the open T2V models (Wan,
// HunyuanVideo, LTX) are free to download and every hosted route to them costs
// money. Say so in the UI rather than implying otherwise.
//
// The point of this layer is that the next such change costs one secret, not a
// rewrite.

export type ImageProviderName = "cloudflare" | "fal" | "huggingface" | "replicate" | "pollinations" | "none";

export interface ImageProviderConfig {
  name: ImageProviderName;
  model: string;
  label: string;
}

const DEFAULTS: Record<Exclude<ImageProviderName, "none">, string> = {
  // Workers AI ids are "@cf/owner/name". flux-1-schnell is the strongest model
  // on the free allowance; it returns base64 JSON rather than image bytes,
  // which runCloudflare handles alongside the SD models that return bytes.
  cloudflare: "@cf/black-forest-labs/flux-1-schnell",
  fal: "fal-ai/flux/schnell",
  // Open-weight, and — the part that matters — actually served by the
  // `hf-inference` provider. FLUX.1-schnell is the more obvious pick but HF
  // routes it through nscale/together, not hf-inference, so asking for it on
  // this route 404s. Override with IMAGE_MODEL if you add another provider.
  huggingface: "stabilityai/stable-diffusion-3-medium-diffusers",
  replicate: "black-forest-labs/flux-schnell",
  // Pollinations model ids are bare names, not owner/name.
  pollinations: "flux",
};

/** The secret each provider is configured by, for the no-key check. */
const SECRETS: Record<Exclude<ImageProviderName, "none">, string> = {
  cloudflare: "CLOUDFLARE_API_TOKEN",
  fal: "FAL_KEY",
  huggingface: "HUGGINGFACE_API_KEY",
  replicate: "REPLICATE_API_TOKEN",
  pollinations: "POLLINATIONS_API_KEY",
};

// api-inference.huggingface.co was retired — it no longer resolves in DNS at
// all, which is why the first deploy failed with a lookup error rather than an
// HTTP status. Inference Providers replaced it with a per-provider router.
const HF_ROUTER = "https://router.huggingface.co/hf-inference/models";

const LABELS: Record<Exclude<ImageProviderName, "none">, string> = {
  cloudflare: "Cloudflare Workers AI · FLUX.1 schnell",
  fal: "fal.ai · FLUX.1 schnell",
  huggingface: "Hugging Face · SD3 Medium",
  replicate: "Replicate · FLUX schnell",
  pollinations: "Pollinations · Flux Schnell",
};

/**
 * Order matters and is not arbitrary: free-to-call first, then reliability.
 *
 * It used to be whichever secret happened to be set first in this function,
 * which meant a deployment holding both a Cloudflare token and a Replicate one
 * would silently spend money it did not need to.
 */
const PROVIDER_ORDER: Exclude<ImageProviderName, "none">[] = [
  "cloudflare",
  "fal",
  "huggingface",
  "replicate",
  "pollinations",
];

export function resolveImageProvider(): ImageProviderConfig {
  const env = (k: string) => Deno.env.get(k) || "";
  const override = env("IMAGE_MODEL");
  const configured = (name: Exclude<ImageProviderName, "none">) =>
    !!env(SECRETS[name]) && (name !== "cloudflare" || !!env("CLOUDFLARE_ACCOUNT_ID"));

  // An explicit pin wins, so a deployment can choose the paid provider
  // deliberately rather than by deleting a secret.
  const pinned = env("IMAGE_PROVIDER").trim().toLowerCase() as Exclude<ImageProviderName, "none">;
  if (pinned && PROVIDER_ORDER.includes(pinned) && configured(pinned)) {
    return { name: pinned, model: override || DEFAULTS[pinned], label: LABELS[pinned] };
  }

  for (const name of PROVIDER_ORDER) {
    if (configured(name)) {
      return { name, model: override || DEFAULTS[name], label: LABELS[name] };
    }
  }
  return { name: "none", model: "", label: "No image model configured" };
}

export interface ImageRequest {
  prompt: string;
  width: number;
  height: number;
  /** Same seed + prompt must yield the same image, so a re-render is stable. */
  seed?: number;
  /**
   * "hf:owner/name" or "replicate:owner/name" picks the provider explicitly;
   * a bare id uses whichever provider is configured. Lets the Studio's model
   * dropdown reach a provider the deployment has no default key for, as long
   * as the person supplies their own.
   */
  model?: string;
  /**
   * Caller-supplied key, used for this one request and never stored. Someone
   * can use their own paid account without the platform holding their
   * credentials — but it does transit this function, which the UI says plainly.
   */
  apiKey?: string;
  kind?: "image" | "video";
  /** Clip length in seconds; only sent for video requests. */
  duration?: number;
}

/** Split "hf:owner/name" into its provider and model id. */
export function parseModelRef(ref?: string): { provider?: Exclude<ImageProviderName, "none">; model?: string } {
  if (!ref) return {};
  const i = ref.indexOf(":");
  if (i === -1) return { model: ref };
  const prefix = ref.slice(0, i);
  const rest = ref.slice(i + 1);
  if (prefix === "cf" || prefix === "cloudflare") return { provider: "cloudflare", model: rest };
  if (prefix === "fal") return { provider: "fal", model: rest };
  if (prefix === "hf" || prefix === "huggingface") return { provider: "huggingface", model: rest };
  if (prefix === "replicate") return { provider: "replicate", model: rest };
  if (prefix === "pol" || prefix === "pollinations") return { provider: "pollinations", model: rest };
  return { model: ref };
}

export interface ImageResult {
  /** data: URL — safe to draw on a canvas without tainting it. */
  dataUrl: string;
  provider: ImageProviderName;
  model: string;
}

export interface ImageFailure {
  ok: false;
  /**
   * "out_of_credit" is the provider's 402: the key is valid but the account has
   * no balance. It used to be reported as a generic "error", so the panel told
   * people to simplify their prompt while the real fix was a top-up.
   */
  reason: "no_provider" | "rate_limited" | "auth" | "loading" | "out_of_credit" | "error";
  status?: number;
  detail?: string;
}

export type ImageOutcome = ({ ok: true } & ImageResult) | ImageFailure;

function statusToReason(status: number): ImageFailure["reason"] {
  if (status === 402) return "out_of_credit";
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "auth";
  // Hugging Face answers 503 while a cold model spins up. That is "try again in
  // a moment", not a failure, and the caller shows it differently.
  if (status === 503) return "loading";
  return "error";
}

function toDataUrl(bytes: Uint8Array, contentType: string): string {
  // btoa needs a binary string; chunked so a large image can't blow the stack
  // through String.fromCharCode(...spread).
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return `data:${contentType};base64,${btoa(binary)}`;
}

// --- Cloudflare Workers AI --------------------------------------------------

/**
 * Two response shapes, one provider.
 *
 * flux-1-schnell answers JSON with a base64 field; the Stable Diffusion models
 * answer raw PNG bytes. Sniffing the content type rather than branching on the
 * model id means a new Workers AI model works without a code change.
 */
async function runCloudflare(cfg: ImageProviderConfig, req: ImageRequest): Promise<ImageOutcome> {
  const account = Deno.env.get("CLOUDFLARE_ACCOUNT_ID") || "";
  const token = req.apiKey || Deno.env.get("CLOUDFLARE_API_TOKEN") || "";
  if (!account) {
    return {
      ok: false,
      reason: "no_provider",
      detail: "CLOUDFLARE_ACCOUNT_ID is not set — Workers AI needs the account id as well as the token.",
    };
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${cfg.model}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: req.prompt,
        width: req.width,
        height: req.height,
        seed: req.seed,
        // flux-1-schnell caps at 8; the SD models read num_steps instead and
        // ignore this one. Sending both keeps a single request shape.
        steps: 8,
        num_steps: 8,
      }),
    },
  );

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    return { ok: false, reason: statusToReason(res.status), status: res.status, detail };
  }

  const contentType = res.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const body = await res.json().catch(() => null);
    // Workers AI reports model-level failures inside a 200.
    if (!body?.success) {
      const detail = JSON.stringify(body?.errors ?? body ?? {}).slice(0, 300);
      return { ok: false, reason: "error", status: 200, detail };
    }
    const b64 = body?.result?.image;
    if (typeof b64 !== "string" || !b64) {
      return { ok: false, reason: "error", status: 200, detail: "No image in the Workers AI response." };
    }
    // Already base64 — re-encoding through toDataUrl would only cost memory.
    return { ok: true, dataUrl: `data:image/jpeg;base64,${b64}`, provider: cfg.name, model: cfg.model };
  }

  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length) return { ok: false, reason: "error", detail: "Empty image body." };
  return {
    ok: true,
    dataUrl: toDataUrl(bytes, contentType || "image/png"),
    provider: cfg.name,
    model: cfg.model,
  };
}

// --- Hugging Face -----------------------------------------------------------

async function runHuggingFace(cfg: ImageProviderConfig, req: ImageRequest): Promise<ImageOutcome> {
  const res = await fetch(`${HF_ROUTER}/${cfg.model}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${req.apiKey || Deno.env.get("HUGGINGFACE_API_KEY")}`,
      "Content-Type": "application/json",
      Accept: "image/png",
    },
    body: JSON.stringify({
      inputs: req.prompt,
      parameters: { width: req.width, height: req.height, num_inference_steps: 4, seed: req.seed },
      options: { wait_for_model: true },
    }),
  });

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    return { ok: false, reason: statusToReason(res.status), status: res.status, detail };
  }

  const contentType = res.headers.get("content-type") || "image/png";
  // An error can still arrive with 200 and a JSON body rather than an image.
  if (contentType.includes("application/json")) {
    return { ok: false, reason: "error", status: 200, detail: (await res.text()).slice(0, 300) };
  }

  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length) return { ok: false, reason: "error", detail: "Empty image body." };

  return { ok: true, dataUrl: toDataUrl(bytes, contentType), provider: cfg.name, model: cfg.model };
}

// --- Replicate --------------------------------------------------------------

const REPLICATE_POLL_MS = 1500;
// Images land in seconds; a video model routinely takes one to three minutes,
// so a single ceiling would either truncate clips or stall stills for no reason.
const REPLICATE_MAX_POLLS_IMAGE = 40;   // ~60s
const REPLICATE_MAX_POLLS_VIDEO = 160;  // ~4min

async function runReplicate(cfg: ImageProviderConfig, req: ImageRequest): Promise<ImageOutcome> {
  const token = req.apiKey || Deno.env.get("REPLICATE_API_TOKEN");
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const create = await fetch(`https://api.replicate.com/v1/models/${cfg.model}/predictions`, {
    method: "POST",
    headers: { ...headers, Prefer: "wait" },
    body: JSON.stringify({
      // Video models reject the still-image inputs (num_outputs/output_format),
      // so only the parameters both kinds understand are sent for a clip.
      input: req.kind === "video"
        ? { prompt: req.prompt, seed: req.seed }
        : {
            prompt: req.prompt,
            width: req.width,
            height: req.height,
            seed: req.seed,
            num_outputs: 1,
            output_format: "png",
          },
    }),
  });

  if (!create.ok) {
    const detail = (await create.text()).slice(0, 300);
    return { ok: false, reason: statusToReason(create.status), status: create.status, detail };
  }

  let prediction = await create.json();

  // `Prefer: wait` usually returns a finished prediction, but not always.
  const maxPolls = req.kind === "video" ? REPLICATE_MAX_POLLS_VIDEO : REPLICATE_MAX_POLLS_IMAGE;
  for (let i = 0; i < maxPolls && (prediction.status === "starting" || prediction.status === "processing"); i++) {
    await new Promise((r) => setTimeout(r, REPLICATE_POLL_MS));
    const poll = await fetch(prediction.urls?.get, { headers });
    if (!poll.ok) return { ok: false, reason: statusToReason(poll.status), status: poll.status };
    prediction = await poll.json();
  }

  if (prediction.status !== "succeeded") {
    return { ok: false, reason: "error", detail: String(prediction.error || prediction.status).slice(0, 300) };
  }

  const url = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
  if (!url) return { ok: false, reason: "error", detail: "Prediction returned no output." };

  // Fetch server-side and inline it: the browser then needs no access to
  // replicate.delivery, so the CSP stays unchanged and the canvas stays clean.
  const img = await fetch(url);
  if (!img.ok) return { ok: false, reason: "error", status: img.status, detail: "Could not download the result." };
  const bytes = new Uint8Array(await img.arrayBuffer());

  return {
    ok: true,
    dataUrl: toDataUrl(bytes, img.headers.get("content-type") || "image/png"),
    provider: cfg.name,
    model: cfg.model,
  };
}

// --- Pollinations ----------------------------------------------------------

const POLLINATIONS_BASE = "https://gen.pollinations.ai";

/** Map requested pixels to Pollinations' aspectRatio names for clips. */
function pollinationsAspectRatio(width: number, height: number): string {
  const ratio = width / height;
  if (ratio >= 1.4) return "16:9";
  if (ratio <= 0.7) return "9:16";
  return "1:1";
}

async function runPollinations(cfg: ImageProviderConfig, req: ImageRequest): Promise<ImageOutcome> {
  const key = req.apiKey || Deno.env.get("POLLINATIONS_API_KEY");
  const video = req.kind === "video";

  const params = new URLSearchParams({ model: cfg.model });
  if (video) {
    if (req.duration) params.set("duration", String(Math.max(2, Math.min(12, Math.round(req.duration)))));
    params.set("aspectRatio", pollinationsAspectRatio(req.width, req.height));
  } else {
    params.set("width", String(req.width));
    params.set("height", String(req.height));
  }
  if (req.seed !== undefined) params.set("seed", String(req.seed >>> 0));

  const url = `${POLLINATIONS_BASE}/${video ? "video" : "image"}/${encodeURIComponent(req.prompt)}?${params.toString()}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` } });

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    return { ok: false, reason: statusToReason(res.status), status: res.status, detail };
  }

  const contentType = res.headers.get("content-type") || (video ? "video/mp4" : "image/png");
  // An error can still arrive with 200 and a JSON body rather than media.
  if (contentType.includes("application/json")) {
    return { ok: false, reason: "error", status: 200, detail: (await res.text()).slice(0, 300) };
  }

  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length) return { ok: false, reason: "error", detail: "Empty media body." };

  return { ok: true, dataUrl: toDataUrl(bytes, contentType), provider: cfg.name, model: cfg.model };
}

// --- fal.ai ------------------------------------------------------------------
//
// Queue API (docs read 2026-11-30): POST https://queue.fal.run/<endpoint> with
// the model input as the JSON body and "Authorization: Key <FAL_KEY>". The
// answer carries status_url and response_url. Those URLs drop the endpoint's
// sub-path (fal-ai/flux/schnell -> fal-ai/flux/requests/<id>), and building
// them by hand with the full path answers 405, so only the returned URLs are
// used. Status values: IN_QUEUE, IN_PROGRESS, COMPLETED (with `error` on
// failure). Images finish in seconds; video goes through the webhook path in
// Stage 4, never this poll.

const FAL_QUEUE = "https://queue.fal.run";
const FAL_POLL_MS = 1000;
const FAL_MAX_POLLS = 60;

/** fal reports an empty balance in prose; map it to the 402 meaning. */
function falReason(status: number, detail: string): ImageFailure["reason"] {
  if (/balance|exhausted|credit|billing|payment/i.test(detail)) return "out_of_credit";
  return statusToReason(status);
}

async function runFal(cfg: ImageProviderConfig, req: ImageRequest): Promise<ImageOutcome> {
  if (req.kind === "video") {
    return { ok: false, reason: "error", detail: "fal.ai video runs as a queued job (Stage 4), not through this call." };
  }
  const key = req.apiKey || Deno.env.get("FAL_KEY") || "";
  const headers = { Authorization: `Key ${key}`, "Content-Type": "application/json" };

  const submit = await fetch(`${FAL_QUEUE}/${cfg.model}`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      prompt: req.prompt,
      image_size: { width: req.width, height: req.height },
      seed: req.seed,
      num_images: 1,
    }),
  });
  if (!submit.ok) {
    const detail = (await submit.text()).slice(0, 300);
    return { ok: false, reason: falReason(submit.status, detail), status: submit.status, detail };
  }
  const queued = await submit.json().catch(() => null);
  const statusUrl = typeof queued?.status_url === "string" ? queued.status_url : "";
  const responseUrl = typeof queued?.response_url === "string" ? queued.response_url : "";
  if (!statusUrl || !responseUrl) {
    return { ok: false, reason: "error", detail: "fal.ai returned no status_url/response_url." };
  }

  let state = "IN_QUEUE";
  let polled: Record<string, unknown> | null = null;
  for (let i = 0; i < FAL_MAX_POLLS; i++) {
    const res = await fetch(statusUrl, { headers });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      return { ok: false, reason: falReason(res.status, detail), status: res.status, detail };
    }
    polled = await res.json().catch(() => null);
    state = String(polled?.status ?? "");
    if (state === "COMPLETED") break;
    await new Promise((r) => setTimeout(r, FAL_POLL_MS));
  }
  if (state !== "COMPLETED") return { ok: false, reason: "error", detail: `fal.ai did not finish in time (${state}).` };
  if (polled?.error) return { ok: false, reason: "error", detail: String(polled.error).slice(0, 300) };

  const result = await fetch(responseUrl, { headers });
  if (!result.ok) {
    const detail = (await result.text()).slice(0, 300);
    return { ok: false, reason: falReason(result.status, detail), status: result.status, detail };
  }
  const body = await result.json().catch(() => null);
  const url = body?.images?.[0]?.url;
  if (typeof url !== "string" || !url) return { ok: false, reason: "error", detail: "fal.ai returned no image." };
  if (Array.isArray(body?.has_nsfw_concepts) && body.has_nsfw_concepts[0] === true) {
    return { ok: false, reason: "error", detail: "The provider's safety check blocked this image." };
  }

  // Inline it server-side, like Replicate: no new CSP host, and the canvas stays clean.
  const img = await fetch(url);
  if (!img.ok) return { ok: false, reason: "error", status: img.status, detail: "Could not download the result." };
  const bytes = new Uint8Array(await img.arrayBuffer());
  return {
    ok: true,
    dataUrl: toDataUrl(bytes, img.headers.get("content-type") || body.images[0].content_type || "image/png"),
    provider: cfg.name,
    model: cfg.model,
  };
}

// --- entry point ------------------------------------------------------------

export async function generateImage(req: ImageRequest): Promise<ImageOutcome> {
  const { provider, model } = parseModelRef(req.model);

  // A caller-supplied key can reach a provider this deployment has no key for,
  // so the chosen provider wins over the configured one.
  let cfg: ImageProviderConfig;
  if (provider) {
    cfg = { name: provider, model: model || DEFAULTS[provider], label: provider };
    if (!req.apiKey && !Deno.env.get(SECRETS[provider])) {
      return { ok: false, reason: "no_provider" };
    }
  } else {
    cfg = resolveImageProvider();
    if (cfg.name === "none") return { ok: false, reason: "no_provider" };
    if (model) cfg = { ...cfg, model };
  }

  // Only Replicate and Pollinations run video models. Hugging Face's image
  // route cannot produce a clip, and Workers AI has no text-to-video model at
  // all — which is why the free tier is images-only and says so.
  if (req.kind === "video" && cfg.name !== "replicate" && cfg.name !== "pollinations") {
    return {
      ok: false,
      reason: "error",
      detail: "Video generation needs a Replicate or Pollinations model (replicate:owner/name or pollinations:model).",
    };
  }

  try {
    if (cfg.name === "cloudflare") return await runCloudflare(cfg, req);
    if (cfg.name === "fal") return await runFal(cfg, req);
    if (cfg.name === "huggingface") return await runHuggingFace(cfg, req);
    if (cfg.name === "replicate") return await runReplicate(cfg, req);
    return await runPollinations(cfg, req);
  } catch (e) {
    console.error("Image generation threw:", e);
    return { ok: false, reason: "error", detail: String(e).slice(0, 300) };
  }
}

// --- health -----------------------------------------------------------------

/**
 * What the health check reports. "configured" alone is not health: on
 * 2026-11-30 the endpoint said ok:true while every call answered 402, the same
 * configured-is-not-answering bug llm.ts records for Groq.
 */
export type ImageHealthState =
  | "working"        // the probe produced an image
  | "busy"           // rate limited or warming up: the key works, try later
  | "out_of_credit"  // 402
  | "auth"           // key rejected
  | "failing"        // any other failure
  | "none";          // no provider configured

export interface ImageHealth {
  ok: boolean;
  state: ImageHealthState;
  provider: ImageProviderName;
  model: string | null;
  label: string;
  checkedAt: string;
  detail?: string;
}

export function healthFromOutcome(cfg: ImageProviderConfig, outcome: ImageOutcome, now = new Date()): ImageHealth {
  const base = { provider: cfg.name, model: cfg.model || null, label: cfg.label, checkedAt: now.toISOString() };
  if (cfg.name === "none") return { ...base, ok: false, state: "none" };
  if (outcome.ok) return { ...base, ok: true, state: "working" };
  const state: ImageHealthState =
    outcome.reason === "out_of_credit" ? "out_of_credit"
    : outcome.reason === "auth" ? "auth"
    : outcome.reason === "rate_limited" || outcome.reason === "loading" ? "busy"
    : outcome.reason === "no_provider" ? "none"
    : "failing";
  // "busy" still counts as ok: the key answered, it only asked us to wait.
  return { ...base, ok: state === "busy", state, detail: outcome.detail?.slice(0, 200) };
}

/**
 * The smallest real call: one small image of a fixed prompt.
 *
 * With `ref` ("fal:fal-ai/flux/schnell") it probes that registry model;
 * without, the first configured provider (the pre-registry fallback).
 */
export async function probeImageProvider(ref?: string, label?: string, side = 256): Promise<ImageHealth> {
  let cfg = resolveImageProvider();
  if (ref) {
    const { provider, model } = parseModelRef(ref);
    if (provider) cfg = { name: provider, model: model || DEFAULTS[provider], label: label || LABELS[provider] };
  }
  if (cfg.name === "none") return healthFromOutcome(cfg, { ok: false, reason: "no_provider" });
  const outcome = await generateImage({
    prompt: "a plain white ceramic cup on a grey table",
    width: side,
    height: side,
    seed: 1,
    model: ref,
  });
  return healthFromOutcome(cfg, outcome);
}
