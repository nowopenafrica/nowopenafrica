// Validates the Motion Graphics Bible and generates everything derived from it.
//
//   node scripts/motion/build.mjs           validate + write outputs
//   node scripts/motion/build.mjs --check   validate only (CI); exit 1 on errors
//
// Source of truth: src/data/motion/{taxonomy,dimensions,examples}.ts
// Outputs:
//   supabase/migrations/20240706000100_seed_motion_taxonomy.sql  (idempotent upsert)
//   scripts/sql/apply_all_migrations.sql                          (motion sections refreshed)
//   docs/motion-bible/MOTION_BIBLE.md                             (human-readable Bible)
//   docs/motion-bible/COVERAGE.md + coverage.json                 (real counts and gaps)
//   docs/motion-bible/motion-taxonomy.json                        (full export)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCatalogue } from '../../src/data/motion/catalogue.ts';
import { FAMILIES, TERM_SYNONYMS } from '../../src/data/motion/taxonomy.ts';
import {
  APPLICATIONS, FORM_FIELDS, INDUSTRIES, OUTPUT_FORMATS, REQUEST_FORMS, SPEC_PRESETS, STYLES, TECHNIQUES, slugify,
} from '../../src/data/motion/dimensions.ts';
import { CLASSIFICATION_EXAMPLES } from '../../src/data/motion/examples.ts';
import { classifyMotionRequest } from '../../src/lib/motionClassifier.ts';
import { TEMPLATES } from '../../src/motion/templates/index.ts';
import { shapeOf, sizesOf } from '../../src/motion/engine.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHECK_ONLY = process.argv.includes('--check');
const cat = buildCatalogue(FAMILIES);

// ---------------------------------------------------------------------------
// 1. Validate
// ---------------------------------------------------------------------------
const errors = [...cat.problems];
const warnings = [];
const dupes = (list, key, label) => {
  const seen = new Map();
  for (const x of list) seen.set(key(x), (seen.get(key(x)) ?? 0) + 1);
  for (const [k, n] of seen) if (n > 1) errors.push(`Duplicate ${label}: ${k}`);
};
dupes(cat.families, (f) => f.id, 'family id');
dupes(cat.categories, (c) => c.id, 'category id');
dupes(cat.subcategories, (s) => s.id, 'subcategory id');
dupes(cat.deliverables, (d) => d.id, 'deliverable id');
dupes(cat.deliverables, (d) => d.name.toLowerCase(), 'deliverable name');
dupes(SPEC_PRESETS, (s) => s.id, 'spec preset id');
dupes(FORM_FIELDS, (f) => f.id, 'form field id');
dupes(REQUEST_FORMS, (f) => f.id, 'request form id');
dupes(STYLES, (s) => s.id, 'style id');
dupes(TECHNIQUES, (t) => t.id, 'technique id');

const specIds = new Set(SPEC_PRESETS.map((s) => s.id));
const formIds = new Set(REQUEST_FORMS.map((f) => f.id));
const appIds = new Set(APPLICATIONS.map((a) => a.id));
const indIds = new Set(INDUSTRIES.map((i) => i.id));
const fieldIds = new Set(FORM_FIELDS.map((f) => f.id));
const fmtIds = new Set(OUTPUT_FORMATS.map((f) => f.id));

for (const s of SPEC_PRESETS) for (const f of s.formats) if (!fmtIds.has(f)) errors.push(`Spec ${s.id}: unknown format ${f}`);
for (const f of REQUEST_FORMS) {
  for (const id of [...f.required, ...f.optional]) if (!fieldIds.has(id)) errors.push(`Form ${f.id}: unknown field ${id}`);
  const both = f.required.filter((x) => f.optional.includes(x));
  if (both.length) errors.push(`Form ${f.id}: fields both required and optional: ${both.join(', ')}`);
  if (f.required.length > 6) warnings.push(`Form ${f.id} asks for ${f.required.length} required fields; keep the brief short.`);
}
for (const fam of cat.families) for (const i of FAMILIES.find((f) => f.short === fam.id).industries) if (!indIds.has(i)) errors.push(`Family ${fam.id}: unknown industry ${i}`);

for (const d of cat.deliverables) {
  for (const s of d.specs) if (!specIds.has(s)) errors.push(`${d.id}: unknown spec ${s}`);
  if (!formIds.has(d.form)) errors.push(`${d.id}: unknown form ${d.form}`);
  for (const a of d.apps) if (!appIds.has(a)) errors.push(`${d.id}: unknown application ${a}`);
  if (d.customerFacing && !d.specs.length && d.mode !== 'package') warnings.push(`${d.id}: no specification preset`);
  // Static products must not be classified as motion deliverables.
  if (/\b(print|printed|vinyl|flex)\b/i.test(d.name)) errors.push(`${d.id}: looks like a static print deliverable`);
  if (d.name !== d.name.trim() || /\s{2,}/.test(d.name)) errors.push(`${d.id}: stray whitespace in name`);
}
// Near-duplicates: same words once "Animated" and plurals are ignored.
{
  const norm = (n) => slugify(n.replace(/\banimated\b/gi, '')).replace(/s\b/g, '');
  const m = new Map();
  for (const d of cat.deliverables) m.set(norm(d.name), [...(m.get(norm(d.name)) ?? []), d.id]);
  for (const ids of m.values()) if (ids.length > 1) warnings.push(`Near-duplicate deliverables (check they are truly different placements): ${ids.join(' | ')}`);
}
const allIds = cat.deliverables.map((d) => d.id).concat(cat.categories.map((c) => c.id), cat.subcategories.map((s) => s.id), cat.families.map((f) => f.id));
for (const ex of CLASSIFICATION_EXAMPLES) {
  if (ex.expect && !allIds.some((id) => id === ex.expect || id.startsWith(ex.expect + '.'))) errors.push(`Example "${ex.request}": expected ${ex.expect} does not exist`);
}

