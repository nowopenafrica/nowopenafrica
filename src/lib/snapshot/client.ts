import { shardOf, type SnapshotMeta } from './shape';

/**
 * Reads the public listing snapshot served from our own origin (/snapshot/).
 *
 * Only called after a live read FAILED, never instead of one: the snapshot is
 * older than the database by definition. Every result carries generated_at so
 * the page can say how old it is.
 *
 * A missing file is answered by the SPA rewrite with index.html and a 200
 * unless vercel.json excludes /snapshot/, so the content type is checked as
 * well as the status. Parsing HTML as a listing would be the same
 * "success with no answer" failure this codebase keeps meeting.
 */

const BASE = '/snapshot';
const cache = new Map<string, Promise<unknown>>();

async function getJson<T>(path: string): Promise<T | null> {
  if (!cache.has(path)) {
    cache.set(
      path,
      (async () => {
        try {
          const response = await fetch(`${BASE}/${path}`, { credentials: 'omit' });
          const type = response.headers.get('content-type') ?? '';
          if (!response.ok || type.includes('text/html')) return null;
          return (await response.json()) as unknown;
        } catch {
          return null;
        }
      })(),
    );
  }
  const value = (await cache.get(path)) as T | null;
  if (value === null) cache.delete(path);
  return value;
}

export function loadSnapshotMeta(): Promise<SnapshotMeta | null> {
  return getJson<SnapshotMeta>('meta.json');
}

export interface SnapshotHit<T> {
  data: T;
  generatedAt: string;
}

export async function findSnapshotBusiness(
  key: { username?: string; id?: string },
): Promise<SnapshotHit<Record<string, unknown>> | null> {
  const meta = await loadSnapshotMeta();
  if (!meta) return null;

  let username = key.username?.trim().toLowerCase() ?? '';
  if (!username && key.id) {
    const ids = await getJson<Record<string, string>>(`i/${shardOf(key.id, meta.id_shards)}.json`);
    username = ids?.[key.id] ?? '';
  }
  if (!username) return null;

  const shard = await getJson<Record<string, Record<string, unknown>>>(
    `p/${shardOf(username, meta.profile_shards)}.json`,
  );
  const row = shard?.[username];
  return row ? { data: row, generatedAt: meta.generated_at } : null;
}

export async function loadSnapshotDirectory(): Promise<
  (SnapshotHit<Record<string, unknown>[]> & { total: number }) | null
> {
  const meta = await loadSnapshotMeta();
  if (!meta) return null;
  const cards = await getJson<Record<string, unknown>[]>('directory.json');
  if (!cards || cards.length === 0) return null;
  return { data: cards, generatedAt: meta.generated_at, total: meta.count };
}

/** "27 Nov 2026", for "saved copy from …". */
export function formatSnapshotDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'an earlier date';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function resetSnapshotCacheForTests(): void {
  cache.clear();
}
