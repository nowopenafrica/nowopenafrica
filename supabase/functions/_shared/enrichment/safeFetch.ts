// Fetching a business's website, safely and politely.
//
// THREE THINGS THE OLD fetchPageText GOT WRONG (measured 2026-12-07):
//
//  - `await res.text()` sat OUTSIDE the try. A site that sends a broken
//    compressed body throws "Invalid gzip header" while the body is read, and
//    that threw out of the whole job: 1,647 enrichment jobs failed this way.
//  - No timeout. One slow site held a worker until the edge wall clock killed
//    it, which the sweeper later reports as "worker did not finish" (400 jobs).
//  - No address check. `website` comes from imports, admins and public
//    submissions; a value like http://169.254.169.254/ or http://localhost
//    would have been fetched from inside our infrastructure (SSRF).
//
// It also now reads robots.txt and stays away from a site that asks every
// crawler to (Disallow: / for *), and caps how much it downloads.

const USER_AGENT = 'NowOpenAfricaBusinessIntelligence/0.2 (+https://www.nowopenafrica.com/ai-connect)';
const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;

/** Hosts we never fetch, whatever the scheme. */
const BLOCKED_HOSTS = /^(localhost|localhost\.localdomain|ip6-localhost|metadata|metadata\.google\.internal|instance-data)$|\.(local|localhost|internal|lan|home|corp|intranet)$/i;

function ipv4Private(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127) // carrier-grade NAT
    || (a === 169 && b === 254) // link-local, cloud metadata
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0)
    || (a === 198 && (b === 18 || b === 19));
}

function ipv6Private(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!h.includes(':')) return false;
  if (h === '::' || h === '::1') return true;
  if (/^f[cd]/.test(h) || /^fe[89ab]/.test(h)) return true; // ULA, link-local
  // IPv4-mapped and -compatible forms (URL normalises ::ffff:127.0.0.1 to
  // ::ffff:7f00:1). A business website has no reason to be one; refuse them all.
  if (/^::(ffff:)?[0-9a-f.:]+$/.test(h)) return true;
  return false;
}

/** Is this an http(s) URL on a public host? Pure, so it is tested directly. */
export function isSafePublicUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  if (u.username || u.password) return false;
  if (u.port && !['80', '443', '8080', '8443'].includes(u.port)) return false;
  const host = u.hostname;
  if (!host || BLOCKED_HOSTS.test(host)) return false;
  if (ipv4Private(host) || ipv6Private(host)) return false;
  // A bare integer or hex host ("2130706433", "0x7f000001") is an IP in disguise.
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return false;
  if (!host.includes('.') && !host.includes(':')) return false;
  return true;
}

/**
 * Does robots.txt ask every crawler (or us) to stay off the whole site?
 * Deliberately narrow: we read one page, the home page, so only a blanket
 * `Disallow: /` matters. Unreachable robots.txt means no objection.
 */
export function robotsDisallowsAll(robots: string, agent = 'NowOpenAfricaBusinessIntelligence'): boolean {
  let applies = false;
  let inGroupHeader = false;
  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    if (!line) continue;
    const [k, ...rest] = line.split(':');
    const key = k.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') {
      if (!inGroupHeader) applies = false;
      inGroupHeader = true;
      if (value === '*' || value.toLowerCase() === agent.toLowerCase()) applies = true;
      continue;
    }
    inGroupHeader = false;
    if (applies && key === 'disallow' && value === '/') return true;
  }
  return false;
}

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, {
      redirect: 'manual',
      signal: ctrl.signal,
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' },
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Follow up to MAX_REDIRECTS, re-checking every hop. */
export async function safeGet(url: string, ms: number): Promise<Response | null> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isSafePublicUrl(current)) return null;
    const res = await fetchWithTimeout(current, ms);
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location');
      try { await res.body?.cancel(); } catch { /* ignore */ }
      if (!next) return null;
      current = new URL(next, current).toString();
      continue;
    }
    return res;
  }
  return null;
}

async function readCapped(res: Response): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.byteLength;
  }
  try { await reader.cancel(); } catch { /* ignore */ }
  const buf = new Uint8Array(Math.min(total, MAX_BYTES));
  let off = 0;
  for (const c of chunks) {
    const take = Math.min(c.byteLength, buf.byteLength - off);
    buf.set(c.subarray(0, take), off);
    off += take;
    if (off >= buf.byteLength) break;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(buf);
}

/** Strip a page to readable text. Pure. */
export function htmlToText(html: string, max = 12000): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export type PageFetch =
  | { ok: true; text: string; html: string; finalUrl: string }
  | { ok: false; reason: string };

/**
 * Fetch a business's home page as text. Never throws: every failure is a
 * reason, and costs this business its page text, never the batch.
 */
export async function fetchBusinessPage(url: string, timeoutMs = 12000, maxHtml = 200_000): Promise<PageFetch> {
  if (!isSafePublicUrl(url)) return { ok: false, reason: 'blocked: not a public http(s) address' };
  try {
    const origin = new URL(url).origin;
    try {
      const robots = await safeGet(`${origin}/robots.txt`, 5000);
      if (robots && robots.ok) {
        const body = await readCapped(robots);
        if (robotsDisallowsAll(body)) return { ok: false, reason: 'robots.txt disallows crawling' };
      } else {
        try { await robots?.body?.cancel(); } catch { /* ignore */ }
      }
    } catch { /* robots unreachable: no objection */ }

    const res = await safeGet(url, timeoutMs);
    if (!res) return { ok: false, reason: 'blocked or too many redirects' };
    if (!res.ok) {
      try { await res.body?.cancel(); } catch { /* ignore */ }
      return { ok: false, reason: `http ${res.status}` };
    }
    const type = res.headers.get('content-type') ?? '';
    if (type && !/html|text\/plain|xml/i.test(type)) {
      try { await res.body?.cancel(); } catch { /* ignore */ }
      return { ok: false, reason: `not a web page (${type.split(';')[0]})` };
    }
    const html = await readCapped(res);
    return { ok: true, text: htmlToText(html), html: html.slice(0, maxHtml), finalUrl: res.url || url };
  } catch (err) {
    return { ok: false, reason: `fetch failed: ${String((err as Error)?.message ?? err).slice(0, 120)}` };
  }
}
