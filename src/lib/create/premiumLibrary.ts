import { createContext, useContext } from 'react';

import { formatNoc } from '../credits/noc';
import { priceText, type TierTable } from './tiers';

/*
 * The Premium library: the designs Create had before the Template Bank,
 * kept as a paid category (founder, 2026-12-12). Its one price is the
 * credit_actions row create.template.premium-library (migration
 * 20261212110000), read through tiers.ts, never typed here. The row is
 * switched off, so the price is shown as set, not as payable: buying opens
 * with entitlements, and until then every design stays free to edit.
 */
export const PREMIUM_ITEM = 'premium-library';

export interface PremiumPrice {
  /** "25 NOC", or null when the row could not be read: then no price is shown. */
  short: string | null;
  /** "25 NOC (₦1,250)". */
  long: string | null;
  onSale: boolean;
}

export function premiumPrice(table: TierTable | null): PremiumPrice {
  const info = table?.byItem.get(PREMIUM_ITEM);
  if (!table || !info || info.tier === 'free') return { short: null, long: null, onSale: false };
  return { short: formatNoc(info.noc), long: priceText(info, table.minorPerNoc, table.currency), onSale: info.onSale };
}

/** Set around the Premium section: every design card inside wears the badge. */
export const PremiumContext = createContext<PremiumPrice | null>(null);
export const usePremium = (): PremiumPrice | null => useContext(PremiumContext);
