import { describe, it, expect } from 'vitest';
import { cleanBio, displayHost } from './displayText';

// Inputs are the real descriptions seen on the live homepage, 2026-12-07.
describe('cleanBio', () => {
  it('removes emoji runs and keycaps without touching the words', () => {
    expect(cleanBio('HANDMADE FOOTWEARS *⃣UNISEX SLIDES & SANDALS *⃣DELIVERY WITHIN 5 WORKING DAYS'))
      .toBe('Handmade footwears · unisex slides & sandals · delivery within 5 working days');
    expect(cleanBio('📸 capturing stories | cinematic visuals 🎥 🎬 short films'))
      .toBe('capturing stories · cinematic visuals · short films');
  });

  it('drops phone numbers and their labels, which the card already shows', () => {
    expect(cleanBio('Portrait | Event | Weddings Send DM✉️ Call/WhatsApp: +2347086574686 Available to travel✈️'))
      .toBe('Portrait · Event · Weddings Send DM Available to travel');
    expect(cleanBio('FOR BOOKINGS & ENQUIRIES Whatsapp/Call :08134581986')).toBe('For bookings & enquiries');
  });

  it('turns shouting into sentence case, but leaves normal capitals alone', () => {
    expect(cleanBio('FINANCE COMPANY REGISTERED IN LAGOS')).toBe('Finance company registered in lagos');
    expect(cleanBio('Lagos Oriental Hotel consist of 136 Guest Rooms')).toBe('Lagos Oriental Hotel consist of 136 Guest Rooms');
    expect(cleanBio('UBA')).toBe('UBA');
  });

  it('keeps dates, prices and short numbers', () => {
    expect(cleanBio('MicroFinance Bank registered since 6/11/2007.')).toBe('MicroFinance Bank registered since 6/11/2007.');
    expect(cleanBio('Open daily 9am - 7pm')).toBe('Open daily 9am - 7pm');
  });

  it('returns empty for nothing worth showing', () => {
    expect(cleanBio('🎬🎥📸')).toBe('');
    expect(cleanBio(null)).toBe('');
  });
});

describe('displayHost', () => {
  it('shows the domain only', () => {
    expect(displayHost('hrewards.com/de/steigenberger-hotel-el-tahrir-cairo')).toBe('hrewards.com');
    expect(displayHost('https://www.cnn.com/linkinbio')).toBe('cnn.com');
    expect(displayHost('instagram.com/lecon_photography')).toBe('instagram.com');
  });

  it('keeps the path on a NowOpen address, where the path is the business', () => {
    expect(displayHost('nowopenafrica.com/yemzoarts')).toBe('nowopenafrica.com/yemzoarts');
  });

  it('handles empty input', () => {
    expect(displayHost('')).toBeNull();
    expect(displayHost(undefined)).toBeNull();
  });
});
