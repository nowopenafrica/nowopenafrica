import { shardOf } from './shape.js';

/**
 * The snapshot, read by a serverless function from the deployment's own
 * static files (`${siteUrl}/snapshot/…`). That costs no Supabase egress and
 * works while Supabase is down, which is the only time it is called.
 *
 * Imported from api/, so relative imports carry .js (check-api-imports).
 */

const TIMEOUT_MS = 4000;

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || type.includes('text/html')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function findSnapshotBusinessAt(
  siteUrl: string,
  key: { username?: string; id?: string },
): Promise<{ data: Record<string, unknown>; generatedAt: string } | null> {
  const base = `${siteUrl.replace(/\/$/, '')}/snapshot`;
  const meta = await getJson<{ generated_at: string; profile_shards: number; id_shards: number }>(`${base}/meta.json`);
  if (!meta) return null;

  let username = key.username?.trim().toLowerCase() ?? '';
  if (!username && key.id) {
    const ids = await getJson<Record<string, string>>(`${base}/i/${shardOf(key.id, meta.id_shards)}.json`);
    username = ids?.[key.id] ?? '';
  }
  if (!username) return null;

  const shard = await getJson<Record<string, Record<string, unknown>>>(
    `${base}/p/${shardOf(username, meta.profile_shards)}.json`,
  );
  const row = shard?.[username];
  return row ? { data: row, generatedAt: meta.generated_at } : null;
}
