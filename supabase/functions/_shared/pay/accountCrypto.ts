// Encryption for business receiving-account numbers (NowOpen Pay).
//
// Same envelope as tokenCrypto.ts ("v1:<base64 iv>:<base64 ciphertext>",
// AES-256-GCM) with two deliberate differences:
//
//   1. It fails CLOSED. tokenCrypto passes plaintext through when no key is
//      set so old social connections keep working; an account number must
//      never be written in the clear, so with no PAY_ACCOUNT_KEY nothing is
//      saved. The database CHECK on pay_methods.account_ct refuses plaintext
//      as a second line.
//   2. The business id is bound in as AES-GCM additional data. A ciphertext
//      copied onto another business's row will not decrypt, so moving rows
//      around in the database cannot redirect one business's payments to
//      another's account.
//
// Pure: the key material is passed in, so this runs under Node in tests and
// under Deno in the edge function alike.

const ENVELOPE = "v1";
const enc = new TextEncoder();
const dec = new TextDecoder();

const keyCache = new Map<string, CryptoKey>();

async function importKey(material: string): Promise<CryptoKey> {
  const hit = keyCache.get(material);
  if (hit) return hit;
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(material));
  const key = await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  keyCache.set(material, key);
  return key;
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(value: string): Uint8Array {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export class AccountKeyMissing extends Error {
  constructor() {
    super("Payment settings are not switched on yet: PAY_ACCOUNT_KEY is not set on this project.");
  }
}

/** A key shorter than this is a mistake, not a secret. */
export const MIN_KEY_LENGTH = 32;

export function keyUsable(material: string | null | undefined): material is string {
  return typeof material === "string" && material.length >= MIN_KEY_LENGTH;
}

export async function encryptAccount(plain: string, businessId: string, material: string | null | undefined): Promise<string> {
  if (!keyUsable(material)) throw new AccountKeyMissing();
  if (!plain) throw new Error("Nothing to encrypt.");
  if (!businessId) throw new Error("A business id is required.");
  const key = await importKey(material);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(businessId) },
    key,
    enc.encode(plain),
  );
  return `${ENVELOPE}:${toBase64(iv)}:${toBase64(new Uint8Array(cipher))}`;
}

export async function decryptAccount(stored: string, businessId: string, material: string | null | undefined): Promise<string> {
  if (!keyUsable(material)) throw new AccountKeyMissing();
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== ENVELOPE) throw new Error("Stored account is malformed.");
  const key = await importKey(material);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(parts[1]), additionalData: enc.encode(businessId) },
      key,
      fromBase64(parts[2]),
    );
    return dec.decode(plain);
  } catch {
    throw new Error("Could not read this account. The key may have changed, or the row belongs to another business.");
  }
}
