// What NowOpen charges, priced on the server.
//
// ── WHY THIS FILE EXISTS ─────────────────────────────────────────────────
//
// Until 2026-12-04 every checkout sent its amount from the browser, and the
// verifiers compared Paystack's charge with that same number. A tampered page
// could pay N50 for a plan. Checkouts are now priced here (fixed products) or
// from the database (adverts, services) by payment-checkout and
// initialize-transaction. The browser's amount is never read.
//
// ── KEEP IN STEP WITH src/data/pricingPlans.ts ───────────────────────────
//
// The pricing page renders pricingPlans.ts; this file charges. Edge functions
// cannot import from src/, so the numbers are repeated here and
// src/test/priceCatalogue.test.ts fails the build if the two ever differ.
// Change both together.
//
// Pure: no imports. Bundled into edge functions and tested by Vitest.

export type CheckoutKind =
  | "subscription"
  | "creative_subscription"
  | "ai_addon"
  | "module"
  | "ad_boost"
  | "ad_campaign"
  | "placement_booking"
  | "service_booking";

export const CHECKOUT_KINDS: CheckoutKind[] = [
  "subscription", "creative_subscription", "ai_addon", "module",
  "ad_boost", "ad_campaign", "placement_booking", "service_booking",
];

export type BillingCycle = "monthly" | "annual";

/** Paid business tiers only (starter is free, enterprise is quoted by sales). */
export const BUSINESS_PLAN_PRICES: Record<string, { name: string; monthlyUsd: number; annualUsd: number }> = {
  growth: { name: "Growth", monthlyUsd: 3.33, annualUsd: 33.33 },
  "business-pro": { name: "Business Pro", monthlyUsd: 12, annualUsd: 120 },
};

export const CREATIVE_PLAN_PRICES: Record<string, { name: string; monthlyUsd: number }> = {
  "creative-pro": { name: "Creative Pro", monthlyUsd: 3.5 },
  "creative-studio": { name: "Creative Studio", monthlyUsd: 10 },
};

export const AI_ADDON_PRICES: Record<string, { name: string; monthlyUsd: number }> = {
  "ai-content": { name: "AI Content", monthlyUsd: 2.5 },
  "ai-marketing": { name: "AI Marketing", monthlyUsd: 5 },
  "ai-studio": { name: "AI Studio", monthlyUsd: 10 },
};

export const MODULE_PRICES: Record<string, { name: string; monthlyUsd: number }> = {
  "module-booking": { name: "Booking & Appointments", monthlyUsd: 1.67 },
  "module-hotel": { name: "Hotel Reservations", monthlyUsd: 3.33 },
  "module-restaurant": { name: "Restaurant Ordering", monthlyUsd: 2 },
  "module-event": { name: "Event Booking", monthlyUsd: 2 },
  "module-property": { name: "Property Listings", monthlyUsd: 2.67 },
  "module-marketplace": { name: "Marketplace", monthlyUsd: 2 },
  "module-live": { name: "Live Streaming", monthlyUsd: 3.33 },
  "module-crm": { name: "CRM", monthlyUsd: 2.67 },
  "module-inventory": { name: "Inventory", monthlyUsd: 2.67 },
  "module-staff": { name: "Staff Management", monthlyUsd: 1.67 },
};

export const BOOST_PRICES: Record<string, { label: string; usd: number }> = {
  "boost-7": { label: "7-Day Boost", usd: 3.5 },
  "boost-14": { label: "14-Day Boost", usd: 7 },
  "boost-30": { label: "30-Day Boost", usd: 13 },
};

export const DIGITAL_CAMPAIGN_STARTING_USD = 17;
export const FOUNDING_MEMBER_LIMIT = 1000;
export const FOUNDING_MEMBER_DISCOUNT = 0.5;

/** Booking lengths a placement checkout may ask for. */
export const MAX_PLACEMENT_DAYS = 365;

export interface PricedItem {
  kind: CheckoutKind;
  itemId: string | null;
  title: string;
  note: string;
  usd: number;
  cycle: BillingCycle | null;
  /**
   * Charged in this currency and amount exactly, with no conversion: a
   * Promote quote is priced by the database in the placement's currency
   * (promote_quote_for_checkout). `usd` is then the quote-day estimate, or 0
   * when no rate was on file; it is never what is charged.
   */
  local?: { currency: string; amount: number; usdKnown: boolean };
}

