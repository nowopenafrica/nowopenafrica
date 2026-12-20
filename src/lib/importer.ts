/**
 * Data layer for /admin/importer (the Intelligent Importer).
 *
 * Discovery, fetching and classification run in the intelligent-importer edge
 * function (and in the background on pg_cron). Everything an admin decides
 * goes through database functions: importer_upsert_source / _update_source /
 * _record_agreement / _start_job / _stop_job / _set_route / _approve_service /
 * _publish_placements, and the Promote draft functions for placement edits.
 * Design: docs/superpowers/specs/2026-12-19-intelligent-importer-design.md
 */

import { supabase } from './supabase';
import type { ImportDraft, UrlImportRow } from './promote/acquisition';

export type Relationship = 'public_source' | 'contacted' | 'authorised_reseller' | 'confirmed_partner' | 'do_not_import';
export type JobStatus = 'queued' | 'discovering' | 'processing' | 'done' | 'stopped' | 'failed';
export type Module = 'promote' | 'business' | 'service' | 'product' | 'none';
export type PricingKind = 'markup' | 'margin' | 'fixed';

export interface ImporterSource {
  id: string;
  domain: string;
  name: string;
  website: string | null;
  business_id: string | null;
  media_owner_id: string | null;
  promote_source_id: string | null;
  relationship: Relationship;
  robots_status: string | null;
  start_urls: string[];
  include_patterns: string[];
  exclude_patterns: string[];
  page_cap: number;
  sync_schedule: 'off' | 'weekly' | 'monthly';
  next_sync_at: string | null;
  last_job_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface ImporterJob {
  id: string;
  source_id: string;
  mode: 'urls' | 'site' | 'sync';
  status: JobStatus;
  page_cap: number;
  message: string | null;
  created_at: string;
  finished_at: string | null;
}

export interface JobProgress {
  pages_discovered: number;
  pages_processed: number;
  listings_found: number;
  awaiting_choice: number;
  skipped: number;
  blocked: number;
  errors: number;
  queued: number;
  duplicates: number;
  awaiting_review: number;
  by_module: Partial<Record<Module, number>>;
}

export interface ImporterPage {
  id: string;
  job_id: string;
  source_id: string;
  url: string;
  final_url: string | null;
  status: string;
  kind: string | null;
  module: Module | null;
  category: string | null;
  confidence: number | null;
  classify_basis: string | null;
  needs_choice: boolean;
  title: string | null;
  structured: { ld_types?: string[]; images?: string[]; reason?: string | null };
  service_draft: { name: string; description: string | null; price: string | null; dropped?: string[] } | null;
  service_id: string | null;
  radar_candidate_id: string | null;
  promote_import_id: string | null;
  error: string | null;
  processed_at: string | null;
}

export type PlacementDraftRow = UrlImportRow & { importer_page_id: string | null };

export interface ImporterOverview {
  sources: Partial<Record<Relationship, number>>;
  jobs: Record<string, number>;
  pages: Record<string, number>;
  listings_by_module: Partial<Record<Module, number>>;
  placement_drafts: Record<string, number>;
  published_placements: number;
  placements_by_country: Record<string, number>;
  placements_request_quote: number;
  business_drafts: Record<string, number>;
  services_added: number;
  import_success_rate: number | null;
  potential: Record<string, { inventory_value: number; commission: number; listings: number }>;
  earned: Record<string, number>;
  note: string;
}

export const RELATIONSHIP_LABEL: Record<Relationship, string> = {
  public_source: 'Public website',
  contacted: 'Contacted',
  authorised_reseller: 'Agreement recorded',
  confirmed_partner: 'Confirmed partner',
  do_not_import: 'Do not import',
};

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  queued: 'Waiting', discovering: 'Finding pages', processing: 'Reading pages', done: 'Finished', stopped: 'Stopped', failed: 'Stopped by site',
};

export const MODULE_LABEL: Record<Module, string> = {
  promote: 'Advertising space', business: 'Business profile', service: 'Service', product: 'Product', none: 'Nothing to list',
};

export const ACTIVE: JobStatus[] = ['queued', 'discovering', 'processing'];

