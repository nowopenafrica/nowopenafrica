// Quote and start a checkout, priced by NowOpen.
//
// Shared by payment-checkout (web) and initialize-transaction (mobile). The
// caller's amount is never read: the price comes from catalogue.ts or the
// database, the currency from what an offered gateway can charge, the rate
// from money.ts. The intent row is written here with the service role and
// price_source = 'server'; only such rows can grant a plan.
//
// _shared is bundled at deploy time: redeploy payment-checkout,
// initialize-transaction, verify-payment and paystack-webhook after editing.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  CHECKOUT_KINDS, FOUNDING_MEMBER_LIMIT, priceFixedItem, priceService,
  type BillingCycle, type CheckoutKind, type PricedItem,
} from "./catalogue.ts";
import { fetchUsdRates, minorToMajor, usdToMinor } from "./money.ts";
import { chooseChargeCurrency, cleanCountry, routeProviders, type ProviderRow } from "./routing.ts";
import { ADAPTERS, availableAdapterCodes } from "./registry.ts";
import { REFERENCE_FORMAT, mintReference, safeCallbackUrl } from "./rules.ts";

export { safeCallbackUrl, mintReference };

export interface CheckoutRequest {
  kind: string;
  itemId?: string | null;
  cycle?: string | null;
  days?: number | null;
  currency?: string | null;
  country?: string | null;
  provider?: string | null;
  email?: string | null;
  name?: string | null;
  callbackUrl?: string | null;
  /** Mobile app: its own reference, accepted only in NowOpen's format. */
  reference?: string | null;
  userId?: string | null;
}

export interface OfferedProvider {
  code: string;
  name: string;
  methods: string[];
  local: boolean;
  testMode: boolean;
}

export interface Quote {
  item: PricedItem;
  currency: string;
  amountMinor: number;
  amountMajor: number;
  fxRate: number | null;
  fxSource: string | null;
  providers: OfferedProvider[];
}

export type QuoteResult = { ok: true; quote: Quote } | { ok: false; status: number; error: string };

export class CheckoutError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function foundingOpen(anon: SupabaseClient): Promise<boolean> {
  // Counted exactly as the pricing page counts (anon, under RLS), so the
  // discount the buyer saw is the discount they are charged.
  const { count, error } = await anon.from("businesses").select("id", { count: "exact", head: true });
  if (error) {
    console.error("founding count failed:", error.message);
    return false; // charge the list price rather than guess a discount
  }
  return (count ?? 0) < FOUNDING_MEMBER_LIMIT;
}

async function priceItem(db: SupabaseClient, anon: SupabaseClient, req: CheckoutRequest): Promise<PricedItem> {
  if (!CHECKOUT_KINDS.includes(req.kind as CheckoutKind)) throw new CheckoutError(400, "Unknown product.");
  const kind = req.kind as CheckoutKind;
  const cycle: BillingCycle | null = req.cycle === "annual" ? "annual" : req.cycle === "monthly" ? "monthly" : null;

  if (kind === "placement_booking") {
    // Promote 2.0, founder decision 2026-12-12: quote first. A placement is
    // paid for only after its media owner confirms the dates and NowOpen
    // issues a quote (Phase 4 adds promote quotes and opens this path for an
    // accepted quote only). Until then nobody pays for an unconfirmed site,
    // including by calling this endpoint directly.
    throw new CheckoutError(
      409,
      "Placements are paid for after the media owner confirms your dates and NowOpen sends a quote. Request a quote from the placement page.",
    );
  }
  if (kind === "service_booking") {
    const { data, error } = await db.from("media_services").select("id, title, pricing, pricing_model").eq("id", req.itemId ?? "").maybeSingle();
    if (error || !data) throw new CheckoutError(404, "That service is not available.");
    const priced = priceService(data);
    if (!priced) throw new CheckoutError(400, "That service is priced on request.");
    return priced;
  }
  const needsFounding = kind === "subscription";
  const priced = priceFixedItem({ kind, itemId: req.itemId, cycle, foundingOpen: needsFounding ? await foundingOpen(anon) : false });
  if (!priced) throw new CheckoutError(400, "That product is not sold online.");
  return priced;
}

