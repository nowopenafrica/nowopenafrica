import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import {
  generateImage,
  healthFromOutcome,
  probeImageProvider,
  resolveImageProvider,
  type ImageHealth,
} from "../_shared/imagegen.ts";

// Key art and AI clip generation for Studio.
//
// The browser never talks to a provider directly: the key stays a Supabase
// secret, and proxying keeps every provider off the CSP allowlist. The response
// is a data: URL, which a canvas can draw without tainting.
//
// SIGN-IN REQUIRED (Stage 0, 2026-11-30). This used to accept the public anon
// key, so anyone who read the bundle could spend the provider account at 24
// calls a minute per IP. verify_jwt is not enough on its own: the anon key is a
// valid JWT and passes the gateway, so the user is resolved here.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Per signed-in person, high enough for a few storyboards a minute. The IP
// limit stays as a second fence for several accounts on one machine.
const USER_LIMIT_MAX = 24;
const IP_LIMIT_MAX = 48;
const RATE_LIMIT_WINDOW_MS = 60_000;

const MAX_PROMPT = 800;
const MAX_SIDE = 1024;

const clampSide = (n: unknown, fallback: number) => {
  const v = Math.round(Number(n) || fallback);
  return Math.max(256, Math.min(MAX_SIDE, Math.round(v / 8) * 8));
};

// --- health ------------------------------------------------------------------
//
// The GET used to report which provider was CONFIGURED. Now it reports the
// result of a real call: a fresh probe at most every 10 minutes per isolate
// (bounded cost: one 256px image), refreshed for free by every real generation.

const HEALTH_TTL_MS = 10 * 60_000;
let health: ImageHealth | null = null;
let probing: Promise<ImageHealth> | null = null;

async function currentHealth(): Promise<ImageHealth> {
  if (health && Date.now() - Date.parse(health.checkedAt) < HEALTH_TTL_MS) return health;
  if (!probing) {
    probing = probeImageProvider()
      .then((h) => (health = h))
      .finally(() => { probing = null; });
  }
  return probing;
}

async function signedInUserId(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(auth)) return null;
  const client = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user) return null;
  return data.user.id;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  // Health check. Never reveals the key.
  if (req.method === "GET") {
    try {
      return json(await currentHealth());
    } catch (e) {
      console.error("Health probe threw:", e);
      const cfg = resolveImageProvider();
      return json(healthFromOutcome(cfg, { ok: false, reason: "error", detail: String(e).slice(0, 200) }));
    }
  }

  const userId = await signedInUserId(req);
  if (!userId) return json({ ok: false, reason: "auth_required" }, 401);

  if (
    isRateLimited(`user:${userId}`, USER_LIMIT_MAX, RATE_LIMIT_WINDOW_MS) ||
    isRateLimited(`ip:${getClientIp(req)}`, IP_LIMIT_MAX, RATE_LIMIT_WINDOW_MS)
  ) {
    return json({ ok: false, reason: "rate_limited" }, 429);
  }

  try {
    const { prompt, width, height, seed, model, apiKey, kind, duration } = await req.json();

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return json({ ok: false, reason: "error", detail: "Missing prompt." }, 400);
    }

    const ownKey = typeof apiKey === "string" && apiKey.trim() ? apiKey.trim() : undefined;
    const result = await generateImage({
      prompt: prompt.slice(0, MAX_PROMPT),
      width: clampSide(width, 768),
      height: clampSide(height, 768),
      seed: Number.isFinite(Number(seed)) ? Number(seed) : undefined,
      model: typeof model === "string" ? model.slice(0, 200) : undefined,
      // Used for this request only and never written anywhere.
      apiKey: ownKey,
      kind: kind === "video" ? "video" : "image",
      duration: Number.isFinite(Number(duration)) ? Number(duration) : undefined,
    });

    if (!result.ok) {
      console.warn(`Image generation failed: ${result.reason}`, result.status ?? "", result.detail ?? "");
    }

    // A real call on the platform's own key and default model is a free health
    // reading. A personal key or a picked model says nothing about the default.
    if (!ownKey && !model) health = healthFromOutcome(resolveImageProvider(), result);

    // Always 200 with an outcome body: the client shows "out of credit", "no
    // key" and "failed" differently, which a bare status code can't carry.
    return json(result);
  } catch (error) {
    console.error("Error:", error);
    return json({ ok: false, reason: "error" }, 500);
  }
});
