/**
 * NowOpen's own sound effects and music beds, made by code.
 *
 * Founder decision (2026-12-20): sounds are ours, synthesised, so nothing is
 * licensed, downloaded or credited. A project stores only the sound's name
 * (`builtin: "sfx:whoosh-soft"`); the samples are computed when first heard
 * and always come out the same, so a preview, an export and another person's
 * browser all play identical audio.
 *
 * Plain arithmetic on Float32Arrays: no AudioContext, so it runs in tests.
 */

export const LIB_RATE = 44_100;
/* A sound is stored by its id: change how one sounds and it changes in every saved project, so give a new sound a new id. */

export type SoundCategory = 'impacts' | 'whooshes' | 'risers' | 'hits' | 'transitions' | 'ambience' | 'nature' | 'city' | 'technology' | 'ui';
export type MusicMood = 'corporate' | 'dramatic' | 'inspirational' | 'energetic' | 'cinematic' | 'afrobeat';

export const SOUND_CATEGORY_LABELS: Record<SoundCategory | MusicMood, string> = {
  impacts: 'Cinematic impacts', whooshes: 'Whooshes', risers: 'Risers', hits: 'Hits', transitions: 'Transitions', ambience: 'Ambience', nature: 'Nature',
  city: 'City sounds', technology: 'Technology', ui: 'Clicks and pops', corporate: 'Corporate', dramatic: 'Dramatic', inspirational: 'Inspirational',
  energetic: 'Energetic', cinematic: 'Cinematic', afrobeat: 'Afro groove',
};

export interface LibrarySound {
  id: string;
  name: string;
  kind: 'sfx' | 'music';
  category: SoundCategory | MusicMood;
  seconds: number;
  tags: string;
}

// ── synthesis kit ───────────────────────────────────────────────────────────

type Stereo = [Float32Array, Float32Array];
const TAU = Math.PI * 2;
const len = (s: number) => Math.round(s * LIB_RATE);
const make = (s: number): Stereo => [new Float32Array(len(s)), new Float32Array(len(s))];
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function noise(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; };
}

/** Two-pole state-variable filter; `f` may move every sample. */
function svf() {
  let low = 0; let band = 0;
  return (x: number, f: number, q: number) => {
    const k = 2 * Math.sin(Math.PI * Math.min(f, LIB_RATE / 6.5) / LIB_RATE);
    low += k * band;
    const high = x - low - q * band;
    band += k * high;
    return { low, band, high };
  };
}

/** Add a voice `f(t, i)` starting at `at` seconds. `pan` -1..1. */
function add(out: Stereo, at: number, dur: number, gain: number, pan: number, f: (t: number, i: number) => number) {
  const i0 = Math.max(0, len(at));
  const n = Math.min(out[0].length - i0, len(dur));
  const l = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const r = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < n; i++) { const v = f(i / LIB_RATE, i); out[0][i0 + i] += v * l; out[1][i0 + i] += v * r; }
}

/** A small room: a few feedback delays, enough to stop a sound being bone dry. */
function room(out: Stereo, amount: number, size = 1) {
  const taps = [0.0297, 0.0371, 0.0411, 0.0437].map((d) => Math.round(d * size * LIB_RATE));
  for (let ch = 0; ch < 2; ch++) {
    const x = out[ch];
    const wet = new Float32Array(x.length);
    for (const [k, d0] of taps.entries()) {
      const d = d0 + ch * 23 + k;
      const buf = new Float32Array(d);
      let p = 0; let lp = 0;
      for (let i = 0; i < x.length; i++) { const y = buf[p]; lp += 0.35 * (y - lp); buf[p] = x[i] + lp * 0.8; p = p + 1 === d ? 0 : p + 1; wet[i] += y * 0.25; }
    }
    for (let i = 0; i < x.length; i++) x[i] += wet[i] * amount;
  }
}

/** Same loudness ceiling for every sound, soft-limited, with clean ends. */
function finish(out: Stereo, peak: number, fadeOut = 0.02): Stereo {
  let m = 1e-6;
  for (const c of out) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i]));
  const g = peak / m;
  const n = out[0].length;
  const fi = len(0.002);
  const fo = Math.max(1, len(fadeOut));
  for (const c of out) for (let i = 0; i < n; i++) c[i] *= g * Math.min(1, i / fi, (n - 1 - i) / fo);
  return out;
}

