import { describe, expect, it } from 'vitest';
import { readVideoDocument, videoDurationMs } from '../studio/videoDocument';
import { newMedia } from './media';
import { readProject, type SpotlightProject } from './types';
import { spotlightToVideo } from './video';

const stills = { cover: 'spotlight/p/cover.png', end: 'spotlight/p/end.png' };

function project(over: Partial<SpotlightProject> = {}): SpotlightProject {
  return {
    ...readProject({ id: 'p', status: 'approved', title: 'MeatClub NG' }),
    facts: { name: { value: 'MeatClub NG', source: 'instagram', confirmed: true } },
    copy: {
      headline: { options: ['More than meat'], chosen: 0, generatedBy: 'ai' },
      offer: { options: ['Beef\nGoat\nRam\nChicken'], chosen: 0, generatedBy: 'ai' },
      question: { options: ['What is on your grill?'], chosen: 0, generatedBy: 'ai' },
    },
    ...over,
  };
}

describe('spotlightToVideo', () => {
  for (const s of [10, 15, 30] as const) {
    it(`runs exactly ${s} seconds`, () => {
      const doc = spotlightToVideo(project({ media: [newMedia({ role: 'hero', kind: 'image', provenance: 'business_supplied', storagePath: 'a.jpg' })] }), 'portrait', s, stills);
      expect(videoDurationMs(doc)).toBe(s * 1000);
    });
  }

  it('is a document Video Studio itself accepts', () => {
    const doc = spotlightToVideo(project(), 'story', 15, stills);
    expect(readVideoDocument(JSON.parse(JSON.stringify(doc))).ok).toBe(true);
    expect(doc.width).toBe(1080);
    expect(doc.height).toBe(1920);
  });

  it('never places an embed-only Reel', () => {
    const p = project({ design: { headlineFace: 'editorial', showClaimCta: true, reelUrl: 'https://www.instagram.com/reel/abcdef/' } });
    const doc = spotlightToVideo(p, 'portrait', 15, stills);
    expect(JSON.stringify(doc)).not.toContain('instagram.com');
  });

  it('holds the cover and end card when the business supplied nothing', () => {
    const doc = spotlightToVideo(project(), 'square', 10, stills);
    const pics = doc.tracks.find((t) => t.kind === 'video')!.clips;
    expect(pics.map((c) => (c.type === 'media' ? c.assetId : c.type))).toEqual(['cover', 'end']);
    expect(videoDurationMs(doc)).toBe(10_000);
  });

  it('uses the business’s footage first, with its sound', () => {
    const vid = newMedia({ role: 'video', kind: 'video', provenance: 'business_supplied', storagePath: 'v.mp4', durationMs: 4000 });
    const img = newMedia({ role: 'hero', kind: 'image', provenance: 'business_supplied', storagePath: 'h.jpg' });
    const doc = spotlightToVideo(project({ media: [img, vid] }), 'portrait', 15, stills);
    const pics = doc.tracks.find((t) => t.kind === 'video')!.clips;
    expect(pics[1]).toMatchObject({ type: 'media', assetId: vid.id, durationMs: 4000, volume: 1 });
    expect(pics[2]).toMatchObject({ type: 'media', assetId: img.id });
  });

  it('puts words on a text track: headline, three offers, the question', () => {
    const doc = spotlightToVideo(project(), 'landscape', 15, stills);
    const words = doc.tracks.find((t) => t.kind === 'text')!.clips.map((c) => (c.type === 'text' ? c.text : ''));
    expect(words).toEqual(['More than meat', 'Beef', 'Goat', 'Ram', 'What is on your grill?']);
  });

  it('shows a vertical Reel whole in a wide video, and fills when the shapes match', () => {
    const reel = newMedia({ role: 'video', kind: 'video', provenance: 'business_supplied', storagePath: 'v.mp4', durationMs: 5000, width: 1080, height: 1920 });
    const wide = spotlightToVideo(project({ media: [reel] }), 'landscape', 15, stills);
    const tall = spotlightToVideo(project({ media: [reel] }), 'story', 15, stills);
    const clip = (d: typeof wide) => d.tracks[0].clips.find((c) => c.type === 'media' && c.assetId === reel.id);
    expect(clip(wide)).toMatchObject({ fit: 'blur-fill' });
    expect(clip(tall)).toMatchObject({ fit: 'cover' });
  });
});
