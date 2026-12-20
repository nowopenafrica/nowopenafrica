import { describe, expect, it } from 'vitest';
import { remixTemplate, shortWebsite, toRemixBrand, type RemixField, type RemixSlot } from './brandRemix';

const row = {
  id: 'b1', name: 'Mama Put Kitchen', phone: '0803 555 1234', whatsapp: null, website: 'https://www.mamaput.ng/',
  address: '12 Admiralty Way, Lekki', location: 'Lekki, Lagos', tagline: 'Home cooking, fast', logo_url: 'https://x.example/logo.png',
  logo_source: 'business',
};

const FIELDS: RemixField[] = [
  { key: 'brand', label: 'Business name', type: 'text', maxLength: 30 },
  { key: 'headline', label: 'Headline', type: 'text', maxLength: 30 },
  { key: 'contact', label: 'Phone or link', type: 'text', maxLength: 50 },
  { key: 'tagline', label: 'Tagline', type: 'text', maxLength: 40 },
  { key: 'venue', label: 'Address', type: 'text', maxLength: 60 },
  { key: 'accent', label: 'Accent colour', type: 'color' },
  { key: 'background', label: 'Brand colour', type: 'color' },
  { key: 'name', label: 'Your name', type: 'text', maxLength: 30 },
];
const SLOTS: RemixSlot[] = [{ key: 'logo', label: 'Logo (optional)', kind: 'image' }, { key: 'photo', label: 'Photo', kind: 'image' }];

describe('toRemixBrand', () => {
  it('joins phone and a short website, uses the saved accent and a logo the business supplied', () => {
    const b = toRemixBrand(row, '#e85d04');
    expect(b.contact).toBe('0803 555 1234 · mamaput.ng');
    expect(b.accent).toMatch(/^#e85d04$/i);
    expect(b.logoUrl).toBe('https://x.example/logo.png');
    expect(b.address).toBe('12 Admiralty Way, Lekki');
  });
  it('withholds a logo nobody recorded as the business\'s own, and says why', () => {
    const b = toRemixBrand({ ...row, logo_source: 'unknown' }, null);
    expect(b.logoUrl).toBeNull();
    expect(b.logoWithheld).toMatch(/not supplied by the business/);
    expect(b.accent).toBeNull();
  });
  it('shortens websites', () => {
    expect(shortWebsite('http://www.shop.com.ng/menu/')).toBe('shop.com.ng/menu');
    expect(shortWebsite('shop.ng')).toBe('shop.ng');
    expect(shortWebsite('')).toBeNull();
  });
});

describe('remixTemplate', () => {
  it('fills the business fields and accent, never the headline, a person\'s name or the background', () => {
    const r = remixTemplate(FIELDS, SLOTS, toRemixBrand(row, '#e85d04'));
    expect(r.values).toEqual({
      brand: 'Mama Put Kitchen', contact: '0803 555 1234 · mamaput.ng', tagline: 'Home cooking, fast',
      venue: '12 Admiralty Way, Lekki', accent: expect.stringMatching(/^#e85d04$/i),
    });
    expect(r.logo).toEqual({ slot: 'logo', url: 'https://x.example/logo.png' });
    expect(r.filled).toContain('Logo (optional)');
  });
  it('skips a value too long for its space and says so, and reports what is missing', () => {
    const r = remixTemplate([{ key: 'brand', label: 'Business name', type: 'text', maxLength: 8 }, ...FIELDS.slice(5, 6)], SLOTS,
      toRemixBrand({ ...row, logo_source: null }, null));
    expect(r.values).toEqual({});
    expect(r.skipped.map((s) => s.label)).toEqual(['Business name', 'Accent colour', 'Logo (optional)']);
    expect(r.skipped[0].why).toMatch(/16 characters; this space takes 8/);
  });
  it('treats "Agency" or "Shop name" as the business, but not "Company profile headline"', () => {
    const r = remixTemplate([
      { key: 'agency', label: 'Agency', type: 'text' },
      { key: 'shop', label: 'Shop name (optional)', type: 'text' },
      { key: 'title', label: 'Company profile headline', type: 'text' },
    ], [], toRemixBrand(row, null));
    expect(Object.keys(r.values)).toEqual(['agency', 'shop']);
  });
});

import { remixDesign } from './brandRemix';

describe('remixDesign', () => {
  const brand = toRemixBrand({ ...row, email: 'hello@mamaput.ng' }, '#e85d04');
  const pages = [{ objects: [
    { id: 'a', type: 'text', text: 'kora ledger', colour: '#ffffff' },
    { id: 'b', type: 'text', text: 'Kora Ledger · [RETURN ADDRESS]\n[CITY]', colour: '#4a4f5c' },
    { id: 'c', type: 'text', text: 'Call [PHONE NUMBER] or visit [URL]', colour: '#c8a951' },
    { id: 'd', type: 'text', text: 'KORA LEDGER', colour: '#000', locked: true },
    { id: 'e', type: 'text', text: '[RECIPIENT NAME]', colour: '#4a4f5c' },
    { id: 'f', type: 'image' },
  ] }];

  it('swaps the demo brand keeping its case, fills known placeholders and recolours only accent text', () => {
    const plan = remixDesign(pages, brand, { demoBrand: 'Kora Ledger', accent: '#C8A951' });
    expect(plan.pages[0].setText).toEqual([
      { id: 'a', text: 'mama put kitchen' },
      { id: 'b', text: 'Mama Put Kitchen · 12 Admiralty Way, Lekki\n[CITY]' },
      { id: 'c', text: 'Call 0803 555 1234 or visit mamaput.ng' },
    ]);
    expect(plan.pages[0].setColour).toEqual([{ id: 'c', colour: expect.stringMatching(/^#e85d04$/i) }]);
    expect(plan.filled).toEqual(['Business name (2 places)', 'Address', 'Phone', 'Website', 'Accent colour']);
    expect(plan.skipped.map((s) => s.label)).toEqual(['Logo']);
  });

  it('says what it could not fill', () => {
    const bare = toRemixBrand({ id: 'b2', name: 'Solo', phone: null, website: null }, null);
    const plan = remixDesign(pages, bare, { demoBrand: null, accent: '#c8a951' });
    expect(plan.skipped.map((s) => s.label)).toEqual(['Address', 'Phone', 'Website', 'Business name', 'Accent colour', 'Logo']);
  });
});
