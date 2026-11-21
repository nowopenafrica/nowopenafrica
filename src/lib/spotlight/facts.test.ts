import { describe, expect, it } from 'vitest';
import {
  cityFrom, confirmFromSource, confirmedFacts, contactLines, factsFromResearch, handleFromInput, profileUrlFor, sameName, setFact,
  type IgResult, type ListingRow,
} from './facts';

const ig: IgResult = {
  ok: true,
  handle: 'meatclubng',
  url: 'https://www.instagram.com/meatclubng/',
  profile: {
    name: 'MeatClub NG',
    biography: 'Premium cuts, delivered in Lagos',
    website: 'https://meatclub.ng',
    media: [{ caption: 'Order now: 0803 123 4567\nServices:\n• Beef\n• Goat', permalink: 'https://www.instagram.com/p/abc/' }],
  },
};

const listing = (over: Partial<ListingRow> = {}): ListingRow => ({
  id: 'b1', name: 'Meat Club Lagos', category: 'Butcher', location: 'Lekki, Lagos, Nigeria', address: '1 Admiralty Way',
  phone: '+2348031234567', email: null, website: null, whatsapp: null, opening_hours: null, hours: null,
  description: 'A butcher', about: null, tagline: null, username: 'meatclub', claim_status: 'unclaimed',
  is_listable: true, removal_status: 'none', social_links: null, logo_url: null,
  image_url: null, image_source: null, ...over,
});

describe('factsFromResearch', () => {
  it('trusts the profile’s own structured fields and not caption scraps', () => {
    const f = factsFromResearch({ instagram: ig });
    expect(f.name).toMatchObject({ value: 'MeatClub NG', source: 'instagram', confirmed: true });
    expect(f.bio?.confirmed).toBe(true);
    expect(f.instagram?.value).toBe('@meatclubng');
    expect(f.phone).toMatchObject({ source: 'caption', confirmed: false });
  });

  it('lets a claimed listing override Instagram, confirmed', () => {
    const f = factsFromResearch({ instagram: ig, listing: listing({ claim_status: 'claimed' }) });
    expect(f.name).toMatchObject({ value: 'Meat Club Lagos', source: 'listing', confirmed: true });
    expect(f.city?.value).toBe('Lagos');
  });

  it('never lets an unconfirmed listing replace a confirmed Instagram name', () => {
    const f = factsFromResearch({ instagram: ig, listing: listing() });
    expect(f.name).toMatchObject({ value: 'MeatClub NG', confirmed: true });
    expect(f.address?.confirmed).toBe(false);
  });

  it('keeps an unclaimed listing unconfirmed', () => {
    const f = factsFromResearch({ listing: listing() });
    expect(f.name?.confirmed).toBe(false);
    expect(f.bio).toBeUndefined();
  });

  it('ignores a failed lookup instead of filing its reason as a fact', () => {
    expect(factsFromResearch({ instagram: { ok: false, reason: 'not_found' } })).toEqual({});
  });
});

describe('confirmedFacts', () => {
  it('drops unconfirmed entries', () => {
    const f = confirmedFacts(factsFromResearch({ instagram: ig }));
    expect(f.name).toBeDefined();
    expect(f.phone).toBeUndefined();
  });
  it('confirmFromSource ticks one source only', () => {
    const f = confirmFromSource(factsFromResearch({ instagram: ig, listing: listing() }), 'listing');
    expect(f.address?.confirmed).toBe(true);
    expect(f.phone?.confirmed).toBe(true);
  });
});

describe('setFact', () => {
  it('marks a typed value as the admin’s and confirmed, keeping spaces while typing', () => {
    expect(setFact({}, 'name', 'Meat ')).toEqual({ name: { value: 'Meat ', source: 'admin', sourceUrl: null, confirmed: true } });
  });
  it('removes the fact when cleared', () => {
    expect(setFact({ phone: { value: 'x', source: 'admin', confirmed: true } }, 'phone', '')).toEqual({});
  });
});

