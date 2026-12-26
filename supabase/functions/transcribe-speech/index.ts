import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import {
  FAILURE_TEXT, failureForStatus, FREE_RUNS, MAX_BYTES, MAX_SECONDS, OPERATION, parseFields, readTranscript, shareLeft, soundKind,
  SPEECH_ENDPOINT, SPEECH_MODELS, wavSeconds, type Failure, type Transcript, type Used,
} from "../_shared/speech.ts";

// Captions from speech for the Video Studio.
//
//   GET   { configured, runsPerDay, runsLeft? }     runsLeft only when signed in
//   POST  form: file (WAV or MP4 sound), reference, language?
//         → { ok, words: [{ text, startMs, endMs }], language, runsLeft }
//
// The sound is passed on and never stored; neither are the words. What is
// kept is one row in studio_ai_operations saying who, when, how long and
// whether it worked, which is what the daily share is counted from.
//
// Secret: GROQ_API_KEY (already set for the text features).

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  /* Every header the site's client sends must be listed. Guarded by src/lib/studio/speechCaptions.test.ts. */
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
};

const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const GROQ_KEY = Deno.env.get("GROQ_API_KEY") ?? "";
const CONFIGURED = !!GROQ_KEY && !!SERVICE_KEY;
const TIMEOUT_MS = 90_000;
const DAY_MS = 24 * 60 * 60 * 1000;
/* A run that never finished stops counting after this, so a crash costs nobody their share. */
const STALE_MS = 5 * 60 * 1000;

const svc = createClient(Deno.env.get("SUPABASE_URL") ?? "", SERVICE_KEY, { auth: { persistSession: false } });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const fail = (reason: Failure, status: number) => json({ ok: false, reason, message: FAILURE_TEXT[reason] }, status);

async function signedInUser(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!/^Bearer\s+\S+/i.test(auth)) return null;
  /* The public site key is a valid token too, so the person has to be looked up. */
  const { data, error } = await svc.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  return error || !data?.user ? null : data.user.id;
}

async function usedToday(userId: string): Promise<Used> {
  const { data, error } = await svc.from("studio_ai_operations")
    .select("status, audio_ms, created_at")
    .eq("user_id", userId).eq("operation", OPERATION).in("status", ["succeeded", "running"])
    .gte("created_at", new Date(Date.now() - DAY_MS).toISOString());
  /* Unknown use counts as the share spent. */
  if (error || !data) { console.error("usage read failed:", error?.message); return { runs: FREE_RUNS, seconds: 0 }; }
  const live = data.filter((r) => r.status === "succeeded" || Date.now() - Date.parse(r.created_at) < STALE_MS);
  return { runs: live.length, seconds: live.reduce((n, r) => n + (r.audio_ms ?? 0) / 1000, 0) };
}

async function finish(id: string, patch: Record<string, unknown>) {
  const { error } = await svc.from("studio_ai_operations").update({ ...patch, finished_at: new Date().toISOString() }).eq("id", id);
  if (error) console.error("operation update failed:", error.message);
}

type Heard = { ok: true; transcript: Transcript; model: string } | { ok: false; failure: Failure; detail: string };

async function hear(sound: Uint8Array, kind: "wav" | "m4a", language: string | null): Promise<Heard> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let last: Heard = { ok: false, failure: "provider_error", detail: "no model tried" };
  try {
    for (const model of SPEECH_MODELS) {
      const form = new FormData();
      form.set("file", new Blob([sound as BlobPart], { type: kind === "wav" ? "audio/wav" : "audio/mp4" }), `speech.${kind}`);
      form.set("model", model);
      form.set("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      form.append("timestamp_granularities[]", "segment");
      form.set("temperature", "0");
      if (language) form.set("language", language);
      const res = await fetch(SPEECH_ENDPOINT, { method: "POST", headers: { Authorization: `Bearer ${GROQ_KEY}` }, body: form, signal: ctrl.signal });
      if (res.ok) {
        const transcript = readTranscript(await res.json());
        if (transcript) return { ok: true, transcript, model };
        last = { ok: false, failure: "provider_error", detail: `${model}: not a transcript` };
        continue;
      }
      last = { ok: false, failure: failureForStatus(res.status), detail: `${model} ${res.status}: ${(await res.text()).slice(0, 300)}` };
      /* Limits are counted per model, so the second may still have room. A bad file stays bad. */
      if (last.failure !== "busy") return last;
    }
    return last;
  } catch (e) {
    const slow = e instanceof DOMException && e.name === "AbortError";
    return { ok: false, failure: slow ? "timeout" : "provider_error", detail: String(e).slice(0, 300) };
  } finally {
    clearTimeout(timer);
  }
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "GET") {
    const user = CONFIGURED ? await signedInUser(req) : null;
    return json({ ok: true, configured: CONFIGURED, runsPerDay: FREE_RUNS, ...(user ? { runsLeft: shareLeft(await usedToday(user)).runsLeft } : {}) });
  }
  if (req.method !== "POST") return fail("bad_request", 405);
  if (!CONFIGURED) return fail("not_configured", 503);

  const user = await signedInUser(req);
  if (!user) return fail("auth_required", 401);
  if (isRateLimited(`speech:user:${user}`, 5, 60_000) || isRateLimited(`speech:ip:${getClientIp(req)}`, 15, 60_000)) return fail("rate_limited", 429);

  /* Refused before the body is read into memory; the bytes are counted again below. */
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 10_000) return fail("too_long", 413);
  let form: FormData;
  try { form = await req.formData(); } catch { return fail("bad_request", 400); }
  const fields = parseFields({ reference: form.get("reference"), language: form.get("language") });
  const file = form.get("file");
  if (!fields || !(file instanceof Blob) || file.size === 0) return fail("bad_request", 400);
  if (file.size > MAX_BYTES) return fail("too_long", 413);
  const sound = new Uint8Array(await file.arrayBuffer());
  const kind = soundKind(sound);
  if (!kind) return fail("bad_request", 400);
  if (kind === "wav" && (wavSeconds(sound) ?? Infinity) > MAX_SECONDS + 1) return fail("too_long", 413);

  const share = shareLeft(await usedToday(user));
  if (!share.ok) return fail("daily_limit", 429);

  const row = await svc.from("studio_ai_operations").insert({
    user_id: user, operation: OPERATION, reference: fields.reference, status: "running", provider: "groq", model: SPEECH_MODELS[0], paid: false,
  }).select("id").single();
  if (row.error || !row.data) {
    /* The same reference twice: a retry of a request that is running or done. */
    if (row.error?.code === "23505") return fail("in_progress", 409);
    console.error("operation insert failed:", row.error?.message);
    return fail("storage_error", 500);
  }

  const heard = await hear(sound, kind, fields.language);
  if (!heard.ok) {
    await finish(row.data.id, { status: "failed", failure: heard.failure, detail: heard.detail.slice(0, 500) });
    console.error("speech failed:", heard.detail);
    return fail(heard.failure, heard.failure === "busy" || heard.failure === "not_configured" ? 503 : 502);
  }
  const { transcript, model } = heard;
  await finish(row.data.id, { status: "succeeded", model, audio_ms: Math.round((transcript.seconds ?? MAX_SECONDS) * 1000) });
  return json({ ok: true, words: transcript.words, language: transcript.language, runsLeft: Math.max(0, share.runsLeft - 1) });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  /* A throw must still answer with CORS headers, or the browser reports a network fault. */
  try { return await handle(req); } catch (e) { console.error("transcribe-speech crashed:", e); return fail("storage_error", 500); }
});
