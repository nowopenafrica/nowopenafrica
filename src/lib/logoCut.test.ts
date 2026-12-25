import { describe, expect, it } from 'vitest';
import { cutBackground, findBackground, logoWarnings, visibleBox, type Pixels } from './logoCut';

/** A picture from characters: each maps to a colour. */
const draw = (rows: string[], key: Record<string, number[]>): Pixels => ({
  width: rows[0].length, height: rows.length,
  data: new Uint8ClampedArray(rows.flatMap((r) => [...r].flatMap((c) => [...key[c], ...(key[c].length === 3 ? [255] : [])]))),
});
const W = [255, 255, 255], G = [10, 120, 40];
const ring = draw(['.........', '.#######.', '.#######.', '.##...##.', '.##...##.', '.##...##.', '.#######.', '.#######.', '.........'], { '.': W, '#': G });
const alpha = (p: Pixels, x: number, y: number) => p.data[(y * p.width + x) * 4 + 3];

describe('logoCut', () => {
  it('finds a flat background, a clear one, and refuses a busy one', () => {
    expect(findBackground(ring)).toEqual({ kind: 'flat', color: W });
    expect(findBackground(draw(['...', '.#.', '...'], { '.': [0, 0, 0, 0], '#': G })).kind).toBe('transparent');
    expect(findBackground(draw(['.#.#', '#..#', '.##.', '#.#.'], { '.': W, '#': G })).kind).toBe('busy');
  });
  it('takes the outside off, and the enclosed part only when asked', () => {
    const outside = cutBackground(ring, [255, 255, 255], false);
    expect([alpha(outside, 0, 0), alpha(outside, 4, 4), alpha(outside, 1, 1)]).toEqual([0, 255, 255]);
    expect(alpha(cutBackground(ring, [255, 255, 255], true), 4, 4)).toBe(0);
  });
  it('leaves the colours of the mark exactly as they were', () => {
    const out = cutBackground(ring, [255, 255, 255], false);
    expect([...out.data.slice((1 * 9 + 1) * 4, (1 * 9 + 1) * 4 + 4)]).toEqual([...G, 255]);
    expect([...ring.data.slice(0, 4)]).toEqual([255, 255, 255, 255]); // the original is not touched
  });
  it('softens a blended rim instead of leaving a pale outline', () => {
    const soft = draw(['.......', '.+++++.', '.+###+.', '.+###+.', '.+++++.', '.......'], { '.': W, '#': G, '+': [132, 187, 147] });
    const out = cutBackground(soft, [255, 255, 255], false);
    const i = (1 * 7 + 3) * 4;
    expect(out.data[i + 3]).toBeGreaterThan(100);
    expect(out.data[i + 3]).toBeLessThan(160);
    expect(Math.abs(out.data[i] - G[0])).toBeLessThan(8);
  });
  it('boxes what is left, and says when nothing is', () => {
    expect(visibleBox(cutBackground(ring, [255, 255, 255], false))).toEqual({ x: 1, y: 1, width: 7, height: 7 });
    expect(visibleBox(cutBackground(draw(['..', '..'], { '.': W }), [255, 255, 255], false))).toBeNull();
  });
  it('warns about a white logo with its background off', () => {
    const p = draw(['....', '.##.', '.##.', '....'], { '.': [0, 0, 0, 0], '#': W });
    expect(logoWarnings(p, { x: 0, y: 0, width: 400, height: 400 }).join()).toMatch(/hard to see on a white page/);
    expect(logoWarnings(p, { x: 0, y: 0, width: 40, height: 40 }).join()).toMatch(/small/);
  });
  it('warns when only the lettering is dark', () => {
    const p = draw(['......', '.RRRK.', '.RRRR.', '......'], { '.': [0, 0, 0, 0], R: [176, 42, 48], K: [30, 40, 60] });
    expect(logoWarnings(p, { x: 0, y: 0, width: 400, height: 400 }).join()).toMatch(/dark mode/);
  });
});
