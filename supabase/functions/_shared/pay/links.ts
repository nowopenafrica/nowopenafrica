// Where NowOpen Pay links point. One place, so emails, notifications and the
// app agree.

export function orderPagePath(reference: string): string {
  return `/pay/${reference}`;
}

/** The business's Orders view (built in phase D). */
export function businessOrdersPath(businessId: string, reference?: string): string {
  const q = new URLSearchParams({ tab: "orders", business: businessId });
  if (reference) q.set("order", reference);
  return `/dashboard?${q.toString()}`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}
