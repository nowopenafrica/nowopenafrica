/**
 * Spotlight persistence. Every call returns its error; none of them swallow one.
 */
import { supabase } from '../supabase';
import { readProject, type MediaItem, type SpotlightProject, type SpotlightStatus } from './types';

export const SPOTLIGHT_BUCKET = 'business-images';
const PAGE = 50;

export type EditableFields = Pick<SpotlightProject,
  'title' | 'status' | 'facts' | 'copy' | 'media' | 'design' | 'quality' | 'businessId' | 'instagramHandle' | 'websiteUrl'
  | 'approvedBy' | 'approvedAt' | 'approvalNote'>;

const COLUMN: Record<keyof EditableFields, string> = {
  title: 'title', status: 'status', facts: 'facts', copy: 'copy', media: 'media', design: 'design',
  quality: 'quality', businessId: 'business_id', instagramHandle: 'instagram_handle', websiteUrl: 'website_url',
  approvedBy: 'approved_by', approvedAt: 'approved_at', approvalNote: 'approval_note',
};

/** camelCase project fields → the row patch the table takes. Unknown keys are dropped. */
export function toRowPatch(patch: Partial<EditableFields>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    const col = COLUMN[k as keyof EditableFields];
    if (col && v !== undefined) out[col] = v;
  }
  return out;
}

export interface SaveResult { version: number | null; error: { message: string } | null }

/** A save that matched no row at the expected version: someone else saved first. */
export const isConflict = (r: SaveResult): boolean => r.error === null && r.version === null;

