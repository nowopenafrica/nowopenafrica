// Every gateway adapter NowOpen has built. A gateway is offered only when it
// is here, its payment_providers row is enabled + adapter_ready, and its keys
// are configured. Add an adapter: build it against the provider's own docs,
// test it in the provider's sandbox, register it here, then set adapter_ready.

import type { PaymentAdapter } from "./types.ts";
import { paystackAdapter } from "./paystack.ts";

export const ADAPTERS: Record<string, PaymentAdapter> = {
  paystack: paystackAdapter,
};

export function availableAdapterCodes(): string[] {
  return Object.values(ADAPTERS).filter((a) => a.isConfigured()).map((a) => a.code);
}