const sine = (f0: number, f1 = f0, curve = 8) => { let ph = 0; return (t: number) => { ph += (TAU * (f1 + (f0 - f1) * Math.exp(-t * curve))) / LIB_RATE; return Math.sin(ph); }; };

// ── effects ─────────────────────────────────────────────────────────────────

const whoosh = (s: number, lo: number, hi: number, seed: number, peakAt = 0.55, q = 0.7) => () => {
  const o = make(s);
  for (let ch = 0; ch < 2; ch++) {
    const n = noise(seed + ch * 77); const f = svf();
    for (let i = 0; i < o[ch].length; i++) {
      const p = i / o[ch].length;
      const e = p < peakAt ? (p / peakAt) ** 2.2 : (1 - (p - peakAt) / (1 - peakAt)) ** 2;
      const pan = ch === 0 ? 1 - p * 0.7 : 0.3 + p * 0.7;
      o[ch][i] = f(n(), lo + (hi - lo) * e, q).band * e * pan;
    }
  }
  return finish(o, 0.75);
};
const impact = (s: number, f: number, grit: number, seed: number) => () => {
  const o = make(s);
  add(o, 0, s, 1, 0, ((v) => (t: number) => Math.tanh(v(t) * 1.8) * Math.exp(-t * (3.2 / s)))(sine(f * 4, f, 22)));
  const n = noise(seed); const fl = svf();
  add(o, 0, Math.min(s, 0.7), grit, 0, (t) => fl(n(), 900 * Math.exp(-t * 5) + 120, 0.9).low * Math.exp(-t * 7));
  add(o, 0, 0.03, 0.5, 0, (t) => n() * Math.exp(-t * 160));
  room(o, 0.7, 1.7);
  return finish(o, 0.9, 0.3);
};
const riser = (s: number, f0: number, f1: number, seed: number, air = 0.6) => () => {
  const o = make(s);
  for (const [k, pan] of [[1, -0.6], [1.006, 0.6], [2.01, 0]] as const) {
    let ph = 0;
    add(o, 0, s, 0.3, pan, (t) => { const p = t / s; ph += (f0 * (f1 / f0) ** (p * p) * k) / LIB_RATE; return (2 * (ph % 1) - 1) * p ** 2.4 * (0.75 + 0.25 * Math.sin(TAU * (4 + p * 14) * t)); });
  }
  const n = noise(seed); const f = svf();
  add(o, 0, s, air, 0, (t) => { const p = t / s; return f(n(), 300 + 6000 * p * p, 0.5).band * p ** 2; });
  return finish(o, 0.7, 0.03);
};
const pop = (f0: number, f1: number, s = 0.14) => () => { const o = make(s); add(o, 0, s, 1, 0, ((v) => (t: number) => v(t) * Math.exp(-t * 34))(sine(f0, f1, 40))); return finish(o, 0.7); };
const bell = (f: number, s: number, parts: [number, number, number][]) => () => {
  const o = make(s);
  parts.forEach(([m, g, d], i) => add(o, 0, s, g, i % 2 ? 0.3 : -0.3, (t) => Math.sin(TAU * f * m * t) * Math.exp(-t * d)));
  room(o, 0.35);
  return finish(o, 0.6, 0.15);
};
const click = (f: number, seed: number) => () => { const o = make(0.07); const n = noise(seed); const fl = svf(); add(o, 0, 0.07, 1, 0, (t) => fl(n(), f, 0.3).band * Math.exp(-t * 130)); add(o, 0, 0.05, 0.4, 0, (t) => Math.sin(TAU * f * 0.5 * t) * Math.exp(-t * 110)); return finish(o, 0.55); };
const shutter = () => { const o = make(0.3); const n = noise(5); const f = svf(); for (const at of [0, 0.09]) add(o, at, 0.08, 1, 0, (t) => f(n(), 3400, 0.4).band * Math.exp(-t * 70)); return finish(o, 0.6); };
const drum = (kind: 'kick' | 'snare' | 'clap' | 'tom') => () => {
  const o = make(0.6); const n = noise(9); const f = svf();
  if (kind === 'kick') add(o, 0, 0.6, 1, 0, ((v) => (t: number) => Math.tanh(v(t) * 1.6) * Math.exp(-t * 7))(sine(170, 46, 32)));
  if (kind === 'tom') add(o, 0, 0.6, 1, 0, ((v) => (t: number) => v(t) * Math.exp(-t * 8))(sine(210, 92, 18)));
  if (kind === 'snare') { add(o, 0, 0.3, 0.6, 0, ((v) => (t: number) => v(t) * Math.exp(-t * 20))(sine(260, 180, 30))); add(o, 0, 0.4, 0.8, 0, (t) => f(n(), 2600, 0.8).band * Math.exp(-t * 15)); }
  if (kind === 'clap') for (const at of [0, 0.011, 0.024]) add(o, at, 0.35, 0.7, 0, (t) => f(n(), 1500, 0.4).band * Math.exp(-t * (at > 0.02 ? 16 : 90)));
  room(o, 0.4);
  return finish(o, 0.85, 0.05);
};
const glitch = () => { const o = make(0.55); const n = noise(31); for (let k = 0; k < 9; k++) { const at = k * 0.055 + (n() + 1) * 0.01; const f = 180 + (n() + 1) * 1600; const sq = n() > 0; add(o, at, 0.018 + (n() + 1) * 0.014, 0.8, n(), (t) => (sq ? Math.sign(Math.sin(TAU * f * t)) * 0.5 : n() * 0.7)); } return finish(o, 0.5); };
const scan = () => { const o = make(0.9); add(o, 0, 0.9, 1, 0, ((v) => (t: number) => v(t) * Math.sin((Math.PI * t) / 0.9) * (0.6 + 0.4 * Math.sin(TAU * 36 * t)))(sine(420, 1900, 2.6))); room(o, 0.4); return finish(o, 0.45); };
const typing = () => { const o = make(1.6); const n = noise(12); const f = svf(); let at = 0.03; while (at < 1.5) { const fr = 1800 + n() * 500; add(o, at, 0.05, 0.6 + n() * 0.2, n() * 0.3, (t) => f(n(), fr, 0.4).band * Math.exp(-t * 120)); at += 0.1 + (n() + 1) * 0.05; } return finish(o, 0.5); };
const swell = () => { const o = make(2.4); [220, 277.2, 329.6, 440].forEach((fq, i) => add(o, 0, 2.4, 0.3, i / 2 - 0.75, (t) => Math.sin(TAU * fq * t + 0.4 * Math.sin(TAU * 5 * t)) * Math.sin((Math.PI * t) / 2.4) ** 2)); room(o, 0.8, 1.5); return finish(o, 0.55, 0.3); };
const reverseHit = () => { const o = make(1.4); const n = noise(41); const f = svf(); add(o, 0, 1.4, 1, 0, (t) => { const p = t / 1.4; return f(n(), 500 + 5000 * p, 0.6).band * p ** 5; }); add(o, 0, 1.4, 0.4, 0, (t) => Math.sin(TAU * 70 * t) * (t / 1.4) ** 6); return finish(o, 0.75, 0.01); };
const tape = () => { const o = make(0.9); let ph = 0; add(o, 0, 0.9, 1, 0, (t) => { ph += (420 * Math.max(0, 1 - t / 0.85) ** 1.6) / LIB_RATE; return (2 * (ph % 1) - 1) * 0.5 + Math.sin(TAU * ph * 0.5) * 0.5; }); return finish(o, 0.5, 0.1); };

