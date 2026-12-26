/**
 * What the video editor keeps in THIS browser: files not uploaded yet, the
 * unsaved copy of the project, and earlier versions of it.
 *
 * Imported files appear at once as `local:<id>.<ext>` and upload behind the
 * scenes, so nobody waits to start editing, and somebody signed out can still
 * make and export a video. A `local:` path is never written to the database:
 * `withUploads` swaps each for its storage path at save time.
 *
 * Falls back to memory when the browser has no IndexedDB (private windows,
 * tests); then nothing survives a refresh, and `persistent()` says so.
 */

import type { VideoDocument } from './videoDocument';

const DB = 'nowopen_video_editor';
type Store = 'media' | 'recovery' | 'versions';
const KEEP_MEDIA_MS = 14 * 86_400_000;
export const MAX_VERSIONS = 30;

const memory: Record<Store, Map<string, unknown>> = { media: new Map(), recovery: new Map(), versions: new Map() };
let opening: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  opening ??= new Promise((res) => {
    if (typeof indexedDB === 'undefined') { res(null); return; }
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { for (const s of ['media', 'recovery', 'versions']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; res(r.result); };
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch { res(null); }
  });
  return opening;
}
export const persistent = async (): Promise<boolean> => (await db()) !== null;

async function run<T>(store: Store, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, fallback: (m: Map<string, unknown>) => T): Promise<T> {
  const d = await db();
  if (!d) return fallback(memory[store]);
  return new Promise((res, rej) => {
    const tx = d.transaction(store, mode);
    const r = fn(tx.objectStore(store));
    tx.oncomplete = () => res(r.result);
    tx.onabort = tx.onerror = () => rej(tx.error ?? new Error('This browser could not store that.'));
  });
}
const putRow = (store: Store, row: { id: string }) => run<unknown>(store, 'readwrite', (s) => s.put(row) as IDBRequest<unknown>, (m) => m.set(row.id, row));
const getRow = <T>(store: Store, id: string) => run<T | undefined>(store, 'readonly', (s) => s.get(id) as IDBRequest<T | undefined>, (m) => m.get(id) as T | undefined);
const allRows = <T>(store: Store) => run<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>, (m) => [...m.values()] as T[]);
const dropRow = (store: Store, id: string) => run<unknown>(store, 'readwrite', (s) => s.delete(id) as IDBRequest<unknown>, (m) => m.delete(id));

// ── files ───────────────────────────────────────────────────────────────────

export const isLocalPath = (p: string | undefined): p is string => !!p && p.startsWith('local:');
interface MediaRow { id: string; blob: Blob; at: number; uploaded?: string }

const files = new Map<string, { blob: Blob; url: string }>();
const uploaded = new Map<string, string>();

/** Hold a file for this project. It can be played and exported straight away. */
export async function addLocalFile(blob: Blob, ext: string): Promise<string> {
  const id = `local:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}.${ext}`;
  files.set(id, { blob, url: URL.createObjectURL(blob) });
  /* A full disk must not lose the edit: the file stays usable in memory. */
  await putRow('media', { id, blob, at: Date.now() } as MediaRow).catch(() => undefined);
  return id;
}
export const localUrl = (path: string): string | undefined => files.get(path)?.url;
export const localBlob = (path: string): Blob | undefined => files.get(path)?.blob;
export const uploadedPath = (path: string): string | undefined => uploaded.get(path);
export async function markUploaded(path: string, storagePath: string): Promise<void> {
  uploaded.set(path, storagePath);
  const row = await getRow<MediaRow>('media', path).catch(() => undefined);
  if (row) await putRow('media', { ...row, uploaded: storagePath } as MediaRow).catch(() => undefined);
}

export const localPathsIn = (doc: Pick<VideoDocument, 'assets'>): string[] => Object.values(doc.assets).map((a) => a.path).filter(isLocalPath);

/** Bring back the files a recovered project needs. Returns the ones that are gone. */
export async function loadLocalFiles(doc: Pick<VideoDocument, 'assets'>): Promise<string[]> {
  const missing: string[] = [];
  for (const p of localPathsIn(doc)) {
    if (files.has(p)) continue;
    const row = await getRow<MediaRow>('media', p).catch(() => undefined);
    if (!row) { missing.push(p); continue; }
    files.set(p, { blob: row.blob, url: URL.createObjectURL(row.blob) });
    if (row.uploaded) uploaded.set(p, row.uploaded);
  }
  return missing;
}

