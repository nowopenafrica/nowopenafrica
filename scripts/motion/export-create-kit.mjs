#!/usr/bin/env node
// Build the NowOpen Create kit: everything another project (and another Claude
// Code session) needs to onboard the motion templates into a video editor.
//
//   node scripts/motion/export-create-kit.mjs           → exports/nowopen-create-kit/
//   node scripts/motion/export-create-kit.mjs --zip     → also exports/nowopen-create-kit.zip
//
// The kit is GENERATED: edit the sources (src/motion, scripts/motion/create-kit)
// and run this again. Nothing in it needs network access or credentials.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';
import { buildCatalogue } from '../../src/data/motion/catalogue.ts';
import { SPEC_PRESETS } from '../../src/data/motion/dimensions.ts';
import { TEMPLATES } from '../../src/motion/templates/index.ts';
import { AD_DESIGNS, AD_GROUPS, SHOWCASE_GROUPS } from '../../src/motion/ads/index.ts';
import { makeSheets } from './kit-sheets.mjs';
import { PRINT_DESIGNS } from '../../src/print/designs.ts';
import { sizesOf } from '../../src/motion/engine.ts';
import { describeTemplate } from '../../src/motion/editorAdapter.ts';
import { traceAll, writeScenes } from './trace-scenes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const KIT_SRC = join(ROOT, 'scripts/motion/create-kit');
const OUT = join(ROOT, 'exports/nowopen-create-kit');
const ZIP = process.argv.includes('--zip');

