/*
 * Template Bank: copy exactly the files the catalogue lists into a clean
 * folder, ready for upload to the `template-bank` bucket.
 *
 *   node scripts/template-bank/stage.cjs <converted dir> <stage dir>
 *   npx supabase --experimental storage cp -r <stage dir>/preview ss:///template-bank/preview --linked
 *   (and the same for art/ and layers/)
 *
 * Only listed designs (and their card backs) go up, so a board the
 * fidelity check refused never reaches storage, and nothing in the bucket is
 * without a catalogue entry. Uploading a file again overwrites it in place.
 * Fails if any listed file is missing, before anything is copied.
 */
const fs = require('fs');
const path = require('path');

const [from, to] = process.argv.slice(2);
if (!from || !to) { console.error('usage: stage.cjs <converted dir> <stage dir>'); process.exit(2); }
const data = fs.readFileSync(path.resolve(__dirname, '../../src/lib/create/templateBankData.ts'), 'utf8');
const rows = [...data.matchAll(/^ {2}(\{.*\}),$/gm)].map((m) => JSON.parse(m[1]));
const ids = rows.flatMap((r) => [r.id, ...(r.sides ?? [])]);
const textures = fs.readdirSync(path.join(from, 'art'));
const files = ids.flatMap((id) => [`preview/${id}.webp`, `layers/${id}.json`, ...textures.filter((f) => new RegExp(`^${id}-t\\d+\\.webp$`).test(f)).map((f) => `art/${f}`)]);
const missing = files.filter((f) => !fs.existsSync(path.join(from, f)));
if (missing.length) { console.error(`missing: ${missing.join(', ')}`); process.exit(1); }
fs.rmSync(to, { recursive: true, force: true });
let bytes = 0;
for (const f of files) {
  fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true });
  fs.copyFileSync(path.join(from, f), path.join(to, f));
  bytes += fs.statSync(path.join(to, f)).size;
}
console.log(`staged ${files.length} files for ${rows.length} designs (${ids.length} boards), ${(bytes / 1048576).toFixed(1)} MB`);
