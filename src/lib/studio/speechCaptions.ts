/**
 * Captions from speech, browser side: mix the voices, make them small, ask
 * the `transcribe-speech` edge function what is said, and break the answer
 * into lines. The mixer is the export's own, so the words land where they
 * are heard whatever was trimmed, sped up, muted or moved.
 */

import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { supabase } from '../supabase';
import { audioSpans, trackAudible } from './videoAudio';
import type { Cue } from './videoCaptions';
import type { VideoDocument } from './videoDocument';
import { mixAudio, type ExportContext } from './videoExport';

const FUNCTION = 'transcribe-speech';
export const MAX_SPEECH_MS = 300_000;

/** What Whisper was trained on. The server holds the same list. */
export const SPEECH_LANGUAGES: { code: string; name: string }[] = [
  { code: 'en', name: 'English' }, { code: 'fr', name: 'French' }, { code: 'pt', name: 'Portuguese' }, { code: 'ar', name: 'Arabic' },
  { code: 'sw', name: 'Swahili' }, { code: 'ha', name: 'Hausa' }, { code: 'yo', name: 'Yoruba' }, { code: 'am', name: 'Amharic' }, { code: 'so', name: 'Somali' },
  { code: 'sn', name: 'Shona' }, { code: 'ln', name: 'Lingala' }, { code: 'af', name: 'Afrikaans' }, { code: 'mg', name: 'Malagasy' },
];
/** Languages it knows less well, so the words need a closer read. */
export const WEAK_LANGUAGES = new Set(['ha', 'yo', 'am', 'so', 'sn', 'ln', 'mg']);

export interface HeardWord { text: string; startMs: number; endMs: number }

// ── which sound ─────────────────────────────────────────────────────────────

/** The part of the project that may hold speech: the person's own clips (or just one), never NowOpen's music and effects. */
export function speechPart(doc: VideoDocument, clipId?: string): { doc: VideoDocument; startMs: number; endMs: number } | null {
  const tracks = doc.tracks.map((t) => ({
    ...t, clips: t.clips.filter((c) => (clipId ? c.id === clipId : true) && !('assetId' in c && doc.assets[c.assetId]?.builtin) && c.type !== 'motion-template'),
  }));
  const part = { ...doc, tracks };
  const spans = audioSpans(part).filter((s) => trackAudible(part, s.track) && doc.assets[s.assetId]?.path);
  if (!spans.length) return null;
  return { doc: part, startMs: Math.min(...spans.map((s) => s.startMs)), endMs: Math.max(...spans.map((s) => s.endMs)) };
}

// ── making it small ─────────────────────────────────────────────────────────

const WINDOW_MS = 50;
/** Loudness in 50 ms steps. */
export function loudness(mono: Float32Array, rate: number): Float32Array {
  const n = Math.round((rate * WINDOW_MS) / 1000);
  const out = new Float32Array(Math.ceil(mono.length / n));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    const end = Math.min(mono.length, (i + 1) * n);
    for (let k = i * n; k < end; k++) sum += mono[k] * mono[k];
    out[i] = Math.sqrt(sum / Math.max(1, end - i * n));
  }
  return out;
}
/** Quieter than this is nobody speaking (about -56 dB). */
const HUSH = 0.0016;
export const anySound = (levels: Float32Array) => levels.some((l) => l > HUSH);

/** The model sometimes writes words over silence. A word with no sound under it was not said. */
export function reallyHeard(words: HeardWord[], levels: Float32Array): HeardWord[] {
  /* Over music alone it offers a word or two, each held for seconds. Nobody talks like that. */
  if (words.length <= 2 && words.every((w) => w.endMs - w.startMs > 1500)) return [];
  return words.filter((w) => {
    const from = Math.max(0, Math.floor((w.startMs - 150) / WINDOW_MS));
    const to = Math.min(levels.length - 1, Math.ceil((w.endMs + 150) / WINDOW_MS));
    for (let i = from; i <= to; i++) if (levels[i] > HUSH) return true;
    return false;
  });
}

/** The model stretches a word back over the pause before it. A long word is trimmed to where its sound starts and stops. */
export function tighten(words: HeardWord[], levels: Float32Array): HeardWord[] {
  const sorted = Float32Array.from(levels).sort();
  /* Room noise is not speech: the floor follows how loud this recording is. */
  const floor = Math.max(HUSH, (sorted[Math.floor(sorted.length * 0.95)] ?? 0) * 0.08);
  return words.map((w) => {
    if (w.endMs - w.startMs < 450) return w;
    let a = Math.floor(w.startMs / WINDOW_MS);
    let b = Math.min(levels.length, Math.ceil(w.endMs / WINDOW_MS)) - 1;
    while (a < b && levels[a] <= floor) a++;
    while (b > a && levels[b] <= floor) b--;
    if (levels[a] <= floor) return w;
    return { ...w, startMs: Math.max(w.startMs, a * WINDOW_MS), endMs: Math.min(w.endMs, (b + 1) * WINDOW_MS) };
  });
}