const sh = (cmd) => { try { return execSync(cmd, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; } };
const commit = sh('git rev-parse --short HEAD') ?? 'unknown';
const branch = sh('git rev-parse --abbrev-ref HEAD') ?? 'unknown';

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// 1. Source: engine, player, adapter and every template, same layout as src/motion.
mkdirSync(join(OUT, 'src/templates'), { recursive: true });
for (const f of ['engine.ts', 'player.ts', 'editorAdapter.ts', 'sceneTrace.ts']) cpSync(join(ROOT, 'src/motion', f), join(OUT, 'src', f));
for (const f of readdirSync(join(ROOT, 'src/motion/templates'))) if (f.endsWith('.ts')) cpSync(join(ROOT, 'src/motion/templates', f), join(OUT, 'src/templates', f));
// Launch-campaign designs (ten per industry): layouts and drawn products, in src/ads.
mkdirSync(join(OUT, 'src/ads'), { recursive: true });
for (const f of readdirSync(join(ROOT, 'src/motion/ads'))) if (f.endsWith('.ts')) cpSync(join(ROOT, 'src/motion/ads', f), join(OUT, 'src/ads', f));
// Print designs (static posters, flyers, billboards, banners): src/print, imports moved to the kit's layout.
mkdirSync(join(OUT, 'src/print'), { recursive: true });
for (const f of readdirSync(join(ROOT, 'src/print'))) if (f.endsWith('.ts'))
  writeFileSync(join(OUT, 'src/print', f), readFileSync(join(ROOT, 'src/print', f), 'utf8').replaceAll('../motion/ads/', '../ads/').replaceAll('../motion/templates/', '../templates/').replaceAll('../motion/engine.ts', '../engine.ts'));
writeFileSync(join(OUT, 'src/index.ts'), `// Public entry of the kit.\nexport * from './engine.ts';\nexport * from './player.ts';\nexport * from './editorAdapter.ts';\nexport * from './sceneTrace.ts';\nexport { TEMPLATES, templateById, templatesFor } from './templates/index.ts';\nexport { AD_DESIGNS, AD_GROUPS, SHOWCASE_GROUPS } from './ads/index.ts';\n// Print designs are static print deliverables, not motion templates.\nexport { PRINT_DESIGNS, printDesignById, printDefaults, drawPrint, paperSize, KIND_LABEL } from './print/designs.ts';\nexport { PAPERS, DPI_CHOICES, DEFAULT_BLEED_MM, printPixels, safeMarginMm } from './print/sizes.ts';\nexport { jpegPdf, pngWithDpi } from './print/pdf.ts';\n`);

// 1b. Editable scenes: one layer map per template and size (scenes/<id>/<size>.scene.json).
const scenes = await traceAll();
const sceneIndex = writeScenes(join(OUT, 'scenes'), scenes);

// 2. Manifest: machine-readable description of every template.
const cat = buildCatalogue();
const deliverable = new Map(cat.deliverables.map((d) => [d.id, d]));
const dl = (id) => { const d = deliverable.get(id); return { id, name: d?.name ?? id, path: d?.path ?? null }; };
const GROUPS = [
  // Launch campaigns: ten designs per industry, fictional placeholder brands.
  ...SHOWCASE_GROUPS.map((g) => [`Product showcase: ${g.archetype.name}`, (t) => g.ids.includes(t.id)]),
  ...AD_GROUPS.map((g) => [`Launch campaigns: ${g.industry.label}`, (t) => g.ids.includes(t.id)]),
  // Photo-driven templates go in their own groups before "Animated", which is
  // for templates that need no customer media at all.
  ['Product showcase & e-commerce', (t) => /^product\.(e-commerce|retail-and-in-store-displays)|^product\.product-advertising\.(product-benefits-animation|product-comparison|product-reveal)/.test(t.deliverableId)],
  ['Photo & clip collages', (t) => /^photo\.frames-layouts-and-reveals\.(polaroid|filmstrip)/.test(t.deliverableId)],
  // Sector groups: every template for these deliverables, footage or not.
  ['Weddings & birthdays', (t) => /wedding|birthday|anniversary|celebration-announcement/.test(t.deliverableId)],
  // Hotels before restaurants: both use the food-and-hospitality deliverables.
  ['Hotels & hospitality', (t) => ['hotel-room-showcase', 'hotel-weekend-offer', 'hotel-lobby-screen', 'hotel-guest-book', 'hotel-travel-ad'].includes(t.id)],
  ['Travel & tourism', (t) => /^lifestyle\.travel-and-tourism\./.test(t.deliverableId)],
  // The catalogue has no logistics family: these serve general deliverables.
  ['Logistics & transport', (t) => ['delivery-steps', 'logistics-company-promo', 'delivery-coverage', 'logistics-in-numbers', 'departure-board'].includes(t.id)],
  ['Restaurants & food', (t) => /^lifestyle\.food-and-hospitality/.test(t.deliverableId)],
  ['Events & celebrations', (t) => /^events\./.test(t.deliverableId) && !/graduation/.test(t.deliverableId)],
  ['Church & faith', (t) => /^faith\./.test(t.deliverableId)],
  ['Real estate', (t) => /^property\./.test(t.deliverableId)],
  ['Schools & education', (t) => /^education\.education\.|graduation/.test(t.deliverableId)],
  ['Salons & beauty', (t) => [t.deliverableId, ...t.alsoFits].some((id) => /^lifestyle\.beauty\./.test(id))],
  ['Fashion', (t) => /^lifestyle\.fashion\.|fashion-photo-montage/.test(t.deliverableId)],
  ['Services', (t) => /service-explainer|animated-service-promotion|service-promotion-story|service-introduction/.test(t.deliverableId)],
  // The catalogue has no health or fitness families: these templates serve
  // general social and screen deliverables, so they are grouped by id.
  ['Healthcare', (t) => ['clinic-services-promo', 'hospital-info-screen', 'meet-the-doctor', 'health-tips-countdown', 'health-awareness-ad'].includes(t.id)],
  ['Gyms & fitness', (t) => ['gym-membership-promo', 'gym-class-timetable', 'workout-of-the-day', 'fitness-challenge'].includes(t.id)],
  ['Animated (no footage)', (t) => !t.fields.some((f) => f.type === 'video')],
  ['Industry advertising', (t) => /^(lifestyle|property|education\.education|faith\.other-religious-and-community-institutions\.fundraising|product\.industry-specific|tech\.app-and-software-motion\.digital-platform|public\.public-information)/.test(t.deliverableId)],
  ['Business & brand', (t) => /^(corporate|product\.product-advertising|social\.youtube\.animated-end-screen|social\.linkedin\.animated-professional)/.test(t.deliverableId)],
  ['Multi-clip layouts', (t) => t.fields.filter((f) => f.type === 'video').length > 1],
  ['Social video', () => true],
];
const groupOf = (t) => GROUPS.find(([, test]) => test(t))[0];

const templates = TEMPLATES.map((t) => {
  const s = describeTemplate(t);
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    group: groupOf(t),
    kind: s.usesVideo ? 'video' : 'animated',
    clipSlots: s.slots.filter((x) => x.kind === 'video').length,
    deliverable: dl(t.deliverableId),
    alsoFits: t.alsoFits.map(dl),
    sizes: sizesOf(t).map((z) => ({ ...z, thumbnail: `thumbs/${t.id}--${z.key}.jpg`, scene: sceneIndex[t.id]?.[z.key] ? `scenes/${sceneIndex[t.id][z.key].file}` : null })),
    durations: s.durations,
    defaultDuration: s.defaultDuration,
    fps: t.fps,
    loop: t.loop,
    posterTime: t.posterTime,
    timedClips: Boolean(t.clipTime),
    slots: s.slots,
    fields: s.fields,
    source: AD_DESIGNS.some((a) => a.id === t.id) ? 'src/ads/index.ts' : `src/templates/${readdirSync(join(ROOT, 'src/motion/templates')).find((f) => readFileSync(join(ROOT, 'src/motion/templates', f), 'utf8').includes(`id: '${t.id}'`))}`,
  };
});
const usedSpecs = new Set(templates.flatMap((t) => t.sizes.map((z) => z.specId)));
mkdirSync(join(OUT, 'manifest'), { recursive: true });
const meta = { generatedFrom: { repo: 'nowopenafrica/nowopenafrica', branch, commit }, generatedAt: new Date().toISOString(), count: templates.length };
writeFileSync(join(OUT, 'manifest/templates.json'), JSON.stringify({ ...meta, templates }, null, 2));
writeFileSync(join(OUT, 'manifest/specs.json'), JSON.stringify(SPEC_PRESETS.filter((s) => usedSpecs.has(s.id)), null, 2));
cpSync(join(KIT_SRC, 'templates.schema.json'), join(OUT, 'manifest/templates.schema.json'));
cpSync(join(KIT_SRC, 'scene.schema.json'), join(OUT, 'manifest/scene.schema.json'));
// Print designs: a separate list. They are print deliverables, not motion templates.
const printNames = new Map(cat.deliverables.map((d) => [d.id, d.name]));
writeFileSync(join(OUT, 'manifest/print-designs.json'), JSON.stringify({ ...meta, count: PRINT_DESIGNS.length, note: 'Static print designs (not motion content). Sizes: ISO 216 A-series, or custom sizes typed by the customer from their printer or media owner. Output: PNG (with dpi) and a one-page RGB PDF with bleed; no CMYK conversion, no crop marks.', designs: PRINT_DESIGNS.map((p) => ({ id: p.id, name: p.name, description: p.description, industry: p.industry.id, kind: p.kind, staticOf: { id: p.staticOf, name: printNames.get(p.staticOf) }, papers: p.papers, orientation: p.orientation, animatedTemplate: p.id, fields: p.fields })) }, null, 2));
// The same list as a spreadsheet, for reviewing and bulk-importing rows.
const csv = (x) => `"${String(x ?? '').replaceAll('"', '""')}"`;
const rows = [['id', 'name', 'group', 'kind', 'deliverable_id', 'deliverable', 'sizes', 'durations', 'default_duration', 'fps', 'loop', 'clip_slots', 'image_slots', 'fields', 'source']];
for (const t of templates) rows.push([t.id, t.name, t.group, t.kind, t.deliverable.id, t.deliverable.name, t.sizes.map((z) => `${z.key}:${z.width}x${z.height}:${z.specId}`).join(' '), t.durations.join(' '), t.defaultDuration, t.fps, t.loop, t.clipSlots, t.slots.filter((x) => x.kind === 'image').map((x) => x.key).join(' '), t.fields.map((f) => f.key).join(' '), t.source]);
writeFileSync(join(OUT, 'manifest/templates.csv'), rows.map((r) => r.map(csv).join(',')).join('\n') + '\n');

