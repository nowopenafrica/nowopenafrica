import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: {} }));

import { confidenceTone, money, suggestSource, sumOf } from './acquisition';

describe('acquisition helpers', () => {
  const sources = [
    { id: 'a', website: 'https://www.example-outdoor.com', owner_id: 'o1' },
    { id: 'b', website: 'other.ng', owner_id: null },
    { id: 'c', website: 'other.ng', owner_id: 'o2' },
  ];
  it('suggests only a source linked to an owner, by domain', () => {
    expect(suggestSource('example-outdoor.com', sources)?.id).toBe('a');
    expect(suggestSource('boards.example-outdoor.com', sources)?.id).toBe('a');
    expect(suggestSource('other.ng', sources)?.id).toBe('c');
    expect(suggestSource('notexample-outdoor.com', sources)).toBeNull();
  });
  it('sums counts', () => {
    expect(sumOf({ a: 2, b: 3, c: 4 })).toBe(9);
    expect(sumOf({ a: 2, b: 3 }, ['b', 'z'])).toBe(3);
    expect(sumOf(undefined)).toBe(0);
  });
  it('labels confidence and money', () => {
    expect(confidenceTone(0.8)).toBe('green');
    expect(confidenceTone(0.5)).toBe('amber');
    expect(confidenceTone(0.1)).toBe('red');
    expect(confidenceTone(null)).toBe('gray');
    expect(money(550000, 'NGN')).toBe('NGN 550,000');
    expect(money(null)).toBe('—');
  });
});
