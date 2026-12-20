import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('../supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { buyPremium, premiumKeyOf, premiumState, readBuyError, readQuote } from './premiumDownload';

describe('premiumState', () => {
  const q = { cost: 25, owned: false, available: 40, signedIn: true };
  it('says what will happen before anything is taken', () => {
    expect(premiumState(q)).toEqual({ kind: 'can-buy', cost: 25, available: 40, after: 15 });
    expect(premiumState({ ...q, available: 10 })).toEqual({ kind: 'short', cost: 25, available: 10, shortfall: 15 });
    expect(premiumState({ ...q, owned: true })).toEqual({ kind: 'owned', cost: 25 });
    expect(premiumState({ ...q, signedIn: false, available: null })).toEqual({ kind: 'signed-out', cost: 25 });
    expect(premiumState({ ...q, cost: null })).toEqual({ kind: 'off' });
  });
  it('exactly enough is enough', () => {
    expect(premiumState({ ...q, available: 25 })).toMatchObject({ kind: 'can-buy', after: 0 });
  });
});

describe('premiumKeyOf', () => {
  it('only Premium documents have a key; Template Bank ones do not', () => {
    expect(premiumKeyOf({ sourceTemplateKey: 'salon-flyer' })).toBe('salon-flyer');
    expect(premiumKeyOf({})).toBeNull();
    expect(premiumKeyOf({ sourceTemplateKey: 'bad key!' })).toBeNull();
    expect(premiumKeyOf(null)).toBeNull();
  });
});

describe('reading the database', () => {
  it('reads a quote defensively', () => {
    expect(readQuote({ cost: 25, owned: false, available: 3, signed_in: true })).toEqual({ cost: 25, owned: false, available: 3, signedIn: true });
    expect(readQuote({ cost: null })).toMatchObject({ cost: null, signedIn: false });
    expect(readQuote(null)).toBeNull();
  });
  it('turns ledger errors into plain words', () => {
    expect(readBuyError('Not enough credits: 3 available, 25 needed')).toMatchObject({ reason: 'short' });
    expect(readBuyError('Not signed in.')).toMatchObject({ reason: 'signed-out' });
    expect(readBuyError('whatever')).toMatchObject({ reason: 'error' });
  });
  it('buys once and reports a repeat as not charged', async () => {
    rpc.mockResolvedValueOnce({ data: { owned: true, charged: true }, error: null });
    expect(await buyPremium('k')).toEqual({ ok: true, charged: true });
    rpc.mockResolvedValueOnce({ data: { owned: true, charged: false }, error: null });
    expect(await buyPremium('k')).toEqual({ ok: true, charged: false });
    expect(rpc).toHaveBeenCalledWith('premium_download_buy', { p_key: 'k' });
  });
});
