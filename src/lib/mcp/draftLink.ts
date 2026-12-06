/**
 * Draft links: how an AI assistant prepares an action on NowOpen Africa
 * without ever being able to perform it.
 *
 * The MCP server returns a normal NowOpen URL with the draft in its fragment
 * (`#draft=enquiry&message=...`). The page reads the fragment, opens its own
 * form pre-filled, and removes the fragment from the address bar. The person
 * reads it, adds their own contact details and presses Send while signed in
 * (or not) as usual. Nothing is sent by the assistant or by the MCP server.
 *
 * Why the fragment: browsers never send it to a server, so a draft does not
 * reach request logs, analytics or a referrer header. Even so, drafts never
 * carry contact details: the server removes email addresses and phone
 * numbers, and the forms ask for them separately.
 *
 * Everything read from a fragment is untrusted text from whoever made the
 * link. It is capped, stripped of control characters and only ever placed in
 * form fields the person can see and edit before anything is submitted.
 *
 * Import-free on purpose: used by the browser pages and by the MCP server.
 */

export const DRAFT_MESSAGE_MAX = 1000;
export const DRAFT_FIELD_MAX = 100;

export type Draft =
  | { kind: 'enquiry'; message: string }
  | { kind: 'claim' }
  | { kind: 'listing'; name?: string; category?: string; city?: string; country?: string };

// Control characters, zero-width marks and bidi overrides (which can make text read differently from what it says).
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Plain text, no control or bidi characters, at most `max` characters. Keeps line breaks when `multiline`. */
export function cleanDraftText(value: unknown, max: number, multiline = false): string {
  if (typeof value !== 'string') return '';
  let s = value.replace(/\r\n?/g, '\n').replace(CONTROL, '');
  s = multiline ? s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ');
  return s.trim().slice(0, max).trim();
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// A run of digits with the usual separators. Nine digits or more is a phone
// number in every African numbering plan; dates and prices stay below that.
const PHONE_RUN = /\+?\d[\d\s().-]{6,}\d/g;

/** Removes email addresses and phone numbers. Reports whether anything was removed. */
export function removeContactDetails(text: string): { text: string; removed: boolean } {
  let removed = false;
  const out = text
    .replace(EMAIL, () => { removed = true; return '[removed]'; })
    .replace(PHONE_RUN, (m) => {
      if (m.replace(/\D/g, '').length < 9) return m;
      removed = true;
      return '[removed]';
    });
  return { text: out, removed };
}

/** The fragment for a draft, starting with '#'. Values are cleaned again here. */
export function draftFragment(d: Draft): string {
  const p = new URLSearchParams();
  p.set('draft', d.kind);
  if (d.kind === 'enquiry') p.set('message', cleanDraftText(d.message, DRAFT_MESSAGE_MAX, true));
  if (d.kind === 'listing') {
    for (const k of ['name', 'category', 'city', 'country'] as const) {
      const v = cleanDraftText(d[k], DRAFT_FIELD_MAX);
      if (v) p.set(k, v);
    }
  }
  return `#${p.toString()}`;
}

/** Reads a draft from a location hash. Null for anything that is not a well-formed draft. */
export function readDraft(hash: string | null | undefined): Draft | null {
  if (!hash || !hash.startsWith('#draft=')) return null;
  // A hostile link can be long; nothing legitimate is.
  if (hash.length > 8000) return null;
  let p: URLSearchParams;
  try { p = new URLSearchParams(hash.slice(1)); } catch { return null; }
  switch (p.get('draft')) {
    case 'enquiry': {
      // Contact details are removed on this side too: a link can be made by hand.
      const message = removeContactDetails(cleanDraftText(p.get('message'), DRAFT_MESSAGE_MAX, true)).text;
      return message ? { kind: 'enquiry', message } : null;
    }
    case 'claim':
      return { kind: 'claim' };
    case 'listing': {
      const d: Draft = { kind: 'listing' };
      for (const k of ['name', 'category', 'city', 'country'] as const) {
        const v = cleanDraftText(p.get(k), DRAFT_FIELD_MAX);
        if (v) d[k] = v;
      }
      return d;
    }
    default:
      return null;
  }
}

/** The draft in the current address, if any. Pure: does not change the URL. */
export function currentDraft(): Draft | null {
  if (typeof window === 'undefined') return null;
  return readDraft(window.location.hash);
}

/** Removes a draft fragment from the address bar so a reload or a shared link does not reopen it. */
export function clearDraftFromUrl(): void {
  if (typeof window === 'undefined' || !window.location.hash.startsWith('#draft=')) return;
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, '', pathname + search);
}
