#!/usr/bin/env node
// Trace every motion template into editable scene files (see
// src/motion/sceneTrace.ts). Used by export-create-kit.mjs; on its own:
//
//   node scripts/motion/trace-scenes.mjs [out-dir] [template-id ...]
//
// Starts Vite's dev server and traces in headless Chromium, because tracing
// needs a real 2D canvas. Needs Playwright (as render-thumbs.mjs does).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Scenes for every size of the given templates (all when `ids` is empty). */
export async function traceAll(ids = []) {
  const require = createRequire(import.meta.url);
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    throw new Error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  }
  const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0 } });
  await server.listen();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(new URL('/src/motion/engine.ts', server.resolvedUrls.local[0]).href);
    const scenes = await page.evaluate(async (ids) => {
      const { TEMPLATES } = await import('/src/motion/templates/index.ts');
      const { traceTemplate } = await import('/src/motion/sceneTrace.ts');
      await document.fonts.ready;
      const list = ids.length ? ids : TEMPLATES.map((t) => t.id);
      return list.flatMap((id) => traceTemplate(id));
    }, ids);
    if (errors.length) throw new Error(`Tracing failed: ${errors.join('; ')}`);
    return scenes;
  } finally {
    await browser.close();
    await server.close();
  }
}

/** Write scenes as <out>/<templateId>/<size>.scene.json plus <out>/index.json. */
export function writeScenes(out, scenes) {
  const index = {};
  for (const s of scenes) {
    mkdirSync(join(out, s.templateId), { recursive: true });
    const file = `${s.templateId}/${s.size}.scene.json`;
    writeFileSync(join(out, file), JSON.stringify(s));
    (index[s.templateId] ??= {})[s.size] = { file, layers: s.layers.length, width: s.width, height: s.height, duration: s.duration };
  }
  writeFileSync(join(out, 'index.json'), JSON.stringify({ format: 'nowopen.motion-scene', version: 1, templates: index }, null, 2));
  return index;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out = join(ROOT, 'exports/scenes'), ...ids] = process.argv.slice(2);
  const scenes = await traceAll(ids);
  const index = writeScenes(out, scenes);
  console.log(`${scenes.length} scenes for ${Object.keys(index).length} templates written to ${out}`);
}
