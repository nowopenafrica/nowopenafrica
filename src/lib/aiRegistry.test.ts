import { describe, it, expect } from 'vitest';
import { canSwitchOn, testCostLabel, type RegistryModel } from './aiRegistry';

const m = (over: Partial<RegistryModel>): RegistryModel => ({
  id: 'fal:x', provider_id: 'fal', label: 'X', developer: null, modality: 'image', access_tier: 'standard',
  classification: 'PAID_HOSTED', commercial_use: 'allowed', licence: null, price_unit: 'per_megapixel',
  price_usd: 0.003, daily_limit_per_user: 10, lifecycle: 'testing', last_test_at: '2026-11-30T00:00:00Z',
  last_test_ok: true, last_verified_at: '2026-11-30T00:00:00Z', sort: 1, notes: null, ...over,
}) as RegistryModel;

describe('canSwitchOn', () => {
  it('allows a tested, licence-reviewed, priced model', () => expect(canSwitchOn(m({}))).toEqual({ ok: true }));
  it('needs a passing test', () => expect(canSwitchOn(m({ last_test_ok: false }))).toMatchObject({ ok: false }));
  it('needs the licence reviewed', () => expect(canSwitchOn(m({ commercial_use: 'unknown' }))).toMatchObject({ ok: false }));
  it('needs a price for a paid model', () => expect(canSwitchOn(m({ price_usd: null }))).toMatchObject({ ok: false }));
  it('a free-allowance model needs no dollar price', () =>
    expect(canSwitchOn(m({ access_tier: 'free', classification: 'FREE_HOSTED', price_unit: 'neurons', price_usd: null }))).toEqual({ ok: true }));
  it('never a deprecated model', () => expect(canSwitchOn(m({ lifecycle: 'deprecated' }))).toMatchObject({ ok: false }));
});

describe('testCostLabel', () => {
  it('names the unit', () => expect(testCostLabel(m({}))).toBe('$0.003 per megapixel'));
  it('says when a price is unknown', () => expect(testCostLabel(m({ price_usd: null }))).toBe('Price not confirmed'));
});