/** Endless-sounding beds: filtered noise that breathes, faded so it can loop or be trimmed. */
const bed = (s: number, seed: number, shape: (f: ReturnType<typeof svf>, n: () => number, t: number) => number, extra?: (o: Stereo) => void) => () => {
  const o = make(s);
  for (let ch = 0; ch < 2; ch++) { const n = noise(seed + ch * 991); const f = svf(); for (let i = 0; i < o[ch].length; i++) o[ch][i] = shape(f, n, i / LIB_RATE + ch * 0.37); }
  extra?.(o);
  return finish(o, 0.4, 0.8);
};
const chirps = (o: Stereo) => { const n = noise(66); for (let at = 0.5; at < 9; at += 0.7 + (n() + 1) * 0.6) { const f = 2600 + (n() + 1) * 900; const p = n() * 0.8; for (let k = 0; k < 3; k++) add(o, at + k * 0.1, 0.07, 0.5, p, (t) => Math.sin(TAU * (f + 900 * Math.sin(TAU * 11 * t)) * t) * Math.sin((Math.PI * t) / 0.07)); } };
const drops = (o: Stereo) => { const n = noise(18); for (let at = 0; at < 9.8; at += 0.02 + (n() + 1) * 0.03) add(o, at, 0.02, 0.18, n(), (t) => Math.sin(TAU * (2400 + n() * 60) * t) * Math.exp(-t * 260)); };
const horns = (o: Stereo) => { for (const [at, f, p] of [[1.6, 392, -0.6], [1.9, 392, -0.6], [5.4, 330, 0.7]] as const) add(o, at, 0.2, 0.22, p, (t) => Math.sign(Math.sin(TAU * f * t)) * 0.4 * Math.sin((Math.PI * t) / 0.2)); };

