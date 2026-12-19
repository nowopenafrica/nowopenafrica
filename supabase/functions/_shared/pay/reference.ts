// The NowOpen Pay order reference: NOP-XXXXX-XXXXX.
//
// Same rules as the Create order reference (src/lib/create/reference.ts):
// it is the customer's bearer token, so it comes from crypto and carries ~50
// bits; it is read over the phone and typed into banking apps as a transfer
// narration, so its alphabet has no I, L, O or U. Generated on the server.

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const GROUP = 5;

export const PAY_REFERENCE_PATTERN = /^NOP-[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/;

export function generatePayReference(): string {
  const c = globalThis.crypto;
  if (!c?.getRandomValues) throw new Error("Secure random is unavailable in this environment.");
  const bytes = c.getRandomValues(new Uint8Array(GROUP * 2));
  let out = "";
  for (const b of bytes) out += ALPHABET[b & 31];
  return `NOP-${out.slice(0, GROUP)}-${out.slice(GROUP)}`;
}

/** Forgive lowercase, missing dashes and the characters the alphabet leaves out. */
export function normalisePayReference(input: string): string {
  const raw = String(input ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  const body = raw
    .replace(/^N[O0]P/, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/U/g, "V");
  if (body.length !== GROUP * 2) return String(input ?? "").trim().toUpperCase();
  return `NOP-${body.slice(0, GROUP)}-${body.slice(GROUP)}`;
}
