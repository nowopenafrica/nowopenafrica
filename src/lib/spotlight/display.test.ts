import { describe, expect, it } from 'vitest';
import { cleanOfferItems, displayHeadline, displayIntro, displayOffers } from './display';
import { readProject, type SpotlightProject } from './types';

describe('cleanOfferItems', () => {
  it('drops headers, decoration and prices from caption scraps', () => {
    expect(cleanOfferItems([
      'PRICELIST', 'ALSO AVAILABLE*', 'Assorted*', 'Cow beef with skin*', 'Farm Fresh Chicken*',
      'Cow Sharing portion 100k (12kg)', 'Full Cow 1,000,000', 'Half cow ₦550,000', 'Goat meat - N45,000',
    ])).toEqual(['Assorted', 'Cow beef with skin', 'Farm Fresh Chicken', 'Cow Sharing portion (12kg)', 'Full Cow', 'Half cow', 'Goat meat']);
  });
  it('removes duplicates and keeps short real names', () => {
    expect(cleanOfferItems(['BBQ', 'bbq', 'Suya'])).toEqual(['BBQ', 'Suya']);
  });
});

const meat = (over: Partial<SpotlightProject> = {}): SpotlightProject => ({
  ...readProject({ id: 'p', status: 'draft', title: 'Meatclub' }),
  facts: {
    name: { value: 'Meatclub', source: 'instagram', confirmed: true },
    bio: { value: 'Your preferred meat distribution centre in Lagos.', source: 'instagram', confirmed: true },
    services: { value: ['ALSO AVAILABLE*', 'Farm Fresh Chicken*'], source: 'caption', confirmed: true },
    products: { value: ['PRICELIST', 'Full Cow 1,000,000'], source: 'admin', confirmed: true },
  },
  ...over,
});

describe('fallbacks to confirmed facts', () => {
  it('a spotlight with no copy still prints the name, description and offers', () => {
    expect(displayHeadline(meat())).toBe('Meatclub');
    expect(displayIntro(meat())).toBe('Your preferred meat distribution centre in Lagos.');
    expect(displayOffers(meat())).toEqual(['Farm Fresh Chicken', 'Full Cow']);
  });
  it('written copy wins', () => {
    const p = meat({ copy: { headline: { options: ['Good meat'], chosen: 0, generatedBy: 'ai' }, offer: { options: ['Beef'], chosen: 0, generatedBy: 'ai' } } });
    expect(displayHeadline(p)).toBe('Good meat');
    expect(displayOffers(p)).toEqual(['Beef']);
  });
  it('unticked facts are never printed', () => {
    const p = meat();
    p.facts.bio = { ...p.facts.bio!, confirmed: false };
    p.facts.services = { ...p.facts.services!, confirmed: false };
    expect(displayIntro(p)).toBe('');
    expect(displayOffers(p)).toEqual(['Full Cow']);
  });
});