// Classifier run (real results, reported below).
const exampleResults = CLASSIFICATION_EXAMPLES.map((ex) => {
  const r = classifyMotionRequest(ex.request);
  const got = r.top?.deliverable.id ?? '';
  const ok = r.status === (ex.status ?? 'classified') && (ex.status === 'static_request' || got === ex.expect || got.startsWith(ex.expect));
  return { ...ex, got, gotStatus: r.status, ok, confidence: Number(r.confidence.toFixed(2)) };
});
const failedExamples = exampleResults.filter((e) => !e.ok);

// Templates must point at real, customer-facing deliverables and match their spec.
const delivById = new Map(cat.deliverables.map((d) => [d.id, d]));
dupes(TEMPLATES, (t) => t.id, 'template id');
for (const t of TEMPLATES) {
  for (const id of [t.deliverableId, ...t.alsoFits]) {
    const d = delivById.get(id);
    if (!d) errors.push(`Template ${t.id}: unknown deliverable ${id}`);
    else if (!d.customerFacing) errors.push(`Template ${t.id}: ${id} is not customer-facing`);
  }
  // Every size a template offers is checked against its own spec, at every
  // length the customer can choose.
  const lengths = t.durations ?? [t.duration];
  if (t.durations && !t.durations.includes(t.duration)) errors.push(`Template ${t.id}: default length ${t.duration}s is not one of its choices`);
  const sizes = sizesOf(t);
  dupes(sizes, (z) => z.key, `size in template ${t.id}`);
  if (t.sizes && (t.sizes[0].width !== t.width || t.sizes[0].height !== t.height || t.sizes[0].specId !== t.specId)) errors.push(`Template ${t.id}: width/height/specId must match its first size`);
  for (const z of sizes) {
    const spec = SPEC_PRESETS.find((s) => s.id === z.specId);
    const at = sizes.length > 1 ? ` (${z.key})` : '';
    if (!spec) {
      errors.push(`Template ${t.id}${at}: unknown spec ${z.specId}`);
      continue;
    }
    if (shapeOf(z.width, z.height) !== z.key) errors.push(`Template ${t.id}${at}: ${z.width}x${z.height} is not ${z.key}`);
    if (spec.width && (spec.width !== z.width || spec.height !== z.height)) errors.push(`Template ${t.id}${at}: ${z.width}x${z.height} does not match ${spec.id} ${spec.width}x${spec.height}`);
    for (const len of lengths)
      if (spec.durationSec && (len < spec.durationSec[0] || len > spec.durationSec[1])) errors.push(`Template ${t.id}${at}: ${len}s outside ${spec.id} range ${spec.durationSec.join('–')}s`);
    if (!spec.fps.includes(t.fps)) warnings.push(`Template ${t.id}${at}: ${t.fps} fps is not listed for ${spec.id}`);
    if (spec.loop === 'required' && !t.loop) errors.push(`Template ${t.id}${at}: ${spec.id} requires a loop`);
    if (spec.audio === 'not_allowed' && t.fields.some((f) => f.type === 'video')) errors.push(`Template ${t.id}${at}: ${spec.id} does not allow audio but the template can carry clip sound`);
  }
  const primary = delivById.get(t.deliverableId);
  if (primary && !sizes.some((z) => primary.specs.includes(z.specId))) warnings.push(`Template ${t.id}: none of its sizes is one of ${t.deliverableId}'s usual specs`);
  if (t.posterTime > Math.min(...lengths)) errors.push(`Template ${t.id}: poster time after the end`);
  if (!existsSync(join(ROOT, `public/motion/thumbs/${t.id}.jpg`))) warnings.push(`Template ${t.id}: no thumbnail; run node scripts/motion/render-thumbs.mjs`);
  dupes(t.fields, (f) => f.key, `field in template ${t.id}`);
  for (const f of t.fields) if (!['image', 'video'].includes(f.type) && f.default === undefined) errors.push(`Template ${t.id}: field ${f.key} has no default`);
}
for (const f of failedExamples) errors.push(`Classifier: "${f.request}" → ${f.gotStatus} ${f.got} (expected ${f.status ?? 'classified'} ${f.expect})`);

for (const w of warnings) console.warn('warn ', w);
for (const e of errors) console.error('ERROR', e);
console.log(`\n${errors.length} errors, ${warnings.length} warnings`);
if (errors.length) process.exit(1);
if (CHECK_ONLY) process.exit(0);