/**
 * Over noise or music there is no silence to trim to, and the first word of a
 * sentence can still reach back over the pause. No short word takes that long
 * to say, so its start moves up towards its end.
 */
export function unstretch(words: HeardWord[]): HeardWord[] {
  return words.map((w, i) => {
    const longest = 250 + 60 * w.text.length;
    const opens = i === 0 || /[.!?…,]["'”’)]*$/.test(words[i - 1].text);
    return opens && w.endMs - w.startMs > longest ? { ...w, startMs: w.endMs - longest } : w;
  });
}

/** 16-bit mono WAV. */
export function wavOf(mono: Float32Array, rate: number): Blob {
  const v = new DataView(new ArrayBuffer(44 + mono.length * 2));
  const say = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  say(0, 'RIFF'); v.setUint32(4, 36 + mono.length * 2, true); say(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); say(36, 'data'); v.setUint32(40, mono.length * 2, true);
  for (let i = 0; i < mono.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, mono[i])) * 0x7fff, true);
  return new Blob([v.buffer], { type: 'audio/wav' });
}

/** Three samples to one, averaged: 48 kHz to 16 kHz. */
export function third(mono: Float32Array): Float32Array {
  const out = new Float32Array(Math.floor(mono.length / 3));
  for (let i = 0; i < out.length; i++) out[i] = (mono[i * 3] + mono[i * 3 + 1] + mono[i * 3 + 2]) / 3;
  return out;
}

const RATE = 48_000;
/** AAC where the browser has it (about a third of the size, which matters on mobile data), else WAV. */
async function small(mono: Float32Array): Promise<Blob> {
  const wav = () => wavOf(third(mono), RATE / 3);
  if (typeof AudioEncoder === 'undefined') return wav();
  try {
    let config: AudioEncoderConfig | null = null;
    for (const bitrate of [48_000, 64_000, 96_000]) {
      const c = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 1, bitrate };
      if ((await AudioEncoder.isConfigSupported(c)).supported) { config = c; break; }
    }
    if (!config) return wav();
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({ target, audio: { codec: 'aac', sampleRate: RATE, numberOfChannels: 1 }, fastStart: 'in-memory' });
    let failed: unknown = null;
    const enc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { failed = e; } });
    enc.configure(config);
    for (let at = 0; at < mono.length; at += 4096) {
      const part = mono.slice(at, at + 4096);
      const data = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round((at / RATE) * 1e6), data: part });
      enc.encode(data);
      data.close();
    }
    await enc.flush();
    enc.close();
    if (failed) return wav();
    muxer.finalize();
    return new Blob([target.buffer], { type: 'audio/mp4' });
  } catch { return wav(); }
}

// ── asking ──────────────────────────────────────────────────────────────────

export interface SpeechStatus { configured: boolean; runsPerDay: number; runsLeft?: number }
export async function speechStatus(): Promise<SpeechStatus | null> {
  try {
    const { data, error } = await supabase.functions.invoke(FUNCTION, { method: 'GET' });
    if (error || !data || typeof data !== 'object') return null;
    const d = data as Partial<SpeechStatus>;
    return { configured: d.configured === true, runsPerDay: Number(d.runsPerDay) || 0, ...(typeof d.runsLeft === 'number' ? { runsLeft: d.runsLeft } : {}) };
  } catch { return null; }
}

export type SpeechResult = { ok: true; words: HeardWord[]; language: string | null; runsLeft: number | null } | { ok: false; message: string; cancelled?: boolean };
const no = (message: string): SpeechResult => ({ ok: false, message });
const LOST = 'Could not reach the speech service. Check your connection and try again.';

const wordsIn = (v: unknown): HeardWord[] => (Array.isArray(v) ? v : []).filter((w): w is HeardWord => typeof w?.text === 'string' && Number.isFinite(w.startMs) && Number.isFinite(w.endMs));