async function fnError(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    const body = await ctx.json().catch(() => null) as { error?: string } | null;
    if (body?.error) return body.error;
  }
  return (error as Error)?.message ?? String(error);
}

const rpc = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

/* ── Edge function ───────────────────────────────────────────────────────── */

export async function startImport(args: { urls: string[]; mode: 'site' | 'urls'; name?: string; pageCap?: number }): Promise<{ source_id: string; job_id: string }> {
  const { data, error } = await supabase.functions.invoke('intelligent-importer', {
    body: { action: 'start', urls: args.urls, mode: args.mode, name: args.name || undefined, page_cap: args.pageCap },
  });
  if (error) throw new Error(await fnError(error));
  return data;
}

export async function keepWorking(): Promise<void> {
  const { error } = await supabase.functions.invoke('intelligent-importer', { body: { action: 'work' } });
  if (error) throw new Error(await fnError(error));
}

/* ── Reads ──────────────────────────────────────────────────────────────── */

export async function loadSources(): Promise<ImporterSource[]> {
  const { data, error } = await supabase.from('importer_sources').select('*').order('created_at', { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []) as ImporterSource[];
}

export async function loadJobs(limit = 30): Promise<ImporterJob[]> {
  const { data, error } = await supabase.from('importer_jobs').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as ImporterJob[];
}

export const jobProgress = (jobId: string) => rpc<JobProgress>('importer_job_progress', { p_job_id: jobId });
export const loadOverview = () => rpc<ImporterOverview>('importer_overview');

const PAGE_COLS = 'id, job_id, source_id, url, final_url, status, kind, module, category, confidence, classify_basis, needs_choice, title, structured, service_draft, service_id, radar_candidate_id, promote_import_id, error, processed_at';

export async function loadPages(filter: { sourceId?: string; needsChoice?: boolean; module?: Module; limit?: number }): Promise<ImporterPage[]> {
  let q = supabase.from('importer_pages').select(PAGE_COLS).order('processed_at', { ascending: false, nullsFirst: false }).limit(filter.limit ?? 200);
  if (filter.sourceId) q = q.eq('source_id', filter.sourceId);
  if (filter.needsChoice) q = q.eq('needs_choice', true).eq('status', 'fetched');
  if (filter.module) q = q.eq('module', filter.module);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as ImporterPage[];
}

export async function loadPlacementDrafts(sourcePageIds: string[] | null, statuses: string[] = ['extracted']): Promise<PlacementDraftRow[]> {
  let q = supabase.from('promote_url_imports')
    .select('id, batch_id, url, final_url, domain, status, error, attempts, page_title, extraction, draft, confidence, ai_provider, ai_model, run_id, created_at, processed_at, importer_page_id')
    .not('importer_page_id', 'is', null).in('status', statuses)
    .order('created_at', { ascending: false }).limit(300);
  if (sourcePageIds) q = q.in('importer_page_id', sourcePageIds.length ? sourcePageIds : ['00000000-0000-0000-0000-000000000000']);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as PlacementDraftRow[];
}

/* ── Writes ─────────────────────────────────────────────────────────────── */

export const updateSource = (id: string, patch: Record<string, unknown>) => rpc<void>('importer_update_source', { p_id: id, p_patch: patch });
export const stopJob = (jobId: string) => rpc<void>('importer_stop_job', { p_job_id: jobId });
export const setRoute = (pageIds: string[], module: Module, category?: string | null) =>
  rpc<number>('importer_set_route', { p_page_ids: pageIds, p_module: module, p_category: category ?? null });
export const approveService = (pageId: string, draft: Record<string, unknown> | null) =>
  rpc<string>('importer_approve_service', { p_page_id: pageId, p_draft: draft });
export const publishPlacements = (importIds: string[]) =>
  rpc<{ run_id?: string; published: number; held: number; note?: string }>('importer_publish_placements', { p_import_ids: importIds, p_approve: true });

/**
 * Publish chosen drafts of one vendor that has no recorded agreement, as
 * public-source listings: labelled "source listed", availability to be
 * confirmed, the vendor's own price (if its page states one) shown as listed on
 * its website. Never a partner badge. See migration 20261220233000.
 */
export const publishPublic = (importIds: string[]) =>
  rpc<{ published: number; duplicates: number; incomplete: number }>('importer_publish_public', { p_import_ids: importIds });

/** After an agreement is recorded: the vendor's public-source listings become partner listings. */
export const upgradePublic = (sourceId: string) => rpc<{ upgraded: number }>('importer_upgrade_public', { p_source_id: sourceId });

/** A vendor with a recorded agreement publishes as a partner; any other as public-source listings. */
export function publishPathFor(source: { promote_source_id: string | null } | undefined): 'partner' | 'public' {
  return source?.promote_source_id ? 'partner' : 'public';
}

export interface PublishTally { partner: number; public: number; held: number; duplicates: number; incomplete: number }

/** One plain sentence (or a few) about a publish: what went live, and why anything was left. */
export function publishResultText(t: PublishTally): string {
  const parts: string[] = [];
  if (t.partner) parts.push(`Published ${t.partner} under the vendor agreement.`);
  if (t.public) parts.push(`Published ${t.public} as public listings (marked "listed on the vendor's website", ask for a quote).`);
  if (!t.partner && !t.public) parts.push('Nothing published.');
  if (t.held) parts.push(`${t.held} held for a person (possible duplicate or a big price change): see Promote integrations, Sync runs.`);
  if (t.duplicates) parts.push(`${t.duplicates} skipped as already listed.`);
  if (t.incomplete) parts.push(`${t.incomplete} need a title, city, country and category first.`);
  return parts.join(' ');
}

export async function recordAgreement(sourceId: string, t: {
  model: 'reseller' | 'referral'; pricingKind: PricingKind; pct: number | null; fixed: number | null; min: number | null; max: number | null; note: string;
}) {
  return rpc<{ media_owner_id: string; agreement_id: string; promote_source_id: string }>('importer_record_agreement', {
    p_source_id: sourceId, p_model: t.model, p_commission_pct: t.pct, p_pricing_kind: t.pricingKind,
    p_fixed_fee: t.fixed, p_min_fee: t.min, p_max_fee: t.max, p_note: t.note,
  });
}

/* ── Pure helpers (tested) ──────────────────────────────────────────────── */

/** Split pasted text into links: one per line, comma or space; adds https:// when missing. */
export function splitLinks(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\s,]+/)) {
    const t = raw.trim().replace(/[)>\].,;]+$/, '');
    if (!t) continue;
    const u = /^https?:\/\//i.test(t) ? t : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(t) ? `https://${t}` : null;
    if (u && !out.includes(u)) out.push(u);
  }
  return out;
}

