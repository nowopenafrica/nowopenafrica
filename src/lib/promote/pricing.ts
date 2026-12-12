/**
 * Client for public.promote_price(), the one Promote pricing function
 * (migration 20261212120000_promote_inventory_foundation).
 *
 * The database computes the commission, once, at read time. This module only
 * reads what it returns: it never adds a fee, converts a currency or sums
 * lines itself, so the browser, the chatbot and the MCP server cannot drift
 * apart on a price.
 */
import { supabase } from '../supabase';

export type UnpricedReason =
  | 'not_found'
  | 'not_listed'
  | 'bad_units'
  | 'no_rate'
  | 'unknown_currency'
  | 'no_agreement';

export type PlacementPrice =
  | { priced: false; reason: UnpricedReason; currency: string | null }
  | {
      priced: true;
      currency: string;
      ratePeriod: string;
      units: number;
      model: 'reseller' | 'referral';
      /** Null when the provider has not agreed to disclose its own rate. */
      providerRate: number | null;
      providerSubtotal: number | null;
      commissionPct: number;
      commissionAmount: number;
      commissionPaidBy: 'customer' | 'provider';
      mediaSubtotal: number;
      productionCost: number | null;
      installationCost: number | null;
      customerSubtotal: number;
    };

const REASONS: readonly UnpricedReason[] = ['not_found', 'not_listed', 'bad_units', 'no_rate', 'unknown_currency', 'no_agreement'];

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Reads the jsonb the function returns. Anything malformed is unpriced, never zero. */
export function parsePlacementPrice(raw: unknown): PlacementPrice {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const currency = typeof r.currency === 'string' ? r.currency : null;
  if (r.priced !== true) {
    const reason = REASONS.includes(r.reason as UnpricedReason) ? (r.reason as UnpricedReason) : 'not_found';
    return { priced: false, reason, currency };
  }
  const commissionPct = num(r.commission_pct);
  const commissionAmount = num(r.commission_amount);
  const mediaSubtotal = num(r.media_subtotal);
  const customerSubtotal = num(r.customer_subtotal);
  const units = num(r.units);
  const model = r.model === 'reseller' || r.model === 'referral' ? r.model : null;
  if (
    !currency || typeof r.rate_period !== 'string' || model === null || units === null ||
    commissionPct === null || commissionAmount === null || mediaSubtotal === null || customerSubtotal === null
  ) {
    return { priced: false, reason: 'not_found', currency };
  }
  return {
    priced: true,
    currency,
    ratePeriod: r.rate_period,
    units,
    model,
    providerRate: num(r.provider_rate),
    providerSubtotal: num(r.provider_subtotal),
    commissionPct,
    commissionAmount,
    commissionPaidBy: r.commission_paid_by === 'customer' ? 'customer' : 'provider',
    mediaSubtotal,
    productionCost: num(r.production_cost),
    installationCost: num(r.installation_cost),
    customerSubtotal,
  };
}

/** Plain words for why a placement shows no customer price. */
export const UNPRICED_WORDS: Record<UnpricedReason, string> = {
  not_found: 'Price not available',
  not_listed: 'No longer listed',
  bad_units: 'Choose a campaign length',
  no_rate: 'Price on request',
  unknown_currency: 'Price on request',
  no_agreement: 'Price confirmed on quote',
};

export async function fetchPlacementPrice(advertId: string, units = 1): Promise<PlacementPrice> {
  const { data, error } = await supabase.rpc('promote_price', { p_advert_id: advertId, p_units: units });
  if (error) {
    console.error('promote_price failed:', error.message);
    return { priced: false, reason: 'not_found', currency: null };
  }
  return parsePlacementPrice(data);
}