// 3. Thumbnails: one per size, plus the default.
mkdirSync(join(OUT, 'thumbs'), { recursive: true });
const thumbs = join(ROOT, 'public/motion/thumbs');
let missing = 0;
for (const t of templates) for (const z of t.sizes) {
  const f = `${t.id}--${z.key}.jpg`;
  // Single-size templates have only <id>.jpg; ship it under the per-size name.
  const src = [f, `${t.id}.jpg`].map((x) => join(thumbs, x)).find((x) => existsSync(x));
  if (src) cpSync(src, join(OUT, 'thumbs', f));
  else missing++;
}

// 4. Standalone demo page (open demo/index.html, no server needed).
const video = templates.filter((t) => t.kind === 'video').length;
writeFileSync(join(KIT_SRC, '.names.json'), JSON.stringify(Object.fromEntries(templates.flatMap((t) => [t.deliverable, ...t.alsoFits].map((d) => [d.id, d.name])))));
const bundle = await build({ entryPoints: [join(KIT_SRC, 'demo-entry.ts')], bundle: true, format: 'iife', minify: true, write: false, loader: { '.json': 'json' } });
rmSync(join(KIT_SRC, '.names.json'));
const page = readFileSync(join(KIT_SRC, 'demo.html'), 'utf8')
  .replaceAll('{{TOTAL}}', String(templates.length))
  .replaceAll('{{VIDEO}}', String(video))
  .replaceAll('{{ANIMATED}}', String(templates.length - video))
  .replace('/*BUNDLE*/', () => bundle.outputFiles[0].text.replaceAll('</script', '<\\/script'));