/** The commission maths the database applies, for the agreement form preview. Mirrors promote_commission_calc. */
export function commissionFor(provider: number, kind: PricingKind, pct: number | null, fixed: number | null, min: number | null, max: number | null): number | null {
  if (!Number.isFinite(provider)) return null;
  let fee: number;
  if (kind === 'fixed') fee = fixed ?? 0;
  else if (kind === 'margin') { const m = pct ?? 0; if (m >= 100) return null; fee = provider / (1 - m / 100) - provider; }
  else fee = provider * (pct ?? 0) / 100;
  if (min != null) fee = Math.max(fee, min);
  if (max != null) fee = Math.min(fee, max);
  return Math.round(fee * 100) / 100;
}

export function pricingWords(kind: PricingKind | undefined, pct: number | null | undefined): string {
  if (kind === 'fixed') return 'fixed fee';
  if (kind === 'margin') return `${pct ?? 0}% margin`;
  return `${pct ?? 0}%`;
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function draftsToCsv(rows: { source: string; draft: ImportDraft; url: string; status: string; confidence: number | null }[]): string {
  const cols = ['source', 'title', 'subcategory_code', 'city', 'district', 'country_code', 'currency', 'rate_amount', 'rate_period', 'width', 'height', 'measurement_unit', 'status', 'confidence', 'url'];
  const lines = [cols.join(',')];
  for (const r of rows) {
    const d = r.draft as Record<string, unknown>;
    lines.push(cols.map((c) => csvCell(c === 'source' ? r.source : c === 'url' ? r.url : c === 'status' ? r.status : c === 'confidence' ? r.confidence : d[c])).join(','));
  }
  return lines.join('\n');
}
