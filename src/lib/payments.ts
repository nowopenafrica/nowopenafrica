// Payment provider integration.
//
// Paystack inline checkout runs entirely client-side with a PUBLIC key —
// set VITE_PAYSTACK_PUBLIC_KEY in .env to activate live payments (cards,
// bank transfer, mobile money and USSD are all handled inside Paystack's
// widget). Until a key is configured, checkouts are captured as payment
// intents ('lead') so launch-day demand isn't lost.
//
// IMPORTANT for go-live: verify transactions server-side (Paystack
// /transaction/verify with the SECRET key, e.g. in a Supabase edge
// function) before fulfilling — the client callback alone is not proof
// of payment.

export const PAYSTACK_PUBLIC_KEY: string | undefined = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY;

export const paymentsLive = Boolean(PAYSTACK_PUBLIC_KEY);

/** Currencies Paystack can charge directly; anything else falls back to USD. */
export const PAYSTACK_CURRENCIES = ['NGN', 'GHS', 'ZAR', 'KES', 'USD'];

export interface PaymentMethod {
  id: 'card' | 'mobile_money' | 'bank_transfer' | 'intl_card';
  label: string;
  description: string;
  provider: 'paystack' | 'stripe';
}

export const PAYMENT_METHODS: PaymentMethod[] = [
  { id: 'card', label: 'Debit / Credit Card', description: 'Visa, Mastercard, Verve', provider: 'paystack' },
  { id: 'mobile_money', label: 'Mobile Money', description: 'M-Pesa, MTN MoMo, Airtel Money', provider: 'paystack' },
  { id: 'bank_transfer', label: 'Bank Transfer', description: 'Instant pay-by-transfer & USSD', provider: 'paystack' },
  { id: 'intl_card', label: 'International Card', description: 'Billed in USD', provider: 'stripe' },
];

let paystackScriptPromise: Promise<void> | null = null;

function loadPaystackScript(): Promise<void> {
  if (paystackScriptPromise) return paystackScriptPromise;
  paystackScriptPromise = new Promise((resolve, reject) => {
    if ((window as any).PaystackPop) return resolve();
    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v2/inline.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      paystackScriptPromise = null;
      reject(new Error('Could not load the Paystack checkout script'));
    };
    document.head.appendChild(script);
  });
  return paystackScriptPromise;
}

export interface PaystackChargeOptions {
  email: string;
  /** Amount in MAJOR units of `currency` (e.g. 5000 for ₦5,000) */
  amount: number;
  currency: string;
  reference: string;
  onSuccess: (reference: string) => void;
  onCancel: () => void;
}

export async function launchPaystackCheckout(opts: PaystackChargeOptions): Promise<void> {
  if (!PAYSTACK_PUBLIC_KEY) throw new Error('Paystack public key not configured');
  await loadPaystackScript();
  const PaystackPop = (window as any).PaystackPop;
  const popup = new PaystackPop();
  popup.newTransaction({
    key: PAYSTACK_PUBLIC_KEY,
    email: opts.email,
    amount: Math.round(opts.amount * 100), // minor units
    currency: opts.currency,
    reference: opts.reference,
    onSuccess: (transaction: { reference: string }) => opts.onSuccess(transaction.reference),
    onCancel: opts.onCancel,
  });
}

export interface ResumeCheckoutOptions {
  /** From payment-checkout: Paystack's access code for an order NowOpen priced. */
  accessCode: string;
  onSuccess: () => void;
  onCancel: () => void;
  onError?: (err: unknown) => void;
}

/** Opens Paystack's popup for a transaction the server already initialised,
 * so the browser never states an amount (InlineJS v2 resumeTransaction). */
export async function resumePaystackCheckout(opts: ResumeCheckoutOptions): Promise<void> {
  await loadPaystackScript();
  const PaystackPop = (window as any).PaystackPop;
  const popup = new PaystackPop();
  popup.resumeTransaction(opts.accessCode, {
    onSuccess: () => opts.onSuccess(),
    onCancel: opts.onCancel,
    onError: (err: unknown) => (opts.onError ?? opts.onCancel)(err),
  });
}

