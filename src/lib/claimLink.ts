import { draftFragment } from './mcp/draftLink';

/**
 * Where a claim invitation's link should take its reader.
 *
 * The server returns the public path of the business the message was about
 * (claimreach_resolve_claim_link). Anything else is refused here too, so a
 * bad or tampered response can never send someone off the site: only a path
 * on this site, under one of the two business-profile routes, is accepted.
 *
 * The profile opens with the claim form ready (#draft=claim), the same
 * fragment an AI assistant's claim link uses.
 */
const PROFILE_PATH = /^\/(business\/[A-Za-z0-9._-]{1,200}|businesses\/[0-9a-f-]{36})$/;

export function claimLinkTarget(path: unknown): string | null {
  if (typeof path !== 'string' || !PROFILE_PATH.test(path)) return null;
  return `${path}${draftFragment({ kind: 'claim' })}`;
}
