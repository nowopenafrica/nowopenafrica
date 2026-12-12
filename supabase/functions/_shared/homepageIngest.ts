// Reading a pasted media link for a homepage slide (NIDE Phase 3).
//
// Given a URL an admin pasted, work out what it is and what the slide needs:
// the media kind, a poster image, the title and who made it (for credit),
// the shape (aspect) and, for files, the type and size. Nothing is guessed:
//
//  - YouTube and Vimeo are asked through their public oEmbed endpoints, which
//    also say when the owner has turned embedding off or the video is private.
//  - A direct file is checked with a HEAD request (a one-byte ranged GET if the
//    server refuses HEAD); only image and video types are accepted.
//  - Any other web page is refused. Brand pages from a URL are Phase 4.
//
// Every request goes through safeFetch(): the address is checked before each
// hop (redirects are followed by hand and re-checked), the host's DNS answers
// are checked when the runtime can resolve, and each request has a timeout.
// Pure logic with fetch and DNS injected, so it is tested without a network.

import { checkFetchUrl } from './discovery/safeUrl.ts';

export type IngestProvider = 'youtube' | 'vimeo' | 'file';
export type IngestKind = 'embed' | 'video' | 'image';

export interface IngestCredit { author: string | null; author_url: string | null; provider: string }

export interface IngestResult {
  ok: true;
  media_kind: IngestKind;
  media_provider: IngestProvider;
  /** The link to store: canonical watch URL for embeds, the final file URL for files. */
  media_url: string;
  poster_url: string | null;
  title: string | null;
  credit: IngestCredit | null;
  aspect: string | null;
  width: number | null;
  height: number | null;
  duration_s: number | null;
  content_type: string | null;
  bytes: number | null;
  notes: string[];
}

export interface IngestRefusal { ok: false; reason: string }

export type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; redirect: 'manual'; signal: AbortSignal }) => Promise<Response>;
export type Resolver = (host: string) => Promise<string[]>;

const USER_AGENT = 'NowOpenAfricaHomepage/1.0 (+https://www.nowopenafrica.com/ai-connect)';
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;
const MAX_JSON_BYTES = 200_000;

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'];
const HEAVY_VIDEO_BYTES = 40 * 1024 * 1024;
const HEAVY_IMAGE_BYTES = 5 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Recognising the link
// ---------------------------------------------------------------------------

