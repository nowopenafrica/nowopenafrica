import type { DesignDocument } from './designDocument';

/**
 * Earlier copies of a design, and saved pieces to reuse, kept in this browser
 * (IndexedDB, which holds far more than localStorage). The account keeps the
 * latest save only, so the panel says plainly that these stay on this device.
 */

const DB = 'nowopen_design_editor';
type Store = 'versions' | 'pieces';
export const MAX_VERSIONS = 40;
const memory: Record<Store, Map<string, unknown>> = { versions: new Map(), pieces: new Map() };
let opening: Promise<IDBDatabase | null> | null = null;

function db(): Promise<IDBDatabase | null> {
  opening ??= new Promise((res) => {
    if (typeof indexedDB === 'undefined') { res(null); return; }
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { for (const s of ['versions', 'pieces']) r.result.createObjectStore(s, { keyPath: 'id' }); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; res(r.result); };
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch { res(null); }
  });
  return opening;
}
async function run<T>(store: Store, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest, fallback: (m: Map<string, unknown>) => T): Promise<T> {
  const d = await db();
  if (!d) return fallback(memory[store]);
  return new Promise((res, rej) => {
    const tx = d.transaction(store, mode);
    const r = fn(tx.objectStore(store));
    tx.oncomplete = () => res(r.result as T);
    tx.onabort = tx.onerror = () => rej(tx.error ?? new Error('This browser could not store that.'));
  });
}
const put = (store: Store, row: { id: string }) => run<void>(store, 'readwrite', (s) => s.put(row), (m) => { m.set(row.id, row); });
const drop = (store: Store, id: string) => run<void>(store, 'readwrite', (s) => s.delete(id), (m) => { m.delete(id); });
const all = <T,>(store: Store) => run<T[]>(store, 'readonly', (s) => s.getAll(), (m) => [...m.values()] as T[]);

export interface DesignVersion { id: string; project: string; at: number; label: string; doc: DesignDocument }

/** `project` is the saved design's id, or what an unsaved one was started from. */
export async function listVersions(project: string): Promise<DesignVersion[]> {
  return (await all<DesignVersion>('versions').catch(() => [])).filter((v) => v.project === project).sort((a, b) => b.at - a.at);
}
export async function keepVersion(project: string, doc: DesignDocument, label: string, now = Date.now()): Promise<boolean> {
  const had = await listVersions(project);
  if (had[0] && JSON.stringify(had[0].doc) === JSON.stringify(doc)) return false;
  await put('versions', { id: `${project}:${now}`, project, at: now, label, doc } as DesignVersion);
  for (const old of had.slice(MAX_VERSIONS - 1)) await drop('versions', old.id).catch(() => undefined);
  return true;
}
/** A first save gives the design an id: its versions follow it. */
export async function adoptVersions(from: string, to: string): Promise<void> {
  for (const v of await listVersions(from)) {
    await put('versions', { ...v, id: `${to}:${v.at}`, project: to } as DesignVersion).catch(() => undefined);
    await drop('versions', v.id).catch(() => undefined);
  }
}

export interface SavedPiece { id: string; name: string; at: number; objects: DesignDocument['pages'][number]['objects']; ratio: number }
export const listPieces = async (): Promise<SavedPiece[]> => (await all<SavedPiece>('pieces').catch(() => [])).sort((a, b) => b.at - a.at);
export const savePiece = (piece: Omit<SavedPiece, 'id' | 'at'>, now = Date.now()) => put('pieces', { ...piece, id: `piece:${now}`, at: now } as SavedPiece);
export const dropPiece = (id: string) => drop('pieces', id);
