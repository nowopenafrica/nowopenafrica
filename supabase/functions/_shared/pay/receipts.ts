// Payment receipts for NowOpen Pay. Pure: shared by the order page and the
// pay-order function. The bucket and table enforce the same limits
// (migration 20261219030000).

import { cleanText } from "./methods.ts";
import { parseMajor } from "./money.ts";

export const RECEIPT_BUCKET = "pay-receipts";
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
export const MAX_RECEIPTS = 5;
/** A receipt for a transfer older than this is almost certainly the wrong one. */
export const MAX_RECEIPT_AGE_DAYS = 60;

export const RECEIPT_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Orders still waiting on the customer's proof. */
export const RECEIPT_STATUSES = ["awaiting_payment", "payment_rejected", "confirmation_submitted"] as const;

export function takesReceipts(status: string): boolean {
  return (RECEIPT_STATUSES as readonly string[]).includes(status);
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH = new RegExp(`^(${UUID})/${UUID}\\.(pdf|png|jpg|webp)$`);

export function receiptPath(orderId: string, fileId: string, mime: string): string {
  const ext = RECEIPT_TYPES[mime];
  if (!ext) throw new Error("Unsupported receipt type");
  return `${orderId}/${fileId}.${ext}`;
}

/** True only for a path this function could have issued for this order. */
export function isReceiptPathFor(path: unknown, orderId: string): path is string {
  if (typeof path !== "string") return false;
  const m = PATH.exec(path);
  return Boolean(m && m[1] === orderId);
}

export function mimeForPath(path: string): string | null {
  const ext = path.split(".").pop();
  return Object.entries(RECEIPT_TYPES).find(([, e]) => e === ext)?.[0] ?? null;
}

/**
 * What the file really is, from its first bytes. The browser's word for the
 * type is not trusted: a receipt must actually be the image or PDF it claims.
 */
export function sniffReceipt(bytes: Uint8Array): string | null {
  const b = bytes;
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

export interface ReceiptInput {
  payerName?: unknown;
  amount?: unknown;
  paidOn?: unknown;
  note?: unknown;
}

export interface CleanReceipt {
  payer_name: string;
  amount_minor: number | null;
  paid_on: string | null;
  note: string | null;
}

/**
 * `today` is the customer's own calendar day (YYYY-MM-DD), sent by the page:
 * a transfer made at 00:30 in Lagos is still "today" there.
 */
export function validateReceipt(
  input: ReceiptInput,
  currency: string,
  today: string,
): { ok: true; value: CleanReceipt } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const payer = cleanText(input.payerName, 120);
  if (!payer || payer.length < 2) errors.payerName = "Enter the name on the account you paid from.";

  let amount: number | null = null;
  if (input.amount !== undefined && input.amount !== null && String(input.amount).trim() !== "") {
    amount = parseMajor(input.amount as string, currency);
    if (amount === null) errors.amount = "Enter the amount you sent, as a number.";
  }

  let paidOn: string | null = null;
  if (typeof input.paidOn === "string" && input.paidOn) {
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(input.paidOn) && !Number.isNaN(Date.parse(`${input.paidOn}T00:00:00Z`));
    const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 86_400_000;
    const validToday = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : new Date().toISOString().slice(0, 10);
    if (!ok) errors.paidOn = "Choose the date you paid.";
    // A day of slack either side: the customer's "today" may be ahead of ours.
    else if (day(input.paidOn) > day(validToday) + 1) errors.paidOn = "That date is in the future.";
    else if (day(input.paidOn) < day(validToday) - MAX_RECEIPT_AGE_DAYS) errors.paidOn = "That is too long ago for this order.";
    else paidOn = input.paidOn;
  }

  const note = cleanText(input.note, 500);
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { payer_name: payer as string, amount_minor: amount, paid_on: paidOn, note } };
}