// ---------------------------------------------------------------------------
// 2. SQL seed
// ---------------------------------------------------------------------------
const q = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.length ? `ARRAY[${v.map(q).join(', ')}]` : `'{}'`;
  if (typeof v === 'object') return `${q(JSON.stringify(v))}::jsonb`;
  return `'${String(v).replace(/'/g, "''")}'`;
};
const numArr = (a) => (a.length ? `ARRAY[${a.join(', ')}]::numeric[]` : `'{}'::numeric[]`);
const textArr = (a) => (a.length ? `ARRAY[${a.map(q).join(', ')}]::text[]` : `'{}'::text[]`);

function upsert(table, cols, rows, conflict = ['id'], keep = []) {
  if (!rows.length) return '';
  const updates = cols.filter((c) => !conflict.includes(c) && !keep.includes(c)).map((c) => `${c} = EXCLUDED.${c}`);
  const hasUpdatedAt = !['motion_search_synonyms'].includes(table) && !table.endsWith('_specs') && !table.endsWith('_applications') && !table.endsWith('_industries') && !table.endsWith('_form_fields') && !table.endsWith('_components');
  const set = updates.length ? `DO UPDATE SET ${updates.join(', ')}${hasUpdatedAt ? ', updated_at = now()' : ''}` : 'DO NOTHING';
  return `INSERT INTO ${table} (${cols.join(', ')}) VALUES\n${rows.map((r) => `  (${r.join(', ')})`).join(',\n')}\nON CONFLICT (${conflict.join(', ')}) ${set};\n`;
}
// Link tables: replace only the rows the seed owns (source = 'seed'), keep admin edits.
function replaceSeedLinks(table, keyCol, keys, cols, rows) {
  return `DELETE FROM ${table} WHERE source = 'seed' AND ${keyCol} IN (${keys.map(q).join(', ')});\n` +
    upsert(table, [...cols, 'source'], rows.map((r) => [...r, `'seed'`]), cols.slice(0, 2));
}

const famInd = [];
for (const f of FAMILIES) for (const i of f.industries) famInd.push([q(f.short), q(i)]);