export async function quoteCheckout(db: SupabaseClient, anon: SupabaseClient, req: CheckoutRequest): Promise<Quote> {
  const item = await priceItem(db, anon, req);

  const { data: rows, error } = await db.from("payment_providers").select("code, name, enabled, adapter_ready, scope, countries, currencies, methods, priority");
  if (error) throw new CheckoutError(500, "Could not load payment options.");
  const providerRows = (rows ?? []) as ProviderRow[];
  const available = availableAdapterCodes();
  const country = cleanCountry(req.country);
  const wanted = String(req.currency ?? "USD").toUpperCase().slice(0, 3) || "USD";

  let currency = chooseChargeCurrency(providerRows, { currency: wanted, country, available });
  let fxRate: number | null = null;
  let fxSource: string | null = null;
  if (currency && currency !== "USD") {
    const rates = await fetchUsdRates();
    const rate = rates?.rates?.[currency];
    if (typeof rate === "number" && rate > 0) {
      fxRate = rate;
      fxSource = rates!.source;
    } else {
      // No trustworthy rate: charge USD if a gateway can, never a guessed rate.
      currency = chooseChargeCurrency(providerRows, { currency: "USD", country, available });
    }
  }

  const routed = currency ? routeProviders(providerRows, { currency, country, available }) : [];
  const amountMinor = currency ? usdToMinor(item.usd, currency, fxRate ?? 1) : 0;
  return {
    item,
    currency: currency ?? "USD",
    amountMinor,
    amountMajor: currency ? minorToMajor(amountMinor, currency) : 0,
    fxRate,
    fxSource,
    providers: routed.map((r) => ({
      code: r.code,
      name: r.name,
      methods: r.methods,
      local: Boolean(country && r.countries.includes(country)),
      testMode: ADAPTERS[r.code]?.mode() !== "live",
    })),
  };
}

export interface StartedCheckout {
  reference: string;
  provider: string;
  currency: string;
  amountMinor: number;
  amountMajor: number;
  title: string;
  checkoutUrl?: string;
  accessCode?: string;
  testMode: boolean;
}

export async function startCheckout(db: SupabaseClient, anon: SupabaseClient, req: CheckoutRequest): Promise<StartedCheckout> {
  const email = String(req.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new CheckoutError(400, "Enter a valid email for the receipt.");

  const quote = await quoteCheckout(db, anon, req);
  if (quote.providers.length === 0) throw new CheckoutError(503, "Online payment is not available for this currency yet.");
  const chosen = quote.providers.find((p) => p.code === req.provider) ?? quote.providers[0];
  const adapter = ADAPTERS[chosen.code];

  let reference = mintReference(quote.item.kind);
  if (req.reference && REFERENCE_FORMAT.test(req.reference)) {
    const { data: taken } = await db.from("payment_intents").select("id").eq("reference", req.reference).maybeSingle();
    if (!taken) reference = req.reference;
  }

  const { error: insertError } = await db.from("payment_intents").insert({
    kind: quote.item.kind,
    item_id: quote.item.itemId,
    item_title: quote.item.title,
    amount_usd: quote.item.usd,
    currency: quote.currency,
    amount_local: quote.amountMajor,
    method: chosen.methods[0] ?? null,
    email,
    name: req.name ? String(req.name).slice(0, 120) : null,
    status: "initiated",
    provider: chosen.code,
    reference,
    user_id: req.userId ?? null,
    price_source: "server",
    fx_rate: quote.fxRate,
    fx_source: quote.fxSource,
    buyer_country: cleanCountry(req.country),
  });
  if (insertError) {
    console.error("checkout intent insert failed:", insertError.message);
    throw new CheckoutError(500, "Could not start the checkout.");
  }

  const init = await adapter.initialize({
    reference,
    amountMinor: quote.amountMinor,
    currency: quote.currency,
    email,
    name: req.name ?? null,
    callbackUrl: safeCallbackUrl(req.callbackUrl),
    metadata: { kind: quote.item.kind, item_id: quote.item.itemId, source: "nowopen" },
  });
  if (!init.ok) {
    await db.from("payment_intents").update({ status: "failed", updated_at: new Date().toISOString() }).eq("reference", reference);
    throw new CheckoutError(502, init.error);
  }

  return {
    reference,
    provider: chosen.code,
    currency: quote.currency,
    amountMinor: quote.amountMinor,
    amountMajor: quote.amountMajor,
    title: quote.item.title,
    checkoutUrl: init.checkoutUrl,
    accessCode: init.accessCode,
    testMode: chosen.testMode,
  };
}