export function youTubeIdOf(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] || null;
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(embed|shorts|live|v)\/([^/?#]+)/);
      if (m) id = m[2];
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export function vimeoIdOf(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '');
  if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return null;
  const m = u.pathname.match(/(?:^|\/)(\d{6,12})(?:\/|$)/);
  return m ? m[1] : null;
}

/** 16:9, 9:16, 1:1, 4:5, 4:3 or 3:4 when the size is close to one; null otherwise. */
export function aspectOf(width: number | null | undefined, height: number | null | undefined): string | null {
  if (!width || !height || width <= 0 || height <= 0) return null;
  const r = width / height;
  const known: [string, number][] = [['16:9', 16 / 9], ['9:16', 9 / 16], ['1:1', 1], ['4:5', 4 / 5], ['4:3', 4 / 3], ['3:4', 3 / 4]];
  let best: [string, number] | null = null;
  for (const [name, v] of known) {
    const off = Math.abs(r - v) / v;
    if (off < 0.04 && (!best || off < best[1])) best = [name, off];
  }
  return best ? best[0] : null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : null);
const text = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const httpsOrNull = (v: unknown): string | null => {
  const s = text(v, 2000);
  if (!s) return null;
  try { return new URL(s).protocol === 'https:' ? s : null; } catch { return null; }
};

// ---------------------------------------------------------------------------
// Safe requests
// ---------------------------------------------------------------------------

/** Expand an IPv6 address to its 8 groups, or null if it is not one. */
function ipv6Groups(ip: string): number[] | null {
  let v = ip.toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const dotted = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
  if (dotted) {
    const o = dotted.slice(1).map(Number);
    if (o.some((n) => n > 255)) return null;
    v = v.slice(0, dotted.index) + `${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`;
  }
  const halves = v.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const all = [...head, ...Array(fill).fill('0'), ...tail];
  if (all.length !== 8 || all.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return all.map((g) => parseInt(g, 16));
}

const v4Refused = (o: number[]) => !checkFetchUrl(`https://${o.join('.')}/`).safe;

/**
 * Is a DNS answer an address we must not reach? IPv4 goes through the same
 * classifier as typed URLs. IPv6 answers are allowed only in global unicast
 * (2000::/3), minus documentation, Teredo, and 6to4 or NAT64 forms that carry
 * a refused IPv4 address; everything else (loopback, link-local, unique local,
 * multicast, mapped, unspecified) is refused. Typed IPv6 hosts are still
 * refused outright by checkFetchUrl; this is only for what a name resolves to.
 */
export function addressRefused(ip: string): boolean {
  if (!ip.includes(':')) return !checkFetchUrl(`https://${ip}/`).safe;
  const g = ipv6Groups(ip);
  if (!g) return true;
  const embedded = (hi: number, lo: number) => [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
  if (g[0] === 0x64 && g[1] === 0xff9b) return v4Refused(embedded(g[6], g[7])); // NAT64
  if (g[0] < 0x2000 || g[0] > 0x3fff) return true;                                // not global unicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true;                            // documentation
  if (g[0] === 0x2001 && g[1] === 0x0000) return true;                            // Teredo
  if (g[0] === 0x2002) return v4Refused(embedded(g[1], g[2]));                    // 6to4
  return false;
}

export interface SafeFetchDeps { fetch: Fetcher; resolve?: Resolver; timeoutMs?: number }

export type SafeFetchResult = { ok: true; res: Response; finalUrl: string } | { ok: false; reason: string; status?: number };

export async function safeFetch(url: string, method: 'GET' | 'HEAD', headers: Record<string, string>, deps: SafeFetchDeps): Promise<SafeFetchResult> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const verdict = checkFetchUrl(current);
    if (!verdict.safe || !verdict.url) return { ok: false, reason: `NowOpen will not read that address: ${verdict.detail}` };
    const u = new URL(verdict.url);
    if (u.protocol !== 'https:') return { ok: false, reason: 'Only https links can be used on the homepage.' };
    if (deps.resolve && !/^\[|^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) {
      let ips: string[] = [];
      try { ips = await deps.resolve(u.hostname); } catch { return { ok: false, reason: `Could not find ${u.hostname}.` }; }
      if (ips.length === 0) return { ok: false, reason: `Could not find ${u.hostname}.` };
      if (ips.some(addressRefused)) return { ok: false, reason: 'That address points inside a private network.' };
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), deps.timeoutMs ?? TIMEOUT_MS);
    let res: Response;
    try {
      res = await deps.fetch(verdict.url, { method, headers: { 'User-Agent': USER_AGENT, ...headers }, redirect: 'manual', signal: ctl.signal });
    } catch (e) {
      clearTimeout(timer);
      return { ok: false, reason: (e as Error)?.name === 'AbortError' ? 'The site did not answer in time.' : 'Could not reach the site.' };
    }
    clearTimeout(timer);
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return { ok: false, reason: 'The site redirected without saying where.', status: res.status };
      current = new URL(loc, verdict.url).toString();
      continue;
    }
    return { ok: true, res, finalUrl: verdict.url };
  }
  return { ok: false, reason: 'Too many redirects.' };
}

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const raw = (await res.text()).slice(0, MAX_JSON_BYTES);
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
  } catch { return null; }
}

// ---------------------------------------------------------------------------
// Resolvers
// ---------------------------------------------------------------------------

async function ingestYouTube(id: string, deps: SafeFetchDeps): Promise<IngestResult | IngestRefusal> {
  const watch = `https://www.youtube.com/watch?v=${id}`;
  const r = await safeFetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`, 'GET', { Accept: 'application/json' }, deps);
  if (!r.ok) return { ok: false, reason: r.reason };
  if (r.res.status === 401 || r.res.status === 403) return { ok: false, reason: 'The owner of this YouTube video does not allow it to be embedded on other sites.' };
  if (r.res.status === 404 || r.res.status === 400) return { ok: false, reason: 'YouTube says this video is private, removed or does not exist.' };
  if (!r.res.ok) return { ok: false, reason: `YouTube answered ${r.res.status}.` };
  const o = await readJson(r.res);
  if (!o) return { ok: false, reason: 'YouTube sent something that was not oEmbed.' };

  const notes: string[] = [];
  // The full-HD poster exists only for some videos; ask rather than assume.
  let poster = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  const max = await safeFetch(`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, 'HEAD', {}, deps);
  if (max.ok && max.res.ok) poster = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
  else notes.push('YouTube only has a smaller poster for this video. Upload a sharper one if it looks soft.');

  const width = num(o.width); const height = num(o.height);
  return {
    ok: true, media_kind: 'embed', media_provider: 'youtube', media_url: watch, poster_url: poster,
    title: text(o.title), credit: { author: text(o.author_name), author_url: httpsOrNull(o.author_url), provider: 'YouTube' },
    // YouTube's oEmbed size is the player, not the video, so only trust a portrait answer (Shorts).
    aspect: width && height && height > width ? aspectOf(width, height) : '16:9',
    width, height, duration_s: null, content_type: null, bytes: null, notes,
  };
}

