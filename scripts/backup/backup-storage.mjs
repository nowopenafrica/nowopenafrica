// npm run backup:storage [-- --include-social] [--max-mb=300]
//
// Copies Supabase Storage files that are new or changed since the last run.
// A database dump does NOT contain them: storage.objects holds only names and
// metadata, and the bytes live in S3 behind Supabase.
//
// EGRESS IS THE CONSTRAINT, NOT DISK
//
// Every byte downloaded counts against the same egress quota whose overrun
// restricted the project on 2026-11-24. So:
//  - incremental: a file already copied at the same size and updated_at is
//    never downloaded again;
//  - capped: at most --max-mb per run (default 300), so the first full copy
//    spreads across several nights instead of spending a month's quota;
//  - social-media (≈2.4 GB of generated reels, most also copied to Drive) is
//    skipped unless --include-social is passed;
//  - it stops at the first 402, because while the project is restricted every
//    further request is wasted.
//
// Public buckets only. The one private bucket (design-assets-intake) needs
// the service-role key, which is deliberately not stored on this machine.
//
// Listing comes from storage.objects via the CLI (direct Postgres), so it
// costs no storage egress.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, createWriteStream, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { queryRows } from './cliJson.mjs';

const DEST = process.env.NOWOPEN_STORAGE_BACKUP_DIR || 'D:\\NowOpen Backups\\storage';
const SUPABASE_URL = 'https://wvayqqfqqocwjripugnb.supabase.co';
const args = process.argv.slice(2);
const includeSocial = args.includes('--include-social');
const maxMb = Number((args.find((a) => a.startsWith('--max-mb=')) || '--max-mb=300').split('=')[1]);
const BUCKETS = ['business-images', 'design-assets', 'hero-videos', ...(includeSocial ? ['social-media'] : [])];

function listObjects() {
  const dir = mkdtempSync(join(tmpdir(), 'nowopen-storage-list-'));
  const file = join(dir, 'q.sql');
  const list = BUCKETS.map((b) => `'${b}'`).join(',');
  writeFileSync(file, `select coalesce(json_agg(t), '[]'::json)::text as payload from (
    select o.bucket_id, o.name, (o.metadata->>'size')::bigint as size, o.updated_at
    from storage.objects o join storage.buckets b on b.id = o.bucket_id
    where b.public and o.bucket_id in (${list}) and o.name not like '%/.emptyFolderPlaceholder'
    order by array_position(array[${list}], o.bucket_id), o.updated_at desc
  ) t;`);
  try {
    const out = execFileSync('supabase', ['db', 'query', '--linked', '--agent', 'yes', '-f', file], {
      encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'],
    });
    return JSON.parse(queryRows(out)[0].payload);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Object names are user-influenced: refuse anything that could leave DEST. */
export function safeLocalPath(bucket, name) {
  const parts = `${bucket}/${name}`.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..' || /[<>:"|?*\\]/.test(p))) return null;
  return join(DEST, ...parts);
}

async function main() {
  mkdirSync(DEST, { recursive: true });
  const indexPath = join(DEST, 'index.json');
  const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : {};
  const objects = listObjects();
  const budget = maxMb * 1024 * 1024;
  let spent = 0;
  const result = { at: new Date().toISOString(), buckets: BUCKETS, listed: objects.length, copied: 0, skipped_unchanged: 0, skipped_unsafe: 0, pending: 0, bytes: 0, stopped: null };

  for (const obj of objects) {
    const key = `${obj.bucket_id}/${obj.name}`;
    const seen = index[key];
    if (seen && seen.size === obj.size && seen.updated_at === obj.updated_at) {
      result.skipped_unchanged += 1;
      continue;
    }
    if (result.stopped || spent + (obj.size || 0) > budget) {
      result.pending += 1;
      continue;
    }
    const local = safeLocalPath(obj.bucket_id, obj.name);
    if (!local) {
      result.skipped_unsafe += 1;
      continue;
    }
    const url = `${SUPABASE_URL}/storage/v1/object/public/${obj.bucket_id}/${obj.name.split('/').map(encodeURIComponent).join('/')}`;
    const res = await fetch(url);
    if (res.status === 402) {
      result.stopped = 'Supabase project is restricted (402); nothing more downloaded this run';
      result.pending += 1;
      continue;
    }
    if (!res.ok || !res.body) {
      result.pending += 1;
      continue;
    }
    mkdirSync(dirname(local), { recursive: true });
    const partial = `${local}.part`;
    await pipeline(Readable.fromWeb(res.body), createWriteStream(partial));
    renameSync(partial, local);
    spent += obj.size || 0;
    index[key] = { size: obj.size, updated_at: obj.updated_at };
    result.copied += 1;
    // Saved as it goes, so an interrupted run does not re-download.
    if (result.copied % 25 === 0) writeFileSync(indexPath, JSON.stringify(index));
  }

  result.bytes = spent;
  writeFileSync(indexPath, JSON.stringify(index));
  writeFileSync(join(DEST, 'last-run.json'), JSON.stringify(result, null, 2));
  process.stdout.write(`storage backup: ${result.copied} copied (${(spent / 1e6).toFixed(1)} MB), ${result.skipped_unchanged} unchanged, ${result.pending} pending${result.stopped ? `; ${result.stopped}` : ''}\n`);
  if (result.stopped) process.exitCode = 3;
}

main().catch((error) => {
  process.stderr.write(`storage backup failed: ${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
});
