import { describe, expect, it } from 'vitest';
import { failureForStatus, FREE_RUNS, FREE_SECONDS, parseFields, readTranscript, shareLeft, soundKind, wavSeconds } from './speech';

const seg = (start: number, end: number, text: string, more = {}) => ({ start, end, text, no_speech_prob: 0.01, avg_logprob: -0.2, compression_ratio: 1.2, ...more });
const word = (w: string, start: number, end: number) => ({ word: w, start, end });

describe('reading a transcript', () => {
  it('gives each timed word the punctuation from its sentence', () => {
    const t = readTranscript({ text: 'Good morning, Yaba. Come in!', language: 'english', duration: 3, segments: [seg(0, 1.5, ' Good morning, Yaba.'), seg(1.6, 3, ' Come in!')],
      words: [word('Good', 0, 0.3), word('morning', 0.3, 0.7), word('Yaba', 0.8, 1.4), word('Come', 1.6, 2), word('in', 2, 2.4)] });
    expect(t?.words.map((w) => w.text)).toEqual(['Good', 'morning,', 'Yaba.', 'Come', 'in!']);
    expect(t?.words[1]).toEqual({ text: 'morning,', startMs: 300, endMs: 700 });
    expect(t?.seconds).toBe(3);
  });
  it('keeps going when a word and its sentence disagree', () => {
    const t = readTranscript({ text: 'Pay 5,000 naira today.', segments: [seg(0, 2, 'Pay 5,000 naira today.')], words: [word('Pay', 0, 0.2), word('five', 0.2, 0.5), word('naira', 0.6, 1), word('today', 1, 1.4)] });
    expect(t?.words.map((w) => w.text)).toEqual(['Pay', 'five', 'naira', 'today.']);
  });
  it('drops words invented over silence and loops', () => {
    const t = readTranscript({ text: 'x', words: [word('Hello', 0, 0.5), word('Thank', 2, 2.3), word('you', 2.3, 2.5), word('la', 5, 5.1)],
      segments: [seg(0, 1, 'Hello'), seg(2, 3, 'Thank you', { no_speech_prob: 0.9, avg_logprob: -1.4 }), seg(4.9, 6, 'la', { compression_ratio: 5 })] });
    expect(t?.words.map((w) => w.text)).toEqual(['Hello']);
  });
  it('shares a sentence out when there are no word times', () => {
    const t = readTranscript({ text: 'E kaaro o', segments: [seg(1, 2, 'E kaaro o')] })!;
    expect(t.words.map((w) => w.text)).toEqual(['E', 'kaaro', 'o']);
    expect([t.words[0].startMs, t.words[2].endMs]).toEqual([1000, 2000]);
  });
  it('refuses what is not a transcript, and allows an empty one', () => {
    for (const x of [null, 'x', {}, { text: 1 }]) expect(readTranscript(x)).toBeNull();
    expect(readTranscript({ text: '' })?.words).toEqual([]);
  });
});

describe('what is let in', () => {
  it('checks the reference and the language', () => {
    expect(parseFields({ reference: 'sp-12345678', language: 'yo' })).toEqual({ reference: 'sp-12345678', language: 'yo' });
    expect(parseFields({ reference: 'sp-12345678', language: null })?.language).toBeNull();
    expect(parseFields({ reference: 'x', language: 'en' })).toBeNull();
    expect(parseFields({ reference: 'sp-12345678', language: 'ig' })).toBeNull();
  });
  it('knows sound by its bytes', () => {
    const b = (s: string) => new TextEncoder().encode(s);
    expect([soundKind(b('RIFF0000WAVE')), soundKind(b('0000ftypM4A ')), soundKind(b('<html></html>')), soundKind(b(''))]).toEqual(['wav', 'm4a', null, null]);
  });
  it('reads how long a WAV is', () => {
    const v = new DataView(new ArrayBuffer(44 + 64_000)); v.setUint32(28, 32_000, true);
    expect(wavSeconds(new Uint8Array(v.buffer))).toBe(2);
    expect(wavSeconds(new Uint8Array(3))).toBeNull();
  });
  it('stops at the share of runs, and of minutes', () => {
    expect(shareLeft({ runs: 0, seconds: 0 })).toEqual({ ok: true, runsLeft: FREE_RUNS });
    expect(shareLeft({ runs: FREE_RUNS, seconds: 0 }).ok).toBe(false);
    expect(shareLeft({ runs: 1, seconds: FREE_SECONDS })).toEqual({ ok: false, runsLeft: 0 });
  });
  it('names a full service as busy and a bad key as off', () => {
    expect([429, 503, 401, 413, 400, 404].map(failureForStatus)).toEqual(['busy', 'busy', 'not_configured', 'too_long', 'bad_request', 'provider_error']);
  });
});
