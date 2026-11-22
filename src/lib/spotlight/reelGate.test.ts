import { describe, expect, it } from 'vitest';
import { numberRuns, phoneProblem, reelGate, stillMedia } from './reelGate';
import { readProject, type SpotlightFacts, type SpotlightProject } from './types';

const fact = (value: string) => ({ value, source: 'website' as const, confirmed: true });

function project(facts: SpotlightFacts = {}, over: Partial<SpotlightProject> = {}): SpotlightProject {
  return {
    ...readProject({ id: 'p', status: 'approved' }),
    facts: { name: fact('Palma Cedar Cleaning'), ...facts },
    media: [{ id: 'h', role: 'hero', kind: 'image', width: 2000, height: 2500, focalX: 50, focalY: 50, provenance: 'business_supplied', addedAt: '' }],
    ...over,
  };
}

const clean = ['Palma Cedar Cleaning\nCleaning and fumigation in Yaba, Lagos\n0805 534 6207\nnowopenafrica.com/palma'];

describe('reelGate', () => {
  it('passes a clean spotlight', () => {
    expect(reelGate({ project: project({ phone: fact('+234 805 534 6207') }), drawnText: clean })).toEqual({ ok: true, reasons: [] });
  });

  it('refuses the garbled Janitorial WhatsApp number (24 digits)', () => {
    const r = reelGate({ project: project({ whatsapp: fact('+234805534620703820202020') }), drawnText: clean });
    expect(r.ok).toBe(false);
    expect(r.reasons[0]).toMatch(/WhatsApp .* 24 digits/);
  });

  it('refuses two phone numbers in one field', () => {
    expect(reelGate({ project: project({ phone: fact('0805 534 6207, 0809 114 9922') }), drawnText: clean }).ok).toBe(false);
  });

  it('refuses bracket placeholders drawn in the frames', () => {
    const r = reelGate({ project: project(), drawnText: ['[Business name] in Lagos'] });
    expect(r.reasons[0]).toMatch(/square-bracket placeholder: "\[Business name\]"/);
  });

  it('refuses template tokens and lorem ipsum', () => {
    expect(reelGate({ project: project(), drawnText: ['Hello {{name}}'] }).ok).toBe(false);
    expect(reelGate({ project: project(), drawnText: ['Lorem ipsum dolor'] }).ok).toBe(false);
  });

  it('refuses a long number that only appears in drawn text', () => {
    const r = reelGate({ project: project(), drawnText: ['Call 0805 534 6207 0809 114 9922 today'] });
    expect(r.reasons.join(' ')).toMatch(/number with 22 digits/);
  });

  it('refuses a malformed email', () => {
    expect(reelGate({ project: project({ email: fact('info@a.com, sales@a.com') }), drawnText: clean }).ok).toBe(false);
    expect(reelGate({ project: project({ email: fact('mailto:info@palma.com.ng') }), drawnText: clean }).ok).toBe(true);
  });

  it('refuses a spotlight with no pictures or video, unless Instagram has their video', () => {
    const bare = project({}, { media: [{ id: 'l', role: 'logo', kind: 'image', focalX: 50, focalY: 50, provenance: 'instagram_logo_copy', addedAt: '' }] });
    expect(reelGate({ project: bare, drawnText: clean }).reasons).toContain('No picture or video of the business to show');
    expect(reelGate({ project: bare, drawnText: clean, liveVideoCount: 1 }).ok).toBe(true);
  });
});

describe('phoneProblem', () => {
  it('accepts normal Nigerian, Ghanaian and Kenyan numbers', () => {
    for (const n of ['+2348091149922', '0809 114 9922', '+233 24 123 4567', '+254 (0)712 345678']) expect(phoneProblem('Phone', n)).toBeNull();
  });
  it('rejects too short and lettered numbers', () => {
    expect(phoneProblem('Phone', '12345')).toMatch(/too short/);
    expect(phoneProblem('Phone', 'call 0809114992')).toMatch(/letters/);
  });
});

describe('numberRuns', () => {
  it('finds phone-like runs and ignores short numbers', () => {
    expect(numberRuns('377 Herbert Macaulay Way, call 0805 534 6207')).toEqual(['0805 534 6207']);
  });
});

describe('numberRuns across lines', () => {
  it('does not join two numbers drawn on separate lines', () => {
    expect(reelGate({ project: project(), drawnText: ['0805 534 6207\n0809 114 9922'] }).ok).toBe(true);
  });
});

describe('layout problems seen in the first real reels', () => {
  it('refuses a name with one very long word (cut off on the end card)', () => {
    const r = reelGate({ project: project({ name: fact('EcoleHassaniadesTravauxPublics') }), drawnText: clean });
    expect(r.reasons.join(' ')).toMatch(/30-letter word/);
    expect(reelGate({ project: project({ name: fact('École Hassania des Travaux Publics') }), drawnText: clean }).ok).toBe(true);
  });
  it('refuses a deep page link as the website, accepts a home page or short path', () => {
    const deep = 'https://landmarkafrica.com/blog-description/africas-next-tourism-boom-will-be-powered-by-africans';
    expect(reelGate({ project: project({ website: fact(deep) }), drawnText: clean }).reasons.join(' ')).toMatch(/page link/);
    expect(reelGate({ project: project({ website: fact('https://www.landmarkafrica.com/') }), drawnText: clean }).ok).toBe(true);
    expect(reelGate({ project: project({ website: fact('linktr.ee/twisco') }), drawnText: clean }).ok).toBe(true);
  });
});

describe('stillMedia', () => {
  const base = { focalX: 50, focalY: 50, provenance: 'business_supplied' as const, addedAt: '' };
  it('drops the video so the photo leads the still', () => {
    const m = stillMedia([{ id: 'v', role: 'hero', kind: 'video', storagePath: 'x.mp4', ...base }, { id: 'g', role: 'gallery', kind: 'image', ...base }]);
    expect(m?.map((x) => x.id)).toEqual(['g']);
  });
  it('refuses when only a video and a logo exist', () => {
    expect(stillMedia([{ id: 'v', role: 'hero', kind: 'video', storagePath: 'x.mp4', ...base }, { id: 'l', role: 'logo', kind: 'image', ...base }])).toBeNull();
  });
});
