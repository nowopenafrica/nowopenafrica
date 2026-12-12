import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { getClientIp, isRateLimited } from "../_shared/rateLimit.ts";
import { CheckoutError, quoteCheckout, startCheckout, type CheckoutRequest } from "../_shared/payments/checkout.ts";

// The web checkout. Two actions:
//   quote — what this product costs the buyer, in which currency, and which
//           gateways can take it, best first for their country.
//   start — record the order (priced here, never by the browser) and open it
//           with the chosen gateway. Returns an access code for an on-page
//           popup and/or a hosted URL.
// The account is taken from the caller's JWT, not from the body.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const anon = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "");

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function callerId(req: Request): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  return data?.user?.id ?? null; // the anon key is a valid JWT with no user
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const ip = getClientIp(req);
  if (isRateLimited(ip, 30, 60_000)) return json({ error: "Too many requests — please wait a moment." }, 429);

  let body: CheckoutRequest & { action?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request." }, 400);
  }

  try {
    if (body.action === "quote") {
      // userId only ever from the verified token, never from the body.
      const q = await quoteCheckout(db, anon, { ...body, userId: await callerId(req), userVerified: true });
      return json({
        title: q.item.title,
        note: q.item.note,
        usd: q.item.usd,
        currency: q.currency,
        amountMinor: q.amountMinor,
        amountMajor: q.amountMajor,
        fxRate: q.fxRate,
        fxSource: q.fxSource,
        providers: q.providers,
      });
    }
    if (body.action === "start") {
      if (isRateLimited(`start:${ip}`, 10, 60_000)) return json({ error: "Too many checkouts — please wait a moment." }, 429);
      const started = await startCheckout(db, anon, { ...body, userId: await callerId(req), userVerified: true, reference: null });
      return json(started);
    }
    return json({ error: "Unknown action." }, 400);
  } catch (err) {
    if (err instanceof CheckoutError) return json({ error: err.message }, err.status);
    console.error("payment-checkout error:", err);
    return json({ error: "Something went wrong starting the checkout." }, 500);
  }
});
