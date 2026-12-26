/**
 * Finding silences, scene changes and waveforms in a file. The maths is pure
 * and tested; the two functions at the end only feed it real media.
 * Everything runs in the browser: no footage leaves the device.
 */

export interface Range { fromMs: number; toMs: number }

/** Loudness per window, 0..1 RMS. */
export function loudness(samples: Float32Array, rate: number, windowMs = 20): Float32Array {
  const w = Math.max(1, Math.round((rate * windowMs) / 1000));
  const out = new Float32Array(Math.ceil(samples.length / w));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    const end = Math.min(samples.length, (i + 1) * w);
    for (let j = i * w; j < end; j++) s += samples[j] * samples[j];
    out[i] = Math.sqrt(s / Math.max(1, end - i * w));
  }
  return out;
}

/**
 * Quiet stretches, measured against this recording's own level: a phone in a
 * market and a studio microphone have very different "silence". Speech keeps
 * `padMs` of air on both sides so words are not clipped.
 */
export function findSilences(samples: Float32Array, rate: number, { minMs = 500, padMs = 120, windowMs = 20 } = {}): Range[] {
  const env = loudness(samples, rate, windowMs);
  if (!env.length) return [];
  const sorted = Float32Array.from(env).sort();
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  const loud = sorted[Math.floor(sorted.length * 0.95)];
  if (loud < 0.002) return [];
  /* Steady sound (music, a hum) has no gap between quiet and loud, so nothing in it is a silence. */
  if (floor > loud * 0.35) return [];
  const limit = Math.max(0.0015, floor + (loud - floor) * 0.08);
  const out: Range[] = [];
  let from = -1;
  for (let i = 0; i <= env.length; i++) {
    if (i < env.length && env[i] < limit) { if (from < 0) from = i; continue; }
    if (from >= 0) {
      const a = from === 0 ? 0 : from * windowMs + padMs;
      const b = i >= env.length ? (samples.length / rate) * 1000 : i * windowMs - padMs;
      if (b - a >= Math.max(100, minMs - 2 * padMs)) out.push({ fromMs: Math.round(a), toMs: Math.round(b) });
      from = -1;
    }
  }
  return out;
}

/** Peaks for drawing: one 0..1 value per `ms` of sound. */
export function peaks(samples: Float32Array, rate: number, ms = 20): Float32Array {
  const w = Math.max(1, Math.round((rate * ms) / 1000));
  const out = new Float32Array(Math.ceil(samples.length / w));
  for (let i = 0; i < out.length; i++) {
    let m = 0;
    for (let j = i * w, e = Math.min(samples.length, j + w); j < e; j += 2) { const v = samples[j] < 0 ? -samples[j] : samples[j]; if (v > m) m = v; }
    out[i] = m;
  }
  return out;
}

/**
 * Scene changes from small pictures taken at regular times. A cut stands out
 * from the movement around it, so each difference is compared with its
 * neighbours, not only with a fixed limit.
 */
export function findScenes(frames: { ms: number; px: Uint8ClampedArray | number[] }[], minGapMs = 700): number[] {
  const diff = frames.map((f, i) => {
    if (i === 0) return 0;
    let s = 0;
    const p = frames[i - 1].px;
    for (let k = 0; k < f.px.length; k += 4) s += Math.abs(f.px[k] - p[k]) + Math.abs(f.px[k + 1] - p[k + 1]) + Math.abs(f.px[k + 2] - p[k + 2]);
    return s / ((f.px.length / 4) * 765);
  });
  const cuts: number[] = [];
  for (let i = 1; i < frames.length; i++) {
    const near = [diff[i - 2], diff[i - 1], diff[i + 1], diff[i + 2]].filter((v): v is number => v !== undefined && v >= 0).slice(0, 4);
    const usual = near.reduce((a, b) => a + b, 0) / Math.max(1, near.length);
    if (diff[i] > 0.12 && diff[i] > usual * 2.2 && frames[i].ms - (cuts[cuts.length - 1] ?? 0) >= minGapMs) cuts.push(frames[i].ms);
  }
  return cuts;
}

// ── real media ──────────────────────────────────────────────────────────────

/** Decode a file's sound to one channel. Null when it has none the browser can read. */
export async function decodeMono(bytes: ArrayBuffer): Promise<{ samples: Float32Array; rate: number } | null> {
  try {
    /* 16 kHz is plenty for finding pauses and drawing waves, and a third of the memory. */
    const buf = await new OfflineAudioContext(1, 1, 16_000).decodeAudioData(bytes);
    const a = buf.getChannelData(0);
    if (buf.numberOfChannels === 1) return { samples: a, rate: buf.sampleRate };
    const b = buf.getChannelData(1);
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2;
    return { samples: out, rate: buf.sampleRate };
  } catch { return null; }
}

/** Small pictures through a video, for scene detection and timeline thumbnails. */
export async function sampleFrames(
  url: string, atMs: number[], w: number, h: number,
  { signal, onFrame }: { signal?: AbortSignal; onFrame?: (canvas: HTMLCanvasElement, ms: number, i: number) => void } = {},
): Promise<{ ms: number; px: Uint8ClampedArray }[]> {
  const v = document.createElement('video');
  v.crossOrigin = 'anonymous';
  v.muted = true;
  v.preload = 'auto';
  v.playsInline = true;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: !onFrame })!;
  const out: { ms: number; px: Uint8ClampedArray }[] = [];
  try {
    await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error('That video could not be read.')); v.src = url; });
    for (const [i, ms] of atMs.entries()) {
      if (signal?.aborted) break;
      await new Promise<void>((res) => {
        const t = setTimeout(res, 3000);
        v.onseeked = () => { clearTimeout(t); res(); };
        v.currentTime = Math.min(ms / 1000, Math.max(0, v.duration - 0.05));
      });
      const s = Math.max(w / (v.videoWidth || w), h / (v.videoHeight || h));
      ctx.drawImage(v, (w - v.videoWidth * s) / 2, (h - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s);
      if (onFrame) onFrame(c, ms, i); else out.push({ ms, px: ctx.getImageData(0, 0, w, h).data });
    }
  } finally { v.removeAttribute('src'); v.load(); }
  return out;
}

export async function detectScenes(url: string, durationMs: number, signal?: AbortSignal): Promise<number[]> {
  const step = Math.max(250, durationMs / 480);
  const at = Array.from({ length: Math.floor(durationMs / step) }, (_, i) => Math.round(i * step));
  return findScenes(await sampleFrames(url, at, 32, 18, { signal }));
}
