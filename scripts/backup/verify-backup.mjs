// npm run backup:verify [-- <run>] [--restore]
//
// A backup nobody has restored is a hope, not a backup. This decrypts every
// file of a run (default: the newest) and checks it against the manifest's
// SHA-256. With --restore it also loads the run into a THROWAWAY Postgres
// container (the same supabase/postgres image the CLI already pulled) and
// counts rows in key tables, then removes the container.
//
// It never touches the live project: the container has no network route to
// it and no credentials for it.
//
// Writes <NOWOPEN_BACKUP_DIR>/last-verify.json.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync, createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadKey, decryptFile, sha256File, parseRunName } from './lib.mjs';

const DEST_ROOT = process.env.NOWOPEN_BACKUP_DIR || 'D:\\NowOpen Backups\\database';
const IMAGE = process.env.NOWOPEN_RESTORE_IMAGE || 'public.ecr.aws/supabase/postgres:17.6.1.063';
const TABLES = ['public.businesses', 'public.users', 'auth.users', 'public.business_gallery', 'public.noc_ledger_lines'];

const args = process.argv.slice(2);
const restore = args.includes('--restore');
const requested = args.find((a) => !a.startsWith('--'));

function latestRun() {
  const runs = readdirSync(DEST_ROOT).filter((n) => parseRunName(n)).sort();
  if (!runs.length) throw new Error(`no backup runs in ${DEST_ROOT}`);
  return runs[runs.length - 1];
}

function docker(argv, opts = {}) {
  return execFileSync('docker', argv, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
}

function psql(container, sql) {
  try {
    return docker(['exec', '-e', 'PGPASSWORD=restore-test-only', container, 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=0', '-c', sql], { stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'missing';
  }
}

async function rowsInDump(path, tables) {
  const wanted = new Map(tables.map((t) => {
    const [schema, table] = t.split('.');
    return [`COPY "${schema}"."${table}" `, t];
  }));
  const counts = Object.fromEntries(tables.map((t) => [t, 0]));
  let current = null;
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of lines) {
    if (current) {
      if (line === '\\.') current = null;
      else counts[current] += 1;
    } else if (line.startsWith('COPY ')) {
      for (const [prefix, table] of wanted) if (line.startsWith(prefix)) current = table;
    }
  }
  return counts;
}

async function main() {
  const key = loadKey();
  const run = requested || latestRun();
  const runDir = join(DEST_ROOT, run);
  const manifest = JSON.parse(readFileSync(join(runDir, 'manifest.json'), 'utf8'));
  const tmp = mkdtempSync(join(tmpdir(), 'nowopen-verify-'));
  const result = { run, at: new Date().toISOString(), checksums: 'pending', restore: restore ? 'pending' : 'not run' };
  const container = `nowopen-restore-test-${Date.now()}`;

  try {
    for (const file of manifest.files) {
      const out = join(tmp, file.name.replace(/\.gz\.enc$/, ''));
      await decryptFile(join(runDir, file.name), out, key);
      const sha = await sha256File(out);
      if (sha !== file.plain_sha256) throw new Error(`${file.name}: checksum mismatch`);
    }
    result.checksums = `ok (${manifest.files.length} files)`;
    process.stdout.write(`checksums ok for ${run}\n`);

    // Rows per table as written in the dump itself. The throwaway container
    // has no Supabase Auth tables (GoTrue creates those in a real project), so
    // auth.* can only be checked here, not by restoring.
    result.rows_in_dump = await rowsInDump(join(tmp, 'data.sql'), TABLES);

    if (restore) {
      docker(['run', '-d', '--name', container, '-e', 'POSTGRES_PASSWORD=restore-test-only', '-v', `${tmp}:/backup:ro`, IMAGE]);
      let ready = false;
      for (let i = 0; i < 90 && !ready; i += 1) {
        ready = spawnSync('docker', ['exec', container, 'pg_isready', '-U', 'postgres'], { stdio: 'ignore' }).status === 0;
        if (!ready) await new Promise((r) => setTimeout(r, 2000));
      }
      if (!ready) throw new Error('restore container did not become ready');
      // The image's init scripts keep running briefly after pg_isready.
      await new Promise((r) => setTimeout(r, 10_000));

      const errors = {};
      for (const name of ['roles', 'schema', 'data']) {
        const r = spawnSync(
          'docker',
          ['exec', '-e', 'PGPASSWORD=restore-test-only', container, 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=0',
            '-c', 'SET session_replication_role = replica;', '-f', `/backup/${name}.sql`],
          { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
        );
        // Errors are counted, not fatal: the image pre-creates Supabase's own
        // roles and schemas, so "already exists" is expected noise.
        errors[name] = (r.stderr.match(/ERROR:/g) || []).length;
      }
      const counts = {};
      for (const table of TABLES) {
        const n = psql(container, `select count(*) from ${table}`);
        counts[table] = /^\d+$/.test(n) ? Number(n) : 'missing';
      }
      const businesses = counts['public.businesses'];
      result.restore = typeof businesses === 'number' && businesses > 0 ? 'ok' : 'failed';
      result.restore_errors = errors;
      result.row_counts = counts;
      process.stdout.write(`restore ${result.restore}: ${JSON.stringify(counts)} errors ${JSON.stringify(errors)}\n`);
      if (result.restore !== 'ok') process.exitCode = 1;
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
    if (result.checksums === 'pending') result.checksums = 'failed';
    if (restore && result.restore === 'pending') result.restore = 'failed';
    process.exitCode = 1;
    process.stderr.write(`verify failed: ${result.error}\n`);
  } finally {
    if (restore) spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
    rmSync(tmp, { recursive: true, force: true });
    if (existsSync(DEST_ROOT)) writeFileSync(join(DEST_ROOT, 'last-verify.json'), JSON.stringify(result, null, 2));
  }
}

main();
