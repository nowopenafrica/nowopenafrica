// The contract every payment gateway adapter meets.
//
// NowOpen owns the order, the price and the ledger. An adapter only does
// three things with a provider: open a checkout for an amount NowOpen
// already decided, report what the provider says was actually charged, and
// say whether its keys are test or live. It never decides a price, a credit
// amount or a plan.
//
// Pure types, no imports: bundled into edge functions and read by Vitest.

export interface InitializeInput {
  /** NowOpen's reference, minted server-side. The provider must echo it. */
  reference: string;
  /** Minor units of `currency` (kobo, cents). Already priced by NowOpen. */
  amountMinor: number;
  currency: string;
  email: string;
  name?: string | null;
  /** Where a hosted page returns the buyer to. Validated by the caller. */
  callbackUrl?: string | null;
  metadata?: Record<string, unknown>;
}

export type InitializeResult =
  | {
      ok: true;
      /** Hosted page to send the buyer to (mobile, redirect gateways). */
      checkoutUrl?: string;
      /** Token for an on-page popup (Paystack InlineJS resumeTransaction). */
      accessCode?: string;
    }
  | { ok: false; error: string };

/** What the provider says happened, in NowOpen's terms. */
export interface NormalizedCharge {
  status: "success" | "failed" | "pending" | "abandoned" | "unknown";
  /** Minor units actually charged. */
  amount: number;
  currency: string;
  /** "test" for test-key money (never revenue), "live" for real money. */
  domain: "test" | "live" | null;
  providerTxnId?: string | null;
  feesMinor?: number | null;
}

export type VerifyResult = { ok: true; charge: NormalizedCharge } | { ok: false; error: string; status?: number };

export interface PaymentAdapter {
  code: string;
  /** Keys present in the environment. */
  isConfigured(): boolean;
  /** Which kind of keys are configured, read from the key itself. */
  mode(): "test" | "live" | "unknown";
  initialize(input: InitializeInput): Promise<InitializeResult>;
  verify(reference: string): Promise<VerifyResult>;
}
