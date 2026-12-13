import { describe, expect, it } from 'vitest';

import {
  DEFAULT_OWNER_STEPS, DEFAULT_STEPS, TEMPLATE_KEYS, WHATSAPP_ALL_STEPS, WHATSAPP_OPT_IN_TEXT, categoryPhrase, cityOf,
  cleanName, countryCodeFor, effectiveTemplate, isStopRequest, renderEmail, renderShort, validateSteps,
  whatsappOptInLink, whatsappTemplateParams,
} from './activation';
import { mapResendEvent, signSvix, verifySvix } from './resendWebhook';

const ctx = {
  businessName: "Ada's Kitchen",
  category: 'Food & Drink',
  location: 'Lagos, Nigeria',
  profilePath: '/business/adas-kitchen',
  token: 'act:3f1ed84b-d1f5-35f3-43ea-bd3d66d8df12:0:0',
  oneClickUnsubscribeUrl: 'https://example.supabase.co/functions/v1/outreach-unsubscribe',
};

describe('renderEmail', () => {
  it('personalises the introduction with name, category and city', () => {
    const m = renderEmail('introduction', ctx);
    expect(m.subject).toBe("Ada's Kitchen is on NowOpen Africa");
    expect(m.text).toContain('a food & drink business in Lagos');
    expect(m.text).toContain('nobody from your business has confirmed it yet');
    expect(m.text).toContain('free');
    expect(m.text).toContain('@nowopenafrica');
  });

  it('links the claim button to /claim with the token, and the profile directly', () => {
    const m = renderEmail('introduction', ctx);
    expect(m.claimUrl).toBe(`https://www.nowopenafrica.com/claim?ref=${encodeURIComponent(ctx.token)}`);
    expect(m.profileUrl).toBe('https://www.nowopenafrica.com/business/adas-kitchen');
    expect(m.html).toContain(m.claimUrl.replace(/&/g, '&amp;'));
    expect(m.text).toContain(m.claimUrl);
  });

  it('carries a working way out in every template, text and HTML', () => {
    for (const t of TEMPLATE_KEYS) {
      const m = renderEmail(t, ctx);
      expect(m.text).toContain(`/unsubscribe?t=${encodeURIComponent(ctx.token)}`);
      expect(m.html).toContain('Stop these emails');
      expect(m.listUnsubscribe).toBe(`${ctx.oneClickUnsubscribeUrl}?t=${encodeURIComponent(ctx.token)}`);
    }
  });

  it('never presents a listing as a partnership or promises results', () => {
    for (const t of TEMPLATE_KEYS) {
      const { text } = renderEmail(t, ctx);
      expect(text).not.toMatch(/\bpartner(ship)?\b|\bendorse|guarantee|increase (your )?sales/i);
    }
  });

  it('escapes names in HTML so a listing cannot inject markup', () => {
    const m = renderEmail('introduction', { ...ctx, businessName: '<img src=x onerror=alert(1)>' });
    expect(m.html).not.toContain('<img src=x');
    expect(m.html).toContain('&lt;img');
  });

  it('a preview without a token links to the profile claim form and offers no one-click header', () => {
    const m = renderEmail('reminder', { ...ctx, token: null });
    expect(m.claimUrl).toBe('https://www.nowopenafrica.com/business/adas-kitchen#draft=claim');
    expect(m.listUnsubscribe).toBeNull();
  });

  it('reads well when category and location are missing or vague', () => {
    const m = renderEmail('introduction', { ...ctx, category: 'Other', location: null });
    expect(m.text).toContain('looking for a business can discover you');
  });
});

describe('helpers', () => {
  it('cleans names', () => {
    expect(cleanName('  Ada\n\tKitchen ')).toBe('Ada Kitchen');
    expect(cleanName('')).toBe('your business');
    expect(cleanName('x'.repeat(300))).toHaveLength(120);
  });
  it('takes the city from a location', () => {
    expect(cityOf('Abuja, Nigeria')).toBe('Abuja');
    expect(cityOf('')).toBeNull();
  });
  it('drops vague categories', () => {
    expect(categoryPhrase('Other')).toBeNull();
    expect(categoryPhrase('Real Estate')).toBe('real estate');
  });
  it('recognises stop requests', () => {
    expect(isStopRequest('STOP')).toBe(true);
    expect(isStopRequest('Please unsubscribe me')).toBe(true);
    expect(isStopRequest('Remove me from your list')).toBe(true);
    expect(isStopRequest('Can you tell me more?')).toBe(false);
    expect(isStopRequest("Don't stop believing")).toBe(false);
  });
});

describe('validateSteps', () => {
  it('accepts the default sequence', () => {
    expect(validateSteps(DEFAULT_STEPS).ok).toBe(true);
  });
  it('refuses a first step after day 0, days out of order, unknown templates and empty lists', () => {
    expect(validateSteps([{ day: 1, template: 'introduction' }]).ok).toBe(false);
    expect(validateSteps([{ day: 0, template: 'introduction' }, { day: 0, template: 'reminder' }]).ok).toBe(false);
    expect(validateSteps([{ day: 0, template: 'spam' }]).ok).toBe(false);
    expect(validateSteps([]).ok).toBe(false);
    expect(validateSteps(Array.from({ length: 9 }, (_, i) => ({ day: i, template: 'reminder' }))).ok).toBe(false);
  });
});

