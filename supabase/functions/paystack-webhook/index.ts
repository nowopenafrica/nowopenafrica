import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { activatePlanFromIntent } from "../_shared/planActivation.ts";
import { fulfilQuoteFromIntent } from "../_shared/promoteQuote.ts";
import { checkCharge, toMinor } from "../_shared/paystackCharge.ts";
import { fulfilNocPurchase } from "../_shared/nocFulfil.ts";
import {
  bodyDigest, refundOrDisputeFlag, verifyLegacySignature, verifyTimestampedSignature,
} from "../_shared/payments/paystackSignature.ts";

// Paystack's asynchronous notification — the real source of truth for
// payment status. Complements verify-payment (which runs right after the
// client-side widget reports success, for instant UI feedback): a bank
// transfer or USSD payment can complete minutes after the user closes the
// tab, and this is what catches that. Register this URL in the Paystack
// dashboard: Settings → API Keys & Webhooks → Webhook URL →
// https://<project-ref>.supabase.co/functions/v1/paystack-webhook
//
// verify_jwt is off for this function (see supabase/config.toml) — Paystack
// has no way to attach our Supabase anon key, so JWT verification would
// reject every delivery before this code even runs. The signature check
// below is what actually authenticates the caller.
//
// Since 2026-12-04:
//   · the timestamped Paystack-Signature header is checked when
//     PAYSTACK_WEBHOOK_SECRET (whsec_…) is set, else x-paystack-signature;
//   · every verified delivery is logged in payment_webhook_events, keyed by
//     a digest of the body, and a delivery already processed is not
//     processed again;
//   · refund.* and charge.dispute.* FLAG the original payment for an admin.
//     Nothing is reversed automatically.

const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
);