/** Cents, rounded the way Pricing.tsx rounds the founding discount. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface FixedPriceRequest {
  kind: CheckoutKind;
  itemId?: string | null;
  cycle?: BillingCycle | null;
  /** Fewer than FOUNDING_MEMBER_LIMIT businesses, counted as the pricing page counts them. */
  foundingOpen?: boolean;
}

/**
 * Price a fixed-catalogue product. Returns null for anything not sold this
 * way (unknown ids, free tiers, enterprise, and the two kinds priced from the
 * database: placement_booking and service_booking).
 */
export function priceFixedItem(req: FixedPriceRequest): PricedItem | null {
  const id = req.itemId ?? null;
  switch (req.kind) {
    case "subscription": {
      const tier = id ? BUSINESS_PLAN_PRICES[id] : undefined;
      if (!tier) return null;
      const cycle: BillingCycle = req.cycle === "annual" ? "annual" : "monthly";
      const base = cycle === "annual" ? tier.annualUsd : tier.monthlyUsd;
      const founding = Boolean(req.foundingOpen);
      const usd = founding ? round2(base * (1 - FOUNDING_MEMBER_DISCOUNT)) : base;
      return {
        kind: req.kind, itemId: id, cycle, usd,
        title: `${tier.name} plan — ${cycle}${founding ? " (founding member)" : ""}`,
        note: cycle === "annual" ? (founding ? "per year (founding pricing applied)" : "per year") : "per month",
      };
    }
    case "creative_subscription": {
      const tier = id ? CREATIVE_PLAN_PRICES[id] : undefined;
      if (!tier) return null;
      return { kind: req.kind, itemId: id, cycle: "monthly", usd: tier.monthlyUsd, title: `${tier.name} — monthly`, note: "per month" };
    }
    case "ai_addon": {
      const addon = id ? AI_ADDON_PRICES[id] : undefined;
      if (!addon) return null;
      return { kind: req.kind, itemId: id, cycle: "monthly", usd: addon.monthlyUsd, title: `${addon.name} — monthly`, note: "per month" };
    }
    case "module": {
      const mod = id ? MODULE_PRICES[id] : undefined;
      if (!mod) return null;
      return { kind: req.kind, itemId: id, cycle: "monthly", usd: mod.monthlyUsd, title: `${mod.name} module — monthly`, note: "per month" };
    }
    case "ad_boost": {
      const boost = id ? BOOST_PRICES[id] : undefined;
      if (!boost) return null;
      return { kind: req.kind, itemId: id, cycle: null, usd: boost.usd, title: `Listing Boost — ${boost.label}`, note: "one-off" };
    }
    case "ad_campaign":
      return {
        kind: req.kind, itemId: null, cycle: null, usd: DIGITAL_CAMPAIGN_STARTING_USD,
        title: "Digital Campaign (starting package)", note: "starting package",
      };
    default:
      return null;
  }
}

/** A placement: the advert's own day rate (USD, from the database) times days. */
export function pricePlacement(advert: { id: string | number; title: string; pricing: number | string | null }, days: number): PricedItem | null {
  const perDay = Number(advert.pricing);
  if (!Number.isFinite(perDay) || perDay <= 0) return null;
  if (!Number.isInteger(days) || days < 1 || days > MAX_PLACEMENT_DAYS) return null;
  return {
    kind: "placement_booking", itemId: String(advert.id), cycle: null,
    usd: round2(perDay * days),
    title: `${advert.title} — ${days}-day campaign`,
    note: `for ${days} day${days === 1 ? "" : "s"}`,
  };
}

/** A creative service: its listed price (USD, from the database). */
export function priceService(service: { id: string | number; title: string; pricing: number | string | null; pricing_model?: string | null }): PricedItem | null {
  const usd = Number(service.pricing);
  if (!Number.isFinite(usd) || usd <= 0) return null;
  return {
    kind: "service_booking", itemId: String(service.id), cycle: null, usd: round2(usd),
    title: service.title, note: service.pricing_model || "per project",
  };
}
