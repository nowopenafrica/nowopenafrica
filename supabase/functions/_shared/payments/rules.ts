// Pure rules shared by the payment functions. No imports, so the same file
// is bundled into edge functions and tested by Vitest
// (src/test/paymentEngine.test.ts).

/**
 * May a paid intent grant a plan? Two rules (2026-12-04):
 *   · it was priced by the server. Rows from before then carry the
 *     browser's amount, which a tampered page could set to anything;
 *   · the charge was real money. Production ran Paystack TEST keys, so a
 *     test card "paid" for real plans. PAYMENTS_GRANT_TEST_CHARGES=1 allows
 *     test money only while deliberately testing the grant itself.
 */
export function planGrantRefusal(
  intent: { price_source?: string | null; provider_domain?: string | null },
  allowTest: boolean,
): string | null {
  if (intent.price_source !== "server") return "not server-priced";
  if (intent.provider_domain === "live") return null;
  if (intent.provider_domain === "test" && allowTest) return null;
  return intent.provider_domain === "test" ? "test-mode charge" : "unknown charge domain";
}

const ALLOWED_CALLBACK = /^(https:\/\/(www\.)?nowopenafrica\.com\/|http:\/\/localhost:\d+\/|nowopen:\/\/)/;

/** A hosted gateway may only send the buyer back to NowOpen. */
export function safeCallbackUrl(raw: unknown): string | null {
  const s = String(raw ?? "");
  return s.length <= 500 && ALLOWED_CALLBACK.test(s) ? s : null;
}

/** NowOpen's reference format; the mobile app mints the same shape. */
export const REFERENCE_FORMAT = /^nowopen-[a-z_]{3,30}-\d{10,16}-[a-z0-9]{4,12}$/;

export function mintReference(kind: string): string {
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  return `nowopen-${kind}-${Date.now()}-${rand}`;
}
