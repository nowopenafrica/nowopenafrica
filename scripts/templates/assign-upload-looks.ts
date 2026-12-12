/**
 * Give the uploaded templates (the Creative System import, design_templates)
 * a look, a need and a customer-facing name, so the Create page lists them.
 *
 *   npx vite-node scripts/templates/assign-upload-looks.ts <rows.json> <out.json>
 *
 * <rows.json> is the published rows as read from the table. Every look is
 * found by search and kept only if lib/design/lookAudit passes it: the same
 * suite every hand-made look passes (five sizes, every style, 60 remixes,
 * 33 brand palettes). Palettes are spread so the set is not one colour.
 * Writes the plan; the SQL that applies it is made from the plan, reviewed,
 * and run by hand.
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { codeEntries, entryFromRow, normaliseRow, type TemplateRow } from '../../src/lib/create/templateCatalogue';
import { PALETTES } from '../../src/lib/design/palettes';
import { lookFailures } from '../../src/lib/design/lookAudit';
import type { Look } from '../../src/lib/design/look';
import { DESIGN_TEMPLATES, type DesignTemplate } from '../../src/lib/designTemplates';
import { registerUploadedDeliverable } from '../../src/lib/design/deliverables';
import { directionOverflow, distinctnessIssues } from '../../src/lib/design/composition';
import { EXTRA, HOLD, layoutFailures, PAIRINGS, PLAN, repair, repairLayout, SKIP, type Sample } from './uploadLayout';

const [rowsPath, outPath] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(rowsPath, 'utf8')) as TemplateRow[];
const taken = new Set(codeEntries().map((e) => e.template.key));
const used = new Map<string, number>();
const plan: { key: string; id: string; format: string | null; subcategory: string; name: string; look: Look; was: string; repairs: string[]; shapes: unknown; slots: unknown; direction: string; sample: Sample }[] = [];
const problems: string[] = [];

for (const row of rows) {
  if (SKIP[row.key]) continue;
  const p = PLAN[row.key];
  if (!p) { problems.push(`${row.key}: not in the plan`); continue; }
  const read = entryFromRow(normaliseRow(row), taken);
  if (!read.ok) { problems.push(`${row.key}: ${read.why}`); continue; }
  if (HOLD[row.key]) { problems.push(`${row.key}: ${HOLD[row.key]}; not listed`); continue; }
  const extra = EXTRA[row.key];
  if (!extra) { problems.push(`${row.key}: no direction or sample copy written; not listed`); continue; }
  const base = { ...read.entry.template, direction: extra.direction as DesignTemplate['direction'], sample: extra.sample };
  const repaired = repair(base, row.format ?? null);
  const [subcategory, name, prefer] = p;
  /* Layout repairs read the product: the Instagram crop band applies to feed posts only. */
  const tpl = repairLayout(repaired.tpl, row.format ?? null, subcategory, repaired.changes);
  registerUploadedDeliverable(row.key, { category: row.category as never, name, subcategory, ...(row.format ? { format: row.format } : {}) } as never);
  const layout = layoutFailures({ ...tpl, subcategory, look: { palette: 'paper-ink', type: prefer[0] } }, row.format ?? null);
  if (layout.length) { problems.push(`${row.key}: layout: ${layout.join(' | ')}`); continue; }
  const pairings = [...prefer, ...PAIRINGS.filter((x) => !prefer.includes(x))];
  /* Least-used palettes of the template's scheme first, so the set spreads. */
  const palettes = PALETTES.filter((x) => x.scheme === tpl.scheme)
    .sort((a, b) => (used.get(a.key) ?? 0) - (used.get(b.key) ?? 0) || a.key.localeCompare(b.key));
  let found: Look | null = null;
  outer: for (const type of pairings.slice(0, 3)) {
    for (const pal of palettes) {
      const look: Look = { palette: pal.key, type };
      if (lookFailures({ ...tpl, look }, { remixes: 20 }).length === 0) { found = look; break outer; }
    }
  }
  if (!found) { problems.push(`${row.key}: no look passes the audit`); continue; }
  used.set(found.palette, (used.get(found.palette) ?? 0) + 1);
  plan.push({
    key: row.key, id: row.id, format: row.format ?? null, subcategory, name, look: found, was: row.label,
    repairs: repaired.changes, shapes: tpl.shapes, slots: tpl.slots, direction: extra.direction, sample: extra.sample,
  });
  console.log(`${row.key} -> ${subcategory} "${name}" ${found.palette}/${found.type}${repaired.changes.length ? `  [${repaired.changes.join('; ')}]` : ''}`);
}

/*
 * The planned set against itself and the code catalogue: C13 sees one upload
 * at a time, so two uploads that share a layout would both pass it. Accept
 * greedily, most useful first, and hold back any that sits too close to one
 * already accepted (or overfills a direction in its product).
 */
const FIRST = ['t28-verified-quote', 't05-carousel-cover', 't05-carousel-slide', 'c1-leaderboard'];
const rank = (k: string) => (FIRST.includes(k) ? FIRST.indexOf(k) : FIRST.length);
{
  const rowsByKey = new Map(rows.map((r) => [r.key, r]));
  const accepted: DesignTemplate[] = [];
  const kept: typeof plan = [];
  for (const p of [...plan].sort((a, b) => rank(a.key) - rank(b.key))) {
    const read = entryFromRow(normaliseRow(rowsByKey.get(p.key)!), taken);
    if (!read.ok) throw new Error(p.key);
    const t = { ...read.entry.template, shapes: p.shapes, slots: p.slots, direction: p.direction, sample: p.sample, subcategory: p.subcategory, look: p.look } as DesignTemplate;
    const all = [...DESIGN_TEMPLATES, ...accepted, t];
    const clash = distinctnessIssues(all).find((i) => i.a === t.key || i.b === t.key);
    const over = directionOverflow(all).find((o) => o.keys.includes(t.key));
    if (clash) { problems.push(`${t.key}: too close to ${clash.a === t.key ? clash.b : clash.a} in ${clash.subcategory} (distance ${clash.distance}); not listed`); continue; }
    if (over) { problems.push(`${t.key}: ${over.direction} would appear ${over.keys.length} times in ${over.subcategory}; not listed`); continue; }
    accepted.push(t); kept.push(p);
  }
  plan.splice(0, plan.length, ...kept);
}

writeFileSync(outPath, JSON.stringify({ plan, skipped: SKIP, problems }, null, 2));
console.log(`\n${plan.length} planned, ${Object.keys(SKIP).length} skipped, ${problems.length} problems`);
for (const p of problems) console.log('PROBLEM', p);
