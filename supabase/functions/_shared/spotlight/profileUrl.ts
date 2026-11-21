/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/profileUrl.ts by scripts/sync-spotlight-edge.mjs.
 * Edit the source and run `npm run sync:spotlight-edge`; `npm run verify`
 * fails if this file and its source have drifted.
 */

/**
 * The public, always-live profile URL a printed or shared asset points to.
 *
 * Import-free on purpose: the Spotlight builder runs in the browser AND in the
 * edge functions (scripts/sync-spotlight-edge.mjs copies it), and the rest of
 * lib/studio.ts pulls in browser-only modules.
 *
 * Brand materials always show the production brand domain (never localhost or
 * a preview URL) so a printed QR or card points at the real live profile.
 */
export const BRAND_ORIGIN = 'https://www.nowopenafrica.com';

/** nowopenafrica.com/<brandname>, else the id route. */
export function profileUrl(business: { id: string; username?: string | null }): string {
  return business.username ? `${BRAND_ORIGIN}/${business.username}` : `${BRAND_ORIGIN}/businesses/${business.id}`;
}
