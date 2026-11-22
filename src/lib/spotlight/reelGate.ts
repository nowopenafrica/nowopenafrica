/**
 * The quality gate an automatically rendered reel must pass before it goes to
 * Brand Social. No person watches these before they become drafts, so the gate
 * refuses anything that would embarrass a business on the timeline:
 *   - placeholder text drawn into the frames ([brackets], {{tokens}}, lorem ipsum);
 *   - contacts that look garbled (a phone or WhatsApp number with more than 15
 *     digits, which is two numbers run together, or fewer than 7; an email
 *     that is not an address);
 *   - no picture or video of the business at all.
 *
 * "Drawn text" is the visible text of the three canvases the MP4 is made from
 * (cover, details page, end card), so the gate checks what viewers will read,
 * not just what the record holds.
 */
import { factText, heroOf, type MediaItem, type SpotlightProject } from './types';

export interface GateInput {
  project: SpotlightProject;
  /** innerText of each canvas the reel is built from. */
  drawnText: string[];
  /** Playable Instagram videos matched for this spotlight (their own video). */
  liveVideoCount?: number;
}

export interface GateResult { ok: boolean; reasons: string[] }

/** E.164 allows at most 15 digits; a real local number has at least 7. */
const MAX_DIGITS = 15;
const MIN_DIGITS = 7;
/** Longest single word a name may have before the end card cuts it off. */
const MAX_NAME_WORD = 22;
/** A printed website longer than this with a path is a page link. */
const MAX_SITE_CHARS = 40;

const PLACEHOLDER_RES: Array<[RegExp, string]> = [
  [/\[[^\]\n]{0,120}\]/, 'square-bracket placeholder'],
  [/[[\]]/, 'a stray square bracket'],
  [/\{\{[^}]*\}\}/, 'template token'],
  [/lorem ipsum/i, 'lorem ipsum filler'],
  [/\b(?:TBD|TBC|XXX+|placeholder)\b/i, 'placeholder word'],
];

const digitsOf = (s: string) => s.replace(/\D/g, '');
const short = (s: string) => (s.length > 60 ? `${s.slice(0, 57)}…` : s);

/** Runs of digits (with the spaces, dashes and brackets phone numbers use) in free text. */
export function numberRuns(text: string): string[] {
  return (text.match(/\+?\d[\d \t().-]{5,}\d/g) ?? []).map((m) => m.trim());
}

export function phoneProblem(label: string, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const d = digitsOf(v);
  if (d.length > MAX_DIGITS) return `${label} "${short(v)}" has ${d.length} digits (two numbers run together?)`;
  if (d.length < MIN_DIGITS) return `${label} "${short(v)}" is too short to be a phone number`;
  if (/[a-z]/i.test(v.replace(/^tel:/i, '').replace(/\b(ext|x)\.?\s*\d+$/i, ''))) return `${label} "${short(v)}" has letters in it`;
  return null;
}

/**
 * The media a still is drawn from: no video (a <video> captures as a black
 * frame), so the hero photo, a gallery photo or a video's poster frame leads.
 * Null when no photo is left, and the still cannot be made.
 */
export function stillMedia(media: MediaItem[]): MediaItem[] | null {
  const photos = media.filter((m) => m.kind !== 'video');
  return heroOf(photos) ? photos : null;
}

export function reelGate({ project, drawnText, liveVideoCount = 0 }: GateInput): GateResult {
  const reasons: string[] = [];
  const text = drawnText.join('\n');

  for (const [re, what] of PLACEHOLDER_RES) {
    const m = text.match(re);
    if (m) { reasons.push(`The frames show a ${what}: "${short(m[0])}"`); break; }
  }

  const phone = phoneProblem('Phone', factText(project.facts, 'phone'));
  if (phone) reasons.push(phone);
  const wa = phoneProblem('WhatsApp', factText(project.facts, 'whatsapp'));
  if (wa) reasons.push(wa);
  const email = factText(project.facts, 'email').trim();
  if (email && !/^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i.test(email.replace(/^mailto:/i, ''))) {
    reasons.push(`Email "${short(email)}" is not a single address`);
  }
  // A garbled number can also arrive through the bio or the copy.
  if (!phone && !wa) {
    const long = numberRuns(text).find((r) => digitsOf(r).length > MAX_DIGITS);
    if (long) reasons.push(`The frames show a number with ${digitsOf(long).length} digits: "${short(long)}"`);
  }

  // The end card sets the name large on one line; a word this long cannot wrap
  // and is cut off ("EcoleHassaniadesTravauxPublics").
  const name = factText(project.facts, 'name') || project.title;
  const longWord = name.split(/\s+/).find((w) => w.length > MAX_NAME_WORD);
  if (longWord) reasons.push(`The name "${short(name)}" has a ${longWord.length}-letter word that will be cut off; write it with spaces`);

  // The details page and end card print the website; a deep page link reads as noise.
  const site = factText(project.facts, 'website').trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
  if (site.length > MAX_SITE_CHARS && site.includes('/')) reasons.push(`Website "${short(site)}" is a page link, not the business's home page`);

  const pictures = project.media.filter((m) => m.role !== 'logo' && (m.kind === 'image' || m.kind === 'video'));
  if (!pictures.length && liveVideoCount === 0) reasons.push('No picture or video of the business to show');

  return { ok: reasons.length === 0, reasons };
}
