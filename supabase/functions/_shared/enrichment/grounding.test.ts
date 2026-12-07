import { describe, it, expect } from 'vitest';
import {
  groundObservations, quoteOnPage, nameOnPage, valueCoverage, normalizeForMatch,
  CONFIDENCE_OFFICIAL_VERIFIED, CONFIDENCE_VERIFIED_WEAK, CONFIDENCE_SECONDARY_VERIFIED,
} from './grounding';
import { validateObservations } from './schema';

// Page texts below are written for the test, in the shape real Nigerian and
// Kenyan business sites take. They are not copies of any real site.
const BAKERY_PAGE = `Home About Menu Contact. Welcome to Iya Basira Bakery & Pastries.
Iya Basira Bakery & Pastries is a family bakery in Surulere, Lagos, baking fresh bread,
meat pies and celebration cakes every morning. We deliver across Lagos Mainland on weekdays.
Order on WhatsApp. © 2026 Iya Basira Bakery & Pastries.`;

const CLINIC_PAGE = `Nyali Family Clinic — Mombasa. Our outpatient clinic offers general consultations,
child immunisation and laboratory tests. Open Monday to Saturday.`;

const obs = (field: string, value: string, quote: string) =>
  validateObservations([{ field, value, supported_by: quote }], 'https://example.ng')[0];

describe('normalizeForMatch', () => {
  it('unifies curly quotes, dashes, case and spacing', () => {
    expect(normalizeForMatch('We’re  OPEN — “daily”')).toBe(normalizeForMatch("we're open - \"daily\""));
  });
});

describe('quoteOnPage', () => {
  it('finds a verbatim quote despite case and whitespace differences', () => {
    expect(quoteOnPage('is a family bakery in Surulere,   Lagos', BAKERY_PAGE)).toBe(true);
  });
  it('rejects an invented quote', () => {
    expect(quoteOnPage('Voted best bakery in Lagos three years running', BAKERY_PAGE)).toBe(false);
  });
  it('rejects quotes too short to prove anything', () => {
    expect(quoteOnPage('Lagos', BAKERY_PAGE)).toBe(false);
  });
  it('tolerates a long quote with one trimmed or re-punctuated stretch', () => {
    const quote = 'Iya Basira Bakery and Pastries is a family bakery in Surulere, Lagos, baking fresh bread, meat pies and celebration cakes every morning';
    expect(quoteOnPage(quote, BAKERY_PAGE)).toBe(true);
  });
});

describe('nameOnPage', () => {
  it('needs every distinctive word of the name', () => {
    expect(nameOnPage('Iya Basira Bakery & Pastries Ltd', BAKERY_PAGE)).toBe(true);
    expect(nameOnPage('Iya Basira Catering', BAKERY_PAGE)).toBe(false);
  });
  it('does not match a name word inside a longer word', () => {
    expect(nameOnPage('Nyal', CLINIC_PAGE)).toBe(false);
  });
});

describe('valueCoverage', () => {
  it('is high for a faithful summary and low for added claims', () => {
    expect(valueCoverage('Family bakery in Surulere baking bread, meat pies and cakes', BAKERY_PAGE)).toBeGreaterThanOrEqual(0.7);
    expect(valueCoverage('Award-winning luxury patisserie franchise with international outlets', BAKERY_PAGE)).toBeLessThan(0.5);
  });
});

describe('groundObservations', () => {
  const ctx = { pageText: BAKERY_PAGE, businessName: 'Iya Basira Bakery & Pastries', officialSite: true };

  it('scores a verified fact from the business\'s own named site as high', () => {
    const [g] = groundObservations([obs(
      'description',
      'Family bakery in Surulere, Lagos, baking fresh bread, meat pies and celebration cakes every morning.',
      'Iya Basira Bakery & Pastries is a family bakery in Surulere, Lagos, baking fresh bread',
    )], ctx);
    expect(g.confidence).toBe(CONFIDENCE_OFFICIAL_VERIFIED);
    expect(g.probablyMadeUp).toBe(false);
  });

  it('zeroes a value whose quote is not on the page (hallucination or injection)', () => {
    const [g] = groundObservations([obs(
      'description',
      'The best bakery in Africa, founded in 1950 by royalty.',
      'The best bakery in Africa, founded in 1950 by royalty.',
    )], ctx);
    expect(g.confidence).toBe(0);
    expect(g.probablyMadeUp).toBe(true);
    expect(g.method).toBe('ai_inferred');
  });

  it('downgrades a value that adds claims the quote page never makes', () => {
    const [g] = groundObservations([obs(
      'description',
      'Award-winning luxury patisserie franchise with international outlets and premium wedding planning.',
      'is a family bakery in Surulere, Lagos',
    )], ctx);
    expect(g.confidence).toBe(CONFIDENCE_VERIFIED_WEAK);
  });

  it('downgrades when the page does not name the business (wrong or parked site)', () => {
    const [g] = groundObservations([obs(
      'description',
      'Outpatient clinic offering general consultations, child immunisation and laboratory tests.',
      'Our outpatient clinic offers general consultations',
    )], { pageText: CLINIC_PAGE, businessName: 'Coast General Hospital', officialSite: true });
    expect(g.confidence).toBe(CONFIDENCE_VERIFIED_WEAK);
  });

  it('caps a value that is the wrong size for its field', () => {
    const [g] = groundObservations([obs('description', 'Bakery.', 'is a family bakery in Surulere')], ctx);
    expect(g.confidence).toBeLessThanOrEqual(20);
  });

  it('scores a secondary source below the official site', () => {
    const [g] = groundObservations([obs(
      'service_area', 'Lagos Mainland', 'We deliver across Lagos Mainland on weekdays',
    )], { ...ctx, officialSite: false });
    expect(g.confidence).toBe(CONFIDENCE_SECONDARY_VERIFIED);
  });

  it('keeps unquoted values at zero', () => {
    const made = validateObservations([{ field: 'about', value: 'Founded 1950', supported_by: null }], 'u');
    expect(groundObservations(made, ctx)[0].confidence).toBe(0);
  });

  it('leaves the weak score alone when there is no page text to check', () => {
    const [g] = groundObservations([obs('tagline', 'Fresh every morning', 'fresh bread every morning')], { ...ctx, pageText: '' });
    expect(g.confidence).toBe(30);
  });
});