const sql = [
  `/*\n  # Seed: Motion Graphics Bible\n\n  GENERATED by scripts/motion/build.mjs from the data in src/data/motion — do not edit by hand.\n  Safe to re-run: rows are upserted by their stable IDs. Link rows created by\n  this seed carry source = 'seed' and are refreshed; rows added by admins are\n  kept. Deliverable descriptions are never overwritten.\n\n  Counts: ${cat.families.length} families, ${cat.categories.length} categories, ${cat.subcategories.length} subcategories, ${cat.deliverables.length} deliverables,\n  ${SPEC_PRESETS.length} spec presets, ${REQUEST_FORMS.length} request forms, ${CLASSIFICATION_EXAMPLES.length} classification examples.\n*/\n`,
  'BEGIN;\n',
  upsert('motion_families', ['id', 'code', 'name', 'description', 'customer_facing', 'sort'],
    cat.families.map((f) => [q(f.id), q(f.code), q(f.name), q(f.description), q(f.customerFacing), q(f.sort)])),
  upsert('motion_categories', ['id', 'family_id', 'name', 'description', 'synonyms', 'related_static', 'attributes', 'added_beyond_brief', 'sort'],
    cat.categories.map((c) => [q(c.id), q(c.familyId), q(c.name), q(c.description), textArr(c.synonyms), textArr(c.relatedStatic), q(c.attributes), q(c.added), q(c.sort)])),
  upsert('motion_subcategories', ['id', 'family_id', 'category_id', 'name', 'description', 'synonyms', 'related_static', 'added_beyond_brief', 'sort'],
    cat.subcategories.map((s) => [q(s.id), q(s.familyId), q(s.categoryId), q(s.name), q(s.description), textArr(s.synonyms), textArr(s.relatedStatic), q(s.added), q(s.sort)])),
  upsert('motion_form_fields', ['id', 'label', 'field_type', 'help', 'options'],
    FORM_FIELDS.map((f) => [q(f.id), q(f.label), q(f.type), q(f.help ?? null), textArr(f.options ?? [])])),
  upsert('motion_request_forms', ['id', 'name'], REQUEST_FORMS.map((f) => [q(f.id), q(f.name)])),
  replaceSeedLinks('motion_request_form_fields', 'form_id', REQUEST_FORMS.map((f) => f.id), ['form_id', 'field_id', 'required', 'sort'],
    REQUEST_FORMS.flatMap((f) => [...f.required.map((x, i) => [q(f.id), q(x), 'true', q(i)]), ...f.optional.map((x, i) => [q(f.id), q(x), 'false', q(100 + i)])])),
  upsert('motion_output_formats', ['id', 'name', 'kind', 'supported_now', 'notes'],
    OUTPUT_FORMATS.map((f) => [q(f.id), q(f.name), q(f.kind), q(f.supportedNow), q(f.notes)])),
  upsert('motion_spec_presets', ['id', 'name', 'orientation', 'aspect', 'width', 'height', 'fps', 'duration_min', 'duration_max', 'loop_policy', 'audio_policy', 'formats', 'source', 'safe_zone', 'notes'],
    SPEC_PRESETS.map((s) => [q(s.id), q(s.name), q(s.orientation), q(s.aspect), q(s.width), q(s.height), numArr(s.fps), q(s.durationSec?.[0] ?? null), q(s.durationSec?.[1] ?? null), q(s.loop), q(s.audio), textArr(s.formats), q(s.source), q(s.safeZone ?? null), q(s.notes)])),
  upsert('motion_styles', ['id', 'name', 'description'], STYLES.map((s) => [q(s.id), q(s.name), q(s.description)])),
  upsert('motion_techniques', ['id', 'name', 'technique_group', 'description'], TECHNIQUES.map((t) => [q(t.id), q(t.name), q(t.group), q(t.description || null)])),
  upsert('motion_applications', ['id', 'name', 'description'], APPLICATIONS.map((a) => [q(a.id), q(a.name), q(a.description)])),
  upsert('motion_industries', ['id', 'name', 'description'], INDUSTRIES.map((a) => [q(a.id), q(a.name), q(a.description)])),
  replaceSeedLinks('motion_family_industries', 'family_id', cat.families.map((f) => f.id), ['family_id', 'industry_id'], famInd),
  upsert('motion_deliverables',
    ['id', 'family_id', 'category_id', 'subcategory_id', 'name', 'path', 'synonyms', 'context_synonyms', 'related_static', 'form_id', 'delivery_mode', 'duration_sec', 'note', 'added_beyond_brief', 'customer_facing', 'sort'],
    cat.deliverables.map((d) => [q(d.id), q(d.familyId), q(d.categoryId), q(d.subcategoryId), q(d.name), textArr(d.path), textArr(d.synonyms), textArr(d.contextSynonyms), textArr(d.relatedStatic), q(d.form), q(d.mode), q(d.durationSec), q(d.note), q(d.added), q(d.customerFacing), q(d.sort)])),
  replaceSeedLinks('motion_deliverable_specs', 'deliverable_id', cat.deliverables.map((d) => d.id), ['deliverable_id', 'spec_id', 'sort'],
    cat.deliverables.flatMap((d) => d.specs.map((s, i) => [q(d.id), q(s), q(i)]))),
  replaceSeedLinks('motion_deliverable_applications', 'deliverable_id', cat.deliverables.map((d) => d.id), ['deliverable_id', 'application_id'],
    cat.deliverables.flatMap((d) => d.apps.map((a) => [q(d.id), q(a)]))),
  replaceSeedLinks('motion_package_components', 'package_id', [...new Set(cat.packageLinks.map((l) => l.packageId))], ['package_id', 'component_id', 'sort'],
    cat.packageLinks.map((l) => [q(l.packageId), q(l.componentId), q(l.sort)])),
  `DELETE FROM motion_search_synonyms WHERE source = 'seed';\n`,
  upsert('motion_search_synonyms', ['group_id', 'term', 'source'], TERM_SYNONYMS.flatMap((g, gi) => g.map((t) => [q(gi + 1), q(t), `'seed'`])), ['group_id', 'term']),
  // Templates: metadata is refreshed from code; status, quality score and
  // pricing are admin decisions and are never overwritten after the first insert.
  upsert('motion_templates',
    ['slug', 'deliverable_id', 'title', 'description', 'kind', 'spec_id', 'width', 'height', 'fps', 'duration_sec', 'editable_elements', 'source_document', 'licence', 'preview_url', 'thumbnail_url', 'status'],
    TEMPLATES.map((t) => [q(t.id), q(t.deliverableId), q(t.name), q(t.description), q('native'), q(t.specId), q(t.width), q(t.height), q(t.fps), q(t.duration), q(t.fields.length),
      q({ engine: 'nowopen-canvas', template: t.id, version: 2, loop: t.loop, alsoFits: t.alsoFits, fields: t.fields.map((f) => ({ key: f.key, type: f.type })),
        sizes: sizesOf(t).map((z) => ({ key: z.key, specId: z.specId, width: z.width, height: z.height })), durations: t.durations ?? [t.duration] }),
      q(t.fields.some((f) => f.type === 'video')
        ? { fonts: 'system fonts only (Inter/Helvetica/Arial, Georgia)', music: 'none added; the customer’s clip sound only', footage: 'supplied by the customer', images: 'supplied by the customer' }
        : { fonts: 'system fonts only (Inter/Helvetica/Arial, Georgia)', music: 'none (silent)', footage: 'none', images: 'supplied by the customer' }),
      // The preview is the live player in Template Studio; the thumbnail is
      // rendered by scripts/motion/render-thumbs.mjs.
      q(`/motion/templates/${t.id}`), q(existsSync(join(ROOT, `public/motion/thumbs/${t.id}.jpg`)) ? `/motion/thumbs/${t.id}.jpg` : null),
      q('in_review')]),
    ['slug'], ['status']),
  upsert('motion_classification_examples', ['id', 'request', 'expected_id', 'expected_status', 'note'],
    CLASSIFICATION_EXAMPLES.map((e) => [q(slugify(e.request).slice(0, 80)), q(e.request), q(e.expect), q(e.status ?? 'classified'), q(e.note ?? null)])),
  'COMMIT;\n',
].join('\n');

