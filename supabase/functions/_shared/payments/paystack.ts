// Paystack adapter.
//
// initialize: POST /transaction/initialize with the amount NowOpen priced.
// The response carries both a hosted authorization_url (mobile) and an
// access_code the web popup resumes with InlineJS v2
// `resumeTransaction(accessCode, { onSuccess, onCancel, onError })`, so the
// browser never states an amount.
//
// verify: GET /transaction/verify/:reference, normalised.

import type { InitializeInput, InitializeResult, NormalizedCharge, PaymentAdapter, VerifyResult } from "./types.ts";

const API = "https://api.paystack.co";

function secret(): string {
  return Deno.env.get("PAYSTACK_SECRET_KEY") ?? "";
}

function normaliseStatus(s: unknown): NormalizedCharge["status"] {
  const v = String(s ?? "").toLowerCase();
  if (v === "success") return "success";
  if (v === "failed" || v === "reversed") return "failed";
  if (v === "abandoned") return "abandoned";
  if (v === "ongoing" || v === "pending" || v === "processing" || v === "queued") return "pending";
  return "unknown";
}

export const paystackAdapter: PaymentAdapter = {
  code: "paystack",

  isConfigured() {
    return secret().length > 0;
  },

  mode() {
    const s = secret();
    if (s.startsWith("sk_live_")) return "live";
    if (s.startsWith("sk_test_")) return "test";
    return "unknown";
  },

  async initialize(input: InitializeInput): Promise<InitializeResult> {
    try {
      const res = await fetch(`${API}/transaction/initialize`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          email: input.email,
          amount: input.amountMinor,
          currency: input.currency,
          reference: input.reference,
          callback_url: input.callbackUrl ?? undefined,
          metadata: input.metadata ?? undefined,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data?.authorization_url) {
        console.error("paystack initialize failed:", res.status, body?.message);
        return { ok: false, error: body?.message || "Paystack could not start the payment." };
      }
      return { ok: true, checkoutUrl: body.data.authorization_url, accessCode: body.data.access_code };
    } catch (err) {
      console.error("paystack initialize error:", err);
      return { ok: false, error: "Could not reach Paystack." };
    }
  },

  async verify(reference: string): Promise<VerifyResult> {
    try {
      const res = await fetch(`${API}/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${secret()}` },
        signal: AbortSignal.timeout(15000),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data) return { ok: false, error: body?.message || "Could not reach Paystack.", status: 502 };
      const d = body.data;
      return {
        ok: true,
        charge: {
          status: normaliseStatus(d.status),
          amount: Number(d.amount),
          currency: String(d.currency ?? "").toUpperCase(),
          domain: d.domain === "live" || d.domain === "test" ? d.domain : null,
          providerTxnId: d.id != null ? String(d.id) : null,
          feesMinor: typeof d.fees === "number" ? d.fees : null,
        },
      };
    } catch (err) {
      console.error("paystack verify error:", err);
      return { ok: false, error: "Could not reach Paystack.", status: 502 };
    }
  },
};
