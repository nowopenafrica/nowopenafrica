/**
 * Why each held-back upload fails, check by check, after the structural
 * repairs and under a look of its own scheme.
 *
 *   npx vite-node scripts/templates/diagnose-uploads.ts <rows.json> [key...]
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { codeEntries, entryFromRow, normaliseRow, type TemplateRow } from '../../src/lib/create/templateCatalogue';
import { registerUploadedDeliverable } from '../../src/lib/design/deliverables';
import { PALETTES } from '../../src/lib/design/palettes';
import { layoutFailures, PLAN, repair, repairLayout, SKIP } from './uploadLayout';

const [rowsPath, ...only] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(rowsPath, 'utf8')) as TemplateRow[];
const taken = new Set(codeEntries().map((e) => e.template.key));
const dump: unknown[] = [];
for (const row of rows) {
  if (SKIP[row.key] || !PLAN[row.key] || (only.length && !only.includes(row.key))) continue;
  const read = entryFromRow(normaliseRow(row), taken);
  if (!read.ok) { console.log(row.key, 'UNREADABLE', read.why); continue; }
  const [subcategory, name, prefer] = PLAN[row.key];
  registerUploadedDeliverable(row.key, { category: row.category as never, name, subcategory, ...(row.format ? { format: row.format } : {}) } as never);
  const base = { ...read.entry.template, direction: 'contemporary' as const, sample: { headline: 'What you are announcing' }, subcategory };
  const changes: string[] = [];
  const first = repair(base, row.format ?? null);
  let tpl = first.tpl;
  changes.push(...first.changes);
  tpl = repairLayout(tpl, row.format ?? null, subcategory, changes);
  const palette = PALETTES.find((p) => p.scheme === tpl.scheme)!.key;
  const fails = layoutFailures({ ...tpl, look: { palette, type: prefer[0] } }, row.format ?? null)
    .filter((f) => !f.startsWith('C13') && !f.includes('under '));
  dump.push({ key: row.key, format: row.format, clean: fails.length === 0, fails, look: { palette, type: prefer[0] }, shapes: tpl.shapes, slots: tpl.slots, sample: tpl.sample, original: { shapes: read.entry.template.shapes, slots: read.entry.template.slots } });
  console.log(`\n## ${row.key} (${row.format}, ${tpl.scheme}) ${fails.length ? '' : 'CLEAN'} ${changes.join('; ')}`);
  for (const f of [...new Set(fails)]) console.log('  ' + f.slice(0, 170));
  if (process.env.DUMP) {
    for (const s of tpl.slots) console.log(`    ${s.role.padEnd(9)} x${s.x.toFixed(3)} y${s.y.toFixed(3)} w${s.w.toFixed(3)} size${(s.size ?? 0).toFixed(3)} ${s.fromBottom ? 'FB' : '  '} ${s.align ?? ''} ${s.on ? 'on:' + s.on : ''} ${s.tracking ? 'tr' + s.tracking : ''}`);
    for (const s of tpl.shapes ?? []) console.log('     shape ' + JSON.stringify(s).replace(/(\d\.\d{3})\d+/g, '$1'));
  }
}
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(dump));
