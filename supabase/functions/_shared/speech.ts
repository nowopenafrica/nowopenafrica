// Speech to timed words for the Video Studio's captions: the pure rules.
//
// Kept free of Deno and network imports so vitest can test every decision;
// supabase/functions/transcribe-speech/index.ts does the I/O.
//
// ── PROVIDER ─────────────────────────────────────────────────────────────
// Groq's Whisper models, on the key the text features already use. Groq's
// published limits are per model and shared by ALL of NowOpen: 10 requests a
// minute, 100 a day, 1,800 seconds of sound an hour and 7,200 a day (read
// 2026-12-26). Hence the small daily share per person, and the second model
// when the first has no room left.

export const OPERATION = "speech-captions" as const;
export const SPEECH_ENDPOINT = "https://api.groq.com/openai/v1/audio/transcriptions";
export const SPEECH_MODELS = ["whisper-large-v3-turbo", "whisper-large-v3"] as const;

/** Longest stretch of sound in one request. */
export const MAX_SECONDS = 300;
/** 300 s of 16 kHz mono WAV is 9.6 MB; nothing honest is larger. */
export const MAX_BYTES = 10 * 1024 * 1024;
/** Each person, in any 24 hours. */
export const FREE_RUNS = 5;
export const FREE_SECONDS = 600;

/** Languages Whisper was trained on that NowOpen's businesses speak. Igbo, Zulu and Twi are not among them. */
export const SPEECH_LANGUAGES = ["en", "fr", "pt", "ar", "sw", "ha", "yo", "am", "so", "sn", "ln", "af", "mg"] as const;

export type Failure =
  | "not_configured" | "auth_required" | "rate_limited" | "bad_request" | "too_long" | "in_progress"
  | "daily_limit" | "busy" | "provider_error" | "timeout" | "storage_error";

/** What the person reads. Never a provider's own text. */
export const FAILURE_TEXT: Record<Failure, string> = {
  not_configured: "Captions from speech are not switched on yet.",
  auth_required: "Sign in to make captions from speech.",
  rate_limited: "Too many requests at once. Wait a minute and try again.",
  bad_request: "That sound could not be read.",
  too_long: "That is too long for one go. Choose a clip of 5 minutes or less.",
  in_progress: "These captions are already being made.",
  daily_limit: "You have used today's captions from speech. They come back within 24 hours.",
  busy: "The speech service is full right now. Try again later, or add captions from your script.",
  provider_error: "The speech could not be turned into words this time. Try again.",
  timeout: "That took too long and was stopped. Try a shorter clip.",
  storage_error: "Something went wrong on our side. Try again.",
};

const REF = /^[A-Za-z0-9_-]{8,64}$/;

export function parseFields(f: { reference: unknown; language: unknown }): { reference: string; language: string | null } | null {
  if (typeof f.reference !== "string" || !REF.test(f.reference)) return null;
  const language = typeof f.language === "string" && f.language ? f.language : null;
  if (language && !(SPEECH_LANGUAGES as readonly string[]).includes(language)) return null;
  return { reference: f.reference, language };
}

/** WAV or MP4 sound, judged by its bytes rather than its name. */
export function soundKind(b: Uint8Array): "wav" | "m4a" | null {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (at(0, "RIFF") && at(8, "WAVE")) return "wav";
  return at(4, "ftyp") ? "m4a" : null;
}

/** Length of a plain WAV in seconds, from its own header; null when it cannot be told. */
export function wavSeconds(b: Uint8Array): number | null {
  if (b.byteLength < 44) return null;
  const rate = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(28, true);
  return rate > 0 ? (b.byteLength - 44) / rate : null;
}

export interface Used { runs: number; seconds: number }
export function shareLeft(used: Used): { ok: boolean; runsLeft: number } {
  const runsLeft = Math.max(0, FREE_RUNS - used.runs);
  return { ok: runsLeft > 0 && used.seconds < FREE_SECONDS, runsLeft: used.seconds < FREE_SECONDS ? runsLeft : 0 };
}

export function failureForStatus(status: number): Failure {
  if (status === 429 || status >= 500) return "busy";
  if (status === 401 || status === 403) return "not_configured";
  if (status === 413) return "too_long";
  return status === 400 ? "bad_request" : "provider_error";
}

export interface HeardWord { text: string; startMs: number; endMs: number }
export interface Transcript { language: string | null; seconds: number | null; words: HeardWord[] }

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, "");

interface Segment { start: number; end: number; text: string; invented: boolean }

/**
 * Whisper writes words over silence and music, and loops on noise. These are
 * the two tests its own authors use to throw such a stretch away.
 */
function invented(s: Record<string, unknown>): boolean {
  const silent = num(s.no_speech_prob) ?? 0;
  const sure = typeof s.avg_logprob === "number" ? s.avg_logprob : 0;
  return (silent > 0.6 && sure < -1) || (num(s.compression_ratio) ?? 0) > 2.4;
}

/** The provider's answer as timed words with their punctuation, or null when it is not a transcript. */
export function readTranscript(raw: unknown): Transcript | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.text !== "string") return null;
  const segments: Segment[] = (Array.isArray(r.segments) ? r.segments : []).flatMap((s: Record<string, unknown>) => {
    const start = num(s?.start), end = num(s?.end);
    return start !== null && end !== null && typeof s.text === "string" ? [{ start, end, text: s.text.trim(), invented: invented(s) }] : [];
  });
  const listed = (Array.isArray(r.words) ? r.words : []).flatMap((w: Record<string, unknown>) => {
    const start = num(w?.start), end = num(w?.end);
    const text = typeof w?.word === "string" ? w.word.trim() : "";
    return start !== null && end !== null && end >= start && bare(text) ? [{ text, start, end }] : [];
  });
  const words: HeardWord[] = [];
  const put = (text: string, start: number, end: number) => words.push({ text, startMs: Math.round(start * 1000), endMs: Math.round(end * 1000) });

  if (listed.length) {
    /* Words come without punctuation; the segments have it. Walk both together. */
    const written = (segments.length ? segments.map((s) => s.text).join(" ") : r.text).split(/\s+/).filter(Boolean);
    let at = 0;
    for (const w of listed) {
      let text = w.text;
      for (let k = at; k < Math.min(at + 4, written.length); k++) {
        if (bare(written[k]) === bare(w.text)) { text = written[k]; at = k + 1; break; }
      }
      const mid = (w.start + w.end) / 2;
      if (!segments.some((s) => s.invented && mid >= s.start && mid <= s.end)) put(text, w.start, w.end);
    }
  } else {
    /* No word times: share each segment out by the length of its words. */
    for (const s of segments) {
      if (s.invented) continue;
      const parts = s.text.split(/\s+/).filter(Boolean);
      const total = parts.reduce((n, p) => n + p.length + 1, 0);
      let at = s.start;
      for (const p of parts) { const to = at + ((s.end - s.start) * (p.length + 1)) / total; put(p, at, to); at = to; }
    }
  }
  words.sort((a, b) => a.startMs - b.startMs);
  return { language: typeof r.language === "string" ? r.language : null, seconds: num(r.duration), words };
}