// ── music ───────────────────────────────────────────────────────────────────

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

interface Groove {
  bpm: number;
  bars: number;
  /** Four chords as MIDI notes, one bar each. */
  chords: number[][];
  kick: string; snare: string; hat: string;
  /** Bass hits on the 16-step grid. */
  bass: string;
  pluck?: string;
  pad: number;
  drums: number;
  /** 0..1 off-beat push. */
  swing?: number;
  lead?: 'pluck' | 'bell' | 'none';
}

function song(g: Groove): Stereo {
  const beat = 60 / g.bpm;
  const step = beat / 4;
  const total = g.bars * 4 * beat;
  const o = make(total);
  const n = noise(g.bpm * 13);
  const hat = svf(); const sn = svf();
  const on = (pat: string, i: number) => pat[i % pat.length] === 'x' ? 1 : pat[i % pat.length] === 'o' ? 0.55 : 0;
  for (let bar = 0; bar < g.bars; bar++) {
    const chord = g.chords[bar % g.chords.length];
    const t0 = bar * 4 * beat;
    /* The arrangement grows: drums enter after the first quarter and drop out for the last bar. */
    const drums = bar >= Math.floor(g.bars / 8) && bar < g.bars - 1 ? g.drums : 0;
    if (g.pad) chord.forEach((m, k) => add(o, t0, 4 * beat, g.pad * 0.16, k % 2 ? 0.55 : -0.55, (t) => {
      const e = Math.min(1, t / 0.35, (4 * beat - t) / 0.3); const f = hz(m);
      return (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 1.004 * t) + 0.22 * Math.sin(TAU * f * 2 * t)) * e;
    }));
    for (let i = 0; i < 16; i++) {
      const at = t0 + i * step + (i % 2 ? (g.swing ?? 0) * step * 0.4 : 0);
      const k = on(g.kick, i) * drums; const s = on(g.snare, i) * drums; const h = on(g.hat, i) * drums; const b = on(g.bass, i);
      if (k) add(o, at, 0.3, 0.75 * k, 0, ((v) => (t: number) => Math.tanh(v(t) * 1.5) * Math.exp(-t * 11))(sine(150, 48, 34)));
      if (s) add(o, at, 0.22, 0.42 * s, 0.08, (t) => sn(n(), 1900, 0.6).band * Math.exp(-t * 21) + 0.35 * Math.sin(TAU * 196 * t) * Math.exp(-t * 30));
      if (h) add(o, at, 0.07, 0.22 * h, i % 4 === 2 ? 0.35 : -0.25, (t) => hat(n(), 6500, 0.5).high * Math.exp(-t * 75));
      if (b) add(o, at, step * 2.6, 0.42 * b, 0, (t) => { const f = hz(chord[0] - 12); return Math.tanh((Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 2 * t)) * 1.3) * Math.min(1, t * 160) * Math.exp(-t * 5); });
      if (g.pluck && on(g.pluck, i) && bar >= Math.floor(g.bars / 4)) {
        const m = chord[(i * 3 + bar) % chord.length] + 12;
        const f = hz(m);
        add(o, at, 0.5, 0.17, i % 3 ? 0.45 : -0.45, g.lead === 'bell'
          ? (t) => (Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t * 9)) * Math.exp(-t * 5)
          : (t) => (Math.sin(TAU * f * t) + 0.35 * Math.sin(TAU * f * 3 * t) * Math.exp(-t * 18)) * Math.exp(-t * 9));
      }
    }
  }
  room(o, 0.18, 1.3);
  return finish(o, 0.72, beat * 2);
}

