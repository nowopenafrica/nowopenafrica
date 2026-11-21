import { describe, expect, it } from 'vitest';
import { aspectOf, bestInstagramPost, featuredVisual, fitFor, linkedVideo, moveMedia, newMedia, orientationOf, pickListingHero, platformStill, reelLink, removeMedia, setFocal, setHero } from './media';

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

describe('platform links', () => {
  it('turns an Instagram Reel link into a frame-filling, control-free video', () => {
    const v = linkedVideo('https://www.instagram.com/reel/Ddji2iiiHm-/?igsh=abc');
    expect(v).toMatchObject({ kind: 'video', role: 'video', provenance: 'platform_link', width: 1080, height: 1350 });
    expect(v?.embed).toMatchObject({ platform: 'instagram', id: 'Ddji2iiiHm-' });
    expect(v?.storagePath ?? null).toBeNull();
  });
  it('YouTube plays without controls and offers its own still', () => {
    const v = linkedVideo('https://youtu.be/dQw4w9WgXcQ')!;
    expect(v.embed?.embedUrl).toContain('controls=0');
    expect(v.width).toBe(1920);
    expect(platformStill(v)?.url).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(platformStill(v)).toMatchObject({ width: 480, height: 360 });
    expect(platformStill(v, new Date(), 'max', { width: 1280, height: 720 })?.url).toContain('maxresdefault');
  });
  it('an Instagram photo post keeps its 4:5 shape, a Short is tall', () => {
    expect(linkedVideo('https://www.instagram.com/p/C9abcDEF12/')?.height).toBe(1350);
    expect(linkedVideo('https://www.youtube.com/shorts/dQw4w9WgXcQ')?.height).toBe(1920);
  });
  it('anything else is not a platform video', () => {
    expect(linkedVideo('https://example.com/clip.mp4')).toBeNull();
    expect(linkedVideo('https://www.instagram.com/meatclubng/')).toBeNull();
    expect(platformStill(linkedVideo('https://www.instagram.com/reel/Ddji2iiiHm-/')!)).toBeNull();
  });
});

describe('bestInstagramPost', () => {
  const post = (permalink: string, mediaType: string, likeCount: number, commentsCount = 0) => ({ permalink, mediaType, likeCount, commentsCount });
  it('prefers the most engaging video', () => {
    const best = bestInstagramPost([
      post('https://www.instagram.com/p/A1/', 'IMAGE', 900),
      post('https://www.instagram.com/reel/B2/', 'VIDEO', 120, 10),
      post('https://www.instagram.com/reel/C3/', 'VIDEO', 100, 30),
    ]);
    expect(best?.permalink).toBe('https://www.instagram.com/reel/C3/');
  });
  it('prefers a video Meta lets us play over a more liked one it withholds', () => {
    const best = bestInstagramPost([
      { permalink: 'https://www.instagram.com/reel/HOT/', mediaType: 'VIDEO', likeCount: 900, commentsCount: 0, mediaUrl: null },
      { permalink: 'https://www.instagram.com/reel/OK/', mediaType: 'VIDEO', likeCount: 40, commentsCount: 0, mediaUrl: 'https://x/v.mp4' },
    ]);
    expect(best?.permalink).toBe('https://www.instagram.com/reel/OK/');
  });
  it('falls back to the best photo when there is no video', () => {
    expect(bestInstagramPost([post('https://www.instagram.com/p/A1/', 'IMAGE', 5), post('https://www.instagram.com/p/A2/', 'CAROUSEL_ALBUM', 50)])?.permalink)
      .toBe('https://www.instagram.com/p/A2/');
  });
  it('is null when nothing has a usable link', () => {
    expect(bestInstagramPost([post('', 'VIDEO', 9)])).toBeNull();
  });
});

describe('featuredVisual', () => {
  const still = newMedia({ role: 'hero', kind: 'image', provenance: 'business_supplied', storagePath: 'h.jpg', width: 2000, height: 1200 });
  const file = newMedia({ role: 'video', kind: 'video', provenance: 'business_supplied', storagePath: 'v.mp4', width: 1080, height: 1920 });
  const embed = linkedVideo('https://www.instagram.com/reel/Ddji2iiiHm-/')!;
  it('a video file of ours leads', () => {
    expect(featuredVisual([still, embed, file])?.id).toBe(file.id);
  });
  it('a platform embed never chooses the layout over a still the files can show', () => {
    expect(featuredVisual([embed, still])?.id).toBe(still.id);
  });
  it('the embed leads only when there is nothing else', () => {
    expect(featuredVisual([embed])?.id).toBe(embed.id);
    expect(featuredVisual([])).toBeNull();
  });
  it('a Facebook page is not a video', () => {
    expect(linkedVideo('https://www.facebook.com/somebusiness')).toBeNull();
    expect(linkedVideo('https://www.facebook.com/somebusiness/videos/1234567890/')).not.toBeNull();
  });
});

describe('pickListingHero and video files', () => {
  it('never picks an uploaded clip as the main photo', async () => {
    const { pickListingHero, isVideoFile } = await import('./media');
    expect(isVideoFile('https://x.supabase.co/storage/v1/object/public/business-images/a/content-1.mp4')).toBe(true);
    expect(isVideoFile('https://x.supabase.co/a/photo.webp')).toBe(false);
    const hero = pickListingHero([
      { id: '1', image_url: 'https://x.supabase.co/a/content-1.mp4', content_status: 'owner_confirmed', source_type: null },
      { id: '2', image_url: 'https://x.supabase.co/a/photo.jpg', content_status: 'owner_confirmed', source_type: null },
    ], null);
    expect(hero?.url).toBe('https://x.supabase.co/a/photo.jpg');
  });
});
