// What every NowOpen Pay message says. Pure: no I/O, so the wording is tested
// and the sender only fills in facts read from the database at send time.
//
// Rules the wording keeps:
//   * A receipt is never called proof of payment. Team messages about a
//     receipt always say to check the account first.
//   * Customers are told to pay only to the account on their order page and
//     to check the account name.
//   * Anything a person typed (names, notes, descriptions) is escaped.

import { escapeHtml } from "./links.ts";

export const PAY_MESSAGE_KINDS = [
  "order_started", "request_issued", "request_sent", "receipt_sent",
  "payment_verified", "payment_rejected", "cancelled", "processing", "completed",
] as const;
export type PayMessageKind = typeof PAY_MESSAGE_KINDS[number];
export type Audience = "business" | "customer";

export interface MessageFacts {
  reference: string;
  amount: string;               // already formatted, e.g. "₦100.00"
  businessName: string;
  customerName: string;
  description: string | null;
  note: string | null;          // the note on the status change, when there is one
  payerName?: string | null;    // receipt_sent: name on the paying account
  sentAmount?: string | null;   // receipt_sent: amount the customer says they sent
  paidOn?: string | null;       // receipt_sent: date they say they paid
  orderUrl: string;             // the customer's order page (absolute)
  teamUrl: string;              // the order in the business dashboard (absolute)
  teamPath: string;             // same, relative (for in-app links)
  orderPath: string;            // customer page, relative (for in-app links)
}

export interface EmailMessage { subject: string; title: string; html: string }
export interface InAppMessage { title: string; body: string; link: string }

const e = escapeHtml;
const SAFE_PAY = "Pay only to the account shown on your order page, and check the account name before you send money.";

function orderLines(f: MessageFacts): string {
  return `<p>Order: <strong>${e(f.reference)}</strong><br>Amount: <strong>${e(f.amount)}</strong>${
    f.description ? `<br>For: ${e(f.description)}` : ""}</p>`;
}

function noteLine(f: MessageFacts): string {
  return f.note ? `<p><strong>Note from ${e(f.businessName)}:</strong> ${e(f.note)}</p>` : "";
}

function link(url: string, text = url): string {
  return `<p><a href="${e(url)}">${e(text)}</a></p>`;
}

/**
 * The editable part of each email: its subject and opening line, written as
 * plain text with {business} {reference} {amount} {customer} placeholders.
 * Admins may override these (pay_message_templates, phase F). Everything
 * else in the email (order lines, safety warnings, links) is fixed here and
 * cannot be edited away.
 */
export const EMAIL_PLACEHOLDERS = ["business", "reference", "amount", "customer"] as const;
export type EmailCopy = { subject: string; intro: string };

export const DEFAULT_EMAIL_COPY: Record<string, EmailCopy> = {
  "business:order_started": {
    subject: "New order {reference} — {amount}",
    intro: "{customer} has started an order with {business}.",
  },
  "business:receipt_sent": {
    subject: "Payment confirmation for {reference} — check your account",
    intro: "The customer on order {reference} ({amount}) has sent a receipt.",
  },
  "customer:order_started": {
    subject: "Your order {reference} with {business}",
    intro: "Your order with {business} is ready to pay.",
  },
  "customer:request_sent": {
    subject: "{business} sent you a payment request — {amount}",
    intro: "{business} has asked you to pay {amount}.",
  },
  "customer:payment_verified": {
    subject: "{business} confirmed your payment — {reference}",
    intro: "{business} checked their account and confirmed your payment arrived.",
  },
  "customer:payment_rejected": {
    subject: "{business} could not find your payment yet — {reference}",
    intro: "{business} checked their account and could not match your payment yet.",
  },
  "customer:cancelled": {
    subject: "{business} cancelled your order — {reference}",
    intro: "{business} cancelled this order.",
  },
  "customer:processing": {
    subject: "{business} is preparing your order — {reference}",
    intro: "{business} has started on your order.",
  },
  "customer:completed": {
    subject: "{business} completed your order — {reference}",
    intro: "{business} has marked your order complete.",
  },
};

/** Which emails have editable copy: "audience:kind" keys. */
export const EDITABLE_EMAILS = Object.keys(DEFAULT_EMAIL_COPY);

/** Placeholders a template uses that we don't know, e.g. ["{phone}"]. Empty = fine. */
export function unknownPlaceholders(text: string): string[] {
  const known = new Set<string>(EMAIL_PLACEHOLDERS);
  return [...text.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]).filter((k) => !known.has(k)).map((k) => `{${k}}`);
}

/** Fill placeholders with raw values (escaped later, where the text is used). */
export function fillCopy(text: string, f: MessageFacts): string {
  const values: Record<string, string> = {
    business: f.businessName, reference: f.reference, amount: f.amount, customer: f.customerName,
  };
  return text.replace(/\{(business|reference|amount|customer)\}/g, (_, k: string) => values[k]);
}

