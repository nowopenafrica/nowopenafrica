// Marks a Promote quote paid once its payment intent is paid. Called next to
// activatePlanFromIntent by verify-payment and paystack-webhook; either can
// run first, and promote_quote_mark_paid is idempotent by reference.
//
// The database does the checking: the intent must be a server-priced
// placement_booking marked paid, its amount and currency must match the
// quote, and test-mode money only books when PAYMENTS_GRANT_TEST_CHARGES=1.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export async function fulfilQuoteFromIntent(
  supabase: SupabaseClient,
  intent: { kind?: string | null; reference?: string | null; provider_domain?: string | null },
): Promise<void> {
  if (intent.kind !== "placement_booking" || !intent.reference) return;
  const { data, error } = await supabase.rpc("promote_quote_mark_paid", {
    p_reference: intent.reference,
    p_domain: intent.provider_domain ?? null,
    p_allow_test: Deno.env.get("PAYMENTS_GRANT_TEST_CHARGES") === "1",
  });
  if (error) {
    console.error(`promote quote fulfilment failed for ${intent.reference}: ${error.message}`);
    return;
  }
  const r = data as { paid?: boolean; reason?: string; detail?: string } | null;
  if (r && !r.paid && r.reason !== "test_money") {
    console.error(`promote quote not booked for ${intent.reference}: ${r.reason}${r.detail ? ` (${r.detail})` : ""}`);
  }
}
