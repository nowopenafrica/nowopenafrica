// npm run backup:db — an encrypted logical backup of the production database.
//
// WHY: the project is on Supabase Free, which keeps no downloadable backups
// and has no point-in-time recovery. Before this script there was no copy of
// the database anywhere. One project serves dev and production, so a single
// mistaken `supabase db reset` would have been unrecoverable.
//
// WHAT: three dumps via the Supabase CLI (it runs pg_dump in Docker, so Docker
// Desktop must be running): roles, schema, and data (COPY format). Each is
// gzipped and AES-256-GCM encrypted (lib.mjs), checksummed, and written to
//   <NOWOPEN_BACKUP_DIR>/<run>/   (default D:\NowOpen Backups\database)
// with a manifest.json that holds sizes and checksums only, no data.
// Plaintext exists only in a temp folder and is deleted in `finally`.
//
// OFF-SITE: when NOWOPEN_BACKUP_OFFSITE (an rclone destination such as
// "gdrive:NowOpen Backups/database") is set and rclone is installed, the run
// folder is copied there. Until then the status file says "not configured";
// it never claims an off-site copy that was not made.
//
// Usage: node scripts/backup/backup-db.mjs [--init-key]
// Restore test: npm run backup:verify -- --restore

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadKey, encryptFile, sha256File, runName, selectForDeletion } from './lib.mjs';

const DEST_ROOT = process.env.NOWOPEN_BACKUP_DIR || 'D:\\NowOpen Backups\\database';
const OFFSITE = process.env.NOWOPEN_BACKUP_OFFSITE || '';
const shell = process.platform === 'win32';

const DUMPS = [
  { name: 'roles', args: ['--role-only'] },
  { name: 'schema', args: [] },
  { name: 'data', args: ['--data-only', '--use-copy'] },
];

function writeStatus(status) {
  mkdirSync(DEST_ROOT, { recursive: true });
  writeFileSync(join(DEST_ROOT, 'last-run.json'), JSON.stringify(status, null, 2));
}

function gitCommit() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function hasRclone() {
  return spawnSync('rclone', ['version'], { shell, stdio: 'ignore' }).status === 0;
}

async function main() {
  const key = loadKey({ create: process.argv.includes('--init-key') });
  const run = runName();
  const started = Date.now();
  const tmp = mkdtempSync(join(tmpdir(), 'nowopen-db-backup-'));
  const runDir = join(DEST_ROOT, run);
  const files = [];

  try {
    for (const dump of DUMPS) {
      const plain = join(tmp, `${dump.name}.sql`);
      process.stdout.write(`dumping ${dump.name}…\n`);
      // The CLI creates a short-lived login role per dump, and connecting with
      // it right away intermittently fails ("failed to connect as temp role",
      // seen twice on 2026-11-29). Retried, not treated as a failed backup.
      for (let attempt = 1; ; attempt += 1) {
        try {
          execFileSync('supabase', ['db', 'dump', '--linked', ...dump.args, '-f', plain], {
            shell,
            stdio: ['ignore', 'ignore', 'pipe'],
            maxBuffer: 64 * 1024 * 1024,
          });
          break;
        } catch (error) {
          const stderr = String(error?.stderr ?? '');
          if (attempt >= 3 || !/temp role|Failed to connect|connection refused|timeout/i.test(stderr)) throw error;
          process.stdout.write(`  ${dump.name}: connection failed (attempt ${attempt}), retrying in 20 s\n`);
          await new Promise((r) => setTimeout(r, 20_000));
        }
      }
      const bytes = statSync(plain).size;
      // pg_dump writes a header even for an empty database; a data dump this
      // small means the dump failed, not that the directory is empty.
      if (dump.name === 'data' && bytes < 100_000) throw new Error(`data dump is only ${bytes} bytes`);
      mkdirSync(runDir, { recursive: true });
      const enc = join(runDir, `${dump.name}.sql.gz.enc`);
      await encryptFile(plain, enc, key);
      files.push({
        name: `${dump.name}.sql.gz.enc`,
        plain_bytes: bytes,
        plain_sha256: await sha256File(plain),
        encrypted_bytes: statSync(enc).size,
      });
      rmSync(plain, { force: true });
    }

    const manifest = {
      format: 'NOBK1',
      run,
      created_at: new Date().toISOString(),
      project_ref: 'wvayqqfqqocwjripugnb',
      repo_commit: gitCommit(),
      duration_s: Math.round((Date.now() - started) / 1000),
      files,
    };
    writeFileSync(join(runDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

    let offsite = 'not configured';
    if (OFFSITE) {
      if (!hasRclone()) offsite = 'failed: rclone is not installed';
      else {
        const r = spawnSync('rclone', ['copy', runDir, `${OFFSITE}/${run}`], { shell, encoding: 'utf8' });
        offsite = r.status === 0 ? `copied to ${OFFSITE}/${run}` : `failed: rclone exit ${r.status}`;
      }
    }

    const existing = existsSync(DEST_ROOT) ? readdirSync(DEST_ROOT) : [];
    const pruned = selectForDeletion(existing);
    for (const name of pruned) rmSync(join(DEST_ROOT, name), { recursive: true, force: true });

    writeStatus({ ok: true, at: manifest.created_at, run, dest: runDir, offsite, pruned, files });
    process.stdout.write(`backup ${run}: ${files.map((f) => `${f.name} ${(f.encrypted_bytes / 1e6).toFixed(1)} MB`).join(', ')}; off-site: ${offsite}\n`);
    if (offsite.startsWith('failed')) process.exitCode = 2;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeStatus({ ok: false, at: new Date().toISOString(), run, error: message.slice(0, 500) });
    rmSync(runDir, { recursive: true, force: true });
    throw error;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`backup failed: ${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
});
