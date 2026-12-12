/**
 * Resend delivery webhooks: signature check and event mapping. Pure.
 *
 * Resend signs webhooks the Svix way:
 *   headers  svix-id, svix-timestamp, svix-signature ("v1,<base64> v1,<base64>")
 *   content  `${id}.${timestamp}.${rawBody}`
 *   key      the secret after "whsec_", base64-decoded; HMAC-SHA256
 *
 * The endpoint is public, so the signature IS the authentication. Without a
 * secret nothing is trusted (the function answers 503), the same rule as the
 * WhatsApp webhook: a forged "delivered" would make the console assert a
 * delivery that never happened.
 */

export const TOLERANCE_SECONDS = 5 * 60;

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: ArrayBuffer): string {
  let s = '';
  const v = new Uint8Array(bytes);
  for (let i = 0; i < v.length; i++) s += String.fromCharCode(v[i]);
  return btoa(s);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signSvix(secret: string, id: string, timestamp: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', b64ToBytes(secret.replace(/^whsec_/, '')),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
  return bytesToB64(sig);
}

export async function verifySvix(
  secret: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  const { id, timestamp, signature } = headers;
  if (!secret || !id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > TOLERANCE_SECONDS) return false;
  let expected: string;
  try {
    expected = await signSvix(secret, id, timestamp, body);
  } catch {
    return false;
  }
  return signature.split(' ').some((part) => {
    const [version, value] = part.split(',');
    return version === 'v1' && typeof value === 'string' && timingSafeEqual(value, expected);
  });
}

export type DeliveryKind = 'delivered' | 'bounced' | 'complained' | 'opened' | 'clicked';

/** Map one Resend event to what the ledger records. Unknown types return null and change nothing. */
export function mapResendEvent(payload: unknown): { providerId: string; kind: DeliveryKind; detail: string | null } | null {
  const p = payload as { type?: string; data?: Record<string, unknown> } | null;
  const providerId = typeof p?.data?.email_id === 'string' ? p.data.email_id : null;
  if (!providerId) return null;
  const kind: DeliveryKind | null = ({
    'email.delivered': 'delivered',
    'email.bounced': 'bounced',
    'email.complained': 'complained',
    'email.opened': 'opened',
    'email.clicked': 'clicked',
  } as Record<string, DeliveryKind>)[p?.type ?? ''] ?? null;
  if (!kind) return null;
  let detail: string | null = null;
  if (kind === 'bounced') {
    const b = p?.data?.bounce as { message?: string; type?: string } | undefined;
    detail = [b?.type, b?.message].filter(Boolean).join(': ') || null;
  }
  return { providerId, kind, detail: detail ? detail.slice(0, 400) : null };
}
