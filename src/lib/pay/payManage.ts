import { supabase } from '../supabase';
import type { OrderStatus } from '../../../supabase/functions/_shared/pay/orderStatus';
import type { BusinessAction } from '../../../supabase/functions/_shared/pay/manage';
import type { PayMessageKind } from '../../../supabase/functions/_shared/pay/messages';
import { PayOrderError, type OrderItem } from './payOrders';

// The business side of NowOpen Pay orders. Lists are read straight from the
// tables (RLS: the business team only); every change goes through pay-manage.

export interface TeamOrder {
  id: string;
  reference: string;
  source: 'request' | 'buy_now' | 'customer';
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  description: string | null;
  customer_note: string | null;
  items: OrderItem[];
  amount_minor: number;
  currency: string;
  status: OrderStatus;
  status_note: string | null;
  created_at: string;
  status_changed_at: string;
}

export interface TeamReceipt {
  id: string;
  mime_type: string;
  payer_name: string;
  amount_minor: number | null;
  paid_on: string | null;
  note: string | null;
  created_at: string;
}

export interface OrderEvent {
  id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  actor_role: string | null;
  note: string | null;
  created_at: string;
}

/** A message NowOpen sent (or is still trying to send) to the customer about this order. */
export interface CustomerMessage {
  id: string;
  kind: PayMessageKind;
  channel: 'email' | 'in_app';
  status: 'queued' | 'sending' | 'sent' | 'failed' | 'skipped';
  attempts: number;
  delivery: 'delivered' | 'bounced' | 'complained' | null;
  created_at: string;
  sent_at: string | null;
}

export interface OrderAccess {
  owner: boolean;
  roles: string[];
  admin: boolean;
  can_request: boolean;
}

const ORDER_COLUMNS =
  'id,reference,source,customer_name,customer_email,customer_phone,description,customer_note,items,amount_minor,currency,status,status_note,created_at,status_changed_at';

export const PAGE_SIZE = 50;

export type OrderFilter = 'needs_action' | 'open' | 'paid' | 'closed' | 'all';

export const FILTER_STATUSES: Record<OrderFilter, OrderStatus[] | null> = {
  needs_action: ['confirmation_submitted', 'refund_requested'],
  open: ['awaiting_payment', 'payment_rejected'],
  paid: ['payment_verified', 'processing'],
  closed: ['completed', 'cancelled', 'refunded', 'refund_declined'],
  all: null,
};

export async function listOrders(businessId: string, filter: OrderFilter, search = ''): Promise<TeamOrder[]> {
  let q = supabase.from('pay_orders').select(ORDER_COLUMNS).eq('business_id', businessId)
    .order('created_at', { ascending: false }).limit(PAGE_SIZE);
  const statuses = FILTER_STATUSES[filter];
  if (statuses) q = q.in('status', statuses);
  const term = search.trim().toUpperCase().replace(/[^0-9A-Z-]/g, '');
  if (term) q = q.ilike('reference', `%${term}%`);
  const { data, error } = await q;
  if (error) throw new PayOrderError('Could not load orders. Try again.');
  return (data ?? []) as TeamOrder[];
}

export async function findOrderByReference(businessId: string, reference: string): Promise<TeamOrder | null> {
  const { data, error } = await supabase.from('pay_orders').select(ORDER_COLUMNS)
    .eq('business_id', businessId).eq('reference', reference).maybeSingle();
  if (error) return null;
  return (data as TeamOrder | null) ?? null;
}

export async function countNeedsAction(businessId: string): Promise<number> {
  const { count, error } = await supabase.from('pay_orders').select('id', { count: 'exact', head: true })
    .eq('business_id', businessId).in('status', FILTER_STATUSES.needs_action as string[]);
  return error ? 0 : count ?? 0;
}

export async function orderDetail(orderId: string): Promise<{ receipts: TeamReceipt[]; events: OrderEvent[]; messages: CustomerMessage[] }> {
  const [r, e, m] = await Promise.all([
    supabase.from('pay_order_receipts').select('id,mime_type,payer_name,amount_minor,paid_on,note,created_at')
      .eq('order_id', orderId).order('created_at'),
    supabase.from('pay_order_events').select('id,from_status,to_status,actor_role,note,created_at')
      .eq('order_id', orderId).order('created_at'),
    // RLS returns only messages to the customer; the team's own are not readable here.
    supabase.from('pay_notifications').select('id,kind,channel,status,attempts,delivery,created_at,sent_at')
      .eq('order_id', orderId).eq('audience', 'customer').order('created_at'),
  ]);
  if (r.error || e.error) throw new PayOrderError('Could not load this order. Try again.');
  return {
    receipts: (r.data ?? []) as TeamReceipt[],
    events: (e.data ?? []) as OrderEvent[],
    // The message log is a nice-to-have: if it can't be read, the order still opens.
    messages: m.error ? [] : (m.data ?? []) as CustomerMessage[],
  };
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('pay-manage', { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      let parsed: { error?: string; fields?: Record<string, string> } | null = null;
      try { parsed = await ctx.json(); } catch { /* not JSON */ }
      if (parsed?.error) throw new PayOrderError(parsed.error, ctx.status, parsed.fields);
    }
    throw new PayOrderError('We could not reach NowOpen. Check your connection and try again.');
  }
  return data as T;
}

export const orderAccess = (businessId: string) => call<OrderAccess>({ action: 'access', businessId });

export const actOnOrder = (input: {
  orderId: string; action: BusinessAction; expectedStatus: OrderStatus; note?: string; checked?: boolean;
}) => call<{ ok: true; status: OrderStatus }>({
  action: 'act', action_name: input.action, orderId: input.orderId, expectedStatus: input.expectedStatus,
  note: input.note, checked: input.checked,
});

export const receiptLinks = (orderId: string) =>
  call<{ expires_in?: number; links: { id: string; mime_type: string; url: string | null }[] }>({ action: 'receipt_links', orderId });

export const createPaymentRequest = (input: {
  businessId: string; amount: string; currency: string; description: string;
  customer: { name: string; email: string; phone: string }; sendEmail: boolean;
}) => call<{ reference: string; link: string; emailed: boolean }>({ action: 'create_request', ...input });