const AM = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [55, 59, 62, 67]];
const CMAJ = [[48, 55, 60, 64], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]];
const DM = [[50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64]];
const EM = [[52, 59, 64, 67], [48, 55, 60, 64], [55, 59, 62, 67], [50, 57, 62, 66]];

// ── catalogue ───────────────────────────────────────────────────────────────

type Entry = [id: string, name: string, category: LibrarySound['category'], seconds: number, tags: string, render: () => Stereo];

const SFX: Entry[] = [
  ['impact-deep', 'Deep impact', 'impacts', 2.6, 'boom trailer low', impact(2.6, 42, 0.5, 1)],
  ['impact-hard', 'Hard impact', 'impacts', 1.8, 'boom hit strong', impact(1.8, 58, 0.9, 2)],
  ['impact-soft', 'Soft thud', 'impacts', 1.2, 'gentle low', impact(1.2, 50, 0.15, 3)],
  ['whoosh-soft', 'Soft whoosh', 'whooshes', 0.7, 'air swipe gentle', whoosh(0.7, 250, 1800, 11)],
  ['whoosh-fast', 'Fast whoosh', 'whooshes', 0.35, 'air swipe quick', whoosh(0.35, 500, 4200, 12)],
  ['whoosh-deep', 'Deep whoosh', 'whooshes', 1.1, 'air low heavy', whoosh(1.1, 90, 750, 13)],
  ['whoosh-long', 'Long pass-by', 'whooshes', 1.6, 'air fly past', whoosh(1.6, 200, 2600, 14, 0.5)],
  ['riser-tension', 'Tension riser', 'risers', 3, 'build up suspense', riser(3, 90, 720, 21)],
  ['riser-bright', 'Bright riser', 'risers', 2, 'build up lift', riser(2, 220, 1760, 22, 0.9)],
  ['riser-short', 'Short riser', 'risers', 1, 'build up quick', riser(1, 180, 1100, 23)],
  ['hit-kick', 'Kick', 'hits', 0.6, 'drum beat low', drum('kick')],
  ['hit-snare', 'Snare', 'hits', 0.6, 'drum beat snap', drum('snare')],
  ['hit-clap', 'Clap', 'hits', 0.6, 'hands beat', drum('clap')],
  ['hit-tom', 'Tom', 'hits', 0.6, 'drum talking', drum('tom')],
  ['trans-reverse', 'Reverse swell', 'transitions', 1.4, 'suck back before cut', reverseHit],
  ['trans-glitch', 'Digital glitch', 'transitions', 0.55, 'error stutter', glitch],
  ['trans-tape', 'Tape stop', 'transitions', 0.9, 'slow down', tape],
  ['trans-shimmer', 'Shimmer swell', 'transitions', 2.4, 'magic warm', swell],
  ['amb-room', 'Quiet room', 'ambience', 10, 'air tone background', bed(10, 51, (f, n, t) => f(n(), 260 + 40 * Math.sin(t * 0.6), 1).low)],
  ['amb-air', 'Open air', 'ambience', 10, 'wind calm background', bed(10, 52, (f, n, t) => f(n(), 500 + 260 * Math.sin(t * 0.5) + 90 * Math.sin(t * 1.7), 0.8).band * (0.6 + 0.4 * Math.sin(t * 0.8)))],
  ['nat-waves', 'Sea waves', 'nature', 10, 'ocean beach water', bed(10, 53, (f, n, t) => f(n(), 500 + 900 * (0.5 + 0.5 * Math.sin(t * 1.25)) ** 2, 0.9).low * (0.25 + (0.5 + 0.5 * Math.sin(t * 1.25)) ** 2))],
  ['nat-rain', 'Rain', 'nature', 10, 'water weather', bed(10, 54, (f, n) => f(n(), 5200, 0.7).band * 0.7, drops)],
  ['nat-birds', 'Morning birds', 'nature', 10, 'garden dawn', bed(10, 55, (f, n) => f(n(), 700, 1).low * 0.12, chirps)],
  ['city-street', 'Street hum', 'city', 10, 'traffic road cars', bed(10, 56, (f, n, t) => f(n(), 170 + 60 * Math.sin(t * 0.9), 0.9).low * (0.8 + 0.2 * Math.sin(t * 2.1)), horns)],
  ['city-crowd', 'Busy room', 'city', 10, 'people market murmur', bed(10, 57, (f, n, t) => f(n(), 480 + 220 * Math.sin(t * 7.3) * Math.sin(t * 3.1), 0.35).band * (0.65 + 0.35 * Math.sin(t * 5.7) * Math.sin(t * 2.3)))],
  ['tech-scan', 'Scan', 'technology', 0.9, 'sci-fi sweep', scan],
  ['tech-typing', 'Typing', 'technology', 1.6, 'keyboard computer', typing],
  ['tech-notify', 'Notification', 'technology', 1, 'phone message alert', bell(1046, 1, [[1, 0.6, 7], [1.5, 0.4, 9], [2, 0.2, 14]])],
  ['ui-pop', 'Pop', 'ui', 0.14, 'bubble appear text', pop(420, 900)],
  ['ui-pop-low', 'Low pop', 'ui', 0.14, 'bubble appear', pop(210, 420)],
  ['ui-click', 'Click', 'ui', 0.07, 'button mouse', click(2600, 61)],
  ['ui-tick', 'Tick', 'ui', 0.07, 'clock small', click(4600, 62)],
  ['ui-shutter', 'Camera shutter', 'ui', 0.3, 'photo snap', shutter],
  ['ui-ding', 'Ding', 'ui', 1.6, 'bell success open', bell(880, 1.6, [[1, 0.7, 3], [2.76, 0.3, 6], [5.4, 0.12, 10]])],
  ['ui-cash', 'Cash bell', 'ui', 1.2, 'money sale price till', bell(1568, 1.2, [[1, 0.5, 5], [1.34, 0.5, 5], [2.9, 0.2, 9]])],
];

