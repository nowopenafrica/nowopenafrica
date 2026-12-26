import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { SPEECH_LANGUAGES as SERVER, MAX_SECONDS } from '../../../supabase/functions/_shared/speech';
import { captionClips } from './videoCaptions';
import { blankVideoDocument, MIN_CLIP_MS, type VideoDocument } from './videoDocument';
import { anySound, hearSpeech, loudness, MAX_SPEECH_MS, reallyHeard, SPEECH_LANGUAGES, speechCues, speechPart, third, tighten, unstretch, WEAK_LANGUAGES, wavOf, type HeardWord } from './speechCaptions';

vi.mock('../supabase', () => ({ supabase: { functions: { invoke: vi.fn() } } }));

const say = (text: string, startMs = 0, each = 300, gap = 0): HeardWord[] => text.split(' ').map((t, i) => ({ text: t, startMs: startMs + i * (each + gap), endMs: startMs + i * (each + gap) + each }));

describe('lines from heard words', () => {
  it('breaks at sentence ends, at pauses and at the chosen length', () => {
    expect(speechCues(say('Good morning Yaba. Fresh bread is ready now for you'), 5).map((c) => c.text)).toEqual(['Good morning Yaba.', 'Fresh bread is ready now', 'for you']);
    expect(speechCues([...say('Come in'), ...say('we are open', 3000)], 9).map((c) => c.text)).toEqual(['Come in', 'we are open']);
  });
  it('keeps every word, in order, in lines that never overlap', () => {
    for (const each of [40, 90, 300]) for (const per of [1, 3, 5, 9]) {
      const words = say('Yes. No. We bake fresh bread at six, every single day! Come. See us at Yaba market now', 200, each);
      const cues = speechCues(words, per);
      expect(cues.map((c) => c.text).join(' ')).toBe(words.map((w) => w.text).join(' '));
      cues.forEach((c, i) => { expect(c.endMs).toBeGreaterThan(c.startMs); if (i) expect(c.startMs).toBeGreaterThanOrEqual(cues[i - 1].endMs); });
      const clips = captionClips(cues);
      expect(clips.map((c) => c.text).join(' ')).toBe(words.map((w) => w.text).join(' '));
      for (const c of clips) expect(c.durationMs).toBeGreaterThanOrEqual(MIN_CLIP_MS);
    }
  });
  it('holds the last line a moment, and starts on the word', () => {
    const [c] = speechCues(say('Open now', 1000));
    expect([c.startMs, c.endMs]).toEqual([1000, 1850]);
    expect(speechCues([])).toEqual([]);
  });
});