const SEED = '20240706000100_seed_motion_taxonomy.sql';
// The chatbot (a Deno edge function) gets a generated list of templates so it
// can point people at the right one without importing app code.
writeFileSync(join(ROOT, 'supabase/functions/chatbot/motionTemplates.ts'),
  `// GENERATED by scripts/motion/build.mjs from src/motion/templates. Do not edit by hand.\n` +
  `export const MOTION_TEMPLATES: { id: string; name: string; duration: number; durations: number[]; size: string; sizes: string[]; usesVideo: boolean; deliverables: string[] }[] = ${JSON.stringify(
    TEMPLATES.map((t) => ({ id: t.id, name: t.name, duration: t.duration, durations: t.durations ?? [t.duration], size: `${t.width}x${t.height}`, sizes: sizesOf(t).map((z) => `${z.width}x${z.height}`), usesVideo: t.fields.some((f) => f.type === 'video'), deliverables: [t.deliverableId, ...t.alsoFits] })), null, 2)};\n`);
const SCHEMA = '20240706000000_motion_taxonomy.sql';
writeFileSync(join(ROOT, 'supabase/migrations', SEED), sql);

// Refresh the motion sections of the combined script.
{
  const p = join(ROOT, 'scripts/sql/apply_all_migrations.sql');
  let all = readFileSync(p, 'utf8');
  const start = '-- ============ BEGIN MOTION GRAPHICS BIBLE ============';
  const end = '-- ============ END MOTION GRAPHICS BIBLE ============';
  const i = all.indexOf(start);
  if (i >= 0) all = all.slice(0, i).trimEnd() + '\n' + all.slice(all.indexOf(end) + end.length).trimStart();
  const block = `${start}\n-- ============ ${SCHEMA} ============\n${readFileSync(join(ROOT, 'supabase/migrations', SCHEMA), 'utf8')}\n-- ============ ${SEED} ============\n${sql}\n${end}\n`;
  writeFileSync(p, all.trimEnd() + '\n\n' + block);
}

// ---------------------------------------------------------------------------
// 3. Documents
// ---------------------------------------------------------------------------
const out = join(ROOT, 'docs/motion-bible');
mkdirSync(out, { recursive: true });

// Covered = a passing example names this exact deliverable (same rule as the SQL coverage view).
const coveredByExample = (id) => exampleResults.some((e) => e.ok && e.expect === id);
const MODE = { template: 'template', commissioned: 'commissioned', pre_rendered: 'pre-rendered', asset: 'asset', package: 'package' };
const specName = (id) => SPEC_PRESETS.find((s) => s.id === id)?.name ?? id;
const formName = (id) => REQUEST_FORMS.find((f) => f.id === id)?.name ?? id;
const added = cat.deliverables.filter((d) => d.added);

const count = {
  families: cat.families.length,
  categories: cat.categories.length,
  subcategories: cat.subcategories.length,
  deliverables: cat.deliverables.length,
  customerFacingDeliverables: cat.deliverables.filter((d) => d.customerFacing).length,
  productionAssets: cat.deliverables.filter((d) => !d.customerFacing).length,
  addedBeyondBrief: added.length,
  specPresets: SPEC_PRESETS.length,
  outputFormats: OUTPUT_FORMATS.length,
  outputFormatsSupportedNow: OUTPUT_FORMATS.filter((f) => f.supportedNow).length,
  requestForms: REQUEST_FORMS.length,
  formFields: FORM_FIELDS.length,
  styles: STYLES.length,
  techniques: TECHNIQUES.length,
  applications: APPLICATIONS.length,
  industries: INDUSTRIES.length,
  synonymsOnDeliverables: cat.deliverables.reduce((n, d) => n + d.synonyms.length, 0),
  synonymsOnCategories: cat.categories.reduce((n, c) => n + c.synonyms.length, 0) + cat.subcategories.reduce((n, s) => n + s.synonyms.length, 0),
  termSynonymGroups: TERM_SYNONYMS.length,
  termSynonyms: TERM_SYNONYMS.flat().length,
  classificationExamples: CLASSIFICATION_EXAMPLES.length,
  classificationExamplesPassing: exampleResults.filter((e) => e.ok).length,
  packageLinks: cat.packageLinks.length,
  deliverablesWithSpecs: cat.deliverables.filter((d) => d.specs.length).length,
  deliverablesWithForm: cat.deliverables.filter((d) => formIds.has(d.form)).length,
  deliverablesWithOwnSynonyms: cat.deliverables.filter((d) => d.synonyms.length).length,
  deliverablesWithAnySynonyms: cat.deliverables.filter((d) => d.synonyms.length || d.contextSynonyms.length).length,
  deliverablesWithDescription: 0,
  deliverablesWithAiExample: cat.deliverables.filter((d) => coveredByExample(d.id)).length,
  templatesMapped: TEMPLATES.length,
  deliverablesWithTemplate: cat.deliverables.filter((d) => TEMPLATES.some((t) => t.deliverableId === d.id || t.alsoFits.includes(d.id))).length,
  templatesPublished: 0,
};
const byMode = Object.fromEntries(Object.keys(MODE).map((m) => [m, cat.deliverables.filter((d) => d.mode === m).length]));