/** The fixed part of each email, after the intro. Not editable. */
function fixedBody(key: string, f: MessageFacts): string | null {
  switch (key) {
    case "business:order_started":
      return `${orderLines(f)}
        <p>They have been shown your payment details. <strong>Nothing has been paid yet.</strong>
        Check your account for a transfer with this order number before you hand anything over.</p>
        ${link(f.teamUrl, "Open the order")}`;
    case "business:receipt_sent":
      return `<p>Paid from: <strong>${e(f.payerName || f.customerName)}</strong>${
          f.sentAmount ? `<br>Amount they sent: <strong>${e(f.sentAmount)}</strong>` : ""}${
          f.paidOn ? `<br>Date: ${e(f.paidOn)}` : ""}</p>
        <p><strong>A receipt is not proof the money arrived.</strong> Screenshots can be edited.
        Check your bank or wallet for the transfer before you confirm the order or hand anything over.</p>
        ${link(f.teamUrl, "Open the order")}`;
    case "customer:order_started":
      return `${orderLines(f)}
        <p>The payment details and what to do next are on your order page. Keep this email: the link is how you get back to it.</p>
        ${link(f.orderUrl)}
        <p>${e(SAFE_PAY)}</p>`;
    case "customer:request_sent":
      return `${orderLines(f)}
        <p>The payment details are on your order page:</p>
        ${link(f.orderUrl)}
        <p>${e(SAFE_PAY)} If you weren't expecting this, contact ${e(f.businessName)} on a number you already know.</p>`;
    case "customer:payment_rejected":
      return `${orderLines(f)}${noteLine(f)}
        <p>If you paid, check the account number and the order number you used, then send another receipt from your order page.</p>
        ${link(f.orderUrl)}`;
    case "customer:cancelled":
      return `${orderLines(f)}${noteLine(f)}
        <p><strong>Do not pay for it.</strong> If you already paid, contact ${e(f.businessName)} on a number you already know.</p>
        ${link(f.orderUrl)}`;
    case "customer:payment_verified":
    case "customer:processing":
    case "customer:completed":
      return `${orderLines(f)}${noteLine(f)}${link(f.orderUrl)}`;
    default:
      return null;
  }
}

/**
 * The email for one message, or null when this kind has no email for this
 * audience. `override` is an admin's edited subject and intro, if any.
 */
export function renderEmail(
  kind: PayMessageKind, audience: Audience, f: MessageFacts, override?: Partial<EmailCopy> | null,
): EmailMessage | null {
  const key = `${audience}:${kind}`;
  const copy = DEFAULT_EMAIL_COPY[key];
  const body = fixedBody(key, f);
  if (!copy || body === null) return null;
  const subject = fillCopy(override?.subject?.trim() || copy.subject, f).slice(0, 200);
  const intro = fillCopy(override?.intro?.trim() || copy.intro, f);
  return { subject, title: subject, html: `<p>${e(intro)}</p>\n${body}` };
}

/** The in-app notification for one message, or null when this kind has none for this audience. */
export function renderInApp(kind: PayMessageKind, audience: Audience, f: MessageFacts): InAppMessage | null {
  if (audience === "business") {
    if (kind === "order_started") {
      return { title: `New order ${f.reference}`, body: `${f.customerName} · ${f.amount}${f.description ? ` · ${f.description}` : ""}`, link: f.teamPath };
    }
    if (kind === "receipt_sent") {
      const who = f.payerName || f.customerName;
      return {
        title: `Payment confirmation for ${f.reference}`,
        body: `${who} says they paid${f.sentAmount ? ` ${f.sentAmount}` : ""}. Check your account before you confirm.`,
        link: f.teamPath,
      };
    }
    if (kind === "request_issued") {
      return { title: `Payment request ${f.reference} issued`, body: `${f.customerName} · ${f.amount}`, link: f.teamPath };
    }
    return null;
  }
  if (kind === "order_started") {
    return { title: `Your order ${f.reference}`, body: `${f.businessName} · ${f.amount}. Payment details are on your order page.`, link: f.orderPath };
  }
  const copy = DEFAULT_EMAIL_COPY[`customer:${kind}`];
  if (copy && kind !== "request_sent") {
    return { title: fillCopy(copy.subject, f).slice(0, 200), body: `${f.reference} · ${f.amount}${f.note ? ` · ${f.note}` : ""}`.slice(0, 300), link: f.orderPath };
  }
  return null;
}

/** Labels the business sees for messages sent to its customer. */
export const CUSTOMER_MESSAGE_LABELS: Record<PayMessageKind, string> = {
  order_started: "Order link",
  request_issued: "Request issued",
  request_sent: "Payment request",
  receipt_sent: "Receipt received",
  payment_verified: "Payment confirmed",
  payment_rejected: "Payment not found",
  cancelled: "Order cancelled",
  processing: "Being prepared",
  completed: "Order completed",
};
