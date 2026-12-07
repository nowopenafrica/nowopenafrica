import { describe, expect, it } from 'vitest';
import {
  buildSearchPath, DEFAULT_SETTINGS, durationSeconds, failureFor, parseSearch, readSettings,
  searchKey, trimResults,
} from './magnific';

describe('parseSearch', () => {
  it('rejects unknown kinds and non-objects', () => {
    expect(parseSearch(null)).toBeNull();
    expect(parseSearch({ kind: 'font', term: 'x' })).toBeNull();
  });

  it('requires a term for video only', () => {
    expect(parseSearch({ kind: 'video', term: '  ' })).toBeNull();
    expect(parseSearch({ kind: 'photo', term: '' })).not.toBeNull();
  });

  it('defaults licence to free and clamps the page', () => {
    const s = parseSearch({ kind: 'photo', term: ' lagos   market ', page: 999 })!;
    expect(s.licence).toBe('free');
    expect(s.page).toBe(100);
    expect(s.term).toBe('lagos market');
    expect(parseSearch({ kind: 'photo', page: -3 })!.page).toBe(1);
  });

  it('drops filter values the provider does not accept', () => {
    const s = parseSearch({ kind: 'vector', orientation: 'diagonal', colour: 'gold' })!;
    expect(s.orientation).toBeUndefined();
    expect(s.colour).toBeUndefined();
  });
});

describe('buildSearchPath', () => {
  it('filters resources to the kind and to free content by default', () => {
    const path = decodeURIComponent(buildSearchPath(parseSearch({ kind: 'vector', term: 'gold', colour: 'yellow', orientation: 'square' })!));
    expect(path.startsWith('/v1/resources?')).toBe(true);
    expect(path).toContain('filters[content_type][vector]=1');
    expect(path).toContain('filters[license][freemium]=1');
    expect(path).toContain('filters[orientation][square]=1');
    expect(path).toContain('filters[color]=yellow');
  });

  it('leaves the licence filter off when premium is included', () => {
    const path = decodeURIComponent(buildSearchPath(parseSearch({ kind: 'photo', term: 'x', licence: 'all' })!));
    expect(path).not.toContain('license');
  });

  it('uses the icon and video endpoints with their own parameter names', () => {
    const icon = decodeURIComponent(buildSearchPath(parseSearch({ kind: 'icon', term: 'phone' })!));
    expect(icon.startsWith('/v1/icons?')).toBe(true);
    expect(icon).toContain('per_page=24');
    expect(icon).toContain('filters[free_svg]=free');
    const video = decodeURIComponent(buildSearchPath(parseSearch({ kind: 'video', term: 'city', orientation: 'portrait' })!));
    expect(video.startsWith('/v1/videos?')).toBe(true);
    expect(video).toContain('filters[license][free]=1');
    expect(video).toContain('filters[orientation][]=vertical');
  });
});

describe('searchKey', () => {
  it('ignores term case so the cache is shared', () => {
    const a = parseSearch({ kind: 'photo', term: 'Lagos' })!;
    const b = parseSearch({ kind: 'photo', term: 'lagos' })!;
    expect(searchKey(a)).toBe(searchKey(b));
  });
});

describe('trimResults', () => {
  it('trims resources and reads freemium vs premium from licenses', () => {
    const page = trimResults('photo', {
      data: [
        {
          id: 1, title: 'Market', url: 'https://www.freepik.com/free-photo/market_1.htm',
          image: { type: 'photo', source: { url: 'https://img.freepik.com/1.jpg', size: '626x417' } },
          licenses: [{ type: 'freemium', url: 'https://www.freepik.com/legal/terms-of-use' }],
          author: { name: 'Ada', slug: 'ada' },
        },
        {
          id: 2, title: 'Studio',
          image: { source: { url: 'https://img.freepik.com/2.jpg' } },
          licenses: [{ type: 'premium' }],
        },
        { id: 3, title: 'No licence', image: { source: { url: 'https://img.freepik.com/3.jpg' } } },
        { id: 4, image: { source: { url: 'http://insecure.example/4.jpg' } } },
        { title: 'no id' },
      ],
      meta: { current_page: 1, last_page: 7, total: 150 },
    }, 1);
    expect(page.assets.map((a) => a.id)).toEqual(['1', '2', '3']);
    expect(page.assets[0]).toMatchObject({
      premium: false, previewWidth: 626, previewHeight: 417, creatorName: 'Ada',
      creatorUrl: 'https://www.freepik.com/author/ada',
      licenceUrl: 'https://www.freepik.com/legal/terms-of-use',
    });
    expect(page.assets[1].premium).toBe(true);
    // Never call something free without the provider saying so.
    expect(page.assets[2].premium).toBe(true);
    expect(page).toMatchObject({ page: 1, lastPage: 7, total: 150 });
  });

  it('trims icons, picking a thumbnail at or under 512px', () => {
    const page = trimResults('icon', {
      data: [{
        id: 9, name: 'Phone', slug: 'phone', free_svg: true,
        thumbnails: [
          { url: 'https://cdn.example/1024.png', width: 1024, height: 1024 },
          { url: 'https://cdn.example/256.png', width: 256, height: 256 },
          { url: 'https://cdn.example/128.png', width: 128, height: 128 },
        ],
      }, { id: 10, name: 'Paid', thumbnails: [{ url: 'https://cdn.example/x.png', width: 128 }] }],
      meta: { pagination: { current_page: 2, last_page: 3, total: 60 } },
    }, 2);
    expect(page.assets[0]).toMatchObject({ previewUrl: 'https://cdn.example/256.png', premium: false });
    expect(page.assets[1].premium).toBe(true);
    expect(page).toMatchObject({ page: 2, lastPage: 3, total: 60 });
  });

  it('trims videos and accepts premium as 0/1 or boolean', () => {
    const page = trimResults('video', {
      data: [
        { id: 5, name: 'City', premium: 0, duration: '00:00:15', thumbnails: [{ url: 'https://v.example/t.jpg' }], previews: [{ url: 'https://v.example/p.mp4' }] },
        { id: 6, name: 'Beach', premium: true, thumbnails: [{ url: 'https://v.example/t2.jpg' }] },
        { id: 7, name: 'Flag missing', thumbnails: [{ url: 'https://v.example/t3.jpg' }] },
      ],
    }, 1);
    expect(page.assets[0]).toMatchObject({ premium: false, durationSeconds: 15, motionPreviewUrl: 'https://v.example/p.mp4' });
    expect(page.assets[1].premium).toBe(true);
    expect(page.assets[2].premium).toBe(true);
  });

  it('survives a body that is not the expected shape', () => {
    expect(trimResults('photo', 'nope', 3)).toEqual({ assets: [], page: 3, lastPage: 3, total: 0 });
  });
});

describe('helpers', () => {
  it('parses durations', () => {
    expect(durationSeconds('01:02:03')).toBe(3723);
    expect(durationSeconds('0:30')).toBe(30);
    expect(durationSeconds('x')).toBeNull();
  });

  it('maps provider statuses', () => {
    expect(failureFor(401)).toBe('auth');
    expect(failureFor(429)).toBe('rate_limited');
    expect(failureFor(400)).toBe('bad_request');
    expect(failureFor(503)).toBe('unavailable');
  });

  it('reads settings with safe defaults', () => {
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings({ search_enabled: false, enabled_kinds: ['photo', 'bogus'], show_premium: true }))
      .toEqual({ searchEnabled: false, enabledKinds: ['photo'], showPremium: true });
  });
});
