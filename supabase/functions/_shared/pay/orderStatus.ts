// NowOpen Pay order statuses. The database enforces the same map in
// pay_order_guard (migration 20261219020000); payOrdersMigration.test.ts
// fails if the two drift.

export const ORDER_STATUSES = [
  "awaiting_payment",
  "confirmation_submitted",
  "payment_rejected",
  "payment_verified",
  "processing",
  "completed",
  "cancelled",
  "refund_requested",
  "refunded",
  "refund_declined",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  awaiting_payment: ["confirmation_submitted", "payment_verified", "cancelled"],
  confirmation_submitted: ["payment_verified", "payment_rejected", "cancelled"],
  payment_rejected: ["confirmation_submitted", "payment_verified", "cancelled"],
  payment_verified: ["processing", "completed", "refund_requested"],
  processing: ["completed", "refund_requested"],
  completed: ["refund_requested"],
  refund_requested: ["refunded", "refund_declined"],
  refund_declined: ["refund_requested"],
};

export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  return NEXT_STATUS[from]?.includes(to) ?? false;
}

/** Payment instructions are shown only while the customer still has to pay. */
export const OPEN_STATUSES: readonly OrderStatus[] = ["awaiting_payment", "payment_rejected"];

export function isOpen(status: string): boolean {
  return (OPEN_STATUSES as readonly string[]).includes(status);
}

/** What the customer reads. A receipt is "sent", never "paid": only the business confirms money arrived. */
export const CUSTOMER_LABELS: Record<OrderStatus, { title: string; detail: string }> = {
  awaiting_payment: { title: "Waiting for your payment", detail: "Pay using the details below, then keep your receipt." },
  confirmation_submitted: { title: "Payment confirmation sent", detail: "The business will check its account and confirm. This is not yet confirmation that the money arrived." },
  payment_rejected: { title: "The business could not match your payment", detail: "Check the note below, then pay or send your confirmation again." },
  payment_verified: { title: "Payment confirmed by the business", detail: "The business has confirmed the money arrived." },
  processing: { title: "Being prepared", detail: "The business is working on your order." },
  completed: { title: "Completed", detail: "The business has marked this order complete." },
  cancelled: { title: "Cancelled", detail: "This order was cancelled. Do not pay for it." },
  refund_requested: { title: "Refund requested", detail: "The business is reviewing the refund." },
  refunded: { title: "Refunded", detail: "The business says it has sent your refund." },
  refund_declined: { title: "Refund declined", detail: "The business declined the refund. Contact them to discuss it." },
};