const PAYSTACK_SECRET_KEY = Deno.env.get("PAYSTACK_SECRET_KEY");
const PAYSTACK_WEBHOOK_SECRETS = (Deno.env.get("PAYSTACK_WEBHOOK_SECRET") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

async function isValidSignature(req: Request, rawBody: string): Promise<"timestamped" | "legacy" | null> {
  if (PAYSTACK_WEBHOOK_SECRETS.length > 0 && req.headers.get("paystack-signature")) {
    return (await verifyTimestampedSignature(rawBody, req.headers.get("paystack-signature"), PAYSTACK_WEBHOOK_SECRETS)) ? "timestamped" : null;
  }
  const legacy = req.headers.get("x-paystack-signature");
  return (await verifyLegacySignature(rawBody, legacy, PAYSTACK_SECRET_KEY ?? "")) ? "legacy" : null;
}

type Outcome = "processed" | "ignored" | "unmatched" | "refused" | "error";

async function finish(logId: number | null, outcome: Outcome, detail?: string) {
  if (logId == null) return;
  const { error } = await supabase.from("payment_webhook_events")
    .update({ outcome, detail: detail?.slice(0, 500) ?? null, processed_at: new Date().toISOString() })
    .eq("id", logId);
  if (error) console.error("paystack-webhook: could not record outcome:", error.message);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  if (!PAYSTACK_SECRET_KEY && PAYSTACK_WEBHOOK_SECRETS.length === 0) {
    console.error("paystack-webhook: PAYSTACK_SECRET_KEY is not configured");
    return new Response("Not configured", { status: 503 });
  }

  const rawBody = await req.text();
  const scheme = await isValidSignature(req, rawBody);
  if (!scheme) {
    console.warn("paystack-webhook: rejected a delivery with an invalid signature");
    return new Response("Invalid signature", { status: 401 });
  }

  let logId: number | null = null;
  try {
    const event = JSON.parse(rawBody);
    const flagged = refundOrDisputeFlag(event);
    const reference: string | undefined = flagged?.reference ?? event?.data?.reference;

    // ── Delivery log: one row per distinct body ───────────────────────────
    const key = await bodyDigest(rawBody);
    const { data: logged, error: logError } = await supabase.from("payment_webhook_events")
      .insert({ provider: "paystack", delivery_key: key, event_type: String(event?.event ?? ""), reference: reference ?? null, scheme, payload: event })
      .select("id")
      .maybeSingle();
    if (logError && logError.code === "23505") {
      const { data: prior } = await supabase.from("payment_webhook_events")
        .select("id, outcome, attempts").eq("provider", "paystack").eq("delivery_key", key).maybeSingle();
      if (prior && prior.outcome !== "error" && prior.outcome !== "received") {
        await supabase.from("payment_webhook_events").update({ attempts: (prior.attempts ?? 1) + 1 }).eq("id", prior.id);
        return new Response("ok", { status: 200 }); // already handled: a retry or a resend
      }
      logId = prior?.id ?? null; // the earlier attempt failed part-way: try again
    } else if (logError) {
      console.error("paystack-webhook: could not log delivery:", logError.message);
    } else {
      logId = logged?.id ?? null;
    }

    // Always 200 for anything we can't act on — Paystack retries on
    // non-2xx, and neither a missing reference nor an event type we don't
    // handle will resolve itself on retry.
    if (!reference) {
      await finish(logId, "ignored", "no reference");
      return new Response("ok", { status: 200 });
    }

    // ── Refunds and disputes: flag for an admin, reverse nothing ──────────
    if (flagged) {
      const { data: updated } = await supabase.from("payment_intents")
        .update({
          flag: flagged.flag,
          flag_detail: { event: event.event, status: event.data?.status ?? null, amount: event.data?.amount ?? event.data?.refund_amount ?? null, currency: event.data?.currency ?? null, category: event.data?.category ?? null, resolution: event.data?.resolution ?? null },
          flagged_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference)
        .select("id");
      await finish(logId, updated && updated.length > 0 ? "processed" : "unmatched", flagged.flag);
      return new Response("ok", { status: 200 });
    }

    if (event.event === "charge.success") {
      const { data: intent } = await supabase
        .from("payment_intents")
        .select("kind, item_id, item_title, amount_usd, amount_local, currency, status, user_id, price_source")
        .eq("reference", reference)
        .maybeSingle();
      if (!intent) {
        await finish(logId, "unmatched");
        return new Response("ok", { status: 200 });
      }

      // NOC orders: the database compares the charge with the order snapshot
      // and credits exactly once (Paystack retries are replays).
      if (intent.kind === "credits") {
        const result = await fulfilNocPurchase(supabase, reference, event.data, "webhook");
        if (!result.fulfilled) console.error(`paystack-webhook: NOC ${reference} not fulfilled: ${result.reason} ${result.detail ?? ""}`);
        await finish(logId, result.fulfilled ? "processed" : "refused", result.reason);
        return new Response("ok", { status: 200 });
      }

      /*
       * Every other kind: a signed "success" proves Paystack charged
       * something for this reference, not that it charged what NowOpen
       * recorded. Until 2026-11-16 this branch marked the intent paid without
       * looking, so an underpayment through a tampered checkout would have
       * been accepted the moment the webhook was registered.
       */
      const verdict = checkCharge(event.data, toMinor(intent.amount_local), String(intent.currency));
      if (!verdict.ok) {
        console.error(`paystack-webhook: ${reference} refused (${verdict.reason}): ${verdict.detail}`);
        await finish(logId, "refused", `${verdict.reason}: ${verdict.detail}`);
        return new Response("ok", { status: 200 });
      }

      const domain = event.data?.domain === "live" || event.data?.domain === "test" ? event.data.domain : null;
      await supabase
        .from("payment_intents")
        .update({ status: "paid", updated_at: new Date().toISOString(), verified_via: "webhook", provider_domain: domain })
        .eq("reference", reference)
        .neq("status", "paid"); // idempotent — don't clobber a row already confirmed
      // Grant the plan if this charge was a subscription (idempotent; refused
      // for test money and browser-priced rows, see planGrantRefusal).
      await activatePlanFromIntent(supabase, { ...intent, reference, provider_domain: domain });
      await fulfilQuoteFromIntent(supabase, { ...intent, reference, provider_domain: domain });
      await finish(logId, "processed");
    } else if (event.event === "charge.failed") {
      await supabase
        .from("payment_intents")
        .update({ status: "failed", updated_at: new Date().toISOString(), verified_via: "webhook" })
        .eq("reference", reference)
        .neq("status", "paid"); // a late "failed" event must never overwrite a real success
      await finish(logId, "processed");
    } else {
      await finish(logId, "ignored", "event not handled");
    }
  } catch (err) {
    console.error("paystack-webhook: failed to process delivery:", err);
    await finish(logId, "error", err instanceof Error ? err.message : String(err));
  }

  return new Response("ok", { status: 200 });
});
