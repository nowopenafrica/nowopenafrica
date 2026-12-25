/**
 * Data layer for /admin/builder: many businesses at once.
 *
 * The queue lives in the database and is worked by the ai-business-builder
 * function, so nothing here has to stay open. Approval goes through the same
 * publishItem() as the workspace.
 * Design: docs/superpowers/specs/2026-12-25-ai-business-builder-stage-3-design.md
 */

import { supabase } from './supabase';
import { nameAcrossFile } from '../../supabase/functions/_shared/businessBuilder';
import { canBulkApprove, type BuilderItem, type BuilderSource } from './businessBuilder';

export type LinkFilter = 'any' | 'website' | 'instagram' | 'none' | 'all';
export interface Candidate { id: string; name: string; category: string | null; location: string | null; website: string | null; instagram: string | null; missing: string[] }
export interface Batch { id: string; name: string; paused: boolean; created_at: string }
export interface QueueRow {
  session_id: string; business_id: string; name: string; category: string | null; location: string | null; batch_id: string | null;
  state: 'materials' | 'queued' | 'done' | 'failed' | null; note: string | null; next_at: string | null; reading: boolean;
  drafted_at: string | null; finished_at: string | null; claimed: boolean; sources: number; failed: number; pending: number; approved: number;
}
export interface Overview { daily_limit: number; started_today: number; batches: Batch[]; rows: QueueRow[] }
export interface Queued { batch: string | null; queued: number; materials: number; skipped: { name: string; reason: string }[] }

export const MAX_BATCH = 100;
export const REVIEW_PAGE = 10;

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export const findBusinesses = (search: string, links: LinkFilter, offset: number) =>
  call<{ total: number; rows: Candidate[] }>('builder_find', { p: { search, links, offset } });
export const queueBusinesses = (p_businesses: string[], p_name: string) => call<Queued>('builder_queue_businesses', { p_businesses, p_name });
export const queueSession = (p_session: string) => call<void>('builder_queue_session', { p_session });
export const unqueue = (p_session: string) => call<void>('builder_unqueue', { p_session });
export const pauseBatch = (p_batch: string, p_paused: boolean) => call<void>('builder_pause_batch', { p_batch, p_paused });
export const loadOverview = () => call<Overview>('builder_overview');

/* ── Folders of files ───────────────────────────────────────────────────── */

const plain = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export interface FolderMatch<F> { matched: { row: QueueRow; files: F[] }[]; unmatched: string[] }

/**
 * Give each file to the business its folder is named after. The names must be
 * the same words; two businesses with one name, or a folder we do not know, get
 * nothing. A file in the wrong business is worse than a file left out.
 */
export function matchFolders<F extends { name: string; webkitRelativePath: string }>(files: F[], rows: QueueRow[]): FolderMatch<F> {
  const byName = new Map<string, QueueRow | null>();
  for (const r of rows) byName.set(plain(r.name), byName.has(plain(r.name)) ? null : r);
  const found = new Map<QueueRow, F[]>();
  const unmatched = new Set<string>();
  for (const f of files) {
    if (/^(\.|~\$|thumbs\.db$|desktop\.ini$)/i.test(f.name)) continue;
    const folders = f.webkitRelativePath.split('/').slice(0, -1);
    const hits = [...new Set(folders.map((x) => byName.get(plain(x))).filter((x): x is QueueRow => !!x))];
    if (hits.length === 1) found.set(hits[0], [...(found.get(hits[0]) ?? []), f]);
    else unmatched.add(folders[1] ?? folders[0] ?? f.name);
  }
  return { matched: [...found].map(([row, list]) => ({ row, files: list })), unmatched: [...unmatched] };
}

/* ── Review ─────────────────────────────────────────────────────────────── */

/** Every source it came from was read, and none of them is about someone else. */
export function safeTogether(item: BuilderItem, sources: BuilderSource[]): boolean {
  if (!canBulkApprove(item) || item.note || item.edited) return false;
  const from = sources.filter((s) => item.source_ids.includes(s.id));
  return from.length > 0 && from.every((s) => s.reading && s.reading.namesBusiness !== false);
}

export interface ReviewCard { row: QueueRow; sources: BuilderSource[]; ready: BuilderItem[]; rest: number; otherName: boolean }

export async function loadReview(rows: QueueRow[]): Promise<ReviewCard[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.session_id);
  // One query a business: together they could pass the 1,000 rows a request returns.
  return Promise.all(ids.map(async (id, n) => {
    const [it, src] = await Promise.all([
      supabase.from('builder_items').select('*').eq('session_id', id).eq('status', 'pending').order('created_at').order('id'),
      supabase.from('builder_sources').select('*').eq('session_id', id).order('created_at'),
    ]);
    if (it.error || src.error) throw new Error((it.error ?? src.error)!.message);
    const sources = nameAcrossFile((src.data ?? []) as BuilderSource[]);
    const items = (it.data ?? []) as BuilderItem[];
    const ready = items.filter((i) => safeTogether(i, sources));
    return { row: rows[n], sources, ready, rest: items.length - ready.length, otherName: sources.some((s) => s.reading?.namesBusiness === false) };
  }));
}
