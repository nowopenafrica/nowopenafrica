import { describe, expect, it } from 'vitest';
import {
  canonicalUrl, classifyStructured, groundService, isPagination, ldTypes, linkAllowed, linksToFollow,
  needsChoice, parseClassification, parseSitemap, rankSitemapUrls, sitemapsFromRobots,
} from './importer';

const D = 'xl-example.com';

describe('canonicalUrl (mirrors the SQL function)', () => {
  it('ignores scheme, www, fragment, trailing slash and utm', () => {
    expect(canonicalUrl('https://www.XL-example.com/boards/lekki/#top')).toBe('xl-example.com/boards/lekki');
    expect(canonicalUrl('http://xl-example.com/boards?utm_source=x')).toBe('xl-example.com/boards');
    expect(canonicalUrl('http://xl-example.com/boards?id=2&utm_medium=y')).toBe('xl-example.com/boards?id=2');
  });
});

describe('linkAllowed', () => {
  it('keeps same-site pages and drops other sites, assets and account pages', () => {
    expect(linkAllowed('https://www.xl-example.com/billboards/ikeja', D)).toBe(true);
    expect(linkAllowed('https://other.com/billboards/ikeja', D)).toBe(false);
    expect(linkAllowed('https://xl-example.com/wp-content/a.jpg', D)).toBe(false);
    expect(linkAllowed('https://xl-example.com/my-account/', D)).toBe(false);
    expect(linkAllowed('https://xl-example.com/privacy-policy', D)).toBe(false);
    expect(linkAllowed('mailto:a@b.com', D)).toBe(false);
  });
  it('applies include and exclude patterns', () => {
    expect(linkAllowed('https://xl-example.com/blog/x', D, [], ['/blog'])).toBe(false);
    expect(linkAllowed('https://xl-example.com/about', D, ['/sites/'])).toBe(false);
    expect(linkAllowed('https://xl-example.com/sites/1', D, ['/sites/'])).toBe(true);
  });
});

describe('sitemaps', () => {
  it('reads urlsets and indexes', () => {
    const set = parseSitemap('<urlset><url><loc>https://xl-example.com/a</loc></url><url><loc><![CDATA[https://xl-example.com/b?x=1&amp;y=2]]></loc></url></urlset>');
    expect(set.urls).toEqual(['https://xl-example.com/a', 'https://xl-example.com/b?x=1&y=2']);
    const idx = parseSitemap('<sitemapindex><sitemap><loc>https://xl-example.com/s1.xml</loc></sitemap></sitemapindex>');
    expect(idx).toEqual({ urls: [], sitemaps: ['https://xl-example.com/s1.xml'] });
  });
  it('finds Sitemap: lines in robots.txt', () => {
    expect(sitemapsFromRobots('User-agent: *\nDisallow:\nSitemap: https://xl-example.com/sitemap_index.xml\n'))
      .toEqual(['https://xl-example.com/sitemap_index.xml']);
    expect(sitemapsFromRobots(null)).toEqual([]);
  });
  it('ranks listing paths first, dedupes and caps', () => {
    const out = rankSitemapUrls([
      'https://xl-example.com/blog/news-1', 'https://xl-example.com/billboards/lekki', 'https://www.xl-example.com/billboards/lekki/',
      'https://xl-example.com/about', 'https://other.com/billboards/x', 'https://xl-example.com/img.png',
    ], D, [], [], 2);
    expect(out).toEqual(['https://xl-example.com/billboards/lekki', 'https://xl-example.com/about']);
  });
});

describe('linksToFollow', () => {
  it('puts pagination first and keeps listing-looking links', () => {
    const out = linksToFollow([
      'https://xl-example.com/billboards/ikeja-1', 'https://xl-example.com/inventory?page=2', 'https://xl-example.com/careers',
      'https://xl-example.com/billboards/ikeja-1#x', 'https://xl-example.com/inventory',
    ], 'https://xl-example.com/inventory', D, [], []);
    expect(out).toEqual([
      { url: 'https://xl-example.com/inventory?page=2', via: 'pagination' },
      { url: 'https://xl-example.com/billboards/ikeja-1', via: 'link' },
    ]);
    expect(isPagination('https://xl-example.com/page/3/')).toBe(true);
  });
});