/** Everything from the timeline to timed words, in timeline time. */
export async function hearSpeech(doc: VideoDocument, ctx: Pick<ExportContext, 'urlFor' | 'blobFor'>, opts: { clipId?: string; language?: string; signal?: AbortSignal; onStage?: (s: string) => void } = {}): Promise<SpeechResult> {
  const part = speechPart(doc, opts.clipId);
  if (!part) return no(opts.clipId ? 'That clip has no sound of its own to listen to. Pick a video or a voice recording.' : 'There is no speech to listen to yet. Add a video with sound, or a voice recording.');
  if (part.endMs - part.startMs > MAX_SPEECH_MS) return no('That is over 5 minutes, which is too long for one go. Select a shorter clip and choose “The selected clip”.');
  const stopped = (): SpeechResult => ({ ok: false, message: 'Stopped.', cancelled: true });
  try {
    opts.onStage?.('Getting the sound ready');
    const { buffer } = await mixAudio(part.doc, { ...ctx, signal: opts.signal }, part.startMs, part.endMs, RATE);
    if (opts.signal?.aborted) return stopped();
    if (!buffer) return no('The sound in that clip could not be read by this browser.');
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    const mono = new Float32Array(left.length);
    for (let i = 0; i < mono.length; i++) mono[i] = (left[i] + right[i]) / 2;
    const levels = loudness(mono, RATE);
    if (!anySound(levels)) return no('That sound is silent, so there is nothing to caption. Check the clip is not muted.');
    const sound = await small(mono);
    if (opts.signal?.aborted) return stopped();

    opts.onStage?.('Listening to the words');
    const form = new FormData();
    form.set('file', sound, sound.type === 'audio/wav' ? 'speech.wav' : 'speech.m4a');
    form.set('reference', `sp-${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')}`);
    if (opts.language) form.set('language', opts.language);
    /* The client library cannot cancel a request, so Stop stops waiting for it. */
    const halted = new Promise<null>((r) => opts.signal?.addEventListener('abort', () => r(null), { once: true }));
    const answer = await Promise.race([supabase.functions.invoke(FUNCTION, { body: form }), halted]);
    if (!answer || opts.signal?.aborted) return stopped();
    const { data, error } = answer;
    let body = data as Record<string, unknown> | null;
    if (error) { try { body = await ((error as { context?: Response }).context?.clone().json() ?? null); } catch { body = null; } }
    if (body?.ok !== true) return no(typeof body?.message === 'string' ? body.message : LOST);
    const words = unstretch(tighten(reallyHeard(wordsIn(body.words), levels), levels)).map((w) => ({ text: w.text, startMs: w.startMs + part.startMs, endMs: w.endMs + part.startMs }));
    return { ok: true, words, language: typeof body.language === 'string' ? body.language : null, runsLeft: typeof body.runsLeft === 'number' ? body.runsLeft : null };
  } catch {
    return opts.signal?.aborted ? stopped() : no(LOST);
  }
}

// ── words to lines ──────────────────────────────────────────────────────────

/** A silence this long starts a new line. */
const PAUSE_MS = 700;
/** Shorter than this cannot be read. */
const READ_MS = 400;
/** A line stays up this long after its last word, so it does not blink away. */
const LINGER_MS = 250;

/** Heard words as caption lines: broken at sentence ends, pauses and `maxWords`, and never too quick to read. */
export function speechCues(words: HeardWord[], maxWords = 5): Cue[] {
  const lines: HeardWord[][] = [];
  for (const w of words) {
    const line = lines[lines.length - 1];
    const last = line?.[line.length - 1];
    if (!last || line.length >= maxWords || w.startMs - last.endMs > PAUSE_MS || /[.!?…]["'”’)]*$/.test(last.text)) lines.push([w]);
    else line.push(w);
  }
  /* A line too quick to read joins the one before it, or the one after when a pause (or nothing) comes before. */
  for (let i = lines.length - 2; i >= 0; i--) {
    const [line, before] = [lines[i], lines[i - 1]];
    if (lines[i + 1][0].startMs - line[0].startMs >= READ_MS) continue;
    if (before && line[0].startMs - before[before.length - 1].endMs <= PAUSE_MS) { before.push(...line); lines.splice(i, 1); }
    else line.push(...lines.splice(i + 1, 1)[0]);
  }
  return lines.map((line, i) => {
    const startMs = line[0].startMs;
    const until = lines[i + 1]?.[0].startMs ?? Infinity;
    const endMs = Math.min(until, Math.max(line[line.length - 1].endMs + LINGER_MS, startMs + READ_MS));
    return { startMs, endMs, text: line.map((w) => w.text).join(' '), words: line.map((w) => ({ ...w, endMs: Math.min(w.endMs, endMs) })) };
  });
}
