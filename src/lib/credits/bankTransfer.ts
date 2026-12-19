/**
 * NOC top-ups by bank transfer to NowOpen's own accounts (OPay, Moniepoint in
 * naira; Grey in dollars). Every rule lives in the database
 * (migration 20261219080000): this file only calls it.
 *
 *   noc_topup_options  → what the wallet may offer this person
 *   noc_start_transfer → priced order + reference + NowOpen's accounts
 *   noc_submit_transfer→ "I've sent it" (payer name, date, optional receipt)
 *   admin confirms the money arrived → credits land (exact price only)
 */
import { supabase } from '../supabase';

export const TRANSFER_RECEIPT_BUCKET = 'noc-transfer-receipts';
export const TRANSFER_RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const TRANSFER_RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

export type TransferStatus = 'awaiting_transfer' | 'submitted' | 'confirmed' | 'rejected' | 'cancelled';

export interface TopUpPack {
  slug: string;
  name: string;
  credits: number;
  bonus: number;
  priceMinor: number;
  currency: string;
  featured: boolean;
}

export interface TopUpMarket {
  code: string;
  name: string;
  currency: string;
  mode: 'sandbox' | 'live';
  paystack: boolean;
  transferBanks: string[];
  packs: TopUpPack[];
}

export interface TopUpOptions {
  signedIn: boolean;
  markets: TopUpMarket[];
}

export interface ReceivingAccount {
  id: string;
  provider: string;
  currency: string;
  accountName: string;
  accountNumber: string;
  bankName: string | null;
  routingNumber: string | null;
  swiftCode: string | null;
  accountType: string | null;
  bankAddress: string | null;
  instructions: string | null;
}

export interface TransferView {
  reference: string;
  status: TransferStatus;
  packName: string | null;
  credits: number;
  amountMinor: number;
  currency: string;
  mode: string;
  payerName: string | null;
  paidOn: string | null;
  hasReceipt: boolean;
  submittedAt: string | null;
  rejectReason: string | null;
  createdAt: string;
  accounts: ReceivingAccount[];
}

export interface TransferSummary {
  reference: string;
  status: TransferStatus;
  amountMinor: number;
  currency: string;
  credits: number;
  createdAt: string;
  rejectReason: string | null;
}

type Raw = Record<string, unknown>;
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const strOrNull = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));
const num = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);

export function parseOptions(raw: Raw): TopUpOptions {
  return {
    signedIn: raw.signed_in === true,
    markets: arr(raw.markets).map((m) => ({
      code: str(m.code),
      name: str(m.name),
      currency: str(m.currency),
      mode: m.mode === 'live' ? 'live' : 'sandbox',
      paystack: m.paystack === true,
      transferBanks: Array.isArray(m.transfer_banks) ? (m.transfer_banks as unknown[]).map(str) : [],
      packs: arr(m.packs).map((p) => ({
        slug: str(p.slug), name: str(p.name), credits: num(p.credits), bonus: num(p.bonus),
        priceMinor: num(p.price_minor), currency: str(p.currency), featured: p.featured === true,
      })),
    })),
  };
}

export function parseAccount(a: Raw): ReceivingAccount {
  return {
    id: str(a.id), provider: str(a.provider), currency: str(a.currency), accountName: str(a.account_name),
    accountNumber: str(a.account_number), bankName: strOrNull(a.bank_name), routingNumber: strOrNull(a.routing_number),
    swiftCode: strOrNull(a.swift_code), accountType: strOrNull(a.account_type), bankAddress: strOrNull(a.bank_address),
    instructions: strOrNull(a.instructions),
  };
}

export function parseView(raw: Raw): TransferView {
  return {
    reference: str(raw.reference),
    status: str(raw.status) as TransferStatus,
    packName: strOrNull(raw.pack_name),
    credits: num(raw.credits),
    amountMinor: num(raw.amount_minor),
    currency: str(raw.currency),
    mode: str(raw.mode),
    payerName: strOrNull(raw.payer_name),
    paidOn: strOrNull(raw.paid_on),
    hasReceipt: raw.has_receipt === true,
    submittedAt: strOrNull(raw.submitted_at),
    rejectReason: strOrNull(raw.reject_reason),
    createdAt: str(raw.created_at),
    accounts: arr(raw.accounts).map(parseAccount),
  };
}

/** Plain words for each state, as the buyer sees it. */
export const TRANSFER_STATUS_LABEL: Record<TransferStatus, string> = {
  awaiting_transfer: 'Waiting for your transfer',
  submitted: 'Checking your transfer',
  confirmed: 'Credits added',
  rejected: 'Not matched yet',
  cancelled: 'Cancelled',
};

/** Checks a receipt file before upload; returns the problem or null. */
export function receiptProblem(file: { type: string; size: number }): string | null {
  if (!TRANSFER_RECEIPT_TYPES.includes(file.type)) return 'Use a photo (JPG, PNG, WebP) or a PDF.';
  if (file.size > TRANSFER_RECEIPT_MAX_BYTES) return 'That file is over 10 MB.';
  if (file.size === 0) return 'That file is empty.';
  return null;
}

async function rpc<T>(fn: string, args?: Raw): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}

export async function fetchTopUpOptions(): Promise<TopUpOptions> {
  return parseOptions((await rpc<Raw>('noc_topup_options')) ?? {});
}

export async function startTransfer(pack: string, market: string): Promise<TransferView> {
  return parseView(await rpc<Raw>('noc_start_transfer', { p_pack: pack, p_market: market }));
}

