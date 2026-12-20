import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));

import { commissionFor, draftsToCsv, pricingWords, publishPathFor, publishResultText, splitLinks } from './importer';

describe('splitLinks', () => {
  it('splits, adds https and dedupes', () => {
    expect(splitLinks('xl-example.com\nhttps://xl-example.com/a, https://xl-example.com/a  www.b.com/x).')).toEqual([
      'https://xl-example.com', 'https://xl-example.com/a', 'https://www.b.com/x',
    ]);
    expect(splitLinks('hello world')).toEqual([]);
  });
});

describe('commissionFor (mirrors promote_commission_calc)', () => {
  it('keeps markup and margin apart', () => {
    expect(commissionFor(500000, 'markup', 10, null, null, null)).toBe(50000);
    expect(commissionFor(500000, 'margin', 10, null, null, null)).toBe(55555.56);
    expect(commissionFor(500000, 'fixed', null, 20000, null, null)).toBe(20000);
    expect(commissionFor(100000, 'markup', 10, null, 25000, null)).toBe(25000);
    expect(commissionFor(5000000, 'markup', 10, null, null, 300000)).toBe(300000);
  });
  it('words', () => {
    expect(pricingWords('markup', 7.5)).toBe('7.5%');
    expect(pricingWords('margin', 10)).toBe('10% margin');
    expect(pricingWords('fixed', null)).toBe('fixed fee');
  });
});

describe('draftsToCsv', () => {
  it('quotes cells that need it', () => {
    const csv = draftsToCsv([{ source: 'XL, Nigeria', url: 'https://x/1', status: 'extracted', confidence: 0.8,
      draft: { title: 'Board "A"', rate_amount: 500000, currency: 'NGN' } as never }]);
    const [head, row] = csv.split('\n');
    expect(head.startsWith('source,title')).toBe(true);
    expect(row.startsWith('"XL, Nigeria","Board ""A"""')).toBe(true);
  });
});

describe('publishPathFor', () => {
  it('publishes under the agreement when one is recorded, otherwise as a public-source listing', () => {
    expect(publishPathFor({ promote_source_id: 'p1' })).toBe('partner');
    expect(publishPathFor({ promote_source_id: null })).toBe('public');
    expect(publishPathFor(undefined)).toBe('public');
  });
});

describe('publishResultText', () => {
  it('says what went live and why anything was left', () => {
    expect(publishResultText({ partner: 3, public: 0, held: 0, duplicates: 0, incomplete: 0 })).toBe('Published 3 under the vendor agreement.');
    expect(publishResultText({ partner: 0, public: 4, held: 0, duplicates: 1, incomplete: 2 })).toBe(
      'Published 4 as public listings (marked "listed on the vendor\'s website", ask for a quote). 1 skipped as already listed. 2 need a title, city, country and category first.');
    expect(publishResultText({ partner: 0, public: 0, held: 2, duplicates: 0, incomplete: 0 })).toBe(
      'Nothing published. 2 held for a person (possible duplicate or a big price change): see Promote integrations, Sync runs.');
  });
});
