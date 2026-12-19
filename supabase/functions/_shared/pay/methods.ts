// NowOpen Pay: what a receiving method is, and what counts as a valid one.
//
// One source of truth for the settings form (src/components/dashboard/
// PaymentsManager.tsx imports this file) and the pay-settings edge function,
// which re-validates everything the browser sends. Pure: no Deno, no network.
//
// Nigeria first. Other markets are listed so a business there can record
// bank or mobile-money instructions; nothing here talks to a provider.

export const PAY_KINDS = ["bank_transfer", "mobile_money", "pay_on_delivery", "external_link"] as const;
export type PayKind = (typeof PAY_KINDS)[number];

export const KIND_LABELS: Record<PayKind, string> = {
  bank_transfer: "Bank transfer",
  mobile_money: "Mobile money",
  pay_on_delivery: "Pay on delivery",
  external_link: "Payment link",
};

export const KIND_HINTS: Record<PayKind, string> = {
  bank_transfer: "Customers transfer straight into your account.",
  mobile_money: "Customers send to your wallet number.",
  pay_on_delivery: "Cash or transfer when the order arrives.",
  external_link: "A checkout page you already use (Paystack, Flutterwave, Selar…).",
};

/** Kinds that carry an account number, which is encrypted and never shown in full. */
export const ACCOUNT_KINDS: readonly PayKind[] = ["bank_transfer", "mobile_money"];

export interface PayCountry {
  code: string;
  name: string;
  currency: string;
  /** Digits in a bank account number, when the country fixes it. */
  bankDigits?: number;
  banks: string[];
  wallets: string[];
}

// Bank and wallet names are suggestions for the form's list; "Other" lets a
// business type its own. They are not an integration list.
export const PAY_COUNTRIES: PayCountry[] = [
  {
    code: "NG", name: "Nigeria", currency: "NGN", bankDigits: 10,
    banks: [
      "Access Bank", "Citibank Nigeria", "Ecobank Nigeria", "Fidelity Bank", "First Bank of Nigeria",
      "First City Monument Bank (FCMB)", "Globus Bank", "Guaranty Trust Bank (GTBank)", "Heritage Bank",
      "Jaiz Bank", "Keystone Bank", "Kuda Microfinance Bank", "Lotus Bank", "Moniepoint Microfinance Bank",
      "OPay", "PalmPay", "Parallex Bank", "Polaris Bank", "Premium Trust Bank", "Providus Bank",
      "Stanbic IBTC Bank", "Standard Chartered Nigeria", "Sterling Bank", "SunTrust Bank", "Taj Bank",
      "Titan Trust Bank", "Union Bank of Nigeria", "United Bank for Africa (UBA)", "Unity Bank",
      "VFD Microfinance Bank", "Wema Bank (ALAT)", "Zenith Bank",
    ],
    wallets: ["OPay", "PalmPay", "Moniepoint", "Paga", "Kuda"],
  },
  { code: "GH", name: "Ghana", currency: "GHS", banks: [], wallets: ["MTN Mobile Money", "Telecel Cash", "AirtelTigo Money"] },
  { code: "KE", name: "Kenya", currency: "KES", banks: [], wallets: ["M-Pesa", "Airtel Money"] },
  { code: "ZA", name: "South Africa", currency: "ZAR", banks: [], wallets: [] },
  { code: "UG", name: "Uganda", currency: "UGX", banks: [], wallets: ["MTN Mobile Money", "Airtel Money"] },
  { code: "TZ", name: "Tanzania", currency: "TZS", banks: [], wallets: ["M-Pesa", "Tigo Pesa", "Airtel Money"] },
  { code: "RW", name: "Rwanda", currency: "RWF", banks: [], wallets: ["MTN MoMo", "Airtel Money"] },
];

export const DEFAULT_COUNTRY = "NG";

export function countryFor(code: string | null | undefined): PayCountry | undefined {
  return PAY_COUNTRIES.find((c) => c.code === code);
}

/** The local currency, or USD for a business that bills in dollars. */
export function currenciesFor(code: string): string[] {
  const c = countryFor(code);
  return c ? [c.currency, "USD"] : [];
}

export const ACCOUNT_TYPES = ["savings", "current", "domiciliary", "other"] as const;

export interface MethodInput {
  id?: string | null;
  kind?: string;
  country?: string;
  currency?: string;
  label?: string | null;
  enabled?: boolean;
  is_default?: boolean;
  instructions?: string | null;
  bank_name?: string | null;
  account_name?: string | null;
  account_number?: string | null;
  account_type?: string | null;
  branch?: string | null;
  provider?: string | null;
  url?: string | null;
}

/** What the database row's non-secret columns will hold. */
export interface CleanMethod {
  kind: PayKind;
  country: string;
  currency: string;
  label: string | null;
  enabled: boolean;
  is_default: boolean;
  instructions: string | null;
  details: Record<string, string>;
  /** Digits only, present when a new number was supplied. */
  account_number: string | null;
}

export type Validation =
  | { ok: true; value: CleanMethod }
  | { ok: false; errors: Record<string, string> };

/** Trim, collapse whitespace, drop control characters. */
export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const s = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