writeFileSync(join(out, 'motion-taxonomy.json'), JSON.stringify({
  generatedBy: 'scripts/motion/build.mjs', counts: count, families: cat.families, categories: cat.categories, subcategories: cat.subcategories,
  deliverables: cat.deliverables, packageLinks: cat.packageLinks, specPresets: SPEC_PRESETS, outputFormats: OUTPUT_FORMATS, styles: STYLES,
  techniques: TECHNIQUES, applications: APPLICATIONS, industries: INDUSTRIES, formFields: FORM_FIELDS, requestForms: REQUEST_FORMS,
  termSynonyms: TERM_SYNONYMS, classificationExamples: CLASSIFICATION_EXAMPLES,
}, null, 1));

// --- The Bible ---
const md = [];
md.push('# NowOpen Create — Motion Graphics Bible', '');
md.push('_Generated from `src/data/motion/*.ts` by `scripts/motion/build.mjs`. Edit the data, not this file._', '');
md.push('## How to read it', '');
md.push('Every entry is a **creative deliverable** a client actually commissions, classified by what is made and where it runs. How it looks and moves, and how it is produced, are separate layers that attach to any compatible deliverable:', '');
md.push('| Layer | Question | Example |', '|---|---|---|');
md.push('| 1. Deliverable | What is being created? | Social Media → Instagram → Stories → Countdown Story |');
md.push('| 2. Direction & motion | How should it look and move? | Luxury · Cinematic · Light Sweep · Ease Out |');
md.push('| 3. Production spec | How must it be produced and delivered? | 9:16 · 1080×1920 · 15 s · 30 fps · MP4 |', '');
md.push('Production modes:', '');
md.push('- **template**: can become a native, editable NowOpen Create template.');
md.push('- **commissioned**: needs a professional production. Templates can cover parts of it.');
md.push('- **pre-rendered**: specialised work (3D, anamorphic, projection), delivered rendered with limited editing.');
md.push('- **asset**: a reusable transition, overlay, background or element used inside other projects.');
md.push('- **package**: a set of deliverables that share one identity.', '');
md.push('A **+** marks a deliverable added beyond the original brief because real commissioning needs it.', '');
md.push('## Summary', '');
md.push('| | Count |', '|---|---:|');
for (const [k, v] of Object.entries({ Families: count.families, Categories: count.categories, Subcategories: count.subcategories, Deliverables: count.deliverables, 'Customer-facing deliverables': count.customerFacingDeliverables, 'Production assets': count.productionAssets, 'Added beyond the brief': count.addedBeyondBrief, 'Specification presets': count.specPresets, 'Request forms': count.requestForms, Styles: count.styles, Techniques: count.techniques })) md.push(`| ${k} | ${v} |`);
md.push('');

md.push('## Layer 1: Deliverables', '');
for (const f of cat.families) {
  const fam = FAMILIES.find((x) => x.short === f.id);
  const n = cat.deliverables.filter((d) => d.familyId === f.id).length;
  md.push(`### ${f.code}. ${f.name} (${n})`, '', f.description, '');
  if (!f.customerFacing) md.push('_Internal production asset catalogue: used inside other projects, not usually sold on its own._', '');
  for (const c of cat.categories.filter((x) => x.familyId === f.id)) {
    md.push(`#### ${c.added ? '+' : ''}${c.name}`, '', c.description, '');
    if (c.relatedStatic.length) md.push(`Not motion: ${c.relatedStatic.join('; ')}. These are static design deliverables.`, '');
    if (Object.keys(c.attributes).length) md.push(Object.entries(c.attributes).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(' · '), '');
    const list = (ds) => ds.forEach((d) => md.push(`- ${d.added ? '+' : ''}**${d.name}** · ${MODE[d.mode]} · ${d.specs.map(specName).join(', ') || 'spec per job'} · brief: ${formName(d.form)}${d.durationSec ? ` · exactly ${d.durationSec} s` : ''}${d.synonyms.length ? ` · also: ${d.synonyms.join(', ')}` : ''}${d.note ? ` · _${d.note}_` : ''}`));
    list(cat.deliverables.filter((d) => d.categoryId === c.id && !d.subcategoryId));
    for (const s of cat.subcategories.filter((x) => x.categoryId === c.id)) {
      md.push('', `**${s.name}**`, '');
      list(cat.deliverables.filter((d) => d.subcategoryId === s.id));
    }
    md.push('');
  }
  void fam;
}

md.push('### Package contents', '');
for (const pid of [...new Set(cat.packageLinks.map((l) => l.packageId))]) {
  const p = cat.deliverables.find((d) => d.id === pid);
  md.push(`- **${p.name}**: ${cat.packageLinks.filter((l) => l.packageId === pid).map((l) => cat.deliverables.find((d) => d.id === l.componentId).name).join(', ')}`);
}
md.push('');

md.push('## Layer 2: Direction and motion', '', '### Design styles', '');
for (const s of STYLES) md.push(`- **${s.name}**: ${s.description}`);
md.push('', '### Motion techniques', '');
for (const g of ['text', 'object', 'visual-effect', 'transition', 'behaviour']) md.push(`- **${g}**: ${TECHNIQUES.filter((t) => t.group === g).map((t) => t.name).join(', ')}`);
md.push('');