// ── Server-priced checkout (payment-checkout edge function) ─────────────────

export interface CheckoutProduct {
  kind: string;
  itemId?: string | null;
  cycle?: 'monthly' | 'annual' | null;
  days?: number | null;
}

export interface OfferedGateway {
  code: string;
  name: string;
  methods: string[];
  local: boolean;
  testMode: boolean;
}

export interface CheckoutQuote {
  title: string;
  note: string;
  usd: number;
  currency: string;
  amountMinor: number;
  amountMajor: number;
  fxRate: number | null;
  fxSource: string | null;
  providers: OfferedGateway[];
}

export interface StartedCheckout {
  reference: string;
  provider: string;
  currency: string;
  amountMajor: number;
  title: string;
  checkoutUrl?: string;
  accessCode?: string;
  testMode: boolean;
}

async function callCheckout<T>(body: Record<string, unknown>, accessToken?: string | null): Promise<T> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const response = await fetch(`${supabaseUrl}/functions/v1/payment-checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken || supabaseAnonKey}`, apikey: supabaseAnonKey },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Checkout failed (${response.status})`);
  return data as T;
}

/** accessToken: needed only where the price depends on who is buying (a Promote quote). */
export function quoteCheckout(product: CheckoutProduct, currency: string, country: string | null, accessToken?: string | null): Promise<CheckoutQuote> {
  return callCheckout<CheckoutQuote>({ action: 'quote', ...product, currency, country }, accessToken);
}

export function startCheckout(
  product: CheckoutProduct,
  opts: { currency: string; country: string | null; provider: string; email: string; name?: string | null; callbackUrl?: string },
  accessToken?: string | null,
): Promise<StartedCheckout> {
  return callCheckout<StartedCheckout>({ action: 'start', ...product, ...opts }, accessToken);
}

const TZ_COUNTRY: Record<string, string> = {
  'Africa/Lagos': 'NG', 'Africa/Accra': 'GH', 'Africa/Nairobi': 'KE', 'Africa/Johannesburg': 'ZA',
  'Africa/Kampala': 'UG', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kigali': 'RW', 'Africa/Lusaka': 'ZM',
  'Africa/Abidjan': 'CI', 'Africa/Dakar': 'SN', 'Africa/Douala': 'CM', 'Africa/Cairo': 'EG',
  'Europe/London': 'GB', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Los_Angeles': 'US', 'America/Toronto': 'CA',
};

/** The buyer's likely country, used only to put local gateways first. */
export function detectCountry(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (TZ_COUNTRY[tz]) return TZ_COUNTRY[tz];
  } catch { /* fall through */ }
  const region = (typeof navigator !== 'undefined' ? navigator.language : '').split('-')[1];
  return region && /^[A-Za-z]{2}$/.test(region) ? region.toUpperCase() : null;
}

export const METHOD_LABELS: Record<string, string> = {
  card: 'Card', bank_transfer: 'Bank transfer', ussd: 'USSD', mobile_money: 'Mobile money',
  bank: 'Bank', paypal: 'PayPal', wallet: 'Wallet',
};

export function makeReference(kind: string): string {
  return `nowopen-${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface VerifyPaymentResult {
  verified: boolean;
  message: string;
  /** True when the charge was test money: confirmed, but nothing is activated. */
  testMode?: boolean;
}

/** Server-side confirmation that a Paystack charge actually succeeded — the
 * client-side widget's onSuccess callback is not proof of payment on its
 * own (a manipulated client could fire it without ever paying), so this
 * must be called before a checkout is treated as complete. */
export async function verifyPayment(reference: string): Promise<VerifyPaymentResult> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  const response = await fetch(`${supabaseUrl}/functions/v1/verify-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supabaseAnonKey}` },
    body: JSON.stringify({ reference }),
  });
  return response.json();
}
