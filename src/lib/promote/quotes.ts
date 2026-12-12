/**
 * Promote quotes (Phase 4): the browser side of the quote-first booking.
 *
 * Every step is a database function (migration 20261212160000_promote_quotes);
 * nothing here writes a table or sends an amount. Checkout charges what the
 * database froze when NowOpen issued the quote.
 */
import { supabase } from '../supabase';

export type QuoteStatus =
  | 'requested' | 'confirmed' | 'declined' | 'quoted' | 'accepted' | 'paid' | 'live' | 'completed' | 'cancelled' | 'expired';

export interface MyQuote {
  id: string;
  reference: string;
  status: QuoteStatus;
  advert_id: string;
  advert_title: string;
  advert_image: string | null;
  advert_location: string | null;
  start_date: string;
  end_date: string;
  currency: string;
  customer_total: number | null;
  provider_amount: number | null;
  production_amount: number | null;
  installation_amount: number | null;
  tax_included: boolean | null;
  commission_model: 'reseller' | 'referral' | null;
  commission_pct: number | null;
  commission_amount: number | null;
  commission_paid_by: 'customer' | 'provider' | null;
  owner_note: string | null;
  decline_reason: string | null;
  valid_until: string | null;
  proof_urls: string[] | null;
  proof_note: string | null;
  closed_reason: string | null;
  test_payment: boolean;
  created_at: string;
  quoted_at: string | null;
  paid_at: string | null;
}

export interface OwnerQuote {
  id: string;
  reference: string;
  status: QuoteStatus;
  advert_id: string;
  advert_title: string;
  start_date: string;
  end_date: string;
  requester_company: string;
  brief: string | null;
  currency: string;
  provider_amount: number | null;
  production_amount: number | null;
  installation_amount: number | null;
  tax_included: boolean | null;
  commission_model: 'reseller' | 'referral' | null;
  commission_pct: number | null;
  commission_amount: number | null;
  customer_total: number | null;
  owner_note: string | null;
  decline_reason: string | null;
  valid_until: string | null;
  proof_urls: string[] | null;
  created_at: string;
  paid_at: string | null;
  settlement_status: 'pending' | 'paid_out' | 'held' | 'refunded' | null;
  owed_to_provider: number | null;
}

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

/** Database refusals are written for people; anything else gets a plain line. */
function message(err: { message?: string; code?: string } | null | undefined, fallback: string): string {
  const m = err?.message ?? '';
  if (!m) return fallback;
  if (/JWT|not authenticated/i.test(m)) return 'Sign in again to continue.';
  if (/permission denied/i.test(m)) return 'This account cannot do that.';
  return m;
}

async function rpc<T>(fn: string, args: Record<string, unknown>, fallback: string): Promise<Result<{ data: T }>> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { ok: false, error: message(error, fallback) };
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : fallback };
  }
}

export interface QuoteRequestInput {
  advertId: string;
  start: string;
  end: string;
  brief?: string;
  company?: string;
  phone?: string;
  name?: string;
}

export function requestQuote(i: QuoteRequestInput) {
  return rpc<{ id: string; reference: string; status: QuoteStatus }>('promote_request_quote', {
    p_advert_id: i.advertId, p_start: i.start, p_end: i.end,
    p_brief: i.brief?.trim() || null, p_company: i.company?.trim() || null,
    p_phone: i.phone?.trim() || null, p_name: i.name?.trim() || null,
  }, 'Could not send the quote request.');
}

export function loadMyQuotes(reference?: string) {
  return rpc<MyQuote[]>('promote_my_quotes', { p_reference: reference ?? null }, 'Could not load your quotes.');
}

export function acceptQuote(id: string) {
  return rpc<{ status: QuoteStatus }>('promote_accept_quote', { p_quote_id: id }, 'Could not accept the quote.');
}

export function cancelQuote(id: string, reason?: string) {
  return rpc<{ status: QuoteStatus }>('promote_cancel_quote', { p_quote_id: id, p_reason: reason?.trim() || null }, 'Could not cancel the quote.');
}

export function loadOwnerQuotes(ownerId: string) {
  return rpc<OwnerQuote[]>('promote_owner_quotes', { p_owner_id: ownerId }, 'Could not load quote requests.');
}

export interface OwnerResponse {
  confirm: boolean;
  providerAmount?: number | null;
  production?: number | null;
  installation?: number | null;
  taxIncluded?: boolean | null;
  note?: string;
}

export function respondToQuote(id: string, r: OwnerResponse) {
  return rpc<{ issued?: boolean; status: QuoteStatus; reason?: string }>('promote_owner_respond', {
    p_quote_id: id, p_confirm: r.confirm,
    p_provider_amount: r.providerAmount ?? null, p_production: r.production ?? null,
    p_installation: r.installation ?? null, p_tax_included: r.taxIncluded ?? null,
    p_note: r.note?.trim() || null,
  }, 'Could not send your answer.');
}

export function recordProof(id: string, urls: string[], note?: string) {
  return rpc<{ status: QuoteStatus }>('promote_record_proof', { p_quote_id: id, p_urls: urls, p_note: note?.trim() || null }, 'Could not save the proof.');
}

export function completeQuote(id: string) {
  return rpc<{ status: QuoteStatus }>('promote_complete_quote', { p_quote_id: id }, 'Could not complete the booking.');
}

export function issueQuote(id: string) {
  return rpc<{ issued: boolean; status: QuoteStatus; reason?: string }>('promote_issue_quote', { p_quote_id: id }, 'Could not issue the quote.');
}

export function recordPayout(settlementId: string, reference: string, note?: string) {
  return rpc<null>('promote_record_payout', { p_settlement_id: settlementId, p_reference: reference, p_note: note?.trim() || null }, 'Could not record the payout.');
}

export const STATUS_LABEL: Record<QuoteStatus, string> = {
  requested: 'Waiting for the media owner',
  confirmed: 'Dates confirmed, NowOpen is pricing it',
  declined: 'Not available',
  quoted: 'Quote ready',
  accepted: 'Accepted, waiting for payment',
  paid: 'Paid and booked',
  live: 'Campaign up',
  completed: 'Completed',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

/** Owner-side wording: what the owner has to do next. */
export const OWNER_STATUS_LABEL: Record<QuoteStatus, string> = {
  requested: 'Needs your answer',
  confirmed: 'Confirmed, NowOpen is pricing it',
  declined: 'You declined',
  quoted: 'Quote sent to the advertiser',
  accepted: 'Accepted, waiting for payment',
  paid: 'Paid: put it up and add proof',
  live: 'Up, proof shared',
  completed: 'Completed',
  cancelled: 'Cancelled by the advertiser',
  expired: 'Expired',
};

export function formatMoney(currency: string, amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(Number(amount))) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 2 }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toLocaleString()}`;
  }
}

/** "3 Feb to 2 Mar 2027" from two ISO dates, read as local calendar days. */
export function formatRange(start: string, end: string): string {
  const d = (s: string) => new Date(`${s}T12:00:00`);
  const a = d(start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const b = d(end).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${a} to ${b}`;
}

/** Inclusive day count between two ISO dates. */
export function daysBetween(start: string, end: string): number {
  const ms = new Date(`${end}T12:00:00`).getTime() - new Date(`${start}T12:00:00`).getTime();
  return Math.round(ms / 86_400_000) + 1;
}
