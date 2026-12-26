import { describe, expect, it } from 'vitest';
import { LIB_RATE, renderSound, searchSounds, SOUNDS, toWav } from './soundLibrary';
import { readVideoDocument, blankVideoDocument } from './videoDocument';

const stats = (x: Float32Array) => { let peak = 0; let sum = 0; let dc = 0; for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v * v; dc += v; } return { peak, rms: Math.sqrt(sum / x.length), dc: dc / x.length }; };

describe('sound library', () => {
  it.each(SOUNDS.map((s) => [s.id, s] as const))('%s is audible, does not clip, and is as long as it says', (id, s) => {
    const out = renderSound(id)!;
    expect(Math.abs(out[0].length / LIB_RATE - s.seconds)).toBeLessThan(0.05);
    for (const ch of out) {
      const { peak, rms, dc } = stats(ch);
      expect(Number.isFinite(rms)).toBe(true);
      expect(peak).toBeLessThanOrEqual(0.95);
      expect(peak).toBeGreaterThan(0.1);
      expect(rms).toBeGreaterThan(0.005);
      expect(Math.abs(dc)).toBeLessThan(0.05);
      expect(Math.abs(ch[ch.length - 1])).toBeLessThan(0.02);
    }
  });
  it('makes the same samples every time', () => {
    expect(renderSound('sfx:nat-rain')![0].slice(0, 500)).toEqual(renderSound('sfx:nat-rain')![0].slice(0, 500));
  });
  it('has unique names the document reader accepts', () => {
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(SOUNDS.length);
    for (const s of SOUNDS) {
      const d = blankVideoDocument();
      d.assets.a = { kind: 'audio', builtin: s.id };
      expect(readVideoDocument(d).ok).toBe(true);
    }
  });
  it('searches names, tags and categories', () => {
    expect(searchSounds('swipe quick', 'sfx').map((s) => s.id)).toEqual(['sfx:whoosh-fast']);
    expect(searchSounds('', 'music', 'afrobeat').length).toBe(2);
  });
  it('writes a valid WAV header', async () => {
    const b = toWav([new Float32Array(10), new Float32Array(10)]);
    expect(b.size).toBe(44 + 40);
  });
});
