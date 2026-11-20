import { describe, expect, it } from 'vitest';
import { aspectOf, fitFor, moveMedia, newMedia, orientationOf, pickListingHero, reelLink, removeMedia, setFocal, setHero } from './media';

describe('pickListingHero', () => {
  it('refuses Instagram rows and takes the owner’s own photo', () => {
    const hero = pickListingHero([
      { id: '1', image_url: 'https://www.instagram.com/p/abc/', content_status: 'source_derived', source_type: 'instagram' },
      { id: '2', image_url: 'https://x.supabase.co/storage/v1/object/public/business-images/a.jpg', content_status: 'owner_confirmed', source_type: null },
    ], null);
    expect(hero?.url).toContain('a.jpg');
    expect(hero?.provenance).toBe('listing');
  });
  it('refuses imported website imagery', () => {
    expect(pickListingHero([{ id: '1', image_url: 'https://site.ng/a.jpg', content_status: 'source_derived', source_type: 'official_website' }], null)).toBeNull();
  });
  it('uses the cover only when its source is the owner', () => {
    expect(pickListingHero([], { image_url: 'https://cdn/x.jpg', image_source: 'business' })).toBeNull();
    expect(pickListingHero([], { image_url: 'https://cdn/x.jpg', image_source: 'owner' })?.url).toBe('https://cdn/x.jpg');
  });
});

describe('reelLink', () => {
  it('accepts reel and post links', () => {
    expect(reelLink('https://www.instagram.com/reel/C9abcDEF12/?igsh=1')).toBe('https://www.instagram.com/reel/C9abcDEF12/');
    expect(reelLink('instagram.com/p/C9abcDEF12')).toBeNull();
    expect(reelLink('https://instagram.com/p/C9abcDEF12/')).toBe('https://www.instagram.com/p/C9abcDEF12/');
  });
  it('refuses a profile link', () => {
    expect(reelLink('https://www.instagram.com/meatclubng/')).toBeNull();
  });
});

describe('editing', () => {
  const a = newMedia({ role: 'hero', kind: 'image', provenance: 'business_supplied', storagePath: 'a' });
  const b = newMedia({ role: 'gallery', kind: 'image', provenance: 'business_supplied', storagePath: 'b' });
  const v = newMedia({ role: 'video', kind: 'video', provenance: 'business_supplied', storagePath: 'v' });
  const poster = { ...newMedia({ role: 'gallery', kind: 'image', provenance: 'business_supplied', storagePath: 'p' }), posterOf: v.id };

  it('setHero demotes the previous hero', () => {
    const next = setHero([a, b], b.id);
    expect(next.find((m) => m.id === b.id)?.role).toBe('hero');
    expect(next.find((m) => m.id === a.id)?.role).toBe('gallery');
  });
  it('a video can never become the still hero', () => {
    expect(setHero([a, v], v.id)).toEqual([a, v]);
  });
  it('removing a video removes its poster too', () => {
    expect(removeMedia([a, v, poster], v.id).map((m) => m.id)).toEqual([a.id]);
  });
  it('moveMedia stays in range', () => {
    expect(moveMedia([a, b], a.id, -1)).toEqual([a, b]);
    expect(moveMedia([a, b], a.id, 1).map((m) => m.id)).toEqual([b.id, a.id]);
  });
  it('setFocal clamps', () => {
    expect(setFocal([a], a.id, 140, -3)[0]).toMatchObject({ focalX: 100, focalY: 0 });
  });
});

describe('shape', () => {
  it('orientationOf', () => {
    expect(orientationOf({ width: 1080, height: 1920 })).toBe('portrait');
    expect(orientationOf({ width: 1080, height: 1080 })).toBe('square');
    expect(orientationOf({ width: 1920, height: 1080 })).toBe('landscape');
    expect(orientationOf({ width: null, height: 100 })).toBeNull();
  });
  it('fills when the shapes are close, shows it whole when they are not', () => {
    expect(fitFor(16 / 9, 2.1)).toBe('cover');
    expect(fitFor(9 / 16, 2.1)).toBe('blur-fill');
    expect(fitFor(16 / 9, 0.8)).toBe('blur-fill');
    expect(fitFor(null, 1)).toBe('cover');
  });
  it('aspectOf ignores missing or zero sizes', () => {
    expect(aspectOf({ width: 0, height: 10 })).toBeNull();
    expect(aspectOf({ width: 200, height: 100 })).toBe(2);
  });
});
