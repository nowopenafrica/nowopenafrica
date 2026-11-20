import { describe, expect, it } from 'vitest';
import { scoreSpotlight, type QualityContext } from './quality';
import { readProject, type SpotlightProject } from './types';

const ok: QualityContext = { overflow: [], mediaErrors: [], profileLive: true, nameMismatch: false };

function project(over: Partial<SpotlightProject> = {}): SpotlightProject {
  return {
    ...readProject({ id: 'p', status: 'draft' }),
    facts: { name: { value: 'MeatClub NG', source: 'instagram', confirmed: true } },
    copy: {
      headline: { options: ['MeatClub NG, Lagos'], chosen: 0, generatedBy: 'ai' },
      intro: { options: ['MeatClub NG sells premium cuts.'], chosen: 0, generatedBy: 'ai' },
    },
    media: [{ id: 'h', role: 'hero', kind: 'image', width: 2000, height: 2500, focalX: 50, focalY: 50, provenance: 'business_supplied', addedAt: '' }],
    ...over,
  };
}

describe('scoreSpotlight', () => {
  it('scores a complete spotlight 100', () => {
    expect(scoreSpotlight(project(), ok)).toEqual({ score: 100, blocking: [], warnings: [] });
  });
  it('blocks without a main photo', () => {
    expect(scoreSpotlight(project({ media: [] }), ok).blocking.map((i) => i.code)).toContain('no_hero');
  });
  it('blocks a photo too small for the layout', () => {
    const p = project({ media: [{ id: 'h', role: 'hero', kind: 'image', width: 300, height: 360, focalX: 50, focalY: 50, provenance: 'business_supplied', addedAt: '' }] });
    expect(scoreSpotlight(p, ok).blocking.map((i) => i.code)).toContain('hero_low_res');
  });
  it('blocks when there is no live profile for the QR', () => {
    expect(scoreSpotlight(project(), { ...ok, profileLive: false }).blocking.map((i) => i.code)).toEqual(['no_profile']);
  });
  it('blocks an unconfirmed phone number in the copy', () => {
    const p = project({ copy: { ...project().copy, cta: { options: ['Call 0803 111 2222'], chosen: 0, generatedBy: 'admin' } } });
    expect(scoreSpotlight(p, ok).blocking.map((i) => i.code)).toContain('contact_mismatch');
  });
  it('blocks overflow and warns on a name mismatch', () => {
    const r = scoreSpotlight(project(), { ...ok, overflow: ['story: headline'], nameMismatch: true });
    expect(r.blocking.map((i) => i.code)).toEqual(['overflow']);
    expect(r.warnings.map((i) => i.code)).toEqual(['name_mismatch']);
    expect(r.score).toBe(70);
  });
  it('never goes below zero', () => {
    const r = scoreSpotlight(project({ facts: {}, copy: {}, media: [] }), { ...ok, profileLive: false, overflow: ['a', 'b'] });
    expect(r.score).toBe(0);
  });

  it('judges sharpness by the size the picture is actually drawn at', () => {
    const tall = (width: number, height: number) => project({ media: [{ id: 'h', role: 'hero', kind: 'image', width, height, focalX: 50, focalY: 50, provenance: 'business_supplied', addedAt: '' }] });
    const all = { ...ok, formats: ['portrait', 'square', 'story', 'landscape', 'pdf'] as const };
    // A phone video still (1080×1920) is shown whole in the wide PDF frame, so it is sharp enough.
    expect(scoreSpotlight(tall(1080, 1920), { ...all, formats: [...all.formats] }).blocking).toEqual([]);
    // A small wide banner is still too small for the PDF.
    expect(scoreSpotlight(tall(1200, 630), { ...all, formats: [...all.formats] }).blocking.map((i) => i.code)).toContain('hero_low_res');
  });
});
