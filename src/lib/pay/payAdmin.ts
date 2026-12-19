/**
 * NowOpen Pay admin reads and writes (phase F). Every call is a pay_admin_*
 * database function that checks is_admin() itself and never returns an
 * encrypted account or a full account number.
 */
import { supabase } from '../supabase';
import type { OrderStatus } from '../../../supabase/functions/_shared/pay/orderStatus';
import type { PayMessageKind } from '../../../supabase/functions/_shared/pay/messages';

export class PayAdminError extends Error {}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    throw new PayAdminError(error.code === '42501' ? 'Admins only.' : 'Could not load this. Try again.');
  }
  return data as T;
}

export interface PaySummary {
  businesses_on: number;
  methods_by_country: { country: string; currency: string; kind: string; methods: number; businesses: number }[];
  orders_by_status: Partial<Record<OrderStatus, number>>;
  paid_by_currency: { currency: string; orders: number; amount_minor: number; orders_30d: number; amount_minor_30d: number }[];
  orders_30d: number;
  messages: Record<string, number>;
}

export type AttentionKind = 'stale_receipt' | 'repeat_rejection' | 'details_changed_open_orders' | 'message_failed' | 'message_bounced';
export interface AttentionItem {
  kind: AttentionKind;
  order_id: string | null;
  reference: string | null;
  business_id: string;
  business_name: string;
  since: string;
  detail: Record<string, unknown>;
}

export interface AdminMethod {
  id: string;
  kind: string;
  enabled: boolean;
  country: string;
  currency: string;
  label: string | null;
  provider: string | null;
  account: string | null;   // "•••• 1234" or null
  details_changed_at: string;
}
export interface AdminBusiness {
  id: string;
  name: string;
  username: string | null;
  methods: AdminMethod[] | null;
  orders: number;
  open_orders: number;
  paid_orders: number;
  last_order_at: string | null;
}

export interface AdminOrder {
  id: string;
  reference: string;
  business_id: string;
  business_name: string;
  source: string;
  status: OrderStatus;
  amount_minor: number;
  currency: string;
  customer_name: string | null;
  customer_email: string | null;   // masked
  created_at: string;
  status_changed_at: string;
  receipts: number;
}

export interface AdminMessage {
  id: string;
  order_id: string;
  reference: string;
  business_name: string;
  kind: PayMessageKind;
  audience: 'business' | 'customer';
  channel: 'email' | 'in_app' | 'whatsapp';
  status: 'queued' | 'sending' | 'sent' | 'failed' | 'skipped';
  attempts: number;
  delivery: 'delivered' | 'bounced' | 'complained' | null;
  error: string | null;
  recipient: string | null;        // masked
  created_at: string;
  sent_at: string | null;
  next_attempt_at: string;
}

export interface MessageTemplate {
  audience: 'business' | 'customer';
  kind: string;
  subject: string | null;
  intro: string | null;
  enabled: boolean;
  updated_at: string;
}

export const paySummary = () => rpc<PaySummary>('pay_admin_summary');
export const payAttention = () => rpc<AttentionItem[]>('pay_admin_attention');
export const payBusinesses = () => rpc<AdminBusiness[]>('pay_admin_businesses');
export const payOrders = (f: { status?: string; currency?: string; search?: string; offset?: number }) =>
  rpc<{ total: number; rows: AdminOrder[] }>('pay_admin_orders', {
    p_status: f.status || null, p_currency: f.currency || null, p_search: f.search?.trim() || null, p_limit: 50, p_offset: f.offset ?? 0,
  });
export const payMessages = (filter: 'problems' | 'waiting' | 'all') => rpc<AdminMessage[]>('pay_admin_messages', { p_filter: filter, p_limit: 100 });
export const requeueMessage = (id: string) => rpc<boolean>('pay_admin_requeue', { p_id: id });

export async function listTemplates(): Promise<MessageTemplate[]> {
  const { data, error } = await supabase.from('pay_message_templates').select('audience,kind,subject,intro,enabled,updated_at');
  if (error) throw new PayAdminError('Could not load the message wording. Try again.');
  return (data ?? []) as MessageTemplate[];
}
export const saveTemplate = (t: { audience: string; kind: string; subject: string; intro: string; enabled: boolean }) =>
  rpc<null>('pay_admin_save_template', { p_audience: t.audience, p_kind: t.kind, p_subject: t.subject, p_intro: t.intro, p_enabled: t.enabled });
export const resetTemplate = (audience: string, kind: string) =>
  rpc<null>('pay_admin_reset_template', { p_audience: audience, p_kind: kind });
