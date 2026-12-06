// Pure rules for admin-user-support: what an admin may change on someone else's account,
// and how the request body is checked. No Deno or network here, so Vitest covers it.

export type SupportAction = "send_reset_link" | "set_temp_password" | "update_details";

export interface DetailsInput {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface DetailsPatch {
  name?: string | null;
  email?: string;
  phone?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// International format only. A number starting 0 is not guessed into +234: the
// admin types the country code (see phone-country-code rule).
const PHONE_RE = /^\+[1-9]\d{7,14}$/;

export function normaliseEmail(v: string): string {
  return v.trim().toLowerCase();
}

export function normalisePhone(v: string): string {
  return v.replace(/[\s\-().]/g, "");
}

/**
 * Compare the requested details with the current ones and return only what changed.
 * Throws a plain sentence the admin can act on when a value is not acceptable.
 */
export function buildDetailsPatch(input: DetailsInput, current: DetailsInput): DetailsPatch {
  const patch: DetailsPatch = {};

  if (input.name !== undefined) {
    const name = (input.name ?? "").trim();
    if (name.length > 120) throw new Error("Name is longer than 120 characters.");
    const next = name || null;
    if (next !== (current.name ?? null)) patch.name = next;
  }

  if (input.email !== undefined && input.email !== null && input.email.trim() !== "") {
    const email = normaliseEmail(input.email);
    if (!EMAIL_RE.test(email)) throw new Error("That email address does not look right.");
    if (email !== normaliseEmail(current.email ?? "")) patch.email = email;
  }

  if (input.phone !== undefined && input.phone !== null && input.phone.trim() !== "") {
    const phone = normalisePhone(input.phone);
    if (!PHONE_RE.test(phone)) {
      throw new Error("Phone must be in international format with the country code, for example +2348012345678.");
    }
    if (phone !== normalisePhone(current.phone ?? "")) patch.phone = phone;
  }

  return patch;
}

/** A temporary password: 14 characters, no look-alikes (0/O, 1/l/I), at least one digit. */
export function makeTempPassword(random: (n: number) => Uint8Array): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const digits = "23456789";
  for (;;) {
    const bytes = random(14);
    let out = "";
    // 256 % 56 != 0, so reject the top of the range to keep every character equally likely.
    for (const b of bytes) {
      if (b >= 224) continue;
      out += alphabet[b % alphabet.length];
    }
    if (out.length >= 14 && [...out].some((c) => digits.includes(c))) return out.slice(0, 14);
  }
}

/**
 * Who an admin may support. Another admin's account is never changed from here:
 * one admin resetting another's password or email is an account takeover path.
 * Admins change their own details from their own Security page.
 */
export function supportRefusal(callerId: string, target: { id: string; role?: string | null }): string | null {
  if (target.id === callerId) return "Use your own Security page to change your account.";
  if ((target.role ?? "") === "admin") return "Admin accounts can't be changed from user support.";
  return null;
}
