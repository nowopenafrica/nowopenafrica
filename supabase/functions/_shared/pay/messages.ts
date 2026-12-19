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

const CUSTOMER_STATUS: Record<
  "payment_verified" | "payment_rejected" | "cancelled" | "processing" | "completed",
  (f: MessageFacts) => { subject: string; lead: string; extra?: string }
> = {
  payment_verified: (f) => ({
    subject: `${f.businessName} confirmed your payment`,
    lead: `${f.businessName} checked their account and confirmed your payment arrived.`,
  }),
  payment_rejected: (f) => ({
    subject: `${f.businessName} could not find your payment yet`,
    lead: `${f.businessName} checked their account and could not match your payment yet.`,
    extra: "If you paid, check the account number and the order number you used, then send another receipt from your order page.",
  }),
  cancelled: (f) => ({
    subject: `${f.businessName} cancelled your order`,
    lead: `${f.businessName} cancelled this order. Do not pay for it.`,
    extra: `If you already paid, contact ${f.businessName} on a number you already know.`,
  }),
  processing: (f) => ({
    subject: `${f.businessName} is preparing your order`,
    lead: `${f.businessName} has started on your order.`,
  }),
  completed: (f) => ({
    subject: `${f.businessName} completed your order`,
    lead: `${f.businessName} has marked your order complete.`,
  }),
};

/** The email for one message, or null when this kind has no email for this audience. */
export function renderEmail(kind: PayMessageKind, audience: Audience, f: MessageFacts): EmailMessage | null {
  if (audience === "business") {
    if (kind === "order_started") {
      return {
        subject: `New order ${f.reference} — ${f.amount}`,
        title: "New order on NowOpen Pay",
        html: `<p><strong>${e(f.customerName)}</strong> has started an order with <strong>${e(f.businessName)}</strong>.</p>
          ${orderLines(f)}
          <p>They have been shown your payment details. <strong>Nothing has been paid yet.</strong>
          Check your account for a transfer with this order number before you hand anything over.</p>
          ${link(f.teamUrl, "Open the order")}`,
      };
    }
    if (kind === "receipt_sent") {
      return {
        subject: `Payment confirmation for ${f.reference} — check your account`,
        title: "A customer says they have paid",
        html: `<p>The customer on order <strong>${e(f.reference)}</strong> (${e(f.amount)}) has sent a receipt.</p>
          <p>Paid from: <strong>${e(f.payerName || f.customerName)}</strong>${
            f.sentAmount ? `<br>Amount they sent: <strong>${e(f.sentAmount)}</strong>` : ""}${
            f.paidOn ? `<br>Date: ${e(f.paidOn)}` : ""}</p>
          <p><strong>A receipt is not proof the money arrived.</strong> Screenshots can be edited.
          Check your bank or wallet for the transfer before you confirm the order or hand anything over.</p>
          ${link(f.teamUrl, "Open the order")}`,
      };
    }
    return null;
  }

  if (kind === "order_started") {
    return {
      subject: `Your order ${f.reference} with ${f.businessName}`,
      title: "Your NowOpen Pay order",
      html: `<p>Your order with <strong>${e(f.businessName)}</strong> is ready to pay.</p>
        ${orderLines(f)}
        <p>The payment details and what to do next are on your order page. Keep this email: the link is how you get back to it.</p>
        ${link(f.orderUrl)}
        <p>${e(SAFE_PAY)}</p>`,
    };
  }
  if (kind === "request_sent") {
    return {
      subject: `${f.businessName} sent you a payment request — ${f.amount}`,
      title: `Payment request from ${f.businessName}`,
      html: `<p>${e(f.businessName)} has asked you to pay <strong>${e(f.amount)}</strong>${
          f.description ? ` for: ${e(f.description)}` : ""}.</p>
        <p>Your order number is <strong>${e(f.reference)}</strong>. The payment details are on your order page:</p>
        ${link(f.orderUrl)}
        <p>${e(SAFE_PAY)} If you weren't expecting this, contact ${e(f.businessName)} on a number you already know.</p>`,
    };
  }
  if (kind in CUSTOMER_STATUS) {
    const s = CUSTOMER_STATUS[kind as keyof typeof CUSTOMER_STATUS](f);
    return {
      subject: `${s.subject} — ${f.reference}`,
      title: s.subject,
      html: `<p>${e(s.lead)}</p>
        ${orderLines(f)}
        ${noteLine(f)}
        ${s.extra ? `<p>${e(s.extra)}</p>` : ""}
        ${link(f.orderUrl)}`,
    };
  }
  return null;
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
  if (kind in CUSTOMER_STATUS) {
    const s = CUSTOMER_STATUS[kind as keyof typeof CUSTOMER_STATUS](f);
    return { title: s.subject, body: `${f.reference} · ${f.amount}${f.note ? ` · ${f.note}` : ""}`.slice(0, 300), link: f.orderPath };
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
