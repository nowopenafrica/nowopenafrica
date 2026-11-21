import { describe, expect, it } from 'vitest';
import { HANDLE_CANDIDATES_MAX, handleCandidates } from './spotlightHandles';

describe('handleCandidates', () => {
  it('checks a typed handle exactly, first', () => {
    expect(handleCandidates('meatclubng')[0]).toBe('meatclubng');
    expect(handleCandidates('@Meat.Club')[0]).toBe('meat.club');
  });

  it('turns a name into the usual username shapes', () => {
    expect(handleCandidates('Meat Club')).toEqual(['meatclub', 'meat_club', 'meat.club', 'meatclubng', 'meatclub_ng', 'meatclubofficial']);
  });

  it('drops accents and symbols, and never exceeds the cap', () => {
    const c = handleCandidates('TCHICK Rôtisserie & Grill');
    expect(c[0]).toBe('tchickrotisserieandgrill');
    expect(c.length).toBeLessThanOrEqual(HANDLE_CANDIDATES_MAX);
    for (const h of c) expect(h).toMatch(/^[a-z0-9._]{3,30}$/);
  });

  it('gives nothing for empty or symbol-only input', () => {
    expect(handleCandidates('')).toEqual([]);
    expect(handleCandidates('  !!  ')).toEqual([]);
  });

  it('skips candidates longer than Instagram allows', () => {
    for (const h of handleCandidates('The Very Long Name Of A Business In Lagos')) expect(h.length).toBeLessThanOrEqual(30);
  });
});
