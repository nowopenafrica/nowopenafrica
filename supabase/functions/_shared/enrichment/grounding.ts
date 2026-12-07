// Grounding: does the page we fetched actually say what the model claims?
//
// WHY THIS EXISTS (measured 2026-12-07 on the live database)
//
// The website extractor had recorded 377 descriptions, 290 service areas, 328
// services and ~1,900 other facts from businesses' own websites — and turned
// NONE of them into a profile change. Every observation carried a flat
// confidence of 30 whatever its support, the executor read the owner/platform
// auto-apply bar (80) as the bar for even *proposing*, and so all of it sat as
// evidence nobody would ever see. Meanwhile 14,276 of 14,841 public listings
// show a description under 80 characters ("library", "university in Tanzania").
//
// A flat 30 was the honest number while nothing checked the model's homework:
// `supported_by` was accepted if it was three characters long. A model can
// invent a quote as easily as a fact, and a page can carry text written to
// steer a model. So before any observation is trusted, this module checks it
// against the page text we fetched ourselves:
//
//   1. the quote must appear on the page (after normalising case, whitespace,
//      quotes and dashes) — otherwise the value is treated as made up;
//   2. the value's content words must be covered by the page — a "summary"
//      that adds claims the page never makes is downgraded;
//   3. the business's name must appear on the page — a parked domain, a
//      resold domain or a wrong website does not get to speak for it;
//   4. the value must be a sensible size for its field.
//
// Confidence is then derived from evidence, never from a model's opinion of
// itself (spec §10): an official-site fact that passes every check is HIGH,
// one whose page does not name the business is MEDIUM-LOW, and an
// unverifiable quote is zero.

import type { ExtractObservation } from './schema.ts';

/** The official website, quote verified, value covered, name on page. */
export const CONFIDENCE_OFFICIAL_VERIFIED = 75;
/** Quote verified but the page never names the business, or the value adds
 *  words the page does not contain. Proposed for review, never auto-applied. */
export const CONFIDENCE_VERIFIED_WEAK = 40;
/** A secondary source (not the business's own site) with a verified quote. */
export const CONFIDENCE_SECONDARY_VERIFIED = 55;

/** Minimum share of the value's content words that must appear on the page. */
export const VALUE_COVERAGE_FLOOR = 0.7;

/** Sensible lengths per field. Outside them the value is not proposed. */
export const FIELD_LENGTH: Record<string, [number, number]> = {
  description: [40, 700],
  about: [60, 1500],
  tagline: [8, 120],
  business_type: [3, 80],
  service_area: [3, 160],
  employees: [1, 40],
};

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'our', 'your', 'you',
  'has', 'have', 'was', 'were', 'will', 'its', 'their', 'they', 'them', 'into',
  'about', 'also', 'more', 'than', 'such', 'over', 'which', 'who', 'what', 'all',
  'any', 'can', 'not', 'but', 'out', 'is', 'in', 'of', 'to', 'a', 'an', 'on', 'at',
  'by', 'or', 'as', 'be', 'we', 'it', 'us', 'ltd', 'limited', 'plc', 'inc', 'company',
]);

/** Lower-case, unify quotes/dashes/whitespace, strip punctuation at word edges. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/&amp;/g, '&')
    .replace(/[^\p{L}\p{N}'&\- ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Content words: 3+ letters, not a stopword. */
