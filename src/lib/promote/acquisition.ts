/**
 * Data layer for Import by URL and the acquisition overview
 * (/admin/promote/integrations, tab "Import by URL").
 *
 * Extraction runs in the promote-url-import edge function. Everything after
 * it goes through database functions: promote_url_import_save / _reject,
 * promote_url_imports_to_run (only to a source linked to a media owner),
 * promote_price_preview. Nothing here writes advertisements.
 */

import { supabase } from '../supabase';
import type { FeedRecord } from '../../../supabase/functions/_shared/promoteFeed';
import type { Extraction } from '../../../supabase/functions/_shared/promoteExtract';

export type ImportStatus = 'queued' | 'fetching' | 'extracted' | 'blocked' | 'failed' | 'staged' | 'rejected';

export type ImportDraft = FeedRecord & { source_url?: string };

export interface UrlImportRow {
  id: string;
  batch_id: string;
  url: string;
  final_url: string | null;
  domain: string;
  status: ImportStatus;
  error: string | null;
  attempts: number;
  page_title: string | null;
  extraction: Partial<Extraction>;
  draft: ImportDraft;
  confidence: number | null;
  ai_provider: string | null;
  ai_model: string | null;
  run_id: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface PricePreview {
  priced: boolean;
  reason?: string | null;
  currency?: string;
  model?: 'reseller' | 'referral' | null;
  provider_subtotal?: number;
  commission_pct?: number | null;
  pricing_kind?: 'markup' | 'margin' | 'fixed';
  status?: 'verified' | 'suggested' | 'request_quote';
  commission_source?: 'agreement' | 'platform_suggested';
  commission_amount?: number;
  commission_paid_by?: 'customer' | 'provider';
  media_subtotal?: number;
  extras?: number;
  customer_subtotal?: number;
  taxes_note?: string;
}

export interface Overview {
  placements: Record<string, number>;
  countries: number;
  cities: number;
  media_owners: Record<string, number>;
  agreements_in_force: number;
  sources: Record<string, number>;
  url_imports: Record<string, number>;
  staged_rows_waiting: number;
  available_now: number;
}

export const IMPORT_STATUS_LABEL: Record<ImportStatus, string> = {
  queued: 'Waiting', fetching: 'Reading page', extracted: 'Ready for review', blocked: 'Blocked by site',
  failed: 'Failed', staged: 'Sent for review', rejected: 'Rejected',
};

export const IN_PROGRESS: ImportStatus[] = ['queued', 'fetching'];

async function fnError(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    const body = await ctx.json().catch(() => null) as { error?: string } | null;
    if (body?.error) return body.error;
  }
  return (error as Error)?.message ?? String(error);
}

export async function importUrls(text: string): Promise<{
  batch_id: string; imports: { id: string; url: string; status: ImportStatus; reused: boolean }[]; rejected: { input: string; why: string }[];
}> {
  const { data, error } = await supabase.functions.invoke('promote-url-import', { body: { action: 'import', urls: text } });
  if (error) throw new Error(await fnError(error));
  return data;
}

export async function continueQueue(batchId?: string): Promise<void> {
  const { error } = await supabase.functions.invoke('promote-url-import', { body: { action: 'process', batch_id: batchId } });
  if (error) throw new Error(await fnError(error));
}

export async function retryImports(ids: string[]): Promise<number> {
  const { data, error } = await supabase.functions.invoke('promote-url-import', { body: { action: 'retry', ids } });
  if (error) throw new Error(await fnError(error));
  return (data as { requeued: number }).requeued;
}

export async function loadImports(statuses: ImportStatus[] | null, limit = 100): Promise<UrlImportRow[]> {
  let q = supabase.from('promote_url_imports')
    .select('id, batch_id, url, final_url, domain, status, error, attempts, page_title, extraction, draft, confidence, ai_provider, ai_model, run_id, created_at, processed_at')
    .order('created_at', { ascending: false }).limit(limit);
  if (statuses?.length) q = q.in('status', statuses);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as UrlImportRow[];
}

export async function saveDraft(id: string, draft: ImportDraft): Promise<void> {
  const { error } = await supabase.rpc('promote_url_import_save', { p_id: id, p_draft: draft });
  if (error) throw new Error(error.message);
}

export async function rejectImports(ids: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('promote_url_import_reject', { p_ids: ids });
  if (error) throw new Error(error.message);
  return data as number;
}

export async function sendToSource(ids: string[], sourceId: string): Promise<{ run_id: string; counts: Record<string, number> }> {
  const { data, error } = await supabase.rpc('promote_url_imports_to_run', { p_ids: ids, p_source_id: sourceId });
  if (error) throw new Error(error.message);
  return data as { run_id: string; counts: Record<string, number> };
}

export async function pricePreview(args: {
  amount: number; currency: string; subcategory?: string; ownerId?: string | null; units?: number;
  production?: number | null; installation?: number | null;
}): Promise<PricePreview> {
  const { data, error } = await supabase.rpc('promote_price_preview', {
    p_amount: args.amount, p_currency: args.currency, p_subcategory: args.subcategory ?? null,
    p_owner_id: args.ownerId ?? null, p_units: args.units ?? 1,
    p_production: args.production ?? null, p_installation: args.installation ?? null,
  });
  if (error) throw new Error(error.message);
  return data as PricePreview;
}

export async function loadOverview(): Promise<Overview> {
  const { data, error } = await supabase.rpc('promote_acquisition_overview');
  if (error) throw new Error(error.message);
  return data as Overview;
}

/* ── Pure helpers (tested) ──────────────────────────────────────────────── */

/** "Listed" placements in the Promote trust model. */
export const LISTED = ['partner_supplied', 'partner_verified'];

export function sumOf(rec: Record<string, number> | undefined, keys?: string[]): number {
  if (!rec) return 0;
  return Object.entries(rec).filter(([k]) => !keys || keys.includes(k)).reduce((a, [, n]) => a + (n ?? 0), 0);
}

/** A source whose website matches the page's domain, if one is linked to an owner. */
export function suggestSource<T extends { id: string; website: string | null; owner_id: string | null }>(domain: string, sources: T[]): T | null {
  const host = (w: string | null) => { try { return w ? new URL(/^https?:/.test(w) ? w : `https://${w}`).hostname.replace(/^www\./, '') : ''; } catch { return ''; } };
  return sources.find((s) => s.owner_id && host(s.website) && (domain === host(s.website) || domain.endsWith(`.${host(s.website)}`))) ?? null;
}

export function confidenceTone(c: number | null | undefined): 'green' | 'amber' | 'red' | 'gray' {
  if (c == null) return 'gray';
  return c >= 0.7 ? 'green' : c >= 0.45 ? 'amber' : 'red';
}

export function money(n: number | null | undefined, currency?: string): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return `${currency ? `${currency} ` : ''}${n.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
}
