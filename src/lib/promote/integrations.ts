/**
 * Data layer for /admin/promote/integrations (the Integration Centre).
 *
 * Reads go straight to the tables; RLS keeps every one admin-only. Writes to
 * placements go only through the database sync functions
 * (promote_begin_run / promote_stage_records / promote_apply_run /
 * promote_discard_run), the same path the scheduled promote-sync edge
 * function uses. This file never writes advertisements itself.
 */

import { supabase } from '../supabase';
import {
  formatFromName, parseFeed, validateRecord, type FeedRecord, type SourceConfig,
} from '../../../supabase/functions/_shared/promoteFeed';

export type SourceKind = 'unknown' | 'partner_upload' | 'json_feed' | 'xml_feed' | 'partner_api' | 'manual' | 'directory_reference';
export type SourceStatus = 'awaiting_access' | 'directory_reference' | 'active' | 'paused' | 'failing' | 'retired';
export type RunStatus = 'queued' | 'running' | 'staged' | 'succeeded' | 'failed' | 'dead' | 'discarded';

export interface SourceConfigFull extends SourceConfig {
  url?: string;
  auth_header?: string;
  full_snapshot?: boolean;
  auto_apply?: boolean;
  owner_role?: 'owner' | 'authorised_representative';
}

export interface SourceRow {
  id: string;
  name: string;
  owner_id: string | null;
  kind: SourceKind;
  status: SourceStatus;
  access_requirements: string | null;
  website: string | null;
  country_codes: string[];
  schedule_minutes: number | null;
  freshness_days: number | null;
  rate_limit_per_min: number | null;
  config: SourceConfigFull;
  secret_name: string | null;
  last_success_at: string | null;
  last_error: string | null;
  consecutive_failures: number;
  next_run_at: string | null;
  owner: { name: string; verification: string } | null;
}

export interface RunRow {
  id: string;
  source_id: string;
  trigger: string;
  status: RunStatus;
  attempt: number;
  counts: Record<string, number>;
  error: string | null;
  next_retry_at: string | null;
  file_name: string | null;
  full_snapshot: boolean;
  created_at: string;
  finished_at: string | null;
}

export interface StagedRow {
  id: string;
  row_number: number;
  external_id: string | null;
  payload: FeedRecord;
  plan: 'create' | 'update' | 'unchanged' | 'hold' | 'reject';
  advert_id: string | null;
  reasons: string[];
  outcome: string | null;
  applied_at: string | null;
}

export interface EventRow {
  id: string;
  advert_id: string | null;
  kind: string;
  detail: Record<string, unknown>;
  created_at: string;
}

export interface OwnerOption { id: string; name: string; verification: string }

export const UPLOAD_KINDS: SourceKind[] = ['partner_upload', 'manual'];
export const FEED_KINDS: SourceKind[] = ['json_feed', 'xml_feed', 'partner_api'];

export const KIND_LABEL: Record<SourceKind, string> = {
  unknown: 'No connector yet',
  partner_upload: 'Provider uploads',
  json_feed: 'JSON feed',
  xml_feed: 'XML feed',
  partner_api: 'Provider API',
  manual: 'Admin-entered',
  directory_reference: 'Directory (verification only)',
};

export const STATUS_LABEL: Record<SourceStatus, string> = {
  awaiting_access: 'Awaiting provider access',
  directory_reference: 'Reference only',
  active: 'Active',
  paused: 'Paused',
  failing: 'Failing',
  retired: 'Retired',
};

/** Why a source cannot take an upload right now, or null when it can. */
export function uploadBlocker(s: SourceRow): string | null {
  if (!UPLOAD_KINDS.includes(s.kind)) return `${KIND_LABEL[s.kind]}: uploads are for provider-upload or admin-entered sources`;
  if (s.status !== 'active') return `${STATUS_LABEL[s.status]}: activate it first`;
  if (!s.owner_id) return 'Link the media owner first: every placement needs one';
  if (s.owner?.verification === 'rejected') return 'The linked media owner was rejected';
  return null;
}

/** Why "Run now" is unavailable, or null. */
export function runNowBlocker(s: SourceRow): string | null {
  if (s.kind === 'unknown') return 'No connector: awaiting provider access';
  if (!FEED_KINDS.includes(s.kind)) return 'Not a pulled feed';
  if (s.status !== 'active') return `${STATUS_LABEL[s.status]}: activate it first`;
  if (!s.config?.url) return 'Set the feed URL first';
  if (!s.owner_id) return 'Link the media owner first';
  return null;
}

export async function loadSources(): Promise<SourceRow[]> {
  const { data, error } = await supabase
    .from('promote_sources')
    .select('id, name, owner_id, kind, status, access_requirements, website, country_codes, schedule_minutes, freshness_days, rate_limit_per_min, config, secret_name, last_success_at, last_error, consecutive_failures, next_run_at, owner:media_owners(name, verification)')
    .order('status').order('name');
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as SourceRow[];
}

export async function loadRuns(limit = 60): Promise<RunRow[]> {
  const { data, error } = await supabase
    .from('promote_sync_runs')
    .select('id, source_id, trigger, status, attempt, counts, error, next_retry_at, file_name, full_snapshot, created_at, finished_at')
    .order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as RunRow[];
}

