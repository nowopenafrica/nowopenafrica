import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import {
  BUSINESS_TIERS, CREATIVE_TIERS, AI_ADDONS, CATEGORY_MODULES, BOOST_OPTIONS,
  DIGITAL_CAMPAIGN_STARTING_USD, FOUNDING_MEMBER_LIMIT, FOUNDING_MEMBER_DISCOUNT,
} from '../data/pricingPlans';
import {
  BUSINESS_PLAN_PRICES, CREATIVE_PLAN_PRICES, AI_ADDON_PRICES, MODULE_PRICES, BOOST_PRICES,
  DIGITAL_CAMPAIGN_STARTING_USD as SERVER_CAMPAIGN, FOUNDING_MEMBER_LIMIT as SERVER_LIMIT,
  FOUNDING_MEMBER_DISCOUNT as SERVER_DISCOUNT, priceFixedItem, pricePlacement, priceService,
} from '../../supabase/functions/_shared/payments/catalogue';
import { usdToMinor, minorToMajor } from '../../supabase/functions/_shared/payments/money';
import { routeProviders, chooseChargeCurrency, cleanCountry, type ProviderRow } from '../../supabase/functions/_shared/payments/routing';
import {
  verifyTimestampedSignature, verifyLegacySignature, refundOrDisputeFlag, bodyDigest,
} from '../../supabase/functions/_shared/payments/paystackSignature';
import { planGrantRefusal, safeCallbackUrl, mintReference } from '../../supabase/functions/_shared/payments/rules';

const read = (p: string) => readFileSync(p, 'utf8');

// ── The server charges exactly what the pricing page shows ─────────────────
describe('server price catalogue matches src/data/pricingPlans.ts', () => {
  it('business tiers: every paid tier, same monthly and annual price', () => {
    const paid = BUSINESS_TIERS.filter((t) => t.monthlyUsd && t.annualUsd);
    expect(Object.keys(BUSINESS_PLAN_PRICES).sort()).toEqual(paid.map((t) => t.id).sort());
    for (const t of paid) {
      expect(BUSINESS_PLAN_PRICES[t.id].monthlyUsd).toBe(t.monthlyUsd);
      expect(BUSINESS_PLAN_PRICES[t.id].annualUsd).toBe(t.annualUsd);
      expect(BUSINESS_PLAN_PRICES[t.id].name).toBe(t.name);
    }
  });
  it('creative tiers, add-ons, modules, boosts and the campaign', () => {
    const paidCreative = CREATIVE_TIERS.filter((t) => t.monthlyUsd);
    expect(Object.keys(CREATIVE_PLAN_PRICES).sort()).toEqual(paidCreative.map((t) => t.id).sort());
    for (const t of paidCreative) expect(CREATIVE_PLAN_PRICES[t.id]).toEqual({ name: t.name, monthlyUsd: t.monthlyUsd });
    expect(Object.keys(AI_ADDON_PRICES).sort()).toEqual(AI_ADDONS.map((a) => a.id).sort());
    for (const a of AI_ADDONS) expect(AI_ADDON_PRICES[a.id]).toEqual({ name: a.name, monthlyUsd: a.monthlyUsd });
    expect(Object.keys(MODULE_PRICES).sort()).toEqual(CATEGORY_MODULES.map((m) => m.id).sort());
    for (const m of CATEGORY_MODULES) expect(MODULE_PRICES[m.id]).toEqual({ name: m.name, monthlyUsd: m.monthlyUsd });
    expect(Object.keys(BOOST_PRICES).sort()).toEqual(BOOST_OPTIONS.map((b) => b.id).sort());
    for (const b of BOOST_OPTIONS) expect(BOOST_PRICES[b.id]).toEqual({ label: b.label, usd: b.usd });
    expect(SERVER_CAMPAIGN).toBe(DIGITAL_CAMPAIGN_STARTING_USD);
    expect(SERVER_LIMIT).toBe(FOUNDING_MEMBER_LIMIT);
    expect(SERVER_DISCOUNT).toBe(FOUNDING_MEMBER_DISCOUNT);
  });
});

describe('priceFixedItem', () => {
  it('applies the founding discount the way Pricing.tsx rounds it', () => {
    const full = priceFixedItem({ kind: 'subscription', itemId: 'growth', cycle: 'annual', foundingOpen: false })!;
    const founding = priceFixedItem({ kind: 'subscription', itemId: 'growth', cycle: 'annual', foundingOpen: true })!;
    expect(full.usd).toBe(33.33);
    expect(founding.usd).toBe(Math.round(33.33 * 0.5 * 100) / 100);
    expect(founding.title).toMatch(/founding member/);
  });
  it('refuses free, custom and unknown products', () => {
    expect(priceFixedItem({ kind: 'subscription', itemId: 'starter' })).toBeNull();
    expect(priceFixedItem({ kind: 'subscription', itemId: 'enterprise' })).toBeNull();
    expect(priceFixedItem({ kind: 'module', itemId: 'module-nope' })).toBeNull();
    expect(priceFixedItem({ kind: 'placement_booking', itemId: '1' })).toBeNull();
  });
  it('prices placements from the advert row and bounds the days', () => {
    expect(pricePlacement({ id: 7, title: 'Billboard', pricing: '12.5' }, 4)!.usd).toBe(50);
    expect(pricePlacement({ id: 7, title: 'Billboard', pricing: 12.5 }, 0)).toBeNull();
    expect(pricePlacement({ id: 7, title: 'Billboard', pricing: 12.5 }, 366)).toBeNull();
    expect(pricePlacement({ id: 7, title: 'Billboard', pricing: 12.5 }, 2.5)).toBeNull();
    expect(pricePlacement({ id: 7, title: 'Billboard', pricing: null }, 3)).toBeNull();
  });
  it('refuses services with no price', () => {
    expect(priceService({ id: 1, title: 'Shoot', pricing: 0 })).toBeNull();
    expect(priceService({ id: 1, title: 'Shoot', pricing: 40 })!.usd).toBe(40);
  });
});