describe('classifyStructured', () => {
  const base = { title: '', text: '', ldTypes: [] as string[], listingLinks: 0 };
  it('recognises a billboard listing', () => {
    const c = classifyStructured({ ...base, url: 'https://xl-example.com/billboards/lekki', title: 'Lekki Unipole', text: 'Backlit unipole billboard, 40ft x 20ft, two faces, Lekki Phase 1.' });
    expect(c).toMatchObject({ kind: 'listing', module: 'promote', basis: 'structured' });
  });
  it('recognises a collection page', () => {
    const c = classifyStructured({ ...base, url: 'https://xl-example.com/inventory', listingLinks: 20, text: 'Our sites' });
    expect(c?.kind).toBe('collection');
  });
  it('recognises products, services and the vendor home page', () => {
    expect(classifyStructured({ ...base, url: 'https://shop.example/p/1', ldTypes: ['Product'], text: 'A kettle' })?.module).toBe('product');
    expect(classifyStructured({ ...base, url: 'https://studio.example/services/logo', ldTypes: ['Service'] })?.module).toBe('service');
    expect(classifyStructured({ ...base, url: 'https://studio.example/', ldTypes: ['Organization'] })).toMatchObject({ kind: 'vendor', module: 'business' });
  });
  it('treats a page with its own Product markup as a listing even when menus link to many listings', () => {
    // xlbillboardsng.com/inventory/<id>: Product + Offer, ~30 menu/footer links to billboard pages.
    const c = classifyStructured({ ...base, url: 'https://xl-example.com/inventory/cmsstqsq70000', title: 'Medical Road Junction Walldrape — Wall Drape Billboard, Ikeja', ldTypes: ['Organization', 'Product', 'Offer', 'BreadcrumbList'], listingLinks: 30, text: 'Structure Wall Drape Size 2.4M X 30M Daily Impressions 700,000 - 1,000,000 Price Range Contact for pricing' });
    expect(c).toMatchObject({ kind: 'listing', module: 'promote' });
    expect(c!.confidence).toBeGreaterThanOrEqual(0.85);
  });
  it('never sends a blog article to Promote, however many sizes it mentions', () => {
    const text = 'Unipole billboards (40ft x 20ft) and LED screens cost more on Lekki. Backlit portrait billboards 10m x 5m are cheaper.';
    expect(classifyStructured({ ...base, url: 'https://xl-example.com/blog/billboard-advertising-cost-lagos', title: 'Billboard costs in Lagos', text })).toMatchObject({ kind: 'other', module: 'none' });
    expect(classifyStructured({ ...base, url: 'https://xl-example.com/lagos-guide', ldTypes: ['BlogPosting'], title: 'Guide', text })).toMatchObject({ kind: 'other', module: 'none' });
  });
  it('says nothing about an ordinary page', () => {
    expect(classifyStructured({ ...base, url: 'https://xl-example.com/our-year', text: 'We had a great year.' })).toBeNull();
  });
});

describe('ldTypes', () => {
  it('reads @type through @graph and offers', () => {
    const html = '<script type="application/ld+json">{"@graph":[{"@type":"Organization"},{"@type":["Product","Thing"],"offers":{"@type":"Offer"}}]}</script><script type="application/ld+json">{broken</script>';
    expect(ldTypes(html).sort()).toEqual(['Offer', 'Organization', 'Product', 'Thing']);
  });
});

describe('parseClassification and needsChoice', () => {
  it('accepts a valid answer and clamps confidence', () => {
    const c = parseClassification('Sure: {"kind":"listing","module":"promote","category":"Billboard","confidence":1.4,"reason":"a board"}');
    expect(c).toMatchObject({ kind: 'listing', module: 'promote', category: 'Billboard', confidence: 1, basis: 'ai' });
    expect(needsChoice(c, null)).toBe(false);
  });
  it('rejects unknown values and broken JSON', () => {
    expect(parseClassification('{"kind":"listing","module":"crypto","confidence":0.9}')).toBeNull();
    expect(parseClassification('not json')).toBeNull();
    expect(parseClassification(null)).toBeNull();
  });
  it('sends uncertain or conflicting answers to an admin', () => {
    expect(needsChoice(null, null)).toBe(true);
    expect(needsChoice({ kind: 'listing', module: 'promote', category: null, confidence: 0.5, basis: 'ai', reason: '' }, null)).toBe(true);
    const structured = { kind: 'listing' as const, module: 'product' as const, category: null, confidence: 0.85, basis: 'structured' as const, reason: '' };
    expect(needsChoice({ ...structured, module: 'promote', basis: 'ai', confidence: 0.9 }, structured)).toBe(true);
  });
});

describe('groundService', () => {
  const page = 'Logo design. We design logos for small businesses in Lagos. Price: from NGN 50,000. Delivery in 5 days.';
  it('keeps what the page says and drops what it does not', () => {
    const d = groundService('{"name":"Logo design","description":"We design logos for small businesses in Lagos.","price":"from NGN 75,000"}', page, 'Logo design | Studio');
    expect(d).toMatchObject({ name: 'Logo design', description: 'We design logos for small businesses in Lagos.', price: null });
    expect(d?.dropped).toEqual(['price']);
  });
  it('falls back to the page title for the name', () => {
    expect(groundService('nonsense', page, 'Logo design')?.name).toBe('Logo design');
  });
});
