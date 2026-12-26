import { describe, it, expect } from 'vitest';
import { contrastWithWhite, pageColour, pageVars, readableUnderWhite } from './theme';
import { calmCase, lowestPrice, parsePriceLadder } from './priceLadder';
import { dayBar } from './dayBar';
import {
  digitalWebsitePath, heroKind, isDigitalWebsitePath, isManaged, isSuggestedOnly, shortIntro,
} from './pageRules';
import { BUSINESS_CATEGORIES } from '../../data/categories';

describe('page colour', () => {
  it('keeps white text readable for every trade', () => {
    for (const category of BUSINESS_CATEGORIES) {
      expect(contrastWithWhite(pageColour({ category })), category).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('uses the owner colour, darkened when it is too pale to carry text', () => {
    expect(pageColour({ brand_color: '#1d4fd8', category: 'Restaurant' })).toBe('#1d4fd8');
    expect(contrastWithWhite(pageColour({ brand_color: '#ffe600' }))).toBeGreaterThanOrEqual(4.5);
    expect(contrastWithWhite(readableUnderWhite('#fff'))).toBeGreaterThanOrEqual(4.5);
  });

  it('ignores a colour that is not a colour', () => {
    expect(pageColour({ brand_color: 'red;}body{display:none', category: null })).toBe('#1d4fd8');
    expect(pageVars('nonsense')).toMatchObject({ '--bp': '#1d4fd8' });
  });
});

describe('the price list an owner typed', () => {
  const IDENTITY = 'Logo Design\n\nStarter: ₦250k – ₦450k\nPremium: ₦1m – ₦2m+\n\nIncludes:\n\nPrimary logo\nColour system\nFull Brand Identity\n\n₦1.2m – ₦3m\n\nBrand guidelines';

  it('turns names and prices into offers', () => {
    expect(parsePriceLadder('Social Video\n\n₦150k – ₦400k\n\nBrand Film\n\n₦1m – ₦5m+\n\nCosts vary')).toEqual([
      { name: 'Social Video', price: '₦150k – ₦400k', details: [] },
      { name: 'Brand Film', price: '₦1m – ₦5m+', details: ['Costs vary'] },
    ]);
  });

  it('gives what is included to every tier of the group', () => {
    const offers = parsePriceLadder(IDENTITY)!;
    expect(offers.map((o) => o.name)).toEqual(['Logo Design: Starter', 'Logo Design: Premium', 'Full Brand Identity']);
    expect(offers[0].details).toEqual(['Primary logo', 'Colour system']);
    expect(offers[1].details).toEqual(['Primary logo', 'Colour system']);
    expect(offers[2].details).toEqual(['Brand guidelines']);
  });

  it('loses none of the owner’s words', () => {
    const printed = JSON.stringify(parsePriceLadder(IDENTITY));
    for (const word of IDENTITY.split('\n').filter((l) => l && l !== 'Includes:')) {
      for (const part of word.split(': ')) expect(printed).toContain(part);
    }
  });

  it('leaves ordinary writing alone', () => {
    for (const t of [null, '', 'We bake bread every morning.', 'Haircut\n₦3,000', '₦5,000\nHaircut\n₦3,000\nBeard', 'About us\nWe cut hair\nHaircut\n₦3,000\nBeard\n₦1,000']) {
      expect(parsePriceLadder(t)).toBeNull();
    }
  });

  it('finds the lowest starting price', () => {
    expect(lowestPrice(parsePriceLadder(IDENTITY)!)).toBe('₦250k');
    expect(lowestPrice([{ name: 'a', price: '₦1.5m', details: [] }, { name: 'b', price: 'from ₦900,000', details: [] }])).toBe('₦900,000');
    expect(lowestPrice([{ name: 'a', price: 'ask', details: [] }])).toBeNull();
  });
});

describe('the day bar', () => {
  const at = (iso: string) => new Date(iso); // Lagos is UTC+1
  const total = (d: ReturnType<typeof dayBar>) => d!.segments.reduce((n, s) => n + s.end - s.start, 0);

  it('draws the day on the business clock', () => {
    const d = dayBar({ opening_hours: 'Mon-Sun: 9AM-6PM' }, at('2026-12-23T11:00:00Z'))!;
    expect(d.clock).toBe('12:00');
    expect(d.nowPct).toBe(50);
    expect(d.segments).toHaveLength(1);
    expect(d.segments[0].start).toBeCloseTo(37.5);
    expect(d.segments[0].end).toBeCloseTo(75);
  });

  it('shows both halves of a night that runs past midnight', () => {
    const d = dayBar({ opening_hours: 'Mon-Sun: 6PM-2AM' }, at('2026-12-23T11:00:00Z'))!;
    expect(d.segments).toHaveLength(2);
    expect(d.segments[0].start).toBe(0);
    expect(d.segments[1].end).toBeCloseTo(100);
  });

  it('fills the day for a business that never closes', () => {
    expect(total(dayBar({ opening_hours: 'Open 24/7' }, at('2026-12-26T11:00:00Z')))).toBeCloseTo(100);
  });

  it('is empty on a holiday and absent when hours are unknown', () => {
    expect(dayBar({ opening_hours: 'Mon-Sun: 9AM-6PM' }, at('2026-12-26T18:30:00Z'))!.segments).toEqual([]);
    expect(dayBar({ opening_hours: null }, at('2026-12-26T11:00:00Z'))).toBeNull();
  });
});

describe('page rules', () => {
  it('never opens a real page with a stock photo', () => {
    const photo = 'https://images.pexels.com/photos/1/a.jpg';
    expect(heroKind({ hasVideo: false, photo })).toBe('plate');
    expect(heroKind({ hasVideo: false, photo: 'https://shop.example/a.jpg' })).toBe('photo');
    expect(heroKind({ hasVideo: true, photo })).toBe('video');
    expect(heroKind({ hasVideo: false, photo: null })).toBe('plate');
  });

  it('gives every listing a website address, and recognises it', () => {
    expect(digitalWebsitePath({ username: 'yemzoarts', id: '1' })).toBe('/yemzoarts/website');
    expect(digitalWebsitePath({ username: null, id: 'abc' })).toBe('/businesses/abc/website');
    expect(isDigitalWebsitePath('/yemzoarts/website')).toBe(true);
    expect(isDigitalWebsitePath('/businesses/abc/website/')).toBe(true);
    for (const p of ['/yemzoarts', '/website', '/businesses/abc', '/businesses/food/in/website']) {
      expect(isDigitalWebsitePath(p), p).toBe(false);
    }
  });

  it('opens with whole sentences', () => {
    expect(shortIntro('We bake bread.')).toBe('We bake bread.');
    expect(shortIntro('We bake bread. We also sell cakes to order.', 20)).toBe('We bake bread.');
    expect(shortIntro('An endless sentence with no stop', 14)).toBe('An endless…');
    expect(shortIntro(null)).toBe('');
  });

  it('calms capitals without touching real names or initials', () => {
    expect(calmCase('AI CREATIVE PRODUCTION')).toBe('AI creative production');
    expect(calmCase('3D / CGI')).toBe('3D / CGI');
    expect(calmCase('SOCIAL & CAMPAIGN DESIGN')).toBe('Social & campaign design');
    expect(calmCase('Brand Film')).toBe('Brand Film');
  });

  it('knows who runs a page', () => {
    expect(isManaged({ user_id: 'u' })).toBe(true);
    expect(isManaged({ claim_status: 'claimed' })).toBe(true);
    expect(isManaged({ claim_status: 'unclaimed' })).toBe(false);
  });

  it('separates guesses from anything somebody stated', () => {
    expect(isSuggestedOnly([{ content_status: 'suggested' }])).toBe(true);
    expect(isSuggestedOnly([{ content_status: 'suggested', price: '₦500' }])).toBe(false);
    expect(isSuggestedOnly([{ content_status: 'suggested' }, { content_status: 'owner_confirmed' }])).toBe(false);
    expect(isSuggestedOnly([])).toBe(false);
  });
});

describe('an intro that only repeats the category and place', () => {
  it('is left out, while a real sentence is kept', () => {
    expect(shortIntro('hotel in Abidjan, Ivory Coast')).toBe('');
    expect(shortIntro('Coffee in Lagos.')).toBe('Coffee in Lagos.');
  });
});
