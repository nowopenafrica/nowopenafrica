// npm run snapshot:build — writes public/snapshot/ from the live database.
//
// Run before every production deploy (and by the nightly runner), so the
// deployed site carries a public copy of the directory it can show when
// Supabase cannot answer. See src/lib/snapshot/shape.ts for the format and
// for why live claims such as open_status are left out.
//
// HOW IT READS
//
// Through the Supabase CLI (`supabase db query --linked`), with the role set
// to `anon` inside the transaction. Two reasons:
//  1. RLS and column grants then decide what is public, exactly as they do for
//     a visitor. A privileged read narrowed by hand is one forgotten column
//     away from publishing something private.
//  2. It works while the REST gateway is restricted, which is precisely when
//     a fresh snapshot matters most (2026-11-28: REST 402, Postgres fine).
//
// Paged with a tiebreaker (id), because listing_score and created_at alone do
// not give a stable order and a page boundary could drop or repeat a row.

import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, renameSync, existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildSnapshotFiles, SNAPSHOT_COLUMNS, type SnapshotRow } from '../../src/lib/snapshot/shape';

const PAGE = 2000;
const OUT = join('public', 'snapshot');
const MIN_ROWS = Number(process.env.SNAPSHOT_MIN_ROWS ?? 100);

function query(sql: string): unknown[] {
  const dir = mkdtempSync(join(tmpdir(), 'nowopen-snapshot-'));
  const file = join(dir, 'q.sql');
  writeFileSync(file, sql);
  try {
    const out = execFileSync('supabase', ['db', 'query', '--linked', '-f', file], {
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const start = out.indexOf('{');
    const parsed = JSON.parse(out.slice(start)) as { rows?: unknown[] };
    if (!Array.isArray(parsed.rows)) throw new Error('supabase db query returned no rows array');
    return parsed.rows;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function page(offset: number): SnapshotRow[] {
  const columns = SNAPSHOT_COLUMNS.map((c) => `"${c}"`).join(', ');
  const sql = `
begin;
set local role anon;
select coalesce(json_agg(t), '[]'::json)::text as payload from (
  select ${columns}
  from public.businesses
  where is_listable = true and profile_state = 'published'
  order by listing_score desc nulls last, created_at desc, id
  limit ${PAGE} offset ${offset}
) t;
commit;
`;
  const rows = query(sql) as { payload?: string }[];
  const payload = rows.find((r) => typeof r.payload === 'string')?.payload;
  if (payload === undefined) throw new Error(`page at offset ${offset} returned no payload`);
  return JSON.parse(payload) as SnapshotRow[];
}

function main(): void {
  const rows: SnapshotRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const batch = page(offset);
    rows.push(...batch);
    process.stdout.write(`  read ${rows.length}\n`);
    if (batch.length < PAGE) break;
  }

  // A near-empty result is far more likely a failed read than an emptied
  // directory. Refuse to overwrite a good snapshot with it.
  if (rows.length < MIN_ROWS) {
    throw new Error(`only ${rows.length} rows read (minimum ${MIN_ROWS}); keeping the previous snapshot`);
  }

  const files = buildSnapshotFiles(rows, new Date().toISOString());
  const staging = `${OUT}.tmp`;
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(join(staging, 'p'), { recursive: true });
  mkdirSync(join(staging, 'i'), { recursive: true });
  files.profiles.forEach((shard, n) => writeFileSync(join(staging, 'p', `${n}.json`), JSON.stringify(shard)));
  files.ids.forEach((shard, n) => writeFileSync(join(staging, 'i', `${n}.json`), JSON.stringify(shard)));
  writeFileSync(join(staging, 'directory.json'), JSON.stringify(files.directory));
  // meta.json last: a reader that finds it can rely on the shards beside it.
  writeFileSync(join(staging, 'meta.json'), JSON.stringify(files.meta, null, 2));

  if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
  renameSync(staging, OUT);
  process.stdout.write(
    `snapshot: ${files.meta.count} businesses, ${files.meta.directory_cards} directory cards, generated ${files.meta.generated_at}\n`,
  );
}

main();