export async function fetchTransfer(reference: string): Promise<TransferView> {
  return parseView(await rpc<Raw>('noc_transfer_view', { p_reference: reference }));
}

export async function fetchMyTransfers(): Promise<TransferSummary[]> {
  return arr(await rpc<unknown>('noc_my_transfers')).map((t) => ({
    reference: str(t.reference), status: str(t.status) as TransferStatus, amountMinor: num(t.amount_minor),
    currency: str(t.currency), credits: num(t.credits), createdAt: str(t.created_at), rejectReason: strOrNull(t.reject_reason),
  }));
}

/** Uploads into the caller's own folder; returns the storage path. */
export async function uploadTransferReceipt(userId: string, reference: string, file: File): Promise<string> {
  const problem = receiptProblem(file);
  if (problem) throw new Error(problem);
  const ext = file.type === 'application/pdf' ? 'pdf' : file.type.split('/')[1] === 'jpeg' ? 'jpg' : file.type.split('/')[1];
  const path = `${userId}/${reference}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(TRANSFER_RECEIPT_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(`Could not upload the receipt: ${error.message}`);
  return path;
}

export async function submitTransfer(reference: string, payerName: string, paidOn: string, receiptPath: string | null): Promise<TransferView> {
  return parseView(await rpc<Raw>('noc_submit_transfer', {
    p_reference: reference, p_payer_name: payerName, p_paid_on: paidOn, p_receipt_path: receiptPath,
  }));
}

export async function cancelTransfer(reference: string): Promise<TransferView> {
  return parseView(await rpc<Raw>('noc_cancel_transfer', { p_reference: reference }));
}

// ── admin ───────────────────────────────────────────────────────────────

export interface AdminTransfer {
  id: string;
  reference: string;
  status: TransferStatus;
  payerName: string | null;
  paidOn: string | null;
  receiptPath: string | null;
  submittedAt: string | null;
  createdAt: string;
  rejectReason: string | null;
  receivedMinor: number | null;
  amountMinor: number;
  currency: string;
  mode: string;
  packSlug: string;
  credits: number;
  buyerEmail: string | null;
  buyerName: string | null;
}

export interface AccountInput {
  id?: string | null;
  provider: string;
  currency: string;
  accountName: string;
  accountNumber: string;
  bankName?: string;
  routingNumber?: string;
  swiftCode?: string;
  accountType?: string;
  bankAddress?: string;
  instructions?: string;
  enabled?: boolean;
  sortOrder?: number;
}

export const transferAdmin = {
  async list(filter: 'to_check' | 'waiting' | 'all'): Promise<AdminTransfer[]> {
    return arr(await rpc<unknown>('noc_admin_transfers', { p_filter: filter })).map((t) => ({
      id: str(t.id), reference: str(t.reference), status: str(t.status) as TransferStatus,
      payerName: strOrNull(t.payer_name), paidOn: strOrNull(t.paid_on), receiptPath: strOrNull(t.receipt_path),
      submittedAt: strOrNull(t.submitted_at), createdAt: str(t.created_at), rejectReason: strOrNull(t.reject_reason),
      receivedMinor: t.received_minor === null || t.received_minor === undefined ? null : num(t.received_minor),
      amountMinor: num(t.amount_minor), currency: str(t.currency), mode: str(t.mode), packSlug: str(t.pack_slug),
      credits: num(t.credits), buyerEmail: strOrNull(t.buyer_email), buyerName: strOrNull(t.buyer_name),
    }));
  },
  confirm: (id: string, receivedMinor: number) =>
    rpc<Raw>('noc_admin_confirm_transfer', { p_id: id, p_received_minor: receivedMinor }),
  reject: (id: string, reason: string) => rpc<void>('noc_admin_reject_transfer', { p_id: id, p_reason: reason }),
  async receiptLink(path: string): Promise<string> {
    const { data, error } = await supabase.storage.from(TRANSFER_RECEIPT_BUCKET).createSignedUrl(path, 300);
    if (error || !data) throw new Error(error?.message ?? 'Could not open the receipt.');
    return data.signedUrl;
  },
  async accounts(): Promise<Array<ReceivingAccount & { enabled: boolean; sortOrder: number }>> {
    const { data, error } = await supabase.from('noc_receiving_accounts')
      .select('*').is('archived_at', null).order('sort_order').order('provider');
    if (error) throw new Error(error.message);
    return (data ?? []).map((a: Raw) => ({ ...parseAccount(a), enabled: a.enabled === true, sortOrder: num(a.sort_order) }));
  },
  saveAccount: (a: AccountInput) => rpc<string>('noc_admin_save_account', {
    p_id: a.id ?? null, p_provider: a.provider, p_currency: a.currency, p_account_name: a.accountName,
    p_account_number: a.accountNumber, p_bank_name: a.bankName ?? null, p_routing_number: a.routingNumber ?? null,
    p_swift_code: a.swiftCode ?? null, p_account_type: a.accountType ?? null, p_bank_address: a.bankAddress ?? null,
    p_instructions: a.instructions ?? null, p_enabled: a.enabled ?? true, p_sort_order: a.sortOrder ?? 100,
  }),
  archiveAccount: (id: string) => rpc<void>('noc_admin_archive_account', { p_id: id }),
};

/** Turns a typed amount ("5,000" or "5000.00") into minor units, or null. */
export function parseMajorToMinor(text: string): number | null {
  const clean = text.replace(/[,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ''] = clean.split('.');
  return Number(whole) * 100 + Number((frac + '00').slice(0, 2));
}
