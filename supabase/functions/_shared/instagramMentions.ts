/**
 * @handles a business's own post mentions: leads for the Instagram Autopilot.
 *
 * Businesses tag their suppliers, collaborators, venues and neighbours. Those
 * mentions are the one way to find new Instagram businesses through the
 * official API, which has no search: every handle found here is still checked
 * as a real Business account (business_discovery) before anything is filed.
 *
 * Import-free; tested with vitest.
 */
const MENTION = /(?:^|[^A-Za-z0-9_.@/])@([A-Za-z0-9._]{2,30})/g;

/** Accounts that are never a lead: platforms, ourselves, and generic words. */
const NEVER = new Set([
  'nowopenafrica', 'instagram', 'facebook', 'meta', 'whatsapp', 'tiktok', 'youtube', 'twitter', 'x', 'threads',
  'gmail', 'yahoo', 'outlook', 'hotmail', 'icloud', 'linktree', 'linktr.ee',
]);

export function mentionedHandles(caption: string, self: string | null = null, max = 10): string[] {
  const out: string[] = [];
  const own = (self ?? '').toLowerCase();
  for (const m of String(caption ?? '').matchAll(MENTION)) {
    const h = m[1].toLowerCase().replace(/[.]+$/, '');
    if (h.length < 3 || h === own || NEVER.has(h) || /^\d+$/.test(h) || /\.\./.test(h) || h.startsWith('.')) continue;
    // "email me @ name@domain.com" is an address, not a handle.
    if (/\.(com|ng|net|org|co|io)$/.test(h)) continue;
    if (!out.includes(h)) out.push(h);
    if (out.length >= max) break;
  }
  return out;
}