mkdirSync(join(OUT, 'demo'), { recursive: true });
writeFileSync(join(OUT, 'demo/index.html'), page);

// 5. Docs, examples, package files.
for (const f of readdirSync(KIT_SRC)) {
  if (f.endsWith('.md')) cpSync(join(KIT_SRC, f), join(OUT, f));
}
cpSync(join(KIT_SRC, 'examples'), join(OUT, 'examples'), { recursive: true });
cpSync(join(KIT_SRC, 'package.json'), join(OUT, 'package.json'));
cpSync(join(KIT_SRC, 'tsconfig.json'), join(OUT, 'tsconfig.json'));

// 6. CATALOGUE.md, generated from the manifest.
const md = [`# Template catalogue`, '', `GENERATED from \`manifest/templates.json\` (${templates.length} templates, commit ${commit}). Do not edit by hand.`, ''];
for (const [g] of GROUPS) {
  const list = templates.filter((t) => t.group === g);
  if (!list.length) continue;
  md.push(`## ${g} (${list.length})`, '', '| Template | Sizes | Lengths | Media | Built for |', '|---|---|---|---|---|');
  for (const t of list) {
    const media = [t.clipSlots ? `${t.clipSlots} clip${t.clipSlots > 1 ? 's' : ''}` : null, ...t.slots.filter((x) => x.kind === 'image').map((x) => x.key)].filter(Boolean).join(', ') || 'none';
    md.push(`| **${t.name}** \`${t.id}\` | ${t.sizes.map((z) => `${z.label || z.key} (${z.width}×${z.height})`).join('<br>')} | ${t.durations.join(' / ')} s | ${media} | ${t.deliverable.name} |`);
  }
  md.push('');
}
md.push('## Previews', '');
for (const t of templates) md.push(`**${t.name}** \`${t.id}\` — ${t.description}`, '', t.sizes.map((z) => `<img src="${z.thumbnail}" alt="${t.name}, ${z.key}" height="120">`).join(' '), '');
writeFileSync(join(OUT, 'CATALOGUE.md'), md.join('\n'));

