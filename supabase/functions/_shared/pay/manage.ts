// What a business can do to a NowOpen Pay order, and who in the team may do
// it. Pure: the Orders view uses it to decide which buttons to show, the
// pay-manage function uses it to decide what to allow. The database's own
// status map (pay_order_guard) is the last word; every move here is in it,
// and orders.test.ts holds that true.

import type { OrderStatus } from "./orderStatus.ts";

export type BusinessAction = "verify" | "reject" | "cancel" | "start" | "complete";

/** Team roles, as business_members.role. The owner may do everything. */
export type TeamRole = "manager" | "finance" | "booking_manager" | "support";

export const READ_ROLES: TeamRole[] = ["manager", "finance", "booking_manager", "support"];

export interface ActionRule {
  label: string;
  from: OrderStatus[];
  to: OrderStatus;
  roles: TeamRole[];
  /** A reason the customer will read. */
  needsNote: boolean;
  /** The person must say they checked the account themselves. */
  needsCheck: boolean;
}

export const ACTIONS: Record<BusinessAction, ActionRule> = {
  verify: {
    label: "Confirm payment received",
    from: ["awaiting_payment", "confirmation_submitted", "payment_rejected"],
    to: "payment_verified",
    roles: ["manager", "finance"],
    needsNote: false,
    needsCheck: true,
  },
  reject: {
    label: "Payment not found",
    from: ["confirmation_submitted"],
    to: "payment_rejected",
    roles: ["manager", "finance"],
    needsNote: true,
    needsCheck: false,
  },
  cancel: {
    label: "Cancel order",
    from: ["awaiting_payment", "confirmation_submitted", "payment_rejected"],
    to: "cancelled",
    roles: ["manager", "finance", "booking_manager"],
    needsNote: true,
    needsCheck: false,
  },
  start: {
    label: "Mark as being prepared",
    from: ["payment_verified"],
    to: "processing",
    roles: ["manager", "finance", "booking_manager"],
    needsNote: false,
    needsCheck: false,
  },
  complete: {
    label: "Mark completed",
    from: ["payment_verified", "processing"],
    to: "completed",
    roles: ["manager", "finance", "booking_manager"],
    needsNote: false,
    needsCheck: false,
  },
};

export const BUSINESS_ACTIONS = Object.keys(ACTIONS) as BusinessAction[];

/** Actions open on an order in this status, for this person. */
export function actionsFor(status: string, who: { owner: boolean; roles: string[] }): BusinessAction[] {
  return BUSINESS_ACTIONS.filter((a) => {
    const rule = ACTIONS[a];
    if (!(rule.from as string[]).includes(status)) return false;
    return who.owner || rule.roles.some((r) => who.roles.includes(r));
  });
}

/** Who may issue a payment request. */
export const REQUEST_ROLES: TeamRole[] = ["manager", "finance", "booking_manager"];

/** Team-facing words for each status. "Receipt sent" is not money. */
export const BUSINESS_LABELS: Record<OrderStatus, { title: string; tone: "wait" | "act" | "good" | "bad" | "neutral" }> = {
  awaiting_payment: { title: "Waiting for payment", tone: "wait" },
  confirmation_submitted: { title: "Receipt sent — check your account", tone: "act" },
  payment_rejected: { title: "Payment not found", tone: "bad" },
  payment_verified: { title: "Paid", tone: "good" },
  processing: { title: "Being prepared", tone: "good" },
  completed: { title: "Completed", tone: "neutral" },
  cancelled: { title: "Cancelled", tone: "neutral" },
  refund_requested: { title: "Refund requested", tone: "act" },
  refunded: { title: "Refunded", tone: "neutral" },
  refund_declined: { title: "Refund declined", tone: "neutral" },
};
