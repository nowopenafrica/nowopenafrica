// What a customer may send to start an order, and how a cart is priced.
// Pure: the pay-order edge function loads the rows, this decides.

import { cleanText } from "./methods.ts";
import { MAX_MAJOR, minorDigits, parseMajor } from "./money.ts";

export interface CustomerInput {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
}

export interface CleanCustomer {
  name: string;
  email: string | null;
  phone: string | null;
}

export type Checked<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function validateCustomer(input: CustomerInput): Checked<CleanCustomer> {
  const errors: Record<string, string> = {};
  const name = cleanText(input.name, 120);
  if (!name || name.length < 2) errors.name = "Enter your name.";

  const rawEmail = cleanText(input.email, 254);
  const email = rawEmail ? rawEmail.toLowerCase() : null;
  if (email && !EMAIL.test(email)) errors.email = "Check your email address.";

  const rawPhone = typeof input.phone === "string" ? input.phone.replace(/[\s\-().]/g, "") : "";
  const phone = rawPhone || null;
  if (phone && !/^\+?[0-9]{7,15}$/.test(phone)) errors.phone = "Check your phone number.";

  if (!email && !phone) errors.email = "Give an email or a phone number so the business can reach you.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name: name as string, email, phone } };
}

export interface CartLineInput {
  id?: unknown;
  type?: unknown;
  quantity?: unknown;
}

export interface CatalogueRow {
  id: string;
  name: string;
  price_minor: number | null;
  price_currency: string | null;
}

export interface PricedItem {
  id: string;
  type: "product" | "service";
  name: string;
  quantity: number;
  unit_minor: number;
  line_minor: number;
}

export const MAX_LINES = 20;
export const MAX_QUANTITY = 99;

/**
 * Price a cart from the business's own rows. The browser sends ids and
 * quantities only; a price it sends is never read.
 */
export function priceCart(
  lines: CartLineInput[] | unknown,
  rows: { products: CatalogueRow[]; services: CatalogueRow[] },
): Checked<{ items: PricedItem[]; amount_minor: number; currency: string }> {
  if (!Array.isArray(lines) || lines.length === 0) return { ok: false, errors: { items: "Your cart is empty." } };
  if (lines.length > MAX_LINES) return { ok: false, errors: { items: `Up to ${MAX_LINES} items per order.` } };

  const byKey = new Map<string, CatalogueRow>();
  for (const r of rows.products) byKey.set(`product:${r.id}`, r);
  for (const r of rows.services) byKey.set(`service:${r.id}`, r);

  const merged = new Map<string, number>();
  for (const l of lines as CartLineInput[]) {
    const type = l?.type === "service" ? "service" : l?.type === "product" ? "product" : null;
    const id = typeof l?.id === "string" || typeof l?.id === "number" ? String(l.id) : "";
    const qty = typeof l?.quantity === "number" ? l.quantity : NaN;
    if (!type || !id) return { ok: false, errors: { items: "Something in your cart is not recognised." } };
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QUANTITY) {
      return { ok: false, errors: { items: `Quantities are 1 to ${MAX_QUANTITY}.` } };
    }
    const key = `${type}:${id}`;
    merged.set(key, (merged.get(key) ?? 0) + qty);
  }

  const items: PricedItem[] = [];
  let currency: string | null = null;
  let total = 0;
  for (const [key, quantity] of merged) {
    const row = byKey.get(key);
    if (!row) return { ok: false, errors: { items: "An item in your cart is no longer available." } };
    if (!row.price_minor || !row.price_currency) {
      return { ok: false, errors: { items: `${row.name} has no fixed price. Ask the business for a payment request instead.` } };
    }
    if (currency && row.price_currency !== currency) {
      return { ok: false, errors: { items: "Items priced in different currencies have to be paid separately." } };
    }
    if (quantity > MAX_QUANTITY) return { ok: false, errors: { items: `Quantities are 1 to ${MAX_QUANTITY}.` } };
    currency = row.price_currency;
    const line = row.price_minor * quantity;
    total += line;
    items.push({
      id: row.id, type: key.startsWith("service:") ? "service" : "product", name: row.name,
      quantity, unit_minor: row.price_minor, line_minor: line,
    });
  }

  const c = currency as string;
  if (!Number.isSafeInteger(total) || total > MAX_MAJOR * 10 ** minorDigits(c)) {
    return { ok: false, errors: { items: "That order is too large to pay in one go." } };
  }
  return { ok: true, value: { items, amount_minor: total, currency: c } };
}

/** An amount the customer agreed with the business. */
export function customerAmount(amount: unknown, currency: string): Checked<number> {
  const minor = parseMajor(amount as string, currency);
  if (minor === null) return { ok: false, errors: { amount: "Enter the amount you agreed, as a number." } };
  return { ok: true, value: minor };
}