// 7. Contact sheets: one image per group, from the kit's own thumbnails.
const slug = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const groupList = GROUPS.map(([g]) => ({ g, list: templates.filter((t) => t.group === g) })).filter((x) => x.list.length);
mkdirSync(join(OUT, 'sheets'), { recursive: true });
await makeSheets(join(OUT, 'sheets'), groupList.map(({ g, list }) => ({
  file: `${slug(g)}.jpg`,
  title: g,
  items: list.map((t) => ({ id: t.id, name: t.name, thumb: join(OUT, t.sizes[0].thumbnail) })),
})));

// 8. PRINT_CATALOGUE.md: the print designs, kept apart from the motion catalogue.
const pmd = ['# Print design catalogue', '', `GENERATED from \`manifest/print-designs.json\` (${PRINT_DESIGNS.length} print designs, commit ${commit}). Do not edit by hand.`, '', 'Print designs are **static print deliverables, not motion content**. They are not in `manifest/templates.json` and must not be counted as templates. Read `PRINT.md`. Each preview below is the finished frame of the animated design with the same id; the print version is drawn by the same layout at print size with bleed.', ''];
const byIndustry = new Map();
for (const p of PRINT_DESIGNS) (byIndustry.get(p.industry.label) ?? byIndustry.set(p.industry.label, []).get(p.industry.label)).push(p);
for (const [label, list] of byIndustry) {
  pmd.push(`## ${label} (${list.length})`, '', '| Design | Static product | Sizes | Static product of (catalogue) |', '|---|---|---|---|');
  for (const p of list) pmd.push(`| <img src="thumbs/${p.id}--${templates.find((t) => t.id === p.id).sizes[0].key}.jpg" height="90"><br>**${p.name}** \`${p.id}\` | ${p.kind} | ${p.papers === 'custom' ? 'Customer types the size (from their printer or media owner)' : `${p.papers.join(', ')} (${p.orientation})`} | ${printNames.get(p.staticOf)} |`);
  pmd.push('');
}
writeFileSync(join(OUT, 'PRINT_CATALOGUE.md'), pmd.join('\n'));

