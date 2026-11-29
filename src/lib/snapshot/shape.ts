/**
 * The public listing snapshot: what the site can still show when Supabase
 * cannot answer.
 *
 * WHY THIS EXISTS
 *
 * 2026-11-28: the Supabase project was restricted for exceeding its egress
 * quota. REST, Auth and Storage all answered 402, and every business profile
 * on www said "We could not load this business". The frontend host was fine;
 * the data was unreachable. A copy of public listings served from the
 * frontend host is the only thing that keeps the directory readable then.
 *
 * WHAT GOES IN, AND WHAT IS DELIBERATELY LEFT OUT
 *
 * Rows are selected with the database role set to `anon`, so RLS and column
 * grants decide what is public, exactly as they do for a visitor. Columns are
 * then narrowed to SNAPSHOT_COLUMNS. Live claims are left out on purpose:
 * open_status, the 24-hour confirmation and hours verification. A saved copy
 * that says "Open now" is a claim about the present it cannot make, and
 * without those fields the open/closed engine treats hours as unconfirmed.
 *
 * Shared by scripts/snapshot/build-snapshot.ts (writes) and
 * src/lib/snapshot/client.ts (reads), so the shard function cannot drift.
 */

export const SNAPSHOT_VERSION = 1;

/** Profile files are split so a visitor fetches ~1/128th of the directory. */
export const PROFILE_SHARDS = 128;
/** id → username lookup files, for /businesses/:id links. */
export const ID_SHARDS = 64;
/** Cards in the browse fallback; the full set is far too large for one file. */
export const DIRECTORY_CARD_LIMIT = 600;

export const SNAPSHOT_COLUMNS = [
  'id',
  'name',
  'username',
  'category',
  'subcategory',
  'secondary_categories',
  'tagline',
  'description',
  'about',
  'location',
  'address',
  'phone',
  'whatsapp',
  'email',
  'website',
  'social_links',
  'opening_hours',
  'hours',
  'timezone',
  'image_url',
  'logo_url',
  'cover_focal_x',
  'cover_focal_y',
  'rating',
  'verified',
  'verification_tier',
  'listing_score',
  'image_attribution',
  'image_licence',
  'updated_at',
] as const;

/** The subset a directory card needs. */
export const CARD_COLUMNS = [
  'id',
  'name',
  'username',
  'category',
  'subcategory',
  'tagline',
  'location',
  'image_url',
  'logo_url',
  'cover_focal_x',
  'cover_focal_y',
  'rating',
  'verified',
  'verification_tier',
  'listing_score',
] as const;

export type SnapshotRow = Record<string, unknown> & { id: string; username: string | null };

export interface SnapshotMeta {
  version: number;
  generated_at: string;
  count: number;
  profile_shards: number;
  id_shards: number;
  directory_cards: number;
}

/** FNV-1a, 32-bit. Small, stable, and identical in Node and the browser. */
export function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function shardOf(key: string, shards: number): number {
  return fnv1a(key.trim().toLowerCase()) % shards;
}

export function pick<K extends string>(row: Record<string, unknown>, columns: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>;
  for (const column of columns) {
    const value = row[column];
    if (value !== null && value !== undefined && value !== '') out[column] = value;
  }
  return out;
}

export interface SnapshotFiles {
  meta: SnapshotMeta;
  directory: Record<string, unknown>[];
  /** One object per shard: lowercase username → profile. */
  profiles: Record<string, Record<string, unknown>>[];
  ids: Record<string, string>[];
}

/**
 * Splits rows into the files the client reads. Rows must already be public
 * (selected as `anon`) and in directory order (listing_score, then recency).
 */
export function buildSnapshotFiles(rows: SnapshotRow[], generatedAt: string): SnapshotFiles {
  const profiles: SnapshotFiles['profiles'] = Array.from({ length: PROFILE_SHARDS }, () => ({}));
  const ids: SnapshotFiles['ids'] = Array.from({ length: ID_SHARDS }, () => ({}));
  const directory: Record<string, unknown>[] = [];
  let count = 0;

  for (const row of rows) {
    const username = typeof row.username === 'string' ? row.username.trim().toLowerCase() : '';
    if (!row.id || !username) continue;
    profiles[shardOf(username, PROFILE_SHARDS)][username] = pick(row, SNAPSHOT_COLUMNS);
    ids[shardOf(String(row.id), ID_SHARDS)][String(row.id)] = username;
    if (directory.length < DIRECTORY_CARD_LIMIT) directory.push(pick(row, CARD_COLUMNS));
    count += 1;
  }

  return {
    meta: {
      version: SNAPSHOT_VERSION,
      generated_at: generatedAt,
      count,
      profile_shards: PROFILE_SHARDS,
      id_shards: ID_SHARDS,
      directory_cards: directory.length,
    },
    directory,
    profiles,
    ids,
  };
}
