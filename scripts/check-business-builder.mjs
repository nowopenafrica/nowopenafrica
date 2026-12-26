#!/usr/bin/env node
// Behaviour checks for the AI Business Builder migration.
//
// Usage:  node scripts/check-business-builder.mjs            (after the migration is applied)
//         node scripts/check-business-builder.mjs --dry-run  (runs the migration body first)
//
// SAFE TO RUN: scripts/check-business-builder.sql is one transaction ending in
// ROLLBACK. With --dry-run the migration's own BEGIN/COMMIT are stripped and its
// body runs inside that same transaction, so it is rolled back too. Talks to the
// linked project (production) through `supabase db query --linked`.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
// Applied in this order; --dry-run runs them all inside the rolled-back transaction.
const MIGRATIONS = [
  'supabase/migrations/20261225173500_ai_business_builder.sql',
  'supabase/migrations/20261225210000_ai_business_builder_stage2.sql',
  'supabase/migrations/20261225230000_ai_business_builder_stage3.sql',
  'supabase/migrations/20261225233000_ai_business_builder_stage4.sql',
  'supabase/migrations/20261226130000_ai_business_builder_media.sql',
];
const CHECKS = 'scripts/check-business-builder.sql';
const dry = process.argv.includes('--dry-run');

let file = CHECKS;
if (dry) {
  const body = MIGRATIONS.map((f) => readFileSync(join(ROOT, f), 'utf8')
    .replace(/^BEGIN;\s*$/m, '')
    .replace(/^COMMIT;\s*$/m, '')).join('\n');
  const checks = readFileSync(join(ROOT, CHECKS), 'utf8');
  const marker = '-- (--dry-run inserts the migration body here)';
  if (!checks.includes(marker)) throw new Error('dry-run marker missing from checks file');
  if (/^\s*COMMIT\s*;/im.test(checks)) throw new Error('checks file must never COMMIT');
  const dir = mkdtempSync(join(tmpdir(), 'business-builder-check-'));
  file = join(dir, 'dry-run.sql');
  writeFileSync(file, checks.replace(marker, () => body)); // a function: the SQL contains $' patterns
}

const result = spawnSync(`npx supabase db query --linked -f "${file}"`, {
  cwd: ROOT, shell: true, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
});
const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
const passed = output.match(/"checks_passed":\s*"([^"]*)"/);
if (/ERROR|assert/i.test(output) || result.status !== 0 || !passed) {
  console.error('FAILED. Output follows.\n');
  console.error(output.trim());
  process.exit(1);
}
const names = passed[1].split(', ').filter(Boolean);
for (const n of names) console.log(`ok: ${n}`);
console.log(`\n${names.length} checks passed${dry ? ' (dry run: migration rolled back)' : ''}.`);
