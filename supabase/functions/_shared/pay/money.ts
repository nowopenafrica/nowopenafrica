// Money for NowOpen Pay: integer minor units everywhere (kobo, pesewas, cents).
// Pure; shared by the browser and the pay-order edge function.

/** Digits after the decimal point. ISO 4217: UGX and RWF have none. */
const MINOR_DIGITS: Record<string, number> = {
  NGN: 2, GHS: 2, KES: 2, ZAR: 2, TZS: 2, USD: 2, UGX: 0, RWF: 0,
};

export const PAY_CURRENCIES = Object.keys(MINOR_DIGITS);

export function minorDigits(currency: string): number {
  return MINOR_DIGITS[currency] ?? 2;
}

/** One order may not exceed this many major units (₦1bn and its peers). */
export const MAX_MAJOR = 1_000_000_000;

/**
 * Read an amount someone typed ("150,000", "150000.50", "₦ 2,500") into minor
 * units. Returns null for anything that is not one clear positive amount:
 * two numbers, a range, more decimals than the currency has, or zero.
 */
export function parseMajor(input: unknown, currency: string): number | null {
  if (typeof input !== "string" && typeof input !== "number") return null;
  const s = String(input).replace(/[\s,]/g, "").replace(/^[^\d.\-]+/, "");
  const digits = minorDigits(currency);
  const pattern = digits > 0 ? new RegExp(`^(\\d{1,10})(?:\\.(\\d{1,${digits}}))?$`) : /^(\d{1,10})$/;
  const m = pattern.exec(s);
  if (!m) return null;
  const whole = Number(m[1]);
  const frac = digits > 0 ? Number((m[2] ?? "").padEnd(digits, "0") || "0") : 0;
  const minor = whole * 10 ** digits + frac;
  if (!Number.isSafeInteger(minor) || minor <= 0 || whole > MAX_MAJOR) return null;
  return minor;
}

/** "₦150,000.00". Falls back to "NGN 150,000.00" where Intl lacks the currency. */
export function formatMinor(minor: number, currency: string, locale = "en-NG"): string {
  const digits = minorDigits(currency);
  const major = minor / 10 ** digits;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(digits)}`;
  }
}
