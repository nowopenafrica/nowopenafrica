/**
 * Rules for the bg-segment Worker, kept pure so they are tested in Node.
 *
 * The Worker fetches a picture and returns it with the background removed by
 * Cloudflare Images (`segment: "foreground"`, BiRefNet, MIT). Without these
 * rules it would be a free image proxy for anyone who found the URL, billed
 * to our account. So: a shared secret on every call, https only, and only
 * the two places our edge function ever sends pictures from.
 */

export const DEFAULT_HOSTS = ['wvayqqfqqocwjripugnb.supabase.co', 'images.pexels.com'];
export const MAX_OUTPUT_SIDE = 2048;

export function allowedHosts(env: string | undefined): string[] {
  const list = (env ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  return list.length ? list : DEFAULT_HOSTS;
}

export function checkUrl(raw: unknown, hosts: string[]): { ok: true; url: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string' || raw.length > 2000) return { ok: false, reason: 'url missing or too long' };
  let u: URL;
  try { u = new URL(raw); } catch { return { ok: false, reason: 'not a url' }; }
  if (u.protocol !== 'https:') return { ok: false, reason: 'https only' };
  if (u.username || u.password) return { ok: false, reason: 'no credentials in url' };
  if (u.port) return { ok: false, reason: 'no custom port' };
  if (!hosts.includes(u.hostname.toLowerCase())) return { ok: false, reason: 'host not allowed' };
  return { ok: true, url: u.toString() };
}

/** Constant-time comparison; a short or missing secret never matches. */
export function keyMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected || expected.length < 32 || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