/** Instructions keep their line breaks. */
function cleanMultiline(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const s = value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return s ? s.slice(0, max) : null;
}

/** Spaces and dashes are how people type account numbers; nothing else is allowed. */
export function accountDigits(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const s = value.replace(/[\s-]/g, "");
  return s || null;
}

export function last4(digits: string): string {
  return digits.slice(-4);
}

export function maskAccount(last: string | null | undefined): string {
  return last ? `•••• ${last}` : "";
}

export function safeHttpsUrl(value: unknown): string | null {
  const s = cleanText(value, 300);
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || !u.hostname.includes(".") || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Validate one method.
 *
 * `hasStoredAccount` says whether the row being edited already has an
 * encrypted number: editing a label must not force the owner to retype the
 * account, but adding a bank account without one is refused.
 */
export function validateMethod(input: MethodInput, hasStoredAccount = false): Validation {
  const errors: Record<string, string> = {};

  const kind = PAY_KINDS.includes(input.kind as PayKind) ? (input.kind as PayKind) : null;
  if (!kind) errors.kind = "Choose how customers will pay.";

  const country = countryFor(input.country);
  if (!country) errors.country = "Choose a country.";

  const currency = typeof input.currency === "string" ? input.currency.toUpperCase() : "";
  if (country && !currenciesFor(country.code).includes(currency)) {
    errors.currency = `Use ${country.currency} or USD.`;
  }

  const details: Record<string, string> = {};
  let accountNumber: string | null = null;

  if (kind && ACCOUNT_KINDS.includes(kind)) {
    const accountName = cleanText(input.account_name, 100);
    if (!accountName || accountName.length < 2) errors.account_name = "Enter the name on the account, exactly as the bank shows it.";
    else details.account_name = accountName;

    const raw = accountDigits(input.account_number);
    if (raw) {
      if (!/^[0-9]+$/.test(raw)) {
        errors.account_number = "Use digits only.";
      } else if (kind === "bank_transfer" && country?.bankDigits && raw.length !== country.bankDigits) {
        errors.account_number = `${country.name} account numbers are ${country.bankDigits} digits.`;
      } else if (kind === "bank_transfer" && !country?.bankDigits && (raw.length < 6 || raw.length > 20)) {
        errors.account_number = "Account numbers are 6 to 20 digits.";
      } else if (kind === "mobile_money" && (raw.length < 7 || raw.length > 15)) {
        errors.account_number = "Enter the wallet or phone number, 7 to 15 digits.";
      } else {
        accountNumber = raw;
      }
    } else if (!hasStoredAccount) {
      errors.account_number = kind === "bank_transfer" ? "Enter the account number." : "Enter the wallet number.";
    }
  }

  if (kind === "bank_transfer") {
    const bank = cleanText(input.bank_name, 80);
    if (!bank) errors.bank_name = "Choose or type the bank.";
    else details.bank_name = bank;
    const type = cleanText(input.account_type, 20);
    if (type) {
      if ((ACCOUNT_TYPES as readonly string[]).includes(type)) details.account_type = type;
      else errors.account_type = "Choose an account type.";
    }
    const branch = cleanText(input.branch, 80);
    if (branch) details.branch = branch;
  }

  if (kind === "mobile_money") {
    const provider = cleanText(input.provider, 60);
    if (!provider) errors.provider = "Choose or type the wallet provider.";
    else details.provider = provider;
  }

  if (kind === "external_link") {
    const url = safeHttpsUrl(input.url);
    if (!url) errors.url = "Enter a full https:// link.";
    else details.url = url;
  }

  const label = cleanText(input.label, 60);
  const instructions = cleanMultiline(input.instructions, 500);

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      kind: kind as PayKind,
      country: (country as PayCountry).code,
      currency,
      label,
      enabled: input.enabled !== false,
      is_default: input.is_default === true,
      instructions,
      details,
      account_number: accountNumber,
    },
  };
}

/** How many live methods one business may keep. */
export const MAX_METHODS = 10;

/** Checkout warns customers for this long after a business changes an account. */
export const RECENT_CHANGE_HOURS = 48;

export function recentlyChanged(detailsChangedAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!detailsChangedAt) return false;
  const t = Date.parse(detailsChangedAt);
  if (Number.isNaN(t)) return false;
  return now.getTime() - t < RECENT_CHANGE_HOURS * 3_600_000;
}

/** A one-line description of a method, never containing a full account number. */
export function describeMethod(m: { kind: string; label?: string | null; details?: Record<string, unknown> | null; account_last4?: string | null }): string {
  const d = m.details ?? {};
  const parts: string[] = [];
  if (m.kind === "bank_transfer") parts.push(String(d.bank_name ?? "Bank"), maskAccount(m.account_last4));
  else if (m.kind === "mobile_money") parts.push(String(d.provider ?? "Wallet"), maskAccount(m.account_last4));
  else if (m.kind === "external_link") {
    try { parts.push(new URL(String(d.url)).hostname); } catch { parts.push("Payment link"); }
  } else parts.push(KIND_LABELS.pay_on_delivery);
  return [m.label, ...parts].filter(Boolean).join(" · ");
}
