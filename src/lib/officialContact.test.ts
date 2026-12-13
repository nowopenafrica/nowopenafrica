import { describe, expect, it } from 'vitest';
import { OFFICIAL_WHATSAPP, OFFICIAL_WHATSAPP_DISPLAY, officialWhatsAppLink } from './officialContact';

describe('official WhatsApp number', () => {
  it('is +234 704 676 4907 everywhere', () => {
    expect(OFFICIAL_WHATSAPP).toBe('2347046764907');
    expect(OFFICIAL_WHATSAPP_DISPLAY.replace(/\D/g, '')).toBe(OFFICIAL_WHATSAPP);
    expect(officialWhatsAppLink()).toBe('https://wa.me/2347046764907');
    expect(officialWhatsAppLink('Hi NowOpen')).toBe('https://wa.me/2347046764907?text=Hi%20NowOpen');
  });
});