md.push('## Layer 3: Production specifications', '');
md.push('Only **industry standard** presets are fixed. Platform guidelines change, and screen owners, broadcasters and venues set their own specs, so those presets are starting points to confirm per job.', '');
md.push('| Preset | Size | Aspect | fps | Typical length | Loop | Audio | Formats | Source |', '|---|---|---|---|---|---|---|---|---|');
for (const s of SPEC_PRESETS) md.push(`| ${s.name} | ${s.width ? `${s.width}×${s.height ?? 'auto'}` : 'per job'} | ${s.aspect} | ${s.fps.join(', ') || '—'} | ${s.durationSec ? `${s.durationSec[0]}–${s.durationSec[1]} s` : 'per job'} | ${s.loop} | ${s.audio.replace('_', ' ')} | ${s.formats.join(', ')} | ${s.source.replace(/_/g, ' ')} |`);
md.push('', '### Output formats', '');
md.push('No format can be rendered by NowOpen Create today: there is no render or export pipeline in this codebase yet. The list says what each deliverable needs once that pipeline exists.', '');
for (const f of OUTPUT_FORMATS) md.push(`- **${f.name}**: ${f.notes}`);
md.push('');

md.push('## Where it runs, and who it is for', '', `Applications: ${APPLICATIONS.map((a) => a.name).join(', ')}.`, '', `Industries: ${INDUSTRIES.map((a) => a.name).join(', ')}.`, '');

md.push('## Briefing forms', '', 'Each deliverable has one form. The form asks only its required fields first; the rest are optional and can be skipped. A brief can be sent with technical specs left blank.', '');
for (const f of REQUEST_FORMS) {
  const lbl = (id) => FORM_FIELDS.find((x) => x.id === id).label;
  md.push(`- **${f.name}**: required: ${f.required.map(lbl).join(', ')}. Optional: ${f.optional.map(lbl).join(', ')}.`);
}
md.push('');

md.push('## Request intelligence', '');
md.push('`src/lib/motionClassifier.ts` maps plain-language requests to deliverables in this catalogue and nothing else. It returns the match, a confidence, alternatives, the brief fields still missing, the relevant spec presets, and one clarifying question when a request could mean static or animated work ("I need a billboard design").', '');
md.push('### Equivalent terms', '');
for (const g of TERM_SYNONYMS) md.push(`- ${g.join(' = ')}`);
md.push('', '### Classification examples (tested)', '');
md.push('| Request | Result | Confidence |', '|---|---|---:|');
for (const e of exampleResults) {
  const d = cat.deliverables.find((x) => x.id === e.got);
  md.push(`| ${e.request} | ${e.gotStatus === 'classified' ? d.path.join(' → ') : e.gotStatus === 'needs_clarification' ? `asks: static or animated? (best guess ${d?.name})` : 'static design request, not motion'} | ${e.confidence} |`);
}
md.push('');
md.push('## Extending the Bible', '');
md.push('1. Add the deliverable to `src/data/motion/taxonomy.ts` in its category. Give it synonyms people actually use.');
md.push('2. If it needs a new size or brief, add a spec preset or form in `dimensions.ts`.');
md.push('3. Add at least one request to `examples.ts`.');
md.push('4. Run `node scripts/motion/build.mjs`. It refuses to write anything while there are errors.');
md.push('5. Apply the regenerated seed migration. Re-running it is safe.');
md.push('6. Never rename a deliverable to fix wording. Its ID would change. Add a synonym instead, or rename it in the database and keep the ID.');
writeFileSync(join(out, 'MOTION_BIBLE.md'), md.join('\n') + '\n');

// --- Coverage ---
const famRows = cat.families.map((f) => {
  const ds = cat.deliverables.filter((d) => d.familyId === f.id);
  const pct = (n) => `${Math.round((100 * n) / ds.length)}%`;
  return { family: `${f.code}. ${f.name}`, deliverables: ds.length, added: ds.filter((d) => d.added).length,
    specs: pct(ds.filter((d) => d.specs.length).length), form: pct(ds.filter((d) => formIds.has(d.form)).length),
    synonyms: pct(ds.filter((d) => d.synonyms.length || d.contextSynonyms.length).length),
    aiExample: pct(ds.filter((d) => coveredByExample(d.id)).length),
    modes: Object.entries(MODE).map(([m, label]) => [label, ds.filter((d) => d.mode === m).length]).filter(([, n]) => n).map(([l, n]) => `${n} ${l}`).join(', ') };
});
writeFileSync(join(out, 'coverage.json'), JSON.stringify({ counts: count, byMode, families: famRows, warnings, classifier: exampleResults }, null, 1));