const MUSIC: Entry[] = [
  ['clean-steps', 'Clean steps', 'corporate', 0, 'business calm office', () => song({ bpm: 100, bars: 14, chords: CMAJ, kick: 'x.......x.......', snare: '....o.......o...', hat: '..o...o...o...o.', bass: 'x.....x.x.......', pluck: 'x..x..x.x..x..x.', pad: 0.9, drums: 0.6, lead: 'pluck' })],
  ['dark-room', 'Dark room', 'dramatic', 0, 'serious tension', () => song({ bpm: 78, bars: 10, chords: DM, kick: 'x...............', snare: '........o.......', hat: '................', bass: 'x.......x...o...', pad: 1.3, drums: 0.9, lead: 'none' })],
  ['first-light', 'First light', 'inspirational', 0, 'hope warm uplifting', () => song({ bpm: 92, bars: 12, chords: CMAJ, kick: 'x...x...x...x...', snare: '................', hat: '....o.......o...', bass: 'x.......x.......', pluck: 'x.x.x.x.x.x.x.x.', pad: 1.2, drums: 0.45, lead: 'bell' })],
  ['go-time', 'Go time', 'energetic', 0, 'fast sport sale upbeat', () => song({ bpm: 126, bars: 16, chords: EM, kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x.xx..x.x.xx..x.', pluck: 'x..x..x...x.x...', pad: 0.6, drums: 1, lead: 'pluck' })],
  ['wide-shot', 'Wide shot', 'cinematic', 0, 'film epic slow', () => song({ bpm: 70, bars: 9, chords: AM, kick: 'x.........o.....', snare: '................', hat: '................', bass: 'x...............', pluck: '....x.......x...', pad: 1.5, drums: 0.8, lead: 'bell' })],
  ['market-day', 'Market day', 'afrobeat', 0, 'afro groove dance african', () => song({ bpm: 104, bars: 14, chords: AM, kick: 'x..x..x...x.....', snare: '...o..x...o.x...', hat: 'x.xxx.xxx.xxx.xx', bass: 'x..x....x.x...x.', pluck: 'x..x..x..x..x.x.', pad: 0.5, drums: 0.95, swing: 0.35, lead: 'pluck' })],
  ['island-night', 'Island night', 'afrobeat', 0, 'afro groove slow evening', () => song({ bpm: 96, bars: 12, chords: DM, kick: 'x.....x.x.......', snare: '...x..o....x..o.', hat: 'x.o.x.o.x.o.x.o.', bass: 'x...x...x..x....', pluck: '..x..x....x..x..', pad: 0.8, drums: 0.8, swing: 0.3, lead: 'bell' })],
];

const songSeconds: Record<string, number> = { 'clean-steps': 14 * 240 / 100, 'dark-room': 10 * 240 / 78, 'first-light': 12 * 240 / 92, 'go-time': 16 * 240 / 126, 'wide-shot': 9 * 240 / 70, 'market-day': 14 * 240 / 104, 'island-night': 12 * 240 / 96 };

const RENDER = new Map<string, () => Stereo>([
  ...SFX.map((e): [string, () => Stereo] => [`sfx:${e[0]}`, e[5]]),
  ...MUSIC.map((e): [string, () => Stereo] => [`music:${e[0]}`, e[5]]),
]);

export const SOUNDS: LibrarySound[] = [
  ...SFX.map((e): LibrarySound => ({ id: `sfx:${e[0]}`, name: e[1], kind: 'sfx', category: e[2], seconds: e[3], tags: e[4] })),
  ...MUSIC.map((e): LibrarySound => ({ id: `music:${e[0]}`, name: e[1], kind: 'music', category: e[2], seconds: songSeconds[e[0]], tags: e[4] })),
];

export const soundById = (id: string | undefined): LibrarySound | undefined => SOUNDS.find((s) => s.id === id);

export function searchSounds(query: string, kind: LibrarySound['kind'], category = 'all'): LibrarySound[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return SOUNDS.filter((s) => s.kind === kind && (category === 'all' || s.category === category)
    && words.every((w) => `${s.name} ${s.tags} ${SOUND_CATEGORY_LABELS[s.category]}`.toLowerCase().includes(w)));
}

export function renderSound(id: string): Stereo | null {
  return RENDER.get(id)?.() ?? null;
}

/** 16-bit stereo WAV: what the players and the export decode. */
export function toWav([l, r]: Stereo, rate = LIB_RATE): Blob {
  const n = l.length;
  const buf = new ArrayBuffer(44 + n * 4);
  const v = new DataView(buf);
  const str = (at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 4, true);
  const pcm = new Int16Array(buf, 44);
  for (let i = 0; i < n; i++) { pcm[i * 2] = clamp(l[i], -1, 1) * 32767; pcm[i * 2 + 1] = clamp(r[i], -1, 1) * 32767; }
  return new Blob([buf], { type: 'audio/wav' });
}

const blobs = new Map<string, Blob>();
const urls = new Map<string, string>();

export function soundBlob(id: string): Blob | null {
  const had = blobs.get(id);
  if (had) return had;
  const s = renderSound(id);
  if (!s) return null;
  const b = toWav(s);
  blobs.set(id, b);
  return b;
}

/** An address an <audio> element can play. Made once per sound and kept: they are small. */
export function soundUrl(id: string): string | null {
  const had = urls.get(id);
  if (had) return had;
  const b = soundBlob(id);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  urls.set(id, u);
  return u;
}
