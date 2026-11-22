import { describe, it, expect } from 'vitest';
import { factsFromFindings, withFindings } from './contactFindings';
import type { SpotlightFacts } from './types';

describe('contact findings into spotlight facts', () => {
  it('picks an international number over a local one, and the listing over other sources', () => {
    const f = factsFromFindings([
      { kind: 'phone', value: '0803 000 0001', waId: null, source: 'listing' },
      { kind: 'phone', value: '+2348030000002', waId: '2348030000002', source: 'instagram', sourceUrl: 'https://instagram.com/x' },
      { kind: 'email', value: 'hi@shop.ng', source: 'website', sourceUrl: 'https://shop.ng/contact' },
    ]);
    expect(f.phone).toEqual({ value: '+2348030000002', source: 'instagram', sourceUrl: 'https://instagram.com/x', confirmed: false });
    expect(f.email?.source).toBe('website');
    expect(f.whatsapp).toBeUndefined();
  });

  it('fills only empty facts, never overwriting what is there', () => {
    const current: SpotlightFacts = { phone: { value: '+254700000000', source: 'admin', confirmed: true } };
    const r = withFindings(current, [
      { kind: 'phone', value: '+2348030000002', waId: '2348030000002', source: 'website' },
      { kind: 'whatsapp', value: '+2348030000003', waId: '2348030000003', source: 'website' },
    ]);
    expect(r.facts.phone?.value).toBe('+254700000000');
    expect(r.facts.whatsapp?.value).toBe('+2348030000003');
    expect(r.filled).toEqual(['whatsapp']);
  });

  it('handles no findings', () => {
    expect(factsFromFindings(null)).toEqual({});
    expect(withFindings({}, []).filled).toEqual([]);
  });
});
