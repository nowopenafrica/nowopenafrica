import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import { activatePlanFromIntent } from "../_shared/planActivation.ts";
import { fulfilQuoteFromIntent } from "../_shared/promoteQuote.ts";
import { fulfilNocPurchase } from "../_shared/nocFulfil.ts";
import { ADAPTERS } from "../_shared/payments/registry.ts";



const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;

// Service role, deliberately — this updates payment_intents.status, which
// RLS restricts to admins for regular clients (correct: nobody should be
// able to mark their own payment "paid" by calling the table directly).
// This function earns that write by actually verifying with Paystack below.
const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
);

const PAYSTACK_SECRET_KEY = Deno.env.get("PAYSTACK_SECRET_KEY");

interface VerifyRequest {
  reference: string;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (isRateLimited(getClientIp(req), RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS)) {
    return jsonResponse({ verified: false, message: "Too many requests — please wait a moment." }, 429);
  }

  if (!PAYSTACK_SECRET_KEY) {
    // Not a hard error for the caller: checkout still works as a pre-launch
    // "lead" capture (see lib/payments.ts) until this secret is configured.
    return jsonResponse({ verified: false, message: "Payment verification is not configured yet." }, 503);
  }

  try {
    const { reference } = (await req.json()) as VerifyRequest;
    if (!reference || typeof reference !== "string") {
      return jsonResponse({ verified: false, message: "Missing payment reference." }, 400);
    }

    const { data: intent, error: intentError } = await supabase
      .from("payment_intents")
      .select("id, amount_local, currency, status, kind, item_id, item_title, amount_usd, user_id, provider, price_source, provider_domain")
      .eq("reference", reference)
      .maybeSingle();

    if (intentError || !intent) {
      return jsonResponse({ verified: false, message: "Unknown payment reference." }, 404);
    }

    /*
     * Gateways other than Paystack verify through their own adapter. None is
     * registered yet (2026-12-04); until one is, such an intent is refused
     * here rather than checked against Paystack, which never saw it.
     */
    if (intent.provider && intent.provider !== "paystack") {
      const adapter = ADAPTERS[intent.provider];
      if (!adapter) return jsonResponse({ verified: false, message: "This payment method can't be confirmed yet. Contact support with your reference." }, 501);
    }

    /*
     * NOC (NowOpen Credits) orders. Always ask Paystack — even when the
     * intent is already paid — because noc_fulfil_purchase needs the charge
     * itself (amount, currency, test/live domain) to compare with the order
     * snapshot. It marks the intent paid and credits the wallet in one
     * transaction, and a replay returns the same answer.
     */
    if (intent.kind === "credits") {
      const ps = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY}` },
      });
      const body = await ps.json();
      if (!ps.ok || !body?.data) {
        console.error("Paystack verify call failed:", ps.status, JSON.stringify(body));
        return jsonResponse({ verified: false, message: "Could not reach Paystack to verify this payment." }, 502);
      }
      if (body.data.status !== "success") {
        return jsonResponse({ verified: false, message: "This payment was not successful." });
      }
      const result = await fulfilNocPurchase(supabase, reference, body.data, "client");
      if (result.fulfilled) {
        return jsonResponse({
          verified: true,
          message: result.replay ? "Payment already confirmed." : "Payment confirmed. Your credits are in your wallet.",
        });
      }
      if (result.reason === "mismatch") {
        console.error(`NOC payment mismatch for ${reference}: ${result.detail}`);
        return jsonResponse({ verified: false, message: "We couldn't confirm the payment amount, so no credits were added. Contact support with your reference." }, 409);
      }
      return jsonResponse({ verified: false, message: "We couldn't add your credits yet. Contact support with your reference." }, 500);
    }

    // Idempotent — the webhook can beat this call to the punch. Still make
    // sure the plan is granted (activatePlanFromIntent no-ops if it already is).
    if (intent.status === "paid") {
      await activatePlanFromIntent(supabase, { ...intent, reference });
      await fulfilQuoteFromIntent(supabase, { ...intent, reference });
      return jsonResponse({ verified: true, message: "Payment already confirmed." });
    }

    const psRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY}` },
    });
    const psBody = await psRes.json();

    if (!psRes.ok || !psBody?.data) {
      console.error("Paystack verify call failed:", psRes.status, JSON.stringify(psBody));
      return jsonResponse({ verified: false, message: "Could not reach Paystack to verify this payment." }, 502);
    }

    const tx = psBody.data;
    // Paystack reporting "success" only proves it charged *something* — the
    // real check is against what WE recorded when checkout started, since a
    // tampered client-side amount would still show as a successful charge
    // from Paystack's point of view.
    const expectedMinorUnits = Math.round(Number(intent.amount_local) * 100);
    const amountMatches = Math.abs(tx.amount - expectedMinorUnits) <= 2; // small rounding tolerance
    const currencyMatches = String(tx.currency).toUpperCase() === String(intent.currency).toUpperCase();

    if (tx.status === "success" && amountMatches && currencyMatches) {
      const domain = tx.domain === "live" || tx.domain === "test" ? tx.domain : null;
      await supabase.from("payment_intents").update({
        status: "paid",
        updated_at: new Date().toISOString(),
        verified_via: "client",
        provider_domain: domain,
      }).eq("id", intent.id);
      // If this was a plan subscription, grant it on the account now. A test
      // charge or a browser-priced row is confirmed but grants nothing (see
      // planGrantRefusal).
      await activatePlanFromIntent(supabase, { ...intent, reference, provider_domain: domain });
      await fulfilQuoteFromIntent(supabase, { ...intent, reference, provider_domain: domain });
      return jsonResponse({
        verified: true,
        testMode: domain === "test",
        message: domain === "test" ? "Test payment confirmed. Test money does not activate a plan." : "Payment confirmed.",
      });
    }

    if (tx.status === "success") {
      console.error(`Amount/currency mismatch for ${reference}: expected ${expectedMinorUnits} ${intent.currency}, Paystack reports ${tx.amount} ${tx.currency}`);
      return jsonResponse({ verified: false, message: "We couldn't confirm the payment amount — no charge was recorded as complete." }, 409);
    }

    await supabase.from("payment_intents").update({
      status: "failed",
      updated_at: new Date().toISOString(),
      verified_via: "client",
    }).eq("id", intent.id);
    return jsonResponse({ verified: false, message: "This payment was not successful." });
  } catch (error) {
    console.error("verify-payment error:", error);
    return jsonResponse({ verified: false, message: "An error occurred while verifying your payment." }, 500);
  }
});