/** The document with every uploaded file pointing at storage. The same object when nothing changes. */
export function withUploads(doc: VideoDocument): VideoDocument {
  let changed = false;
  const assets = Object.fromEntries(Object.entries(doc.assets).map(([k, a]) => {
    const to = isLocalPath(a.path) ? uploaded.get(a.path) : undefined;
    if (!to) return [k, a];
    changed = true;
    return [k, { ...a, path: to }];
  }));
  return changed ? { ...doc, assets } : doc;
}

/** Forget files nobody has touched for two weeks. */
export async function pruneLocalFiles(now = Date.now()): Promise<void> {
  for (const r of await allRows<MediaRow>('media').catch(() => [])) if (now - r.at > KEEP_MEDIA_MS && !files.has(r.id)) await dropRow('media', r.id).catch(() => undefined);
}

// ── recovery ────────────────────────────────────────────────────────────────

export interface Recovery { id: string; doc: VideoDocument; at: number; /** Saved version the edits were made on. */ base: number }
/** Unsaved projects share one slot; a saved one has its own. */
export const recoveryKey = (projectId: string | null) => projectId ?? 'new';
export const writeRecovery = (projectId: string | null, doc: VideoDocument, base: number) =>
  putRow('recovery', { id: recoveryKey(projectId), doc, at: Date.now(), base } as Recovery).then(() => true, () => false);
export const readRecovery = (projectId: string | null) => getRow<Recovery>('recovery', recoveryKey(projectId)).catch(() => undefined);
export const clearRecovery = (projectId: string | null) => dropRow('recovery', recoveryKey(projectId)).catch(() => undefined);

/** The database returns an object's keys in its own order, so they are sorted before comparing. */
const plain = (v: unknown) => JSON.stringify(v, (_, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/** What the version holding edits that clashed with a newer save is called. */
export const CLASHED = 'Your changes, not saved to your account';

/**
 * What to do with unsaved edits found on this device. They are offered back
 * when they follow the saved copy. When the project was since saved somewhere
 * else, putting them back would undo that newer work, so they are kept as a
 * version for the person to choose.
 */
export function recoveryPlan(r: Recovery | undefined, savedVersion: number, saved: VideoDocument): 'offer' | 'keep' | 'none' {
  if (!r || plain(r.doc) === plain(saved)) return 'none';
  return r.base === savedVersion ? 'offer' : 'keep';
}

// ── versions ────────────────────────────────────────────────────────────────

export interface SavedVersion { id: string; project: string; at: number; label: string; doc: VideoDocument }

export async function listVersions(projectId: string | null): Promise<SavedVersion[]> {
  const key = recoveryKey(projectId);
  return (await allRows<SavedVersion>('versions').catch(() => [])).filter((v) => v.project === key).sort((a, b) => b.at - a.at);
}
export async function keepVersion(projectId: string | null, doc: VideoDocument, label: string, now = Date.now()): Promise<boolean> {
  const had = await listVersions(projectId);
  if (had[0] && JSON.stringify(had[0].doc) === JSON.stringify(doc)) return false;
  await putRow('versions', { id: `${recoveryKey(projectId)}:${now}`, project: recoveryKey(projectId), at: now, label, doc } as SavedVersion).catch(() => undefined);
  for (const old of had.slice(MAX_VERSIONS - 1)) await dropRow('versions', old.id).catch(() => undefined);
  return true;
}
/** A first save gives the project an id: its versions follow it. */
export async function adoptVersions(projectId: string): Promise<void> {
  for (const v of await listVersions(null)) {
    await putRow('versions', { ...v, id: `${projectId}:${v.at}`, project: projectId } as SavedVersion).catch(() => undefined);
    await dropRow('versions', v.id).catch(() => undefined);
  }
}
export async function forgetNewProject(): Promise<void> {
  await clearRecovery(null);
  for (const v of await listVersions(null)) await dropRow('versions', v.id).catch(() => undefined);
}
