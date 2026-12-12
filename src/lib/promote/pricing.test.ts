import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: { rpc: vi.fn() } }));

import { parsePlacementPrice, UNPRICED_WORDS } from './pricing';

const reseller = {
  priced: true, currency: 'NGN', rate_period: 'month', units: 1, model: 'reseller',
  provider_rate: 500000, provider_subtotal: 500000, commission_pct: 7.5, commission_source: 'agreement',
  commission_amount: 37500, commission_paid_by: 'customer', media_subtotal: 537500,
  production_cost: null, installation_cost: null, customer_subtotal: 537500, taxes: null,
};

describe('parsePlacementPrice', () => {
  it('reads the brief example as the database returns it, adding nothing', () => {
    const p = parsePlacementPrice(reseller);
    expect(p).toMatchObject({ priced: true, providerRate: 500000, commissionAmount: 37500, customerSubtotal: 537500, commissionPaidBy: 'customer' });
  });

  it('keeps an undisclosed provider rate hidden rather than inventing one', () => {
    const p = parsePlacementPrice({ ...reseller, provider_rate: null, provider_subtotal: null });
    expect(p.priced && p.providerRate).toBeNull();
    expect(p.priced && p.customerSubtotal).toBe(537500);
  });

  it('referral: the provider pays the fee', () => {
    const p = parsePlacementPrice({ ...reseller, model: 'referral', commission_paid_by: 'provider', media_subtotal: 500000, customer_subtotal: 500000 });
    expect(p).toMatchObject({ priced: true, model: 'referral', commissionPaidBy: 'provider', customerSubtotal: 500000 });
  });

  it('no agreement is unpriced with a reason, never a zero price', () => {
    const p = parsePlacementPrice({ priced: false, reason: 'no_agreement', currency: 'NGN' });
    expect(p).toEqual({ priced: false, reason: 'no_agreement', currency: 'NGN' });
    expect(UNPRICED_WORDS.no_agreement).toBe('Price confirmed on quote');
  });

  it('a malformed priced row is treated as unpriced', () => {
    expect(parsePlacementPrice({ ...reseller, customer_subtotal: 'abc' }).priced).toBe(false);
    expect(parsePlacementPrice(null).priced).toBe(false);
    expect(parsePlacementPrice({ priced: false, reason: 'something new' })).toMatchObject({ priced: false, reason: 'not_found' });
  });
});