// ── Money ──────────────────────────────────────────────────────────────────
describe('usdToMinor', () => {
  it('charges USD to the cent', () => {
    expect(usdToMinor(3.33, 'USD', 1)).toBe(333);
  });
  it('rounds other currencies UP to a whole unit, never below the USD price', () => {
    expect(usdToMinor(3.33, 'NGN', 1500)).toBe(499500);     // 4,995.00 exactly
    expect(usdToMinor(1.67, 'NGN', 1532.4)).toBe(256000);   // 2,559.11 → ₦2,560
    expect(usdToMinor(10, 'XOF', 600.5)).toBe(6005);        // zero-decimal currency
    expect(minorToMajor(256000, 'NGN')).toBe(2560);
  });
  it('refuses to invent a rate or charge nothing', () => {
    expect(() => usdToMinor(5, 'NGN', 0)).toThrow();
    expect(() => usdToMinor(0, 'USD', 1)).toThrow();
  });
});

// ── Routing: local gateways first, only switched-on ones ───────────────────
const row = (code: string, over: Partial<ProviderRow> = {}): ProviderRow => ({
  code, name: code, enabled: true, adapter_ready: true, scope: 'both',
  countries: [], currencies: ['USD'], methods: ['card'], priority: 50, ...over,
});

describe('routeProviders', () => {
  const rows = [
    row('paystack', { countries: ['NG', 'GH'], currencies: ['NGN', 'USD', 'GHS'], priority: 10 }),
    row('stripe', { countries: ['US', 'GB'], currencies: ['USD', 'GBP'], priority: 25 }),
    row('monnify', { countries: ['NG'], currencies: ['NGN'], priority: 45, enabled: false, adapter_ready: false }),
    row('flutterwave', { countries: ['NG', 'KE'], currencies: ['NGN', 'USD', 'KES'], priority: 20 }),
  ];
  const available = ['paystack', 'stripe', 'flutterwave', 'monnify'];

  it('puts gateways that serve the buyer country first', () => {
    expect(routeProviders(rows, { currency: 'USD', country: 'US', available }).map((r) => r.code)).toEqual(['stripe', 'paystack', 'flutterwave']);
    expect(routeProviders(rows, { currency: 'USD', country: 'NG', available }).map((r) => r.code)).toEqual(['paystack', 'flutterwave', 'stripe']);
  });
  it('never offers a gateway that is off, unbuilt or has no keys', () => {
    expect(routeProviders(rows, { currency: 'NGN', country: 'NG', available }).map((r) => r.code)).toEqual(['paystack', 'flutterwave']);
    expect(routeProviders(rows, { currency: 'NGN', country: 'NG', available: ['flutterwave'] }).map((r) => r.code)).toEqual(['flutterwave']);
  });
  it('falls back to USD when the buyer currency cannot be charged', () => {
    expect(chooseChargeCurrency(rows, { currency: 'EUR', country: 'FR', available })).toBe('USD');
    expect(chooseChargeCurrency(rows, { currency: 'KES', country: 'KE', available })).toBe('KES');
    expect(chooseChargeCurrency(rows, { currency: 'EUR', country: 'FR', available: [] })).toBeNull();
  });
  it('only trusts a two-letter country', () => {
    expect(cleanCountry('ng')).toBe('NG');
    expect(cleanCountry("NG' or 1=1")).toBeNull();
  });
});