export async function listProjects(opts: { status?: SpotlightStatus | 'active' | 'all'; q?: string; page?: number } = {}) {
  const from = (opts.page ?? 0) * PAGE;
  let query = supabase.from('spotlight_projects')
    .select('id,title,status,instagram_handle,business_id,media,updated_at,quality,version')
    .order('updated_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, from + PAGE - 1);
  if (opts.status === 'active' || !opts.status) query = query.neq('status', 'archived');
  else if (opts.status !== 'all') query = query.eq('status', opts.status);
  const q = (opts.q ?? '').trim().replace(/[%,()]/g, ' ');
  if (q) query = query.or(`title.ilike.%${q}%,instagram_handle.ilike.%${q}%`);
  const { data, error } = await query;
  return { rows: (data ?? []).map((r) => readProject(r as Record<string, unknown>)), error, pageSize: PAGE };
}

export async function createProject(init: Partial<EditableFields>): Promise<{ id: string | null; error: { message: string } | null }> {
  const id = crypto.randomUUID();
  // No .select() after the insert: the id is chosen here instead.
  const { error } = await supabase.from('spotlight_projects').insert({ id, ...toRowPatch(init) });
  return { id: error ? null : id, error };
}

export async function loadProject(id: string): Promise<{ project: SpotlightProject | null; error: { message: string } | null }> {
  const { data, error } = await supabase.from('spotlight_projects').select('*').eq('id', id).maybeSingle();
  return { project: data ? readProject(data as Record<string, unknown>) : null, error };
}

export async function saveProject(id: string, expectedVersion: number, patch: Partial<EditableFields>): Promise<SaveResult> {
  const { data, error } = await supabase.from('spotlight_projects')
    .update(toRowPatch(patch))
    .eq('id', id)
    .eq('version', expectedVersion)
    .select('version');
  if (error) return { version: null, error };
  const row = (data ?? [])[0] as { version: number } | undefined;
  return { version: row?.version ?? null, error: null };
}

export async function logEvent(projectId: string, action: string, detail: Record<string, unknown> = {}) {
  return supabase.from('spotlight_events').insert({ project_id: projectId, action, detail });
}

export async function listEvents(projectId: string) {
  const { data, error } = await supabase.from('spotlight_events')
    .select('id,action,detail,at,actor_id').eq('project_id', projectId)
    .order('at', { ascending: false }).range(0, 49);
  return { rows: (data ?? []) as Array<{ id: string; action: string; detail: Record<string, unknown>; at: string; actor_id: string | null }>, error };
}

export async function recordExport(projectId: string, format: string, storagePath: string, bytes: number) {
  return supabase.from('spotlight_exports').insert({ project_id: projectId, format, storage_path: storagePath, bytes });
}

/** The newest stored file per format, optionally only those made after a moment (e.g. the approval). */
export async function latestExports(projectId: string, since?: string | null) {
  let q = supabase.from('spotlight_exports')
    .select('format,storage_path,created_at').eq('project_id', projectId)
    .order('created_at', { ascending: false }).range(0, 99);
  if (since) q = q.gt('created_at', since);
  const { data, error } = await q;
  const latest: Record<string, string> = {};
  for (const r of (data ?? []) as Array<{ format: string; storage_path: string }>) if (!latest[r.format]) latest[r.format] = r.storage_path;
  return { latest, error };
}

/** Other spotlights for the same handle or business, excluding archived ones and this one. */
export async function findDuplicates(handle: string | null, businessId: string | null, exceptId?: string) {
  const ors = [handle ? `instagram_handle.eq.${handle}` : '', businessId ? `business_id.eq.${businessId}` : ''].filter(Boolean);
  if (!ors.length) return { rows: [] as SpotlightProject[], error: null };
  let q = supabase.from('spotlight_projects').select('id,title,status,instagram_handle,business_id,updated_at')
    .or(ors.join(',')).neq('status', 'archived').range(0, 19);
  if (exceptId) q = q.neq('id', exceptId);
  const { data, error } = await q;
  return { rows: (data ?? []).map((r) => readProject(r as Record<string, unknown>)), error };
}

export function publicUrl(path: string): string {
  // Absolute addresses pass through: http(s), and data:/blob: pictures held in memory for an export.
  if (/^(https?:\/\/|data:|blob:)/.test(path) || path.startsWith('/')) return path;
  return supabase.storage.from(SPOTLIGHT_BUCKET).getPublicUrl(path).data.publicUrl;
}

export function spotlightPath(projectId: string, name: string): string {
  const safe = name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'file';
  return `spotlight/${projectId}/${Date.now().toString(36)}-${safe}`;
}

export async function uploadSpotlightFile(projectId: string, blob: Blob, name: string, contentType?: string) {
  const path = spotlightPath(projectId, name);
  const { error } = await supabase.storage.from(SPOTLIGHT_BUCKET).upload(path, blob, {
    contentType: contentType ?? blob.type ?? 'application/octet-stream', upsert: false, cacheControl: '31536000',
  });
  return { path: error ? null : path, url: error ? null : publicUrl(path), error };
}

/** Where a media item is served from: our storage path when there is one, else its own URL. */
export const urlForMedia = (m: MediaItem): string => (m.storagePath ? publicUrl(m.storagePath) : m.url ?? '');

/**
 * Delete a spotlight for good: the row (its exports and activity go with it)
 * and then, best effort, its files. Storage lets each person delete only what
 * they uploaded, so files left behind are counted and reported, not hidden.
 * A delete RLS refuses comes back as zero rows, so the row is read back.
 */
export async function deleteProject(id: string): Promise<{ ok: boolean; error: string | null; filesLeft: number }> {
  const { data: files, error: listErr } = await supabase.storage.from(SPOTLIGHT_BUCKET).list(`spotlight/${id}`, { limit: 1000 });
  const { data, error } = await supabase.from('spotlight_projects').delete().eq('id', id).select('id');
  if (error) return { ok: false, error: error.message, filesLeft: 0 };
  if (!data || data.length === 0) return { ok: false, error: 'Nothing was deleted: you may not have permission, or it was already gone.', filesLeft: 0 };
  // The spotlight is gone either way; a folder that could not be listed is reported, not guessed at.
  if (listErr) return { ok: true, error: `Its files could not be listed for clean-up: ${listErr.message}`, filesLeft: 0 };
  const paths = (files ?? []).map((f) => `spotlight/${id}/${f.name}`);
  if (!paths.length) return { ok: true, error: null, filesLeft: 0 };
  const { data: removed, error: rmErr } = await supabase.storage.from(SPOTLIGHT_BUCKET).remove(paths);
  return { ok: true, error: rmErr ? rmErr.message : null, filesLeft: paths.length - (removed?.length ?? 0) };
}