export async function loadRunDetail(runId: string): Promise<{ staged: StagedRow[]; events: EventRow[] }> {
  const [staged, events] = await Promise.all([
    supabase.from('promote_staged_records')
      .select('id, row_number, external_id, payload, plan, advert_id, reasons, outcome, applied_at')
      .eq('run_id', runId).order('row_number').limit(1000),
    supabase.from('promote_sync_events')
      .select('id, advert_id, kind, detail, created_at')
      .eq('run_id', runId).order('created_at').limit(1000),
  ]);
  if (staged.error) throw new Error(staged.error.message);
  if (events.error) throw new Error(events.error.message);
  return { staged: (staged.data ?? []) as StagedRow[], events: (events.data ?? []) as EventRow[] };
}

export async function loadOwners(): Promise<OwnerOption[]> {
  const { data, error } = await supabase.from('media_owners').select('id, name, verification').order('name').limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []) as OwnerOption[];
}

export type SourcePatch = Partial<Pick<SourceRow,
  'name' | 'owner_id' | 'kind' | 'status' | 'access_requirements' | 'website' | 'country_codes' |
  'schedule_minutes' | 'freshness_days' | 'rate_limit_per_min' | 'config' | 'secret_name'>>;

export async function updateSource(id: string, patch: SourcePatch): Promise<void> {
  // No .select(): the RLS insert/update-then-select trap.
  const { error } = await supabase.from('promote_sources').update(patch).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function createSource(patch: SourcePatch & { name: string; kind: SourceKind }): Promise<void> {
  const { error } = await supabase.from('promote_sources').insert({ status: 'awaiting_access', ...patch });
  if (error) throw new Error(error.message);
}

/* ── Uploads ────────────────────────────────────────────────────────────── */

export interface ParsedUpload {
  fileName: string;
  records: FeedRecord[];
  problems: { row: number; problems: string[] }[];
  /** sha-256 of the file: the same file uploaded twice is the same run */
  digest: string;
}

async function sha256(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function parseUpload(file: File, config: SourceConfig): Promise<ParsedUpload> {
  const format = formatFromName(file.name);
  if (!format) throw new Error('Use a .csv, .xlsx, .json or .xml file');
  if (file.size > 10 * 1024 * 1024) throw new Error('Files up to 10 MB; split larger ones');
  const buf = await file.arrayBuffer();
  const records = await parseFeed(format, format === 'xlsx' ? buf : new TextDecoder().decode(buf), config);
  if (records.length === 0) throw new Error('No rows found. The first row must be the column names.');
  if (records.length > 5000) throw new Error(`${records.length} rows; at most 5000 per upload. Split the file.`);
  const problems = records
    .map((r, i) => ({ row: i + 1, problems: validateRecord(r) }))
    .filter((p) => p.problems.length > 0);
  return { fileName: file.name, records, problems, digest: await sha256(buf) };
}

/** Stage an upload. Nothing reaches advertisements until applyRun. */
export async function stageUpload(sourceId: string, upload: ParsedUpload, fullSnapshot: boolean): Promise<string> {
  const { data: runId, error } = await supabase.rpc('promote_begin_run', {
    p_source_id: sourceId, p_trigger: 'upload',
    p_idempotency_key: `upload:${sourceId}:${upload.digest}:${fullSnapshot ? 'full' : 'partial'}`,
    p_file_name: upload.fileName,
  });
  if (error) throw new Error(error.message);
  const { error: se } = await supabase.rpc('promote_stage_records', {
    p_run_id: runId, p_records: upload.records, p_full_snapshot: fullSnapshot,
  });
  if (se) throw new Error(se.message);
  return runId as string;
}

export async function applyRun(runId: string): Promise<void> {
  const { error } = await supabase.rpc('promote_apply_run', { p_run_id: runId });
  if (error) throw new Error(error.message);
}

/** Apply only the chosen rows; the rest stay staged for later. */
export async function applySelected(runId: string, ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('promote_apply_selected', { p_run_id: runId, p_ids: ids });
  if (error) throw new Error(error.message);
}

/** Change one staged row; the database validates and plans it again. */
export async function editStaged(id: string, payload: FeedRecord): Promise<{ plan: string; reasons: string[] }> {
  const { data, error } = await supabase.rpc('promote_edit_staged_record', { p_id: id, p_payload: payload });
  if (error) throw new Error(error.message);
  return data as { plan: string; reasons: string[] };
}

export async function discardRun(runId: string): Promise<void> {
  const { error } = await supabase.rpc('promote_discard_run', { p_run_id: runId });
  if (error) throw new Error(error.message);
}

export async function runNow(sourceId: string): Promise<{ ok: boolean; reason?: string; results?: unknown[] }> {
  const { data, error } = await supabase.functions.invoke('promote-sync', { body: { mode: 'source', source_id: sourceId } });
  if (error) {
    // The function answers 4xx with a JSON reason; surface it rather than "non-2xx".
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      const body = await ctx.json().catch(() => null) as { reason?: string } | null;
      if (body?.reason) return { ok: false, reason: body.reason };
    }
    return { ok: false, reason: error.message };
  }
  return data as { ok: boolean; reason?: string; results?: unknown[] };
}

/** Plain-words summary of a run's counts, e.g. "2 created · 1 held · 3 rejected". */
export function describeCounts(counts: Record<string, number> | null | undefined): string {
  if (!counts) return '';
  const order = ['create', 'created', 'update', 'updated', 'unchanged', 'hold', 'held', 'reject', 'rejected', 'removed', 'waiting'];
  const words: Record<string, string> = {
    create: 'to create', created: 'created', update: 'to update', updated: 'updated', unchanged: 'unchanged',
    hold: 'to hold', held: 'held', reject: 'to reject', rejected: 'rejected', removed: 'removed', waiting: 'still waiting',
  };
  return Object.entries(counts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([k, n]) => `${n} ${words[k] ?? k}`)
    .join(' · ');
}
