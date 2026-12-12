import { describe, it, expect } from 'vitest';
import {
  slideDurationMs, wrapIndex, swipeDirection, resolveMedia,
  BRAND_SLIDE_MS, IMAGE_SLIDE_MS, EMBED_SLIDE_MS, VIDEO_SLIDE_MAX_MS,
} from './homepageRotation';
import type { HomepageSlide } from './homepageEngine';

const slide = (over: Partial<HomepageSlide> = {}): HomepageSlide => ({
  id: 'a', family: 'business', template: 'image_banner', mediaKind: 'image',
  mediaUrl: 'https://example.org/a.jpg', posterUrl: null, mediaProvider: null, aspect: null,
  logoUrl: null, headline: 'H', body: null, ctaLabel: null, ctaUrl: null, location: null,
  sponsored: false, sponsorLabel: null, ...over,
});

describe('slideDurationMs', () => {
  it('gives the brand slide, images and embeds their fixed turns', () => {
    expect(slideDurationMs(null)).toBe(BRAND_SLIDE_MS);
    expect(slideDurationMs(slide())).toBe(IMAGE_SLIDE_MS);
    expect(slideDurationMs(slide({ mediaKind: 'embed' }))).toBe(EMBED_SLIDE_MS);
  });

  it('plays a short video to its end but caps a long one', () => {
    expect(slideDurationMs(slide({ mediaKind: 'video' }), 9.5)).toBe(9500);
    expect(slideDurationMs(slide({ mediaKind: 'video' }), 120)).toBe(VIDEO_SLIDE_MAX_MS);
    expect(slideDurationMs(slide({ mediaKind: 'video' }), Number.NaN)).toBe(VIDEO_SLIDE_MAX_MS);
    expect(slideDurationMs(slide({ mediaKind: 'video' }), Infinity)).toBe(VIDEO_SLIDE_MAX_MS);
  });
});

describe('wrapIndex', () => {
  it('wraps both ways', () => {
    expect(wrapIndex(-1, 4)).toBe(3);
    expect(wrapIndex(4, 4)).toBe(0);
    expect(wrapIndex(2, 0)).toBe(0);
  });
});

describe('swipeDirection', () => {
  it('needs a deliberate, mostly horizontal swipe', () => {
    expect(swipeDirection(-80, 10)).toBe(1);
    expect(swipeDirection(80, 10)).toBe(-1);
    expect(swipeDirection(-30, 0)).toBe(0);
    expect(swipeDirection(-80, 120)).toBe(0);
  });
});

describe('resolveMedia', () => {
  it('rebuilds YouTube embeds as muted nocookie embeds with a poster', () => {
    const m = resolveMedia(slide({ mediaKind: 'embed', mediaUrl: 'https://youtu.be/dQw4w9WgXcQ' }));
    expect(m.kind).toBe('embed');
    if (m.kind === 'embed') {
      expect(m.src).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
      expect(m.src).toContain('mute=1');
      expect(m.poster).toContain('i.ytimg.com');
    }
  });

  it('never iframes an embed URL it cannot identify', () => {
    expect(resolveMedia(slide({ mediaKind: 'embed', mediaUrl: 'https://evil.example/x' })).kind).toBe('none');
    const withPoster = resolveMedia(slide({ mediaKind: 'embed', mediaUrl: 'https://evil.example/x', posterUrl: 'https://example.org/p.jpg' }));
    expect(withPoster).toEqual({ kind: 'image', src: 'https://example.org/p.jpg' });
  });

  it('plays a video file even when it was labelled an image', () => {
    expect(resolveMedia(slide({ mediaUrl: 'https://x.supabase.co/content-1.mp4' })).kind).toBe('video');
    expect(resolveMedia(slide({ mediaUrl: 'https://x.supabase.co/a.mp4.jpg' })).kind).toBe('image');
  });

  it('passes images and videos through', () => {
    expect(resolveMedia(slide()).kind).toBe('image');
    expect(resolveMedia(slide({ mediaKind: 'video', mediaUrl: 'https://x.supabase.co/v.mp4' })).kind).toBe('video');
    expect(resolveMedia(slide({ mediaKind: 'none', mediaUrl: null })).kind).toBe('none');
  });
});
