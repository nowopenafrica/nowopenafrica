import { describe, it, expect } from 'vitest';
import { countLibrary, describeSchedule, guessMedia, uploadBlocker, cleanSearch, toPreviewSlide, type HomepageItemRow } from './homepageAdmin';

const row = (over: Partial<HomepageItemRow> = {}): HomepageItemRow => ({
  id: 'i', family: 'business', source_kind: 'manual', source_id: null, business_id: null, template: 'image_banner',
  media_kind: 'image', media_url: 'https://example.org/a.jpg', poster_url: null, media_provider: null, media_meta: {},
  logo_url: null, headline: 'H', body: null, cta_label: null, cta_url: null, category: null, location: null,
  sponsored: false, sponsor_label: null, origin: 'admin', status: 'approved', auto_managed: false, eligible: true,
  ineligible_reason: null, starts_at: null, ends_at: null, pinned_position: null, priority: 0, editorial_weight: 0,
  score: 40, score_reasons: {}, times_selected: 0, last_selected_at: null, review_note: null,
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...over,
});

describe('countLibrary', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  it('counts only what would really show as live', () => {
    const c = countLibrary([
      row(),
      row({ media_kind: 'video', origin: 'engine' }),
      row({ status: 'pending' }),
      row({ status: 'paused' }),
      row({ eligible: false, ineligible_reason: 'stock_media' }),
      row({ starts_at: '2026-12-20T00:00:00Z' }),
      row({ ends_at: '2026-12-14T00:00:00Z' }),
      row({ ends_at: '2026-12-01T00:00:00Z' }),
    ], now);
    expect(c).toEqual({ live: 3, pending: 1, scheduled: 1, paused: 1, blocked: 1, endingSoon: 1, videos: 1, engine: 1 });
  });
});

describe('guessMedia', () => {
  it('recognises YouTube with a poster and Vimeo without', () => {
    const yt = guessMedia('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(yt).toMatchObject({ ok: true, media_kind: 'embed', media_provider: 'youtube' });
    const v = guessMedia('https://vimeo.com/123456789');
    expect(v).toMatchObject({ ok: true, media_kind: 'embed', media_provider: 'vimeo', poster_url: null });
  });
  it('recognises direct files and our storage', () => {
    expect(guessMedia('https://cdn.example.org/clip.mp4')).toMatchObject({ ok: true, media_kind: 'video' });
    expect(guessMedia('https://cdn.example.org/a.webp?x=1')).toMatchObject({ ok: true, media_kind: 'image' });
    expect(guessMedia('https://x.supabase.co/storage/v1/object/public/business-images/abc')).toMatchObject({ ok: true, media_kind: 'image' });
  });
  it('refuses http, stock, and pages that are not files', () => {
    expect(guessMedia('http://example.org/a.jpg').ok).toBe(false);
    expect(guessMedia('https://images.pexels.com/photos/1/a.jpg').ok).toBe(false);
    expect(guessMedia('https://examplebrand.com').ok).toBe(false);
    expect(guessMedia('').ok).toBe(false);
  });
});

describe('uploadBlocker', () => {
  it('allows small images and videos, refuses big or odd files', () => {
    expect(uploadBlocker({ type: 'image/webp', size: 1_000_000 })).toBeNull();
    expect(uploadBlocker({ type: 'video/mp4', size: 20_000_000 })).toBeNull();
    expect(uploadBlocker({ type: 'image/jpeg', size: 9_000_000 })).toMatch(/5 MB/);
    expect(uploadBlocker({ type: 'video/quicktime', size: 1_000 })).toMatch(/MP4/);
  });
});

describe('cleanSearch', () => {
  it('strips PostgREST filter characters', () => {
    expect(cleanSearch("Dee's, (Collection)%")).toBe("Dee's   Collection");
  });
});

describe('toPreviewSlide', () => {
  it('draws a library row with the visitor safety filter', () => {
    expect(toPreviewSlide(row({ media_meta: { aspect: '16:9' } }))?.aspect).toBe('16:9');
    expect(toPreviewSlide(row({ sponsored: true, sponsor_label: null }))).toBeNull();
  });
});

describe('describeSchedule', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  const run = (minsAgo: number, ok = true) => ({ id: 1, ran_at: new Date(now - minsAgo * 60000).toISOString(), ok, result: {}, error: ok ? null : 'boom', duration_ms: 40 });
  it('says when it last ran', () => {
    expect(describeSchedule([run(12)], 30, true, now)).toEqual({ text: 'Scheduled every 30 minutes. Last run 12 min ago.', bad: false });
  });
  it('flags a failed run and a stalled job', () => {
    expect(describeSchedule([run(3, false)], 30, true, now).bad).toBe(true);
    expect(describeSchedule([run(90)], 30, true, now)).toMatchObject({ bad: true, text: expect.stringMatching(/nowopen-homepage-refresh/) });
  });
  it('is honest before the first run', () => {
    expect(describeSchedule([], 30, true, now).text).toMatch(/has not run yet/);
  });
});

describe('link reading helpers', () => {
  it('keeps credit, title and size but never the notes', async () => {
    const { metaFromIngest, creditLine } = await import('./homepageAdmin');
    const m = metaFromIngest({
      ok: true, media_kind: 'embed', media_provider: 'vimeo', media_url: 'https://vimeo.com/1', poster_url: null, title: 'Reel',
      credit: { author: 'Studio', author_url: null, provider: 'Vimeo' }, aspect: '16:9', width: 1280, height: 720, duration_s: 62,
      content_type: null, bytes: null, notes: ['x'],
    }, 'https://vimeo.com/1');
    expect(m).toEqual({ source_url: 'https://vimeo.com/1', credit: { author: 'Studio', author_url: null, provider: 'Vimeo' }, source_title: 'Reel', aspect: '16:9', width: 1280, height: 720, duration_s: 62 });
    expect(creditLine(m)).toBe('Studio on Vimeo');
    expect(creditLine({ credit: { author: null, provider: 'cdn.example.org' } })).toBe('cdn.example.org');
    expect(creditLine({})).toBeNull();
  });
});

describe('slide stats on the admin page', () => {
  it('adds up days and only shows a rate from 50 views', async () => {
    const { sumStats, statsLine } = await import('./homepageAdmin');
    const m = sumStats([{ item_id: 'a', views: 30, clicks: 1 }, { item_id: 'a', views: 30, clicks: 2 }, { item_id: 'b', views: 1, clicks: 0 }]);
    expect(m.get('a')).toEqual({ views: 60, clicks: 3 });
    expect(statsLine(m.get('a'))).toBe('60 views · 3 clicks · 5.0%');
    expect(statsLine(m.get('b'))).toBe('1 view · 0 clicks');
    expect(statsLine(undefined)).toBe('no views counted yet');
  });
});

describe('brand page draft fields', () => {
  it('uses only what the page stated, and leaves the rest empty', async () => {
    const { brandDraftFields } = await import('./homepageAdmin');
    const f = brandDraftFields({ ok: true, page_url: 'https://k.example/', domain: 'k.example', name: { value: 'Mama Put', source: 'title' },
      description: null, images: [], logo: null, video: null, location: null, theme_color: null, same_as: [], notes: [] });
    expect(f).toMatchObject({ headline: 'Mama Put', body: '', media_url: '', media_kind: 'none', logo_url: '', location: '',
      cta_url: 'https://k.example/', cta_label: 'Visit website', source_url: 'https://k.example/' });
    expect(f.meta).toMatchObject({ brand_page: 'https://k.example/', credit: 'k.example', fields: { name: 'title' } });
  });
});