// ── Paystack signatures ───────────────────────────────────────────────────
describe('Paystack webhook signatures', () => {
  const body = JSON.stringify({ event: 'charge.success', data: { reference: 'nowopen-subscription-1733300000000-abcd1234', amount: 499500 } });
  const whsec = 'whsec_test_secret';
  const sign = (t: number, secret = whsec) => createHmac('sha512', secret).update(`${t}.${body}`).digest('hex');

  it('accepts a fresh timestamped signature, including during a rotation', async () => {
    const t = 1_760_270_400;
    expect(await verifyTimestampedSignature(body, `t=${t},v1=whk_a:${sign(t)}`, [whsec], t + 10)).toBe(true);
    const rotated = `t=${t},v1=whk_old:${sign(t, 'whsec_old')},v1=whk_new:${sign(t)}`;
    expect(await verifyTimestampedSignature(body, rotated, [whsec], t)).toBe(true);
  });
  it('refuses a stale, tampered, or unsigned delivery', async () => {
    const t = 1_760_270_400;
    expect(await verifyTimestampedSignature(body, `t=${t},v1=whk_a:${sign(t)}`, [whsec], t + 301)).toBe(false);
    expect(await verifyTimestampedSignature(body + ' ', `t=${t},v1=whk_a:${sign(t)}`, [whsec], t)).toBe(false);
    expect(await verifyTimestampedSignature(body, `t=${t}`, [whsec], t)).toBe(false);
    expect(await verifyTimestampedSignature(body, null, [whsec], t)).toBe(false);
    expect(await verifyTimestampedSignature(body, `t=${t},t=${t},v1=whk_a:${sign(t)}`, [whsec], t)).toBe(false);
  });
  it('checks the legacy x-paystack-signature with the secret key', async () => {
    const sk = 'sk_test_abc';
    const legacy = createHmac('sha512', sk).update(body).digest('hex');
    expect(await verifyLegacySignature(body, legacy, sk)).toBe(true);
    expect(await verifyLegacySignature(body, legacy, 'sk_test_other')).toBe(false);
    expect(await verifyLegacySignature(body, 'not-hex', sk)).toBe(false);
  });
  it('keys deliveries by body, so a retry is the same delivery', async () => {
    expect(await bodyDigest(body)).toBe(await bodyDigest(body));
    expect(await bodyDigest(body)).not.toBe(await bodyDigest(body + ' '));
  });
});

describe('refund and dispute events flag the original payment', () => {
  it('reads the reference from the documented field of each shape', () => {
    expect(refundOrDisputeFlag({ event: 'refund.processed', data: { transaction_reference: 'ref-1' } })).toEqual({ flag: 'refunded', reference: 'ref-1' });
    expect(refundOrDisputeFlag({ event: 'refund.pending', data: { transaction_reference: 'ref-1' } })!.flag).toBe('refund_pending');
    expect(refundOrDisputeFlag({ event: 'refund.failed', data: { transaction_reference: 'ref-1' } })!.flag).toBe('refund_failed');
    expect(refundOrDisputeFlag({ event: 'charge.dispute.create', data: { transaction: { reference: 'ref-2' }, transaction_reference: null } })).toEqual({ flag: 'disputed', reference: 'ref-2' });
    expect(refundOrDisputeFlag({ event: 'charge.dispute.resolve', data: { transaction: { reference: 'ref-2' } } })!.flag).toBe('dispute_resolved');
    expect(refundOrDisputeFlag({ event: 'charge.success', data: { reference: 'x' } })).toBeNull();
  });
});

// ── A paid plan is granted only for server-priced, real money ─────────────
describe('planGrantRefusal', () => {
  it('grants only server-priced live charges', () => {
    expect(planGrantRefusal({ price_source: 'server', provider_domain: 'live' }, false)).toBeNull();
    expect(planGrantRefusal({ price_source: null, provider_domain: 'live' }, false)).toBe('not server-priced');
    expect(planGrantRefusal({ price_source: 'server', provider_domain: 'test' }, false)).toBe('test-mode charge');
    expect(planGrantRefusal({ price_source: 'server', provider_domain: 'test' }, true)).toBeNull();
    expect(planGrantRefusal({ price_source: 'server', provider_domain: null }, true)).toBe('unknown charge domain');
  });
});

describe('checkout inputs', () => {
  it('only returns buyers to NowOpen', () => {
    expect(safeCallbackUrl('https://www.nowopenafrica.com/pricing')).toBe('https://www.nowopenafrica.com/pricing');
    expect(safeCallbackUrl('https://evil.example/https://www.nowopenafrica.com/')).toBeNull();
    expect(safeCallbackUrl('javascript:alert(1)')).toBeNull();
  });
  it('mints references the mobile verifier format accepts', () => {
    expect(mintReference('subscription')).toMatch(/^nowopen-subscription-\d{13}-[a-z0-9]{10}$/);
  });
});

// ── Wiring: no amount crosses from the browser ─────────────────────────────
describe('the browser never prices a checkout', () => {
  const modal = read('src/components/PaymentModal.tsx');
  const mobileInit = read('supabase/functions/initialize-transaction/index.ts');
  const migration = read('supabase/migrations/20261204010000_payment_engine.sql');

  it('PaymentModal starts checkouts through payment-checkout and resumes by access code', () => {
    expect(modal).toMatch(/startCheckout\(/);
    expect(modal).toMatch(/resumePaystackCheckout\(/);
    expect(modal).not.toMatch(/launchPaystackCheckout/);
    expect(modal).not.toMatch(/status: 'initiated'/);
  });
  it('initialize-transaction ignores the app amount and uses the shared pricer', () => {
    expect(mobileInit).toMatch(/startCheckout\(db, anon,/);
    expect(mobileInit).not.toMatch(/body\.amount|amount \* 100/);
  });
  it('the database lets a browser record a lead only', () => {
    expect(migration).toMatch(/coalesce\(status, 'lead'\) = 'lead'/);
    expect(migration).toMatch(/price_source is null/);
  });
});
