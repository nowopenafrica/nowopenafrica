import { describe, expect, it } from 'vitest';
import { copyText, heroOf, offerItems, readProject, type MediaItem } from './types';

describe('readProject', () => {
  it('fills defaults for a minimal row', () => {
    const p = readProject({ id: 'x', status: 'draft', facts: null, copy: null, media: null, design: null });
    expect(p.facts).toEqual({});
    expect(p.copy).toEqual({});
    expect(p.media).toEqual([]);
    expect(p.design.showClaimCta).toBe(true);
    expect(p.design.headlineFace).toBe('editorial');
    expect(p.version).toBe(1);
  });

  it('refuses an unknown status rather than trusting it', () => {
    expect(readProject({ id: 'x', status: 'published' }).status).toBe('draft');
  });
});

describe('copyText', () => {
  it('prefers an edit over the chosen option', () => {
    expect(copyText({ headline: { options: ['A', 'B'], chosen: 1, edited: 'Mine', generatedBy: 'admin' } }, 'headline')).toBe('Mine');
  });
  it('falls back to the chosen option', () => {
    expect(copyText({ headline: { options: ['A', 'B'], chosen: 1, generatedBy: 'ai' } }, 'headline')).toBe('B');
  });
  it('is empty when the section is missing', () => {
    expect(copyText({}, 'intro')).toBe('');
  });
});

describe('offerItems', () => {
  it('splits lines and strips bullets', () => {
    expect(offerItems({ offer: { options: ['• Beef\n- Goat\n\n  Ram'], chosen: 0, generatedBy: 'rules' } })).toEqual(['Beef', 'Goat', 'Ram']);
  });
});

describe('heroOf', () => {
  const base = { focalX: 50, focalY: 50, provenance: 'business_supplied', addedAt: '' } as const;
  it('picks the hero image before a gallery image', () => {
    const media: MediaItem[] = [
      { ...base, id: 'g', role: 'gallery', kind: 'image' },
      { ...base, id: 'h', role: 'hero', kind: 'image' },
    ];
    expect(heroOf(media)?.id).toBe('h');
  });
  it('never returns a video as the still', () => {
    expect(heroOf([{ ...base, id: 'v', role: 'hero', kind: 'video' }])).toBeNull();
  });
});
