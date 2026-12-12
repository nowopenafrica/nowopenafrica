import { describe, it, expect } from 'vitest';
import { parsePlaylist, safeHref, explainEngineError, mixTotal, EMPTY_PLAYLIST } from './homepageEngine';

const item = (over: Record<string, unknown> = {}) => ({
  id: 'a', family: 'business', template: 'split_discovery', media_kind: 'image',
  media_url: 'https://example.org/a.jpg', headline: 'Star Pictures', cta_url: '/businesses/1',
  sponsored: false, ...over,
});

describe('parsePlaylist', () => {
  it('returns the empty playlist for anything that is not an object', () => {
    expect(parsePlaylist(null)).toEqual(EMPTY_PLAYLIST);
    expect(parsePlaylist('x')).toEqual(EMPTY_PLAYLIST);
  });

  it('keeps a well-formed slide and its order', () => {
    const p = parsePlaylist({ selection_id: 's', built_at: 't', items: [item(), item({ id: 'b', headline: 'Second' })] });
    expect(p.selectionId).toBe('s');
    expect(p.slides.map((s) => s.id)).toEqual(['a', 'b']);
    expect(p.slides[0].ctaUrl).toBe('/businesses/1');
  });

  it('drops slides without an id, a headline, a known family or template', () => {
    const p = parsePlaylist({ items: [item({ id: '' }), item({ headline: '  ' }), item({ family: 'x' }), item({ template: 'y' })] });
    expect(p.slides).toHaveLength(0);
  });

  it('drops a media slide whose media is missing or not https', () => {
    const p = parsePlaylist({ items: [item({ media_url: null }), item({ media_url: 'http://x/a.jpg' }), item({ media_url: 'javascript:1' })] });
    expect(p.slides).toHaveLength(0);
  });

  it('keeps an announcement with no media', () => {
    const p = parsePlaylist({ items: [item({ template: 'announcement', family: 'announcement', media_kind: 'none', media_url: null })] });
    expect(p.slides[0].mediaKind).toBe('none');
  });

  it('never renders paid content without its label', () => {
    expect(parsePlaylist({ items: [item({ sponsored: true, sponsor_label: null })] }).slides).toHaveLength(0);
    const ok = parsePlaylist({ items: [item({ sponsored: true, sponsor_label: 'Sponsored' })] });
    expect(ok.slides[0].sponsorLabel).toBe('Sponsored');
  });

  it('neutralises an unsafe button link instead of rendering it', () => {
    const p = parsePlaylist({ items: [item({ cta_url: 'javascript:alert(1)' })] });
    expect(p.slides[0].ctaUrl).toBeNull();
  });
});

describe('safeHref', () => {
  it('allows our own paths and https only', () => {
    expect(safeHref('/promote')).toBe('/promote');
    expect(safeHref('https://example.org')).toBe('https://example.org');
    expect(safeHref('//evil.example')).toBeNull();
    expect(safeHref('http://example.org')).toBeNull();
    expect(safeHref('data:text/html,x')).toBeNull();
    expect(safeHref(null)).toBeNull();
  });
});

describe('explainEngineError', () => {
  it('names the reason an item cannot be approved', () => {
    expect(explainEngineError('Not eligible: stock_media')).toMatch(/Stock photos/);
    expect(explainEngineError('Admins only')).toMatch(/Only admins/);
    expect(explainEngineError('function public.homepage_current() does not exist')).toMatch(/not installed/);
  });
});

describe('mixTotal', () => {
  it('adds the seven family shares', () => {
    expect(mixTotal({ business: 25, campaign: 20, product: 15, opportunity: 15, creative: 10, announcement: 10, editorial: 5 })).toBe(100);
    expect(mixTotal({ business: 50 })).toBe(50);
  });
});