const cov = [];
cov.push('# Motion Graphics Bible: coverage report', '', '_Generated by `scripts/motion/build.mjs`. Counts are computed from the data, not estimated._', '');
cov.push('## Totals', '', '| | Count |', '|---|---:|');
const label = { families: 'Families', categories: 'Categories', subcategories: 'Subcategories', deliverables: 'Deliverables', customerFacingDeliverables: '… customer-facing', productionAssets: '… production assets', addedBeyondBrief: '… added beyond the brief', specPresets: 'Specification presets', outputFormats: 'Output formats', outputFormatsSupportedNow: '… renderable today', requestForms: 'Request forms', formFields: 'Form fields', styles: 'Design styles', techniques: 'Motion techniques', applications: 'Applications', industries: 'Industries', synonymsOnDeliverables: 'Synonyms on deliverables', synonymsOnCategories: 'Synonyms on categories/subcategories', termSynonyms: `Equivalent-term synonyms (${count.termSynonymGroups} groups)`, classificationExamples: 'Classification examples', classificationExamplesPassing: '… passing the classifier', packageLinks: 'Package → component links', templatesMapped: 'Templates in the bank', deliverablesWithTemplate: 'Deliverables a template fits', templatesPublished: 'Templates published (status set by admins)' };
for (const [k, l] of Object.entries(label)) cov.push(`| ${l} | ${count[k]} |`);
cov.push('', '## Readiness per deliverable', '', '| Check | Deliverables | Of |', '|---|---:|---:|');
cov.push(`| Taxonomy entry created | ${count.deliverables} | ${count.deliverables} |`);
cov.push(`| Specification presets attached | ${count.deliverablesWithSpecs} | ${count.deliverables} |`);
cov.push(`| Request form configured | ${count.deliverablesWithForm} | ${count.deliverables} |`);
cov.push(`| Searchable synonyms (own or inherited) | ${count.deliverablesWithAnySynonyms} | ${count.deliverables} |`);
cov.push(`| … own synonyms | ${count.deliverablesWithOwnSynonyms} | ${count.deliverables} |`);
cov.push(`| Covered by an AI classification example | ${count.deliverablesWithAiExample} | ${count.deliverables} |`);
cov.push(`| Description written | ${count.deliverablesWithDescription} | ${count.deliverables} |`);
cov.push(`| A template fits (Template Studio) | ${count.deliverablesWithTemplate} | ${count.deliverables} |`);
cov.push(`| Template with thumbnail and live preview | ${cat.deliverables.filter((d) => TEMPLATES.some((t) => (t.deliverableId === d.id || t.alsoFits.includes(d.id)) && existsSync(join(ROOT, `public/motion/thumbs/${t.id}.jpg`)))).length} | ${count.deliverables} |`);
cov.push(`| Native editor compatible (verified) | 0 | ${count.deliverables} |`);
cov.push(`| Published | 0 | ${count.deliverables} |`);
cov.push('', 'Production modes: ' + Object.entries(byMode).map(([m, n]) => `${n} ${MODE[m]}`).join(', ') + '.', '');
cov.push('## By family', '', '| Family | Deliverables | Added | Specs | Form | Synonyms | AI example | Modes |', '|---|---:|---:|---:|---:|---:|---:|---|');
for (const r of famRows) cov.push(`| ${r.family} | ${r.deliverables} | ${r.added} | ${r.specs} | ${r.form} | ${r.synonyms} | ${r.aiExample} | ${r.modes} |`);
cov.push('', '## Deliverables added beyond the brief', '');
for (const d of added) cov.push(`- ${d.path.join(' → ')}`);
cov.push('', '## Known gaps', '');
cov.push('- **No timeline video editor.** The repository holds the NowOpen Africa marketplace. Templates are edited in Template Studio (`/motion/templates`): fill-in fields, colours and images, live preview, and in-browser export. There is no timeline, keyframing, multi-scene editing, audio or server rendering.');
cov.push(`- **${count.templatesMapped} templates in the bank, fitting ${count.deliverablesWithTemplate} deliverables.** They are seeded into \`motion_templates\` as \`in_review\`: each has a live preview (its Template Studio page) and a rendered thumbnail; an admin reviews it in Admin → Motion Bible, gives a quality score of 85 or more and publishes it.`);
cov.push('- **Export is real-time and silent.** A 10-second template takes about 10 seconds to export in the visible tab. MP4 where the browser can record it (recent Chrome, Edge, Safari), WebM otherwise. No transparent (alpha) video: the lower third exports on green or black.');
cov.push('- **Deliverable descriptions are not written.** Categories and families have descriptions; deliverables carry names, synonyms and notes only. Write descriptions in the admin or in the data. The seed never overwrites them.');
cov.push(`- **AI examples cover ${count.deliverablesWithAiExample} of ${count.deliverables} deliverables** directly. The classifier uses names and synonyms for the rest; add examples where real requests are misread.`);
cov.push('- **Specs marked platform guideline or media-owner defined must be confirmed per job.** No universal outdoor or broadcast spec is assumed.');
cov.push(`- **Output formats:** ${count.outputFormatsSupportedNow} of ${count.outputFormats} can be produced today (${OUTPUT_FORMATS.filter((f) => f.supportedNow).map((f) => f.name).join(', ')}), and only from Template Studio. Everything else is flagged \`supported_now = false\`.`);
cov.push('- **Localisation:** content is English. `motion_search_synonyms.locale` is in place for French, Portuguese, Swahili and other terms.');
if (warnings.length) { cov.push('', '## Validation warnings', ''); for (const w of warnings) cov.push(`- ${w}`); }
writeFileSync(join(out, 'COVERAGE.md'), cov.join('\n') + '\n');

console.log('Wrote', SEED, '+ apply_all_migrations.sql + docs/motion-bible/{MOTION_BIBLE.md,COVERAGE.md,coverage.json,motion-taxonomy.json}');
console.log(count);
