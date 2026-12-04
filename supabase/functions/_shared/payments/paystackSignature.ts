// Is this webhook delivery really from Paystack?
//
// Paystack signs deliveries two ways (docs read 2026-12-04,
// paystack.com/docs/payments/webhooks):
//
//   Paystack-Signature: t=<unix>,v1=<kid>:<hex>[,v1=…]
//     HMAC-SHA512 of `${t}.${rawBody}` keyed with the webhook signing secret
//     (whsec_…, Developers → API configuration). Reject when t is more than
//     300 s from now; any v1 may match (two during a secret rotation).
//
//   x-paystack-signature: <hex>
//     HMAC-SHA512 of the raw body keyed with the secret key. No timestamp.
//     Sent while the integration still has a secret key.
//
// The newer header is checked when its secret is configured
// (PAYSTACK_WEBHOOK_SECRET); otherwise the legacy one. Both compare in
// constant time.
//
// Uses only Web Crypto, so the same file runs in Deno and in Vitest.

const enc = new TextEncoder();

async function hmacSha512Hex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(message));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const SIGNATURE_TOLERANCE_SECONDS = 300;

export async function verifyTimestampedSignature(
  rawBody: string,
  header: string | null,
  secrets: string[],
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header || secrets.length === 0) return false;
  let t: number | null = null;
  const sigs: string[] = [];
  for (const part of header.split(",")) {
    const i = part.indexOf("=");
    if (i === -1) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key === "t") {
      if (t !== null || !/^[0-9]+$/.test(value)) return false;
      t = Number(value);
    } else if (key === "v1") {
      const j = value.indexOf(":");
      if (j !== -1) sigs.push(value.slice(j + 1).toLowerCase());
    }
  }
  if (t === null || sigs.length === 0) return false;
  if (Math.abs(nowSeconds - t) > SIGNATURE_TOLERANCE_SECONDS) return false;
  for (const secret of secrets) {
    const expected = await hmacSha512Hex(secret, `${t}.${rawBody}`);
    for (const sig of sigs) {
      if (/^[0-9a-f]{128}$/.test(sig) && constantTimeEqual(expected, sig)) return true;
    }
  }
  return false;
}

export async function verifyLegacySignature(rawBody: string, header: string | null, secretKey: string): Promise<boolean> {
  if (!header || !secretKey) return false;
  const sig = header.trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(sig)) return false;
  return constantTimeEqual(await hmacSha512Hex(secretKey, rawBody), sig);
}

/** SHA-256 of the raw body, hex. A retry carries the same body, so the same key. */
export async function bodyDigest(rawBody: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(rawBody));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type PaystackFlag = "refund_pending" | "refunded" | "refund_failed" | "disputed" | "dispute_resolved";

/**
 * Refund and dispute events flag the original payment for an admin.
 * Returns the flag and the original transaction reference, or null for
 * events that are not refunds or disputes. Payload shapes from Paystack's
 * webhook docs: refunds carry data.transaction_reference, disputes carry
 * data.transaction.reference.
 */
export function refundOrDisputeFlag(event: { event?: string; data?: any }): { flag: PaystackFlag; reference: string | null } | null {
  const name = String(event?.event ?? "");
  const data = event?.data ?? {};
  const refundRef = data.transaction_reference ?? data.transaction?.reference ?? null;
  const disputeRef = data.transaction?.reference ?? data.transaction_reference ?? null;
  switch (name) {
    case "refund.pending":
    case "refund.processing":
      return { flag: "refund_pending", reference: refundRef };
    case "refund.processed":
      return { flag: "refunded", reference: refundRef };
    case "refund.failed":
      return { flag: "refund_failed", reference: refundRef };
    case "charge.dispute.create":
    case "charge.dispute.remind":
      return { flag: "disputed", reference: disputeRef };
    case "charge.dispute.resolve":
      return { flag: "dispute_resolved", reference: disputeRef };
    default:
      return null;
  }
}
