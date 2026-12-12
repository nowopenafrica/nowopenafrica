import { describe, it, expect, vi } from 'vitest';
import { aspectOf, ingestLink, safeFetch, vimeoIdOf, youTubeIdOf, type Fetcher, addressRefused } from './homepageIngest';

type Route = { status: number; headers?: Record<string, string>; body?: string };
function fakeNet(routes: Record<string, Route>) {
  const calls: { url: string; method: string; headers: Record<string, string> }[] = [];
  const fetch: Fetcher = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers });
    const key = `${init.method} ${url}`;
    const r = routes[key] ?? routes[url];
    if (!r) return new Response('not found', { status: 404 });
    return new Response(init.method === 'HEAD' ? null : (r.body ?? ''), { status: r.status, headers: r.headers });
  };
  return { fetch, calls };
}

const YT = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=dQw4w9WgXcQ');

describe('recognising links', () => {
  it('finds YouTube ids in every common shape and nothing else', () => {
    for (const u of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://m.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ']) {
      expect(youTubeIdOf(u)).toBe('dQw4w9WgXcQ');
    }
    expect(youTubeIdOf('https://evil.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(youTubeIdOf('https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ')).toBeNull();
  });
  it('finds Vimeo ids', () => {
    expect(vimeoIdOf('https://vimeo.com/76979871')).toBe('76979871');
    expect(vimeoIdOf('https://player.vimeo.com/video/76979871?h=x')).toBe('76979871');
    expect(vimeoIdOf('https://notvimeo.com/76979871')).toBeNull();
  });
  it('names close shapes only', () => {
    expect(aspectOf(1920, 1080)).toBe('16:9');
    expect(aspectOf(1080, 1920)).toBe('9:16');
    expect(aspectOf(1080, 1350)).toBe('4:5');
    expect(aspectOf(1000, 300)).toBeNull();
    expect(aspectOf(0, 100)).toBeNull();
  });
});

describe('YouTube', () => {
  it('reads title, credit and the sharp poster when it exists', async () => {
    const net = fakeNet({
      [YT]: { status: 200, body: JSON.stringify({ title: 'Launch film', author_name: 'NowOpen Africa', author_url: 'https://www.youtube.com/@nowopen', width: 200, height: 113 }) },
      'HEAD https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg': { status: 200 },
    });
    const r = await ingestLink('https://youtu.be/dQw4w9WgXcQ', { fetch: net.fetch });
    expect(r).toMatchObject({
      ok: true, media_kind: 'embed', media_provider: 'youtube', media_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      poster_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg', title: 'Launch film', aspect: '16:9',
      credit: { author: 'NowOpen Africa', author_url: 'https://www.youtube.com/@nowopen', provider: 'YouTube' },
    });
  });
  it('falls back to the smaller poster and says so', async () => {
    const net = fakeNet({ [YT]: { status: 200, body: JSON.stringify({ title: 'T' }) } });
    const r = await ingestLink('https://youtu.be/dQw4w9WgXcQ', { fetch: net.fetch });
    expect(r).toMatchObject({ ok: true, poster_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' });
    if (r.ok) expect(r.notes.join(' ')).toMatch(/smaller poster/);
  });
  it('says when embedding is off or the video is gone', async () => {
    expect(await ingestLink('https://youtu.be/dQw4w9WgXcQ', { fetch: fakeNet({ [YT]: { status: 401 } }).fetch }))
      .toEqual({ ok: false, reason: expect.stringMatching(/does not allow it to be embedded/) });
    expect(await ingestLink('https://youtu.be/dQw4w9WgXcQ', { fetch: fakeNet({ [YT]: { status: 404 } }).fetch }))
      .toEqual({ ok: false, reason: expect.stringMatching(/private, removed/) });
  });
  it('keeps a portrait Short as 9:16', async () => {
    const net = fakeNet({ [YT]: { status: 200, body: JSON.stringify({ title: 'Short', width: 113, height: 200 }) } });
    const r = await ingestLink('https://youtube.com/shorts/dQw4w9WgXcQ', { fetch: net.fetch });
    expect(r).toMatchObject({ ok: true, aspect: '9:16' });
  });
});

describe('Vimeo', () => {
  it('reads poster, size and duration', async () => {
    const url = 'https://vimeo.com/api/oembed.json?width=1280&url=' + encodeURIComponent('https://vimeo.com/76979871');
    const net = fakeNet({ [url]: { status: 200, body: JSON.stringify({ title: 'Reel', author_name: 'Studio', thumbnail_url: 'https://i.vimeocdn.com/video/1_1280.jpg', width: 1280, height: 720, duration: 62 }) } });
    const r = await ingestLink('https://vimeo.com/76979871', { fetch: net.fetch });
    expect(r).toMatchObject({ ok: true, media_provider: 'vimeo', poster_url: 'https://i.vimeocdn.com/video/1_1280.jpg', aspect: '16:9', duration_s: 62 });
  });
});

describe('files', () => {
  it('accepts a video file and reports its size', async () => {
    const net = fakeNet({ 'HEAD https://cdn.example.org/clip.mp4': { status: 200, headers: { 'content-type': 'video/mp4', 'content-length': String(60 * 1048576) } } });
    const r = await ingestLink('https://cdn.example.org/clip.mp4', { fetch: net.fetch });
    expect(r).toMatchObject({ ok: true, media_kind: 'video', media_provider: 'file', content_type: 'video/mp4', bytes: 60 * 1048576, credit: { provider: 'cdn.example.org' } });
    if (r.ok) expect(r.notes.join(' ')).toMatch(/60 MB/);
  });
  it('falls back to a one-byte GET when HEAD is refused', async () => {
    const net = fakeNet({
      'HEAD https://cdn.example.org/a.jpg': { status: 405 },
      'GET https://cdn.example.org/a.jpg': { status: 206, headers: { 'content-type': 'image/jpeg', 'content-range': 'bytes 0-0/123456' } },
    });
    const r = await ingestLink('https://cdn.example.org/a.jpg', { fetch: net.fetch });
    expect(r).toMatchObject({ ok: true, media_kind: 'image', bytes: 123456 });
    expect(net.calls[1].headers.Range).toBe('bytes=0-0');
  });
  it('refuses a web page and odd types', async () => {
    const page = fakeNet({ 'HEAD https://brand.example.org/': { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } } });
    expect(await ingestLink('https://brand.example.org/', { fetch: page.fetch })).toMatchObject({ ok: false, reason: expect.stringMatching(/web page/) });
    const pdf = fakeNet({ 'HEAD https://x.example.org/a.pdf': { status: 200, headers: { 'content-type': 'application/pdf' } } });
    expect(await ingestLink('https://x.example.org/a.pdf', { fetch: pdf.fetch })).toMatchObject({ ok: false, reason: expect.stringMatching(/cannot be used/) });
  });
});

describe('address safety', () => {
  it('refuses private, metadata and http addresses without fetching', async () => {
    const fetch = vi.fn() as unknown as Fetcher;
    for (const u of ['https://127.0.0.1/a.mp4', 'https://169.254.169.254/latest', 'https://localhost/a.jpg', 'http://cdn.example.org/a.jpg', 'https://intranet/a.jpg']) {
      expect((await ingestLink(u, { fetch })).ok).toBe(false);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it('re-checks every redirect and refuses one into a private network', async () => {
    const net = fakeNet({ 'HEAD https://cdn.example.org/a.mp4': { status: 302, headers: { location: 'https://10.0.0.5/secret.mp4' } } });
    const r = await ingestLink('https://cdn.example.org/a.mp4', { fetch: net.fetch });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/will not read that address/) });
    expect(net.calls).toHaveLength(1);
  });
  it('refuses a public name whose DNS points inside', async () => {
    const net = fakeNet({});
    const r = await safeFetch('https://sneaky.example.org/a.mp4', 'HEAD', {}, { fetch: net.fetch, resolve: async () => ['192.168.1.4'] });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/private network/) });
    expect(net.calls).toHaveLength(0);
  });
  it('stops after three redirects', async () => {
    const net = fakeNet({
      'HEAD https://a.example.org/1': { status: 301, headers: { location: '/2' } },
      'HEAD https://a.example.org/2': { status: 301, headers: { location: '/3' } },
      'HEAD https://a.example.org/3': { status: 301, headers: { location: '/4' } },
      'HEAD https://a.example.org/4': { status: 301, headers: { location: '/5' } },
    });
    expect(await safeFetch('https://a.example.org/1', 'HEAD', {}, { fetch: net.fetch })).toMatchObject({ ok: false, reason: 'Too many redirects.' });
  });
});

describe('addressRefused (DNS answers)', () => {
  it('allows public IPv4 and global IPv6', () => {
    for (const ip of ['104.18.8.49', '2606:4700::6812:831', '2a00:1450:4009:81f::200e', '2603:1061:14:53::1']) expect(addressRefused(ip), ip).toBe(false);
  });
  it('refuses private, local and tunnelled forms', () => {
    for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '::1', '::', 'fe80::1', 'fd00::1', 'fc00::5', 'ff02::1',
      '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', '2002:7f00:1::', '2001:db8::1', '2001:0:4136:e378::1', 'nonsense', '1:2:3']) {
      expect(addressRefused(ip), ip).toBe(true);
    }
  });
  it('lets a NAT64 or 6to4 form through only when the IPv4 inside is public', () => {
    expect(addressRefused('64:ff9b::6812:831')).toBe(false);
    expect(addressRefused('2002:6812:831::1')).toBe(false);
  });
});
