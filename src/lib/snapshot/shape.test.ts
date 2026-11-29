import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buildSnapshotFiles, shardOf, fnv1a, PROFILE_SHARDS, ID_SHARDS, DIRECTORY_CARD_LIMIT, SNAPSHOT_COLUMNS } from './shape';
import { findSnapshotBusiness, loadSnapshotDirectory, resetSnapshotCacheForTests } from './client';

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`,
  username: `Biz${n}`,
  name: `Business ${n}`,
  category: 'Restaurant',
  open_status: 'open',
  is_24_hours_confirmed: true,
  user_id: 'owner-secret',
  ...extra,
});

describe('snapshot shape', () => {
  it('shards deterministically and case-insensitively', () => {
    expect(fnv1a('meatclub')).toBe(fnv1a('meatclub'));
    expect(shardOf('MeatClub', PROFILE_SHARDS)).toBe(shardOf('meatclub', PROFILE_SHARDS));
    expect(shardOf('meatclub', PROFILE_SHARDS)).toBeLessThan(PROFILE_SHARDS);
  });

  it('never carries live claims or columns outside the allowlist', () => {
    const files = buildSnapshotFiles([row(1)], '2026-11-29T00:00:00Z');
    const profile = files.profiles[shardOf('biz1', PROFILE_SHARDS)].biz1;
    expect(profile.name).toBe('Business 1');
    expect(profile).not.toHaveProperty('open_status');
    expect(profile).not.toHaveProperty('is_24_hours_confirmed');
    expect(profile).not.toHaveProperty('user_id');
    expect(SNAPSHOT_COLUMNS).not.toContain('open_status');
  });

  it('caps the directory, keeps order, and indexes every id', () => {
    const rows = Array.from({ length: DIRECTORY_CARD_LIMIT + 50 }, (_, i) => row(i));
    const files = buildSnapshotFiles(rows, '2026-11-29T00:00:00Z');
    expect(files.directory).toHaveLength(DIRECTORY_CARD_LIMIT);
    expect(files.directory[0].name).toBe('Business 0');
    expect(files.meta.count).toBe(rows.length);
    const id = rows[42].id;
    expect(files.ids[shardOf(id, ID_SHARDS)][id]).toBe('biz42');
  });

  it('skips rows without a username rather than writing an unreachable entry', () => {
    const files = buildSnapshotFiles([row(1, { username: null }), row(2)], 'x');
    expect(files.meta.count).toBe(1);
  });
});

describe('snapshot client', () => {
  const files = buildSnapshotFiles([row(7), row(8)], '2026-11-27T10:00:00Z');
  const served: Record<string, unknown> = {
    '/snapshot/meta.json': files.meta,
    '/snapshot/directory.json': files.directory,
  };
  files.profiles.forEach((p, n) => { served[`/snapshot/p/${n}.json`] = p; });
  files.ids.forEach((p, n) => { served[`/snapshot/i/${n}.json`] = p; });

  beforeEach(() => {
    resetSnapshotCacheForTests();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (!(url in served)) {
        // What Vercel would do without the rewrite exclusion: index.html, 200.
        return new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } });
      }
      return new Response(JSON.stringify(served[url]), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('finds a business by username and by id, with its date', async () => {
    const byName = await findSnapshotBusiness({ username: 'BIZ7' });
    expect(byName?.data.name).toBe('Business 7');
    expect(byName?.generatedAt).toBe('2026-11-27T10:00:00Z');
    const byId = await findSnapshotBusiness({ id: row(8).id });
    expect(byId?.data.name).toBe('Business 8');
  });

  it('returns null for an unknown business instead of guessing', async () => {
    expect(await findSnapshotBusiness({ username: 'nobody' })).toBeNull();
  });

  it('treats an HTML answer as no snapshot', async () => {
    delete served['/snapshot/meta.json'];
    expect(await loadSnapshotDirectory()).toBeNull();
    served['/snapshot/meta.json'] = files.meta;
  });
});

describe('snapshot server lookup', () => {
  it('reads the deployment\'s own files by absolute URL and ignores HTML answers', async () => {
    const { findSnapshotBusinessAt } = await import('./server');
    const files = buildSnapshotFiles([row(3)], '2026-11-29T00:00:00Z');
    const site = 'https://www.example.test';
    const served: Record<string, unknown> = { [`${site}/snapshot/meta.json`]: files.meta };
    files.profiles.forEach((p, n) => { served[`${site}/snapshot/p/${n}.json`] = p; });
    files.ids.forEach((p, n) => { served[`${site}/snapshot/i/${n}.json`] = p; });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url in served
      ? new Response(JSON.stringify(served[url]), { headers: { 'content-type': 'application/json' } })
      : new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }))));
    expect((await findSnapshotBusinessAt(`${site}/`, { username: 'biz3' }))?.data.name).toBe('Business 3');
    expect((await findSnapshotBusinessAt(site, { id: row(3).id }))?.generatedAt).toBe('2026-11-29T00:00:00Z');
    expect(await findSnapshotBusinessAt(site, { username: 'nobody' })).toBeNull();
    vi.unstubAllGlobals();
  });
});
