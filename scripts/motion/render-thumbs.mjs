#!/usr/bin/env node
// Renders a JPEG thumbnail for every motion template into
// public/motion/thumbs/<id>.jpg, using the same drawing code as the app.
//
//   node scripts/motion/render-thumbs.mjs
//
// It starts Vite's dev server, loads the template modules in a headless
// Chromium and draws each template's poster frame. Needs Playwright.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'public/motion/thumbs');
const WIDTH = 540;

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0 } });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  // Any same-origin page will do; the template modules are imported directly.
  await page.goto(new URL('/src/motion/engine.ts', url).href);
  const thumbs = await page.evaluate(async (width) => {
    const { TEMPLATES } = await import('/src/motion/templates/index.ts');
    const { drawFrame } = await import('/src/motion/player.ts');
    await document.fonts.ready;
    return TEMPLATES.map((t) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = Math.round((t.height * width) / t.width);
      drawFrame(c, t, {}, {}, t.posterTime);
      return { id: t.id, data: c.toDataURL('image/jpeg', 0.86) };
    });
  }, WIDTH);
  mkdirSync(OUT, { recursive: true });
  for (const { id, data } of thumbs) {
    writeFileSync(join(OUT, `${id}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
    console.log(`public/motion/thumbs/${id}.jpg`);
  }
  console.log(`${thumbs.length} thumbnails written`);
} finally {
  await browser.close();
  await server.close();
}