// 9. START_HERE.md: the handoff page, with numbers counted from this build.
const scenesCount = scenes.length;
const startHere = [
  '# Start here: onboarding the NowOpen motion templates',
  '',
  `GENERATED by \`npm run motion:kit\` (commit ${commit}, branch ${branch}). Do not edit by hand; edit \`scripts/motion/create-kit/\` and regenerate.`,
  '',
  'This folder is everything needed to bring NowOpen\'s motion and video templates into **NowOpen Create**, the video editor: the template code, a manifest, thumbnails, editable scene files, a demo, contact sheets and the docs. Give the whole folder (or `nowopen-create-kit.zip`) to the developer or Claude Code session doing the work, and point them at this page.',
  '',
  '## What is in this build',
  '',
  'Counted from the files in this folder, not estimated. In the product, always count rows in `motion_templates` instead of using these numbers.',
  '',
  '| | |',
  '|---|---|',
  `| Motion templates | ${templates.length} (${video} use the customer\'s video, ${templates.length - video} animated only) |`,
  `| Template groups | ${groupList.length} |`,
  `| Sizes (platform specs) | ${usedSpecs.size} |`,
  `| Editable scene files | ${scenesCount} (one per template size) |`,
  `| Thumbnails | ${templates.reduce((n, t) => n + t.sizes.length, 0) - missing} of ${templates.reduce((n, t) => n + t.sizes.length, 0)} |`,
  `| Print designs (separate, not motion) | ${PRINT_DESIGNS.length} |`,
  '',
  '## Read in this order',
  '',
  '1. `CLAUDE.md`: the ground rules from the product owner (security, real counts, no invented categories or formats, print is not motion).',
  '2. `README.md`: what each file and folder is.',
  '3. `ONBOARDING.md`: the step-by-step plan for the Create codebase.',
  '4. `INTEGRATION.md`: the API (player, editor adapter, rendering, export).',
  '5. `SCENES.md`: the editable layer files, for click-to-edit and layer tracks.',
  '6. `PRINT.md`: the print designs, if Create will offer print.',
  '7. `QA.md`: what to check before anything reaches customers.',
  '8. `CATALOGUE.md`, `PRINT_CATALOGUE.md` and `sheets/`: what every template looks like.',
  '',
  '## Groups',
  '',
  '| Group | Templates | Contact sheet |',
  '|---|---|---|',
  ...groupList.map(({ g, list }) => `| ${g} | ${list.length} | [sheets/${slug(g)}.jpg](sheets/${slug(g)}.jpg) |`),
  '',
  '## Onboarding plan',
  '',
  'Each phase ends with a check. Details are in `ONBOARDING.md`.',
  '',
  '| Phase | Work | Done when |',
  '|---|---|---|',
  '| 0. Bring in | Copy the kit into the Create repo. | `npx tsc -p <kit>/tsconfig.json` passes inside Create. |',
  '| 1. Map the editor | Write `docs/motion-templates-integration.md`: timeline storage, item types, preview renderer, export pipeline and formats, media library, Supabase auth. | The note answers every question in ONBOARDING §1. |',
  '| 2. Timeline item | Add a `motion-template` item that stores a `TemplateInstance` and draws with the player. | A template plays in the preview, scrubs and loops as its manifest says. |',
  '| 3. Template browser | Build it from `manifest/templates.json` (groups, thumbnails, sizes). Show only rows with `status = \'published\'` in `motion_templates`, read with the user\'s session under RLS. | Counts in the UI come from a database count; unpublished templates are hidden from customers. |',
  '| 4. Inspector | Generate controls from each template\'s fields and slots; media slots take assets from Create\'s media library by ID. | Every field edits the preview live; customer media stays referenced by asset ID. |',
  '| 5. Export | Render frames through Create\'s own export path. | Only formats that pipeline really produces are offered; an exported file plays at the template\'s size and length. |',
  '| 6. Click-to-edit (optional) | Use `scenes/` to map on-screen text and media to fields and slots. | Clicking a headline focuses its field; layer tracks match the scene file. Scenes are never used to render. |',
  '| 7. Print (optional, separate) | A separate print browser and PNG/PDF export from `src/print`. | Print designs never appear in the motion browser or motion counts. |',
  '| 8. QA and publish | Work through `QA.md`; an admin publishes rows in `motion_templates`. | QA signed off; templates appear for customers only after publishing. |',
  '',
  '## Sign-off checklist',
  '',
  '- [ ] Kit compiles in Create; `demo/index.html` plays every template with no console errors.',
  '- [ ] No service-role key or other privileged credential in client code; template status read under RLS.',
  '- [ ] All template counts shown in the product come from database queries.',
  '- [ ] Export offers only formats the pipeline produces.',
  '- [ ] Billboard and screen sizes come from the screen owner per job; no universal outdoor spec is presented.',
  '- [ ] Print designs are kept apart from motion templates (browser, counts, database).',
  '- [ ] Brands and words in templates are placeholders; customers replace them. No real brand names are added.',
  '- [ ] Rating and review fields stay empty unless the customer types real figures.',
  '- [ ] Regulated industries keep their small print visible (banks, telecoms, cars, pharmacies, airlines, hospitals, insurance, real estate developers, jewellers, appliance sellers).',
  '- [ ] Any change made inside Create to kit files is recorded in `KIT_CHANGES.md`.',
  '',
];
writeFileSync(join(OUT, 'START_HERE.md'), startHere.join('\n'));

writeFileSync(join(OUT, 'VERSION.json'), JSON.stringify({ ...meta, templates: templates.length, video, animated: templates.length - video, scenes: scenes.length, thumbnailsMissing: missing }, null, 2));

if (ZIP) {
  rmSync(`${OUT}.zip`, { force: true });
  execSync(`cd ${JSON.stringify(dirname(OUT))} && zip -qr nowopen-create-kit.zip nowopen-create-kit`);
}

console.log(`Kit written to exports/nowopen-create-kit: ${templates.length} templates (${video} video, ${templates.length - video} animated), ${usedSpecs.size} specs, ${scenes.length} scenes${missing ? `, ${missing} thumbnails MISSING` : ''}${ZIP ? ', zipped' : ''}.`);
