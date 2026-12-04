import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import { CheckoutError, startCheckout } from "../_shared/payments/checkout.ts";

// The mobile app's checkout (hosted page in a WebView). Kept at this URL and
// request shape so the shipped app keeps working, but since 2026-12-04 it
// is priced by the server: the app's `amount` is IGNORED. The product is
// identified by kind + itemId (+ the cycle in itemTitle), priced from
// _shared/payments/catalogue.ts or the database, and the hosted page charges
// that. The app's own reference is kept when it is in NowOpen's format and
// unused, because the app verifies with it.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const anon = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "");

interface MobileInitRequest {
  email: string;
  amount?: number; // ignored: the server prices the product
  currency: string;
  reference?: string;
  callbackUrl?: string;
  kind?: string;
  itemId?: string | null;
  itemTitle?: string;
  name?: string | null;
  userId?: string | null;
  days?: number | null;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (isRateLimited(getClientIp(req), 20, 60_000)) return json({ error: "Too many requests — please wait a moment." }, 429);

  try {
    const body = (await req.json()) as MobileInitRequest;
    const started = await startCheckout(db, anon, {
      kind: body.kind ?? "subscription",
      itemId: body.itemId ?? null,
      cycle: /annual/i.test(body.itemTitle ?? "") ? "annual" : "monthly",
      days: body.days ?? null,
      currency: body.currency,
      email: body.email,
      name: body.name ?? null,
      callbackUrl: body.callbackUrl ?? null,
      reference: body.reference ?? null,
      // The app sends the anon key, not the user's token, so the account
      // comes from the body. Safe now that the price is the server's: the
      // worst a forged id does is pay full price for someone else's plan.
      userId: typeof body.userId === "string" && /^[0-9a-f-]{36}$/i.test(body.userId) ? body.userId : null,
      provider: "paystack", // the app opens a Paystack hosted page
    });
    if (!started.checkoutUrl) return json({ error: "Could not start the payment." }, 502);
    return json({
      authorization_url: started.checkoutUrl,
      access_code: started.accessCode,
      reference: started.reference,
      amount: started.amountMajor,
      currency: started.currency,
    });
  } catch (err) {
    if (err instanceof CheckoutError) return json({ error: err.message }, err.status);
    console.error("initialize-transaction error:", err);
    return json({ error: "An error occurred while starting your payment." }, 500);
  }
});
