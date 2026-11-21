import { describe, expect, it } from 'vitest';
import { stack } from './stack';

describe('stack', () => {
  it('places sections in order and gives the flexible one what is left', () => {
    const out = stack([
      { key: 'head', h: 100 },
      { key: 'about', h: 80 },
      { key: 'contacts', h: 0, flex: true, min: 40 },
    ], 0, 400, 10);
    expect(out.head).toEqual({ y: 0, h: 100 });
    expect(out.about).toEqual({ y: 110, h: 80 });
    expect(out.contacts).toEqual({ y: 200, h: 200 });
  });

  it('shrinks first, then drops optional sections, and never overflows', () => {
    const out = stack([
      { key: 'head', h: 200 },
      { key: 'dek', h: 50, drop: 1 },
      { key: 'about', h: 150, min: 90 },
      { key: 'question', h: 100, drop: 2 },
      { key: 'contacts', h: 0, flex: true, min: 120 },
    ], 0, 600, 10);
    // Shrinking the about block to 90 is enough here, so nothing needs dropping.
    expect(out.about.h).toBe(90);
    expect(out.dek).toBeDefined();
    // With less room, the lowest-priority section goes.
    const tight = stack([
      { key: 'head', h: 200 }, { key: 'dek', h: 50, drop: 1 }, { key: 'about', h: 150, min: 90 },
      { key: 'question', h: 100, drop: 2 }, { key: 'contacts', h: 0, flex: true, min: 120 },
    ], 0, 560, 10);
    expect(tight.dek).toBeUndefined();
    expect(tight.question).toBeDefined();
    const last = Object.values(out).reduce((m, p) => Math.max(m, p.y + p.h), 0);
    expect(last).toBeLessThanOrEqual(600);
    expect(out.contacts.h).toBeGreaterThanOrEqual(120);
  });

  it('leaves out sections that have nothing to show', () => {
    const out = stack([{ key: 'a', h: 50 }, { key: 'b', h: 50, show: false }, { key: 'c', h: 50 }], 10, 500, 5);
    expect(Object.keys(out)).toEqual(['a', 'c']);
    expect(out.c.y).toBe(65);
  });
});
