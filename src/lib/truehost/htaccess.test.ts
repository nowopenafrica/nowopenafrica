import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildHtaccess } from './htaccess';
import { SEARCH_CRAWLER, PREVIEW_CRAWLER } from '../crawlerPatterns';

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
  rewrites: { source: string; destination: string }[];
};
const security = vercel.headers.find((h) => h.source === '/(.*)')!.headers;
const text = buildHtaccess({
  headers: security,
  supabaseFunctionsUrl: 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1',
  searchCrawler: SEARCH_CRAWLER,
  previewCrawler: PREVIEW_CRAWLER,
});

describe('Truehost .htaccess', () => {
  it('carries every security header from vercel.json, CSP included', () => {
    for (const h of security) expect(text).toContain(`Header always set ${h.key} "`);
    expect(text).toContain("default-src 'self'");
  });

  it('never answers a missing build file with the app shell', () => {
    expect(text).toMatch(/RewriteRule \^\(assets\|fonts\|snapshot\|_crawler\)\/ - \[L\]/);
    expect(text.indexOf('(assets|fonts|snapshot|_crawler)/')).toBeLessThan(text.indexOf('RewriteRule ^ index.html'));
  });

  it('mirrors the /sb-fn proxy Vercel provides', () => {
    const rewrite = vercel.rewrites.find((r) => r.source.startsWith('/sb-fn'));
    expect(rewrite?.destination).toContain('/functions/v1/');
    expect(text).toContain('RewriteRule ^sb-fn/(.*)$ https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/$1 [R=307,L]');
  });

  it('tells search engines to come back (503) and gives previews a page', () => {
    expect(text).toContain(`"${SEARCH_CRAWLER.source}" [NC]`);
    expect(text).toContain('RewriteRule ^ - [R=503,L]');
    expect(text).toContain(`"${PREVIEW_CRAWLER.source}" [NC]`);
    expect(text).toContain('_crawler/$1.html [L]');
  });

  it('forces HTTPS before anything else', () => {
    expect(text.indexOf('%{HTTPS} !=on')).toBeLessThan(text.indexOf('RewriteRule ^health'));
  });
});
