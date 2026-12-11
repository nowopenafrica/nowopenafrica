/**
 * Writes the Creative Atlas master data to importable files.
 *
 *   npx vite-node scripts/atlas/export-atlas.ts
 *
 * Run after any edit under src/lib/atlas; src/lib/atlas/exportData.test.ts
 * fails while the committed files are out of date.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPORT_FILES, atlasJson, seedSql, typesCsv } from '../../src/lib/atlas/exportData';
import { counts } from '../../src/lib/atlas/atlas';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const write = (rel: string, body: string) => {
  const p = join(ROOT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, body, 'utf8');
  console.log(`wrote ${rel} (${Math.round(body.length / 1024)} KB)`);
};

write(EXPORT_FILES.json, atlasJson());
write(EXPORT_FILES.csv, typesCsv());
write(EXPORT_FILES.sql, seedSql());
console.log(JSON.stringify(counts()));
