import { describe, it, expect } from 'vitest';
import { cleanWebFinds, hostOf, parseJsonAnswer, urlsIn, websiteInQuery } from './webBusinessSearch';

const seen = [
  'https://www.megachicken.com.ng/',
  'https://www.megachicken.com.ng/contact-us/',
  'https://www.threads.com/@megachickenofficial',
  'https://www.instagram.com/megachickenofficial/',
];

describe('cleanWebFinds', () => {
  it('keeps a business the search results back up', () => {
    const out = cleanWebFinds({ businesses: [{
      name: 'Mega Chicken', website: 'https://megachicken.com.ng/menu', instagram: '@MegaChickenOfficial',
      phone: '0913 444 4900', city: 'Lekki, Lagos', sources: ['https://www.megachicken.com.ng/contact-us/【3†L1-L4】'],
    }] }, seen);
    expect(out).toHaveLength(1);
    expect(out[0].website).toBe('https://megachicken.com.ng/');
    expect(out[0].instagram).toBe('megachickenofficial');
    expect(out[0].sources).toEqual(['https://www.megachicken.com.ng/contact-us/']);
  });

  it('drops a website the search never returned (made up)', () => {
    const out = cleanWebFinds([{ name: 'Mega Chicken', website: 'https://megachicken-official.com' }], seen);
    expect(out).toHaveLength(0);
  });

  it('never takes a social or directory page as the business website', () => {
    const out = cleanWebFinds([{ name: 'X', website: 'https://www.instagram.com/megachickenofficial/', instagram: 'megachickenofficial' }], seen);
    expect(out[0].website).toBeNull();
    expect(out[0].instagram).toBe('megachickenofficial');
  });

  it('drops a handle the results never mention', () => {
    const out = cleanWebFinds([{ name: 'Mega Chicken', website: 'megachicken.com.ng', instagram: 'megachicken_ng' }], seen);
    expect(out[0].instagram).toBeNull();
  });

  it('skips names with no letter or digit, and duplicates', () => {
    const out = cleanWebFinds([
      { name: '&', website: 'megachicken.com.ng' },
      { name: 'Mega Chicken', website: 'megachicken.com.ng' },
      { name: 'Mega Chicken Lekki', website: 'https://www.megachicken.com.ng/' },
    ], seen);
    expect(out.map((f) => f.name)).toEqual(['Mega Chicken']);
  });
});

describe('helpers', () => {
  it('reads JSON wrapped in prose or fences', () => {
    expect(parseJsonAnswer('Here:\n```json\n{"businesses":[{"name":"A"}]}\n```')).toEqual({ businesses: [{ name: 'A' }] });
    expect(parseJsonAnswer('{"businesses":[]} thanks')).toEqual({ businesses: [] });
    expect(parseJsonAnswer('nothing')).toBeNull();
  });

  it('collects URLs without citation marks', () => {
    expect(urlsIn('see https://a.com/x【1†L2】 and "https://b.ng/".')).toEqual(['https://a.com/x', 'https://b.ng/']);
  });

  it('spots a website typed in the box', () => {
    expect(websiteInQuery('megachicken.com.ng')).toBe('https://megachicken.com.ng/');
    expect(websiteInQuery('https://www.terrakulture.com/about')).toBe('https://terrakulture.com/');
    expect(websiteInQuery('mega chicken')).toBeNull();
    expect(websiteInQuery('@megachicken')).toBeNull();
    expect(websiteInQuery('instagram.com/megachicken')).toBeNull();
    expect(hostOf('WWW.Example.COM/path')).toBe('example.com');
  });
});