export function contentWords(text: string): string[] {
  return normalizeForMatch(text)
    .split(' ')
    .map((w) => w.replace(/^['-]+|['-]+$/g, ''))
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

/**
 * Is the quote on the page? Exact normalised substring, or — for a long quote
 * a model trimmed or re-punctuated — every 6-word window but at most one found.
 */
export function quoteOnPage(quote: string, page: string): boolean {
  const q = normalizeForMatch(quote);
  const p = normalizeForMatch(page);
  if (q.length < 12 || !p) return false;
  if (p.includes(q)) return true;
  const words = q.split(' ');
  if (words.length < 12) return false;
  // Non-overlapping 5-word windows, so one changed word costs one window.
  // Allow a quarter of them (at least one) to miss.
  const windows: string[] = [];
  for (let i = 0; i + 5 <= words.length; i += 5) windows.push(words.slice(i, i + 5).join(' '));
  const missing = windows.filter((w) => !p.includes(w)).length;
  return windows.length > 0 && missing <= Math.max(1, Math.floor(windows.length / 4));
}

/** Share of the value's content words that appear anywhere on the page. */
export function valueCoverage(value: string, page: string): number {
  const words = contentWords(value);
  if (!words.length) return 0;
  const pageWords = new Set(contentWords(page));
  // Light stemming so "services"/"service", "delivers"/"delivery" agree.
  const stem = (w: string) => w.replace(/(ing|ers|er|es|s|ed|y)$/u, '');
  const pageStems = new Set([...pageWords].map(stem));
  const hit = words.filter((w) => pageWords.has(w) || pageStems.has(stem(w))).length;
  return hit / words.length;
}

/**
 * Does the page name the business? Every distinctive word of the name (the
 * name minus stopwords and legal suffixes) must occur on the page; a one-word
 * name must occur as a whole word.
 */
export function nameOnPage(name: string, page: string): boolean {
  const words = contentWords(name);
  if (!words.length) return false;
  const p = ` ${normalizeForMatch(page)} `;
  return words.every((w) => p.includes(` ${w} `) || p.includes(` ${w}'`) || p.includes(`${w}.`));
}

export interface GroundingContext {
  /** The text of the page the model read, as we fetched it. */
  pageText: string;
  businessName: string;
  /** True when the page is the website stored on the business record. */
  officialSite: boolean;
}

export interface GroundedObservation extends ExtractObservation {
  /** Why the confidence is what it is, for the job notes and the reviewer. */
  grounding: string;
}

/**
 * Re-score observations against the page. Pure; never adds a field, only keeps,
 * downgrades or zeroes what the validator already accepted.
 */
export function groundObservations(
  observations: ExtractObservation[],
  ctx: GroundingContext,
): GroundedObservation[] {
  const page = ctx.pageText ?? '';
  const namedOnPage = page ? nameOnPage(ctx.businessName, page) : false;

  return observations.map((obs): GroundedObservation => {
    if (obs.probablyMadeUp || !obs.quote) {
      return { ...obs, confidence: 0, grounding: 'no quote: treated as not stated by the source' };
    }
    if (!page) {
      // Nothing to check against: keep the validator's weak score.
      return { ...obs, grounding: 'page text unavailable: unverified' };
    }
    if (!quoteOnPage(obs.quote, page)) {
      return {
        ...obs,
        confidence: 0,
        method: 'ai_inferred',
        probablyMadeUp: true,
        grounding: 'quote not found on the page: treated as made up',
      };
    }
    const bounds = FIELD_LENGTH[obs.field];
    if (bounds && (obs.value.length < bounds[0] || obs.value.length > bounds[1])) {
      return {
        ...obs,
        confidence: Math.min(obs.confidence, 20),
        grounding: `length ${obs.value.length} outside ${bounds[0]}-${bounds[1]} for ${obs.field}`,
      };
    }
    const coverage = valueCoverage(obs.value, page);
    if (coverage < VALUE_COVERAGE_FLOOR) {
      return {
        ...obs,
        confidence: CONFIDENCE_VERIFIED_WEAK,
        grounding: `quote verified, but only ${Math.round(coverage * 100)}% of the value's words are on the page`,
      };
    }
    if (!namedOnPage) {
      return {
        ...obs,
        confidence: CONFIDENCE_VERIFIED_WEAK,
        grounding: 'quote verified, but the page never names the business',
      };
    }
    return {
      ...obs,
      confidence: ctx.officialSite ? CONFIDENCE_OFFICIAL_VERIFIED : CONFIDENCE_SECONDARY_VERIFIED,
      grounding: ctx.officialSite
        ? 'quote verified on the business\'s own website, which names it'
        : 'quote verified on a secondary source that names the business',
    };
  });
}