describe('profileUrlFor', () => {
  it('is null for a hidden listing', () => {
    expect(profileUrlFor(listing({ is_listable: false }))).toBeNull();
  });
  it('is null while removal is pending', () => {
    expect(profileUrlFor(listing({ removal_status: 'requested' }))).toBeNull();
  });
  it('uses the brand name address', () => {
    expect(profileUrlFor(listing())).toBe('https://www.nowopenafrica.com/meatclub');
  });
});

describe('helpers', () => {
  it('handleFromInput reads every way people paste a handle', () => {
    expect(handleFromInput('@MeatClubNG')).toBe('meatclubng');
    expect(handleFromInput('https://www.instagram.com/meatclubng/?igsh=x')).toBe('meatclubng');
    expect(handleFromInput('instagram.com/reel/abc')).toBeNull();
    expect(handleFromInput('meat club')).toBeNull();
  });
  it('sameName catches the wrong-account case', () => {
    expect(sameName('MeatClub NG', 'Meatclub')).toBe(true);
    expect(sameName('Paystack', 'Paystack Calhoun')).toBe(false);
  });
  it('cityFrom', () => {
    expect(cityFrom('Lekki, Lagos, Nigeria')).toBe('Lagos');
    expect(cityFrom('Abuja')).toBe('Abuja');
  });
});

describe('contactLines', () => {
  it('leads with address and hours, and skips a website that is just their NowOpen profile', () => {
    const lines = contactLines({
      instagram: { value: '@meatclubng', source: 'instagram', confirmed: true },
      phone: { value: '07030841169', source: 'admin', confirmed: true },
      hours: { value: '24 Hours', source: 'admin', confirmed: true },
      address: { value: '5 Moronfolu Street, Akoka, Yaba, Lagos', source: 'admin', confirmed: true },
      website: { value: 'www.nowopenafrica.com/meatclubng', source: 'admin', confirmed: true },
    });
    expect(lines.map((l) => l.kind)).toEqual(['address', 'hours', 'phone', 'instagram']);
  });
});

describe('dedupeAddressParts', () => {
  it('drops a part that repeats the one before it', async () => {
    const { dedupeAddressParts } = await import('./facts');
    expect(dedupeAddressParts('Rond-point des Almadies, Dakar, Dakar, 16144')).toBe('Rond-point des Almadies, Dakar, 16144');
    expect(dedupeAddressParts('12 Allen Avenue, Ikeja, Lagos')).toBe('12 Allen Avenue, Ikeja, Lagos');
  });
});

describe('readBio', () => {
  it('reads the location pin, phone and dotted service list from a bio', async () => {
    const { readBio } = await import('./facts');
    const b = readBio('Steaks • Ribs • Burgers • Platters 🔥\n📍Broadway Plaza, Birmingham B16-8LP\nCall 07030841169');
    expect(b.location).toBe('Broadway Plaza, Birmingham B16-8LP');
    expect(b.services).toEqual(['Steaks', 'Ribs', 'Burgers', 'Platters']);
    expect(b.phone).toContain('07030841169');
  });
  it('reads nothing from plain prose', async () => {
    const { readBio } = await import('./facts');
    const b = readBio('We are your preferred meat distribution centre.');
    expect(b).toEqual({ phone: null, email: null, whatsapp: null, location: null, services: [] });
  });
});

describe('WhatsApp links in the website field', () => {
  it('reads them as the WhatsApp number, not a website', async () => {
    const { whatsappFromLink, factsFromResearch } = await import('./facts');
    expect(whatsappFromLink('https://wa.me/2348037023785')).toBe('+2348037023785');
    expect(whatsappFromLink('https://api.whatsapp.com/send?phone=2348012345678&text=hi')).toBe('+2348012345678');
    expect(whatsappFromLink('https://example.com')).toBeNull();
    const f = factsFromResearch({ instagram: null, website: null, listing: { id: 'x', name: 'Shop', website: 'https://wa.me/2348037023785' } as never });
    expect(f.website).toBeUndefined();
    expect(f.whatsapp?.value).toBe('+2348037023785');
  });
});
