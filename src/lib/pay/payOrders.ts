import { supabase } from '../supabase';
import { localDateISO } from '../dates';
import { RECEIPT_BUCKET } from '../../../supabase/functions/_shared/pay/receipts';
import type { OrderStatus } from '../../../supabase/functions/_shared/pay/orderStatus';

// Browser side of NowOpen Pay orders. Orders are created and read only through
// the pay-order edge function; the browser never sees another customer's
// order, and never prices anything.

export interface OrderItem {
  id: string;
  type: 'product' | 'service';
  name: string;
  quantity: number;
  unit_minor: number;
  line_minor: number;
}

export interface PublicOrder {
  reference: string;
  source: 'request' | 'buy_now' | 'customer';
  customer_first_name: string;
  description: string | null;
  items: OrderItem[];
  amount_minor: number;
  currency: string;
  status: OrderStatus;
  status_note: string | null;
  created_at: string;
  status_changed_at: string;
}

export interface PayInstruction {
  id: string;
  kind: 'bank_transfer' | 'mobile_money' | 'pay_on_delivery' | 'external_link';
  label: string | null;
  bank_name: string | null;
  account_name: string | null;
  account_type: string | null;
  branch: string | null;
  provider: string | null;
  url: string | null;
  account_number: string | null;
  instructions: string | null;
  is_default: boolean;
  recently_changed: boolean;
}

export interface SentReceipt {
  id: string;
  kind: 'pdf' | 'image';
  payer_name: string;
  amount_minor: number | null;
  paid_on: string | null;
  created_at: string;
}

export interface OrderView {
  receipts: SentReceipt[];
  can_send_receipt: boolean;
  order: PublicOrder;
  business: { id: string; name: string; username: string | null; logo_url: string | null } | null;
  methods: PayInstruction[];
}

export class PayOrderError extends Error {
  constructor(message: string, public status?: number, public fields?: Record<string, string>) {
    super(message);
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('pay-order', { body });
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

export interface CustomerDetails {
  name: string;
  email: string;
  phone: string;
}

export const startCustomerPayment = (input: {
  businessId: string; amount: string; currency: string; description: string; note?: string; customer: CustomerDetails;
}) => call<{ reference: string }>({ action: 'start', source: 'customer', ...input });

export const startBuyNow = (input: {
  businessId: string; items: { id: string; type: 'product' | 'service'; quantity: number }[]; note?: string; customer: CustomerDetails;
}) => call<{ reference: string }>({ action: 'start', source: 'buy_now', ...input });

export const viewOrder = (reference: string) => call<OrderView>({ action: 'view', reference });

export interface ReceiptDetails {
  payerName: string;
  amount: string;
  paidOn: string;
  note: string;
}

/**
 * Send a receipt: ask for a one-time upload slot, put the file straight into
 * the private bucket with it, then ask pay-order to check and record it.
 */
export async function sendReceipt(reference: string, file: File, details: ReceiptDetails): Promise<{ status: OrderStatus }> {
  const slot = await call<{ path: string; token: string }>({
    action: 'receipt_slot', reference, mimeType: file.type, size: file.size,
  });
  const { error } = await supabase.storage.from(RECEIPT_BUCKET).uploadToSignedUrl(slot.path, slot.token, file, {
    contentType: file.type,
  });
  if (error) throw new PayOrderError('The receipt did not upload. Check your connection and try again.');
  return call<{ status: OrderStatus }>({
    action: 'submit_receipt', reference, path: slot.path, ...details, today: localDateISO(),
  });
}

/** Currencies the business takes on NowOpen Pay; empty when Pay is off. Never throws. */
export async function payCurrencies(businessId: string): Promise<string[]> {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(businessId)) return [];
  const { data, error } = await supabase.rpc('pay_business_currencies', { p_business: businessId });
  if (error) return [];
  return Array.isArray(data) ? (data as string[]) : [];
}