async function ingestVimeo(id: string, deps: SafeFetchDeps): Promise<IngestResult | IngestRefusal> {
  const page = `https://vimeo.com/${id}`;
  const r = await safeFetch(`https://vimeo.com/api/oembed.json?width=1280&url=${encodeURIComponent(page)}`, 'GET', { Accept: 'application/json' }, deps);
  if (!r.ok) return { ok: false, reason: r.reason };
  if (r.res.status === 403) return { ok: false, reason: 'The owner of this Vimeo video does not allow it to be embedded here.' };
  if (r.res.status === 404) return { ok: false, reason: 'Vimeo says this video is private, removed or does not exist.' };
  if (!r.res.ok) return { ok: false, reason: `Vimeo answered ${r.res.status}.` };
  const o = await readJson(r.res);
  if (!o) return { ok: false, reason: 'Vimeo sent something that was not oEmbed.' };
  const width = num(o.width); const height = num(o.height);
  const poster = httpsOrNull(o.thumbnail_url);
  return {
    ok: true, media_kind: 'embed', media_provider: 'vimeo', media_url: page, poster_url: poster,
    title: text(o.title), credit: { author: text(o.author_name), author_url: httpsOrNull(o.author_url), provider: 'Vimeo' },
    aspect: aspectOf(width, height), width, height, duration_s: num(o.duration), content_type: null, bytes: null,
    notes: poster ? [] : ['Vimeo gave no poster for this video. Upload one so the slide is not blank while the player loads.'],
  };
}

async function ingestFile(url: string, deps: SafeFetchDeps): Promise<IngestResult | IngestRefusal> {
  let r = await safeFetch(url, 'HEAD', {}, deps);
  // Some servers refuse HEAD; a one-byte ranged GET returns the same headers.
  if (r.ok && (r.res.status === 405 || r.res.status === 403 || r.res.status === 501)) {
    r = await safeFetch(url, 'GET', { Range: 'bytes=0-0' }, deps);
  }
  if (!r.ok) return { ok: false, reason: r.reason };
  if (!r.res.ok) return { ok: false, reason: `The site answered ${r.res.status} for that file.` };
  try { await r.res.body?.cancel(); } catch { /* nothing to read */ }

  const type = (r.res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const range = r.res.headers.get('content-range');
  const bytes = range && /\/(\d+)$/.test(range) ? Number(range.match(/\/(\d+)$/)![1]) : num(r.res.headers.get('content-length'));
  const isImage = IMAGE_TYPES.includes(type);
  const isVideo = VIDEO_TYPES.includes(type);
  if (!isImage && !isVideo) {
    return { ok: false, reason: type.startsWith('text/html')
      ? 'That link is a web page, not an image or video file. Use a direct file link, a YouTube or Vimeo link, or upload the file.'
      : `That file type (${type || 'unknown'}) cannot be used. Use a JPEG, PNG, WebP image or an MP4 / WebM video.` };
  }
  const notes: string[] = [];
  if (isVideo && type === 'video/quicktime') notes.push('This is a .mov file. Some phones and browsers will not play it; MP4 is safer.');
  if (isVideo && bytes && bytes > HEAVY_VIDEO_BYTES) notes.push(`The video is ${Math.round(bytes / 1048576)} MB. Visitors on mobile data will wait; under 40 MB is kinder.`);
  if (isImage && bytes && bytes > HEAVY_IMAGE_BYTES) notes.push(`The image is ${Math.round(bytes / 1048576)} MB. Under 5 MB loads much faster.`);
  if (isVideo) notes.push('Add a poster image (or capture a frame) so the slide is not blank while the video loads.');

  let host = '';
  try { host = new URL(r.finalUrl).hostname; } catch { /* checked already */ }
  return {
    ok: true, media_kind: isVideo ? 'video' : 'image', media_provider: 'file', media_url: r.finalUrl,
    poster_url: null, title: null, credit: host && !/\.supabase\.co$/.test(host) ? { author: null, author_url: null, provider: host } : null,
    aspect: null, width: null, height: null, duration_s: null, content_type: type, bytes, notes,
  };
}

/** What a pasted link is, and what a homepage slide needs from it. */
export async function ingestLink(raw: string, deps: SafeFetchDeps): Promise<IngestResult | IngestRefusal> {
  const url = String(raw ?? '').trim();
  if (!url) return { ok: false, reason: 'Paste a link first.' };
  if (url.length > 2000) return { ok: false, reason: 'That link is too long.' };
  const yt = youTubeIdOf(url);
  if (yt) return ingestYouTube(yt, deps);
  const vm = vimeoIdOf(url);
  if (vm) return ingestVimeo(vm, deps);
  const verdict = checkFetchUrl(url);
  if (!verdict.safe) return { ok: false, reason: `NowOpen will not read that address: ${verdict.detail}` };
  if (!url.startsWith('https://')) return { ok: false, reason: 'Only https links can be used on the homepage.' };
  return ingestFile(url, deps);
}
