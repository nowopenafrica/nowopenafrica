import { supabase } from '../supabase';

/**
 * Premium downloads (founder, 2026-12-20): a Premium library design costs
 * NOC to download, and the cost is shown before anything is taken.
 *
 * The charge and the "already bought" check live in the database
 * (premium_download_quote / premium_download_buy, migration 20261220220000).
 * Buying a design once covers every later download of it by the same person.
 *
 * Which designs are Premium: the Premium library on Create (the engine
 * layouts). In the Studio that is a document with `sourceTemplateKey`;
 * Template Bank designs never carry one, and stay free.
 *
 * Honest limit: the design is drawn in the browser, so this is a paywall on
 * the download buttons, not a lock on the pixels. It is what every
 * template marketplace that renders client-side can offer.
 */

export interface PremiumQuote {
  /** NOC, or null when premium downloads are switched off. */
  cost: number | null;
  owned: boolean;
  /** NOC the person can spend now; null when signed out. */
  available: number | null;
  signedIn: boolean;
}

export type PremiumState =
  | { kind: 'off' }
  | { kind: 'signed-out'; cost: number }
  | { kind: 'owned'; cost: number }
  | { kind: 'can-buy'; cost: number; available: number; after: number }
  | { kind: 'short'; cost: number; available: number; shortfall: number };

export function premiumState(q: PremiumQuote): PremiumState {
  if (q.cost === null || !Number.isFinite(q.cost) || q.cost <= 0) return { kind: 'off' };
  if (!q.signedIn) return { kind: 'signed-out', cost: q.cost };
  if (q.owned) return { kind: 'owned', cost: q.cost };
  const available = q.available ?? 0;
  if (available >= q.cost) return { kind: 'can-buy', cost: q.cost, available, after: available - q.cost };
  return { kind: 'short', cost: q.cost, available, shortfall: q.cost - available };
}

/** The key the ledger records: a Premium document's template key. */
export function premiumKeyOf(doc: { sourceTemplateKey?: string } | null | undefined): string | null {
  const k = doc?.sourceTemplateKey;
  return typeof k === 'string' && /^[A-Za-z0-9_.:-]{1,120}$/.test(k) ? k : null;
}

export function readQuote(raw: unknown): PremiumQuote | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return {
    cost: typeof r.cost === 'number' ? r.cost : null,
    owned: r.owned === true,
    available: typeof r.available === 'number' ? r.available : null,
    signedIn: r.signed_in === true,
  };
}

export async function quotePremium(key: string, signedIn: boolean): Promise<PremiumQuote | null> {
  /* Signed out the function is not callable; the price comes from the public tier table instead. */
  if (!signedIn) return null;
  const { data, error } = await supabase.rpc('premium_download_quote', { p_key: key });
  if (error) return null;
  return readQuote(data);
}

export type BuyResult =
  | { ok: true; charged: boolean }
  | { ok: false; reason: 'short' | 'signed-out' | 'off' | 'error'; message: string };

export function readBuyError(message: string): BuyResult {
  if (/not enough credits/i.test(message)) return { ok: false, reason: 'short', message: 'You do not have enough NOC for this design.' };
  if (/sign in|not signed in/i.test(message)) return { ok: false, reason: 'signed-out', message: 'Sign in to download premium designs.' };
  if (/disabled|not available|unknown action|not priced|switched off/i.test(message)) {
    return { ok: false, reason: 'off', message: 'Premium downloads are not available right now. Nothing was charged.' };
  }
  return { ok: false, reason: 'error', message: 'The payment did not go through. Nothing was charged. Try again.' };
}

export async function buyPremium(key: string): Promise<BuyResult> {
  try {
    const { data, error } = await supabase.rpc('premium_download_buy', { p_key: key });
    if (error) return readBuyError(error.message ?? '');
    const d = (data ?? {}) as Record<string, unknown>;
    return d.owned === true ? { ok: true, charged: d.charged === true } : readBuyError('');
  } catch {
    return { ok: false, reason: 'error', message: 'Could not reach NowOpen. Check your connection. Nothing was charged.' };
  }
}
