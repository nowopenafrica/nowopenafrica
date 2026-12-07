/**
 * Display-time tidying for text written elsewhere (Premium refinement, 2026-12-07).
 *
 * Most descriptions arrive from an Instagram bio or a public register:
 * emoji runs, ALL CAPS, "SEND US A DM", phone numbers that the card already
 * shows on its own line. Printed as-is in two clamped lines on a card, they
 * make the directory look unedited.
 *
 * These functions change what is SHOWN, never what is stored: the profile
 * page, the owner's editor and the database keep the original words. They
 * only remove decoration and duplication. They never invent, reword or
 * summarise what a business said about itself.
 */

// Pictographs, plus the joiners and modifiers that build them into one glyph
// (ZWJ, variation selectors, keycap, skin tones, regional-indicator flags).
const EMOJI_CLASS = '[\\p{Extended_Pictographic}\\u{1F1E6}-\\u{1F1FF}\\u{1F3FB}-\\u{1F3FF}\\u200D\\uFE0E\\uFE0F\\u20E3]';
// The class lists joiners and modifiers on purpose: each code point is removed
// on its own, so a split ZWJ sequence is the intended result, not a mistake.
// eslint-disable-next-line no-misleading-character-class
const EMOJI = new RegExp(EMOJI_CLASS, 'gu');
// A run standing alone between two phrases ("visuals [emoji] [emoji] short films")
// was the writer's separator, so it becomes one; emoji glued to a word just go.
// eslint-disable-next-line no-misleading-character-class
const EMOJI_SEPARATOR = new RegExp(`\\s+(?:${EMOJI_CLASS}+\\s*)+\\s(?=\\S)`, 'gu');

// A phone number: 9+ digits, allowing spaces, dashes, dots and a leading +,
// with the contact label people put before it ("Whatsapp/Call :", "Tel:").
const PHONE = /(?:\b(?:whats\s?app|call|tel|phone|mobile|contact)\b[\s/&:,.-]*(?:\b(?:whats\s?app|call|tel|phone|mobile)\b[\s/&:,.-]*)*)?\+?\(?\d[\d\s().-]{7,}\d/giu;

/** Mostly capitals, and long enough that it is shouting rather than an acronym. */
function isShouting(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length < 12) return false;
  const upper = letters.filter((c) => c !== c.toLowerCase() && c === c.toUpperCase()).length;
  return upper / letters.length > 0.7;
}

/** "PORTRAITS AND WEDDINGS. FOR BOOKINGS" -> "Portraits and weddings. For bookings" */
function toSentenceCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/(^|[.!?]\s+|\n\s*)(\p{L})/gu, (_m, lead: string, ch: string) => lead + ch.toUpperCase());
}

/**
 * A business description, tidied for a card. Returns '' when nothing worth
 * showing is left, so the caller can drop the line rather than print noise.
 */
export function cleanBio(raw: string | null | undefined): string {
  if (!raw) return '';
  let t = raw
    .replace(EMOJI_SEPARATOR, ' · ')
    .replace(EMOJI, ' ')
    .replace(PHONE, ' ')
    // Bio separators ("PORTRAITS~WEDDINGS", "a | b | c", "*", "•") become a gentle middle dot.
    .replace(/\s*(?:[~|•*]+|\s-{2,}\s)\s*/g, ' · ');
  if (isShouting(t)) t = toSentenceCase(t);
  return t
    .replace(/\s+/g, ' ')
    // Separators left dangling where a removed item used to be.
    .replace(/(?:\s*·\s*){2,}/g, ' · ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/[:,;·\s-]+$/u, '')
    .replace(/^[:,;·\s.-]+/u, '')
    .trim();
}

const OWN_HOSTS = /^(?:www\.)?(?:nowopenafrica\.com|nowopen\.com\.ng)$/i;

/**
 * "hrewards.com/de/steigenberger-hotel-el-tahrir-cairo" -> "hrewards.com".
 * A NowOpen address keeps its path, because there the path IS the business.
 */
export function displayHost(label: string | null | undefined): string | null {
  if (!label) return null;
  const bare = label.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!bare) return null;
  const host = bare.split(/[/?#]/)[0];
  return OWN_HOSTS.test(host) ? bare : host.replace(/^www\./i, '');
}