describe('the sound that is sent', () => {
  it('hears silence as silence, and drops words written over it', () => {
    const mono = new Float32Array(48_000);
    for (let i = 0; i < 12_000; i++) mono[i] = Math.sin(i / 20) * 0.2;
    const levels = loudness(mono, 48_000);
    expect([anySound(levels), anySound(new Float32Array(20))]).toEqual([true, false]);
    expect(reallyHeard([{ text: 'Hello', startMs: 50, endMs: 200 }, { text: 'Thanks', startMs: 700, endMs: 900 }], levels).map((w) => w.text)).toEqual(['Hello']);
  });
  it('starts a stretched word where its sound starts', () => {
    const levels = new Float32Array(40).fill(0.0002); levels.fill(0.1, 20, 30);
    expect(tighten([{ text: 'fresh', startMs: 200, endMs: 1700 }], levels)).toEqual([{ text: 'fresh', startMs: 1000, endMs: 1500 }]);
    const quick = [{ text: 'at', startMs: 900, endMs: 1100 }];
    expect(tighten(quick, levels)).toEqual(quick);
    const noSound = [{ text: 'x', startMs: 0, endMs: 600 }];
    expect(tighten(noSound, levels)).toEqual(noSound);
  });
  it('drops the lone word imagined over music, and keeps a real short answer', () => {
    const loud = new Float32Array(60).fill(0.1);
    expect(reallyHeard([{ text: 'so', startMs: 0, endMs: 2500 }], loud)).toEqual([]);
    expect(reallyHeard([{ text: 'Welcome!', startMs: 200, endMs: 900 }], loud)).toHaveLength(1);
  });
  it('shortens a sentence’s first word that reaches back over the pause', () => {
    const w = [{ text: 'Lagos.', startMs: 0, endMs: 900 }, { text: 'Fresh', startMs: 900, endMs: 2000 }, { text: 'bread', startMs: 2000, endMs: 3000 }];
    expect(unstretch(w).map((x) => [x.startMs, x.endMs])).toEqual([[290, 900], [1450, 2000], [2000, 3000]]);
  });
  it('writes a WAV the server can read', async () => {
    const b = wavOf(third(new Float32Array(48_000)), 16_000);
    const text = await new Promise<string>((r) => { const f = new FileReader(); f.onload = () => r(String(f.result)); f.readAsBinaryString(b.slice(0, 12)); });
    expect([b.size, text.slice(0, 4), text.slice(8)]).toEqual([44 + 32_000, 'RIFF', 'WAVE']);
  });

  const doc = (): VideoDocument => ({
    ...blankVideoDocument(), assets: { v: { path: 'me/a.mp4', kind: 'video', durationMs: 9000 }, m: { builtin: 'music:market-day', kind: 'audio', durationMs: 30_000 } },
    tracks: [
      { id: 't1', name: 'Video 1', kind: 'video', clips: [{ id: 'c1', type: 'media', assetId: 'v', startMs: 2000, durationMs: 3000, inMs: 0, fit: 'cover', transform: { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 } }] },
      { id: 't2', name: 'Audio 1', kind: 'audio', clips: [{ id: 'c2', type: 'audio', assetId: 'm', startMs: 0, durationMs: 20_000, inMs: 0, volume: 1 }] },
    ],
  } as unknown as VideoDocument);
  it('listens to the person’s clips, not to NowOpen’s music', () => {
    const p = speechPart(doc())!;
    expect([p.startMs, p.endMs, p.doc.tracks[1].clips.length]).toEqual([2000, 5000, 0]);
    expect(speechPart(doc(), 'c2')).toBeNull();
    const muted = doc(); muted.tracks[0].muted = true;
    expect(speechPart(muted)).toBeNull();
  });
  it('says why before sending anything', async () => {
    const ctx = { urlFor: (p: string) => p };
    expect(await hearSpeech(blankVideoDocument(), ctx)).toMatchObject({ ok: false, message: expect.stringMatching(/no speech to listen to yet/) });
    const long = doc(); (long.tracks[0].clips[0] as { durationMs: number }).durationMs = MAX_SPEECH_MS + 1;
    expect(await hearSpeech(long, ctx)).toMatchObject({ ok: false, message: expect.stringMatching(/over 5 minutes/) });
  });
});

describe('browser and server agree', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  it('on languages and length', () => {
    expect(SPEECH_LANGUAGES.map((l) => l.code)).toEqual([...SERVER]);
    for (const w of WEAK_LANGUAGES) expect(SERVER).toContain(w);
    expect(MAX_SPEECH_MS).toBe(MAX_SECONDS * 1000);
  });
  it('on the headers the site client sends', () => {
    const sent = [...read('../supabase.ts').matchAll(/'(x-[a-z0-9-]+)'\s*:/gi)].map((m) => m[1].toLowerCase());
    const allowed = (read('../../../supabase/functions/transcribe-speech/index.ts').match(/"Access-Control-Allow-Headers":\s*"([^"]+)"/)?.[1] ?? '').split(',').map((h) => h.trim());
    for (const h of [...sent, 'authorization', 'apikey', 'content-type', 'x-client-info']) expect(allowed).toContain(h);
  });
});
