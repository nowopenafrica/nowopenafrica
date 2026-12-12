import { describe, it, expect } from 'vitest';
import { decodeEntities, parseBrandPage, readBrandPage } from './homepageBrand';
import type { Fetcher } from './homepageIngest';

const PAGE = 'https://www.acme-shoes.example/';

const html = `<!doctype html><html><head>
<title>Acme Shoes | Handmade in Lagos</title>
<meta property="og:site_name" content="Acme Shoes &amp; Co">
<meta property="og:description" content="Handmade leather shoes from Lagos. Delivery across Nigeria.">
<meta name="description" content="Fallback description">
<meta property="og:image" content="/img/share.jpg">
<meta name="twitter:image" content="https://images.pexels.com/photos/1/shoe.jpg">
<meta name="theme-color" content="#0a3d62">
<link rel="icon" href="/favicon-16.png" sizes="16x16">
<link rel="apple-touch-icon" href="/apple-icon.png" sizes="180x180">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
  {"@type":"WebSite","name":"Acme site"},
  {"@type":"ShoeStore","name":"Acme Shoes Ltd","logo":{"@type":"ImageObject","url":"https://cdn.acme-shoes.example/logo.png"},
   "address":{"@type":"PostalAddress","addressLocality":"Lagos","addressCountry":"NG"},
   "sameAs":["https://instagram.com/acmeshoes","javascript:alert(1)"]}
]}</script>
<script type="application/ld+json">{ broken json </script>
</head><body><h1>Big claims we do not read</h1></body></html>`;

describe('parseBrandPage', () => {
  it('takes only what the page declares, and says where each part came from', () => {
    const d = parseBrandPage(html, PAGE);
    expect(d.domain).toBe('acme-shoes.example');
    expect(d.name).toEqual({ value: 'Acme Shoes Ltd', source: 'structured_data' });
    expect(d.description).toEqual({ value: 'Handmade leather shoes from Lagos. Delivery across Nigeria.', source: 'open_graph' });
    expect(d.images).toEqual([{ value: 'https://www.acme-shoes.example/img/share.jpg', source: 'open_graph' }]);
    expect(d.logo).toEqual({ value: 'https://cdn.acme-shoes.example/logo.png', source: 'structured_data' });
    expect(d.location).toEqual({ value: 'Lagos, NG', source: 'structured_data' });
    expect(d.theme_color).toBe('#0a3d62');
    expect(d.same_as).toEqual(['https://instagram.com/acmeshoes']);
    expect(d.notes.join(' ')).toMatch(/stock photo; it was left out/);
  });

  it('uses the share card site name when there is no organisation data', () => {
    const d = parseBrandPage('<meta property="og:site_name" content="Dee&#39;s Kitchen"><script type="application/ld+json">{"@type":"WebSite","name":"Site"}</script>', 'https://d.example/');
    expect(d.name).toEqual({ value: "Dee's Kitchen", source: 'open_graph' });
  });

  it('falls back honestly and says what is missing', () => {
    const d = parseBrandPage('<html><head><title>Mama Put Kitchen – Home</title><link rel="apple-touch-icon" href="https://k.example/icon.png"></head></html>', 'https://k.example/');
    expect(d.name).toEqual({ value: 'Mama Put Kitchen', source: 'title' });
    expect(d.description).toBeNull();
    expect(d.logo).toEqual({ value: 'https://k.example/icon.png', source: 'icon' });
    expect(d.notes.join(' ')).toMatch(/no description of itself/);
    expect(d.notes.join(' ')).toMatch(/no share image/);
  });

  it('drops http, data and svg images and tiny icons', () => {
    const d = parseBrandPage(`<meta property="og:image" content="http://x.example/a.jpg"><meta name="twitter:image" content="data:image/png;base64,AAA">
      <meta property="og:image:url" content="https://x.example/logo.svg"><link rel="icon" href="/f.ico" sizes="32x32">`, 'https://x.example/');
    expect(d.images).toEqual([]);
    expect(d.logo).toBeNull();
  });

  it('cuts long descriptions at 280 characters and strips markup', () => {
    const long = 'Word '.repeat(100);
    const d = parseBrandPage(`<meta property="og:description" content="&lt;b&gt;${long}&lt;/b&gt;">`, 'https://x.example/');
    expect(d.description!.value.length).toBeLessThanOrEqual(280);
    expect(d.description!.value).not.toMatch(/</);
  });

  it('decodes entities', () => {
    expect(decodeEntities('Dee&#39;s &amp; Co &#x2014; Lagos')).toBe("Dee's & Co — Lagos");
  });
});

function net(routes: Record<string, { status: number; headers?: Record<string, string>; body?: string }>) {
  const calls: string[] = [];
  const fetch: Fetcher = async (url, init) => {
    calls.push(`${init.method} ${url}`);
    const r = routes[url];
    if (!r) return new Response('', { status: 404 });
    return new Response(r.body ?? '', { status: r.status, headers: r.headers });
  };
  return { fetch, calls };
}

describe('readBrandPage', () => {
  it('reads robots.txt first and respects a rule against us', async () => {
    const n = net({ 'https://www.acme-shoes.example/robots.txt': { status: 200, body: 'User-agent: *\nDisallow: /' } });
    const r = await readBrandPage(PAGE, { fetch: n.fetch });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/robots\.txt asks/) });
    expect(n.calls).toEqual(['GET https://www.acme-shoes.example/robots.txt']);
  });

  it('reads the page when robots allows it or is missing', async () => {
    const n = net({ [PAGE]: { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: html } });
    const r = await readBrandPage(PAGE, { fetch: n.fetch });
    expect(r).toMatchObject({ ok: true, name: { value: 'Acme Shoes Ltd' } });
  });

  it('refuses http, private addresses and non-pages', async () => {
    expect(await readBrandPage('http://acme.example/', { fetch: net({}).fetch })).toMatchObject({ ok: false });
    expect(await readBrandPage('https://192.168.0.10/', { fetch: net({}).fetch })).toMatchObject({ ok: false });
    const pdf = net({ 'https://acme.example/brochure': { status: 200, headers: { 'content-type': 'application/pdf' } } });
    expect(await readBrandPage('https://acme.example/brochure', { fetch: pdf.fetch })).toMatchObject({ ok: false, reason: expect.stringMatching(/not a web page/) });
  });
});