describe('Resend webhook', () => {
  const secret = 'whsec_' + btoa('a-test-secret-of-some-length!!');
  const body = JSON.stringify({ type: 'email.delivered', data: { email_id: 'em_123' } });
  const now = 1_800_000_000;

  it('accepts a correct signature and rejects a tampered body, a wrong secret and an old timestamp', async () => {
    const sig = await signSvix(secret, 'msg_1', String(now), body);
    const h = { id: 'msg_1', timestamp: String(now), signature: `v1,${sig}` };
    expect(await verifySvix(secret, h, body, now)).toBe(true);
    expect(await verifySvix(secret, h, body.replace('em_123', 'em_999'), now)).toBe(false);
    expect(await verifySvix('whsec_' + btoa('another-secret-entirely-xx'), h, body, now)).toBe(false);
    expect(await verifySvix(secret, h, body, now + 3600)).toBe(false);
    expect(await verifySvix('', h, body, now)).toBe(false);
    expect(await verifySvix(secret, { ...h, signature: null }, body, now)).toBe(false);
  });

  it('accepts when any of several signatures matches', async () => {
    const sig = await signSvix(secret, 'msg_1', String(now), body);
    expect(await verifySvix(secret, { id: 'msg_1', timestamp: String(now), signature: `v1,bogus v1,${sig}` }, body, now)).toBe(true);
  });

  it('maps the events the ledger records and ignores the rest', () => {
    expect(mapResendEvent({ type: 'email.delivered', data: { email_id: 'a' } })).toEqual({ providerId: 'a', kind: 'delivered', detail: null });
    expect(mapResendEvent({ type: 'email.bounced', data: { email_id: 'a', bounce: { type: 'Permanent', message: 'No such user' } } }))
      .toEqual({ providerId: 'a', kind: 'bounced', detail: 'Permanent: No such user' });
    expect(mapResendEvent({ type: 'email.delivery_delayed', data: { email_id: 'a' } })).toBeNull();
    expect(mapResendEvent({ type: 'email.delivered', data: {} })).toBeNull();
    expect(mapResendEvent(null)).toBeNull();
  });
});

describe('owners and channels', () => {
  it('never sends "Claim your business" to an owner: a claimed business gets the owner version', () => {
    expect(effectiveTemplate('introduction', true)).toBe('owner_welcome');
    expect(effectiveTemplate('final', true)).toBe('owner_update');
    expect(effectiveTemplate('introduction', false)).toBe('introduction');
    for (const t of TEMPLATE_KEYS) {
      const m = renderEmail(t, { ...ctx, claimed: true });
      expect(m.text).not.toContain('Claim your business');
      expect(m.text).toContain('you manage');
      expect(m.text).toContain('/dashboard');
    }
  });

  it('accepts each default sequence for its audience and refuses mismatches', () => {
    expect(validateSteps(DEFAULT_STEPS, 'unclaimed').ok).toBe(true);
    expect(validateSteps(DEFAULT_STEPS, 'all').ok).toBe(true);
    expect(validateSteps(DEFAULT_OWNER_STEPS, 'claimed').ok).toBe(true);
    expect(validateSteps(WHATSAPP_ALL_STEPS, 'all').ok).toBe(true);
    expect(validateSteps(DEFAULT_OWNER_STEPS, 'unclaimed').ok).toBe(false);
    expect(validateSteps(DEFAULT_STEPS, 'claimed').ok).toBe(false);
    expect(validateSteps([{ day: 0, template: 'introduction', channels: ['inapp'] }], 'unclaimed').ok).toBe(false);
    expect(validateSteps([{ day: 0, template: 'introduction', channels: [] }], 'unclaimed').ok).toBe(false);
    expect(validateSteps([{ day: 0, template: 'introduction', channels: ['fax'] }], 'all').ok).toBe(false);
  });

  it('keeps an SMS to two segments or fewer, with the claim link and a way to stop', () => {
    for (const t of TEMPLATE_KEYS) {
      for (const claimed of [false, true]) {
        const m = renderShort(t, 'sms', { ...ctx, claimed, businessName: 'A Very Long Business Name That Goes On And On Limited' });
        expect(m.text.length).toBeLessThanOrEqual(306);
        expect(m.text).toContain('Stop: https://www.nowopenafrica.com/unsubscribe?t=');
      }
    }
    expect(renderShort('introduction', 'sms', ctx).text).toContain('/claim?ref=');
  });

  it('WhatsApp and social messages say how to stop; in-app links stay on the site', () => {
    expect(renderShort('reminder', 'whatsapp', ctx).text).toContain('Reply STOP');
    expect(renderShort('reminder', 'social', ctx).text).toContain('we will not message you again');
    const inapp = renderShort('owner_profile', 'inapp', { ...ctx, claimed: true });
    expect(inapp.link).toBe('/dashboard');
    expect(inapp.title).toContain("Ada's Kitchen");
  });

  it('every email offers the WhatsApp opt-in link, and the link pre-types the exact opt-in sentence', () => {
    expect(renderEmail('introduction', ctx).text).toContain(whatsappOptInLink());
    expect(decodeURIComponent(whatsappOptInLink().split('text=')[1])).toBe(WHATSAPP_OPT_IN_TEXT);
    // The database opts a person in on this phrase (20261213030000): keep them in step.
    expect(WHATSAPP_OPT_IN_TEXT.toLowerCase()).toContain('send me updates about my business on whatsapp');
  });

  it('fills the WhatsApp template with the name and the right link', () => {
    expect(whatsappTemplateParams('introduction', ctx)[1]).toContain('/claim?ref=');
    expect(whatsappTemplateParams('introduction', { ...ctx, claimed: true })[1]).toBe('https://www.nowopenafrica.com/dashboard');
  });

  it('finds a country code from the location and never guesses', () => {
    expect(countryCodeFor('Ikeja, Lagos')).toBe('234');
    expect(countryCodeFor('Nairobi, Kenya')).toBe('254');
    expect(countryCodeFor('Somewhere')).toBeNull();
    expect(countryCodeFor(null)).toBeNull();
  });
});
