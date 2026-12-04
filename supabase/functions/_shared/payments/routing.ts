// Which gateways to offer a buyer, best first.
//
// Rule (founder, 2026-12-04: "auto-pick by country"): gateways that serve the
// buyer's country come first, then the rest that can charge the currency,
// each group by priority. Only gateways that are switched on, have a built
// adapter, and have keys configured are ever offered.
//
// Pure: no imports. Tested by Vitest.

export interface ProviderRow {
  code: string;
  name: string;
  enabled: boolean;
  adapter_ready: boolean;
  scope: "local" | "international" | "both";
  countries: string[];
  currencies: string[];
  methods: string[];
  priority: number;
}

export interface RouteRequest {
  currency: string;
  country?: string | null;
  /** Codes whose adapter exists and whose keys are set in this deployment. */
  available: string[];
}

export function routeProviders(rows: ProviderRow[], req: RouteRequest): ProviderRow[] {
  const currency = req.currency.toUpperCase();
  const country = (req.country ?? "").toUpperCase();
  return rows
    .filter((r) => r.enabled && r.adapter_ready && req.available.includes(r.code))
    .filter((r) => r.currencies.map((c) => c.toUpperCase()).includes(currency))
    .sort((a, b) => {
      const aLocal = country && a.countries.includes(country) ? 0 : 1;
      const bLocal = country && b.countries.includes(country) ? 0 : 1;
      return aLocal - bLocal || a.priority - b.priority || a.code.localeCompare(b.code);
    });
}

/**
 * The currency to charge in: the buyer's own if some offered gateway charges
 * it, otherwise USD if one does, otherwise null (nothing can take payment).
 */
export function chooseChargeCurrency(rows: ProviderRow[], req: RouteRequest): string | null {
  if (routeProviders(rows, req).length > 0) return req.currency.toUpperCase();
  if (routeProviders(rows, { ...req, currency: "USD" }).length > 0) return "USD";
  return null;
}

/** Two-letter country, or null. Never trusted for anything but ordering. */
export function cleanCountry(raw: unknown): string | null {
  const s = String(raw ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(s) ? s : null;
}
