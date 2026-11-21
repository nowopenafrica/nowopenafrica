/**
 * The Spotlight Autopilot and Instagram Autopilot, as the Studio sees them:
 * their switches and last runs, and the queue of spotlights they built.
 *
 * Both jobs run on the server every 15 minutes (pg_cron) and only fill review
 * queues. Everything here is admin-only under RLS.
 */
import { supabase } from '../supabase';
import { readProject, type SpotlightProject } from './types';

export type AutopilotKey = 'spotlight' | 'instagram';
export type Origin = 'claimed' | 'unclaimed' | 'online';

export interface AutopilotSettings {
  key: AutopilotKey;
  enabled: boolean;
  batch_size: number;
  queue_cap: number;
  config: Record<string, unknown>;
  last_run_at: string | null;
  last_result: Record<string, unknown> | null;
}

export interface AutopilotRun { id: number; key: AutopilotKey; started_at: string; finished_at: string | null; ok: boolean | null; summary: Record<string, unknown> }

export const ORIGIN_LABEL: Record<Origin, string> = { claimed: 'Claimed', unclaimed: 'Unclaimed', online: 'Online (new on Instagram)' };

export async function loadAutopilot(): Promise<{ settings: AutopilotSettings[]; runs: AutopilotRun[]; igSource: { active: boolean; automated: string } | null; leads: Record<string, number>; error: string | null }> {
  const [s, r, src, q] = await Promise.all([
    supabase.from('autopilot_settings').select('*').order('key'),
    supabase.from('autopilot_runs').select('*').order('id', { ascending: false }).range(0, 19),
    supabase.from('radar_sources').select('active,automated_access').eq('key', 'instagram_graph').maybeSingle(),
    supabase.from('instagram_discovery_queue').select('status').range(0, 4999),
  ]);
  const error = s.error?.message ?? r.error?.message ?? src.error?.message ?? q.error?.message ?? null;
  const leads: Record<string, number> = {};
  for (const row of (q.data ?? []) as Array<{ status: string }>) leads[row.status] = (leads[row.status] ?? 0) + 1;
  const source = src.data as { active: boolean; automated_access: string } | null;
  return {
    settings: (s.data ?? []) as AutopilotSettings[],
    runs: (r.data ?? []) as AutopilotRun[],
    igSource: source ? { active: source.active, automated: source.automated_access } : null,
    leads,
    error,
  };
}

export async function saveAutopilot(key: AutopilotKey, patch: Partial<Pick<AutopilotSettings, 'enabled' | 'batch_size' | 'queue_cap'>>) {
  const { data: who, error: whoErr } = await supabase.auth.getUser();
  if (whoErr) return { error: whoErr };
  const { error } = await supabase.from('autopilot_settings')
    .update({ ...patch, updated_at: new Date().toISOString(), updated_by: who.user?.id ?? null }).eq('key', key);
  return { error };
}

const PAGE = 24;

/** The Autopilot's spotlights waiting for review (or any status), newest first. */
export async function listQueue(opts: { origin?: Origin | 'all'; status?: 'needs_review' | 'approved' | 'all'; page?: number } = {}) {
  const from = (opts.page ?? 0) * PAGE;
  let query = supabase.from('spotlight_projects')
    .select('id,title,status,instagram_handle,business_id,media,updated_at,created_at,quality,version,design,origin,source')
    .eq('source', 'autopilot')
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, from + PAGE - 1);
  if (opts.origin && opts.origin !== 'all') query = query.eq('origin', opts.origin);
  const status = opts.status ?? 'needs_review';
  if (status === 'all') query = query.neq('status', 'archived');
  else if (status === 'approved') query = query.in('status', ['approved', 'exported']);
  else query = query.eq('status', status);
  const { data, error } = await query;
  const rows = (data ?? []).map((r) => ({ ...readProject(r as Record<string, unknown>), origin: ((r as { origin?: Origin }).origin ?? null) }));
  return { rows, error, pageSize: PAGE };
}

export type QueueRow = SpotlightProject & { origin: Origin | null };

/** Approve several at once, recorded like a single approval (who, when, a note, an activity entry). */
export async function approveMany(rows: QueueRow[]): Promise<{ approved: number; failed: string[] }> {
  const { data: who, error: whoErr } = await supabase.auth.getUser();
  if (whoErr || !who.user) return { approved: 0, failed: ['Sign in again.'] };
  const at = new Date().toISOString();
  const note = 'Approved in bulk from the Autopilot queue.';
  let approved = 0;
  const failed: string[] = [];
  for (const r of rows) {
    // Version-checked like a Studio save, so an edit made meanwhile is not overwritten.
    const { data, error } = await supabase.from('spotlight_projects')
      .update({ status: 'approved', approved_by: who.user.id, approved_at: at, approval_note: note })
      .eq('id', r.id).eq('version', r.version).select('id');
    if (error || !data?.length) { failed.push(r.title); continue; }
    approved++;
    const ev = await supabase.from('spotlight_events').insert({ project_id: r.id, action: 'approved', detail: { bulk: true, score: r.quality.score ?? null, note } });
    if (ev.error) failed.push(`${r.title} (approved; activity not logged)`);
  }
  return { approved, failed };
}

/** Archive several (the reversible way to clear the queue). */
export async function archiveMany(ids: string[]) {
  const { error } = await supabase.from('spotlight_projects').update({ status: 'archived' }).in('id', ids);
  return { error };
}

/** What the bulk export needs from each listing: its logo, and the fields for its profile link and claim line. */
export interface ListingBits { id: string; logo_url: string | null; username: string | null; is_listable: boolean; removal_status: string | null; claim_status: string | null }

export async function listingBits(ids: string[]): Promise<Record<string, ListingBits>> {
  if (!ids.length) return {};
  const { data, error } = await supabase.from('businesses').select('id,logo_url,username,is_listable,removal_status,claim_status').in('id', ids);
  if (error) return {};
  return Object.fromEntries(((data ?? []) as ListingBits[]).map((b) => [b.id, b]));
}
