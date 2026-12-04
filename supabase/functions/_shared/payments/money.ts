// Converting a USD price into the amount a gateway charges.
//
// The rate comes from the same public source the site displays prices with
// (open.er-api.com, see src/lib/currency.ts), fetched by the server. When it
// cannot be fetched the checkout falls back to charging USD rather than
// inventing a rate. The rate used is stored on the payment intent.
//
// Pure helpers are exported for Vitest; fetchUsdRates touches the network.

/** Currencies with no minor unit: the gateway amount is whole units. */
const ZERO_DECIMAL = new Set(["XOF", "XAF", "UGX", "RWF", "JPY", "KRW"]);

export function minorUnitsPer(currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? 1 : 100;
}

/**
 * USD → minor units of `currency`. Non-USD amounts are rounded UP to a whole
 * unit of the currency (N1, KSh1): a buyer is never shown fractions of a naira,
 * and NowOpen never charges below the listed USD price.
 */
export function usdToMinor(usd: number, currency: string, rate: number): number {
  const code = currency.toUpperCase();
  if (!Number.isFinite(usd) || usd <= 0) throw new Error("price must be positive");
  if (code === "USD") return Math.round(usd * 100);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error(`no rate for ${code}`);
  const per = minorUnitsPer(code);
  const whole = Math.ceil(Math.round(usd * rate * 100) / 100);
  return whole * per;
}

export function minorToMajor(minor: number, currency: string): number {
  return minor / minorUnitsPer(currency);
}

export interface RatesSnapshot {
  rates: Record<string, number>;
  source: string;
  fetchedAt: number;
}

let cache: RatesSnapshot | null = null;
const TTL_MS = 60 * 60 * 1000;

/** USD-based rates, cached for an hour per function instance. Null when unreachable. */
export async function fetchUsdRates(): Promise<RatesSnapshot | null> {
  if (cache && Date.now() - cache.fetchedAt < TTL_MS) return cache;
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`rates ${res.status}`);
    const body = await res.json();
    if (body?.result !== "success" || typeof body.rates !== "object") throw new Error("bad rates payload");
    cache = { rates: body.rates, source: "open.er-api.com", fetchedAt: Date.now() };
    return cache;
  } catch (err) {
    console.error("fx rates unavailable:", err instanceof Error ? err.message : err);
    return cache; // a stale snapshot beats none; null if never fetched
  }
}
