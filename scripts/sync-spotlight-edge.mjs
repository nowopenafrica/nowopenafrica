#!/usr/bin/env node
// Generate the edge-runtime copy of the Spotlight builder.
//
// WHY A GENERATOR AND NOT A SECOND FILE
//
// Spotlight Studio builds a spotlight in the browser (facts, guarded copy,
// media, quality); the Spotlight Autopilot builds the same thing on a
// schedule in an edge function. Two hand-kept copies would drift, and the
// queue would fill with spotlights the Studio would score, word or lay out
// differently. Same pattern as sync-brand-social, plus import rewriting:
// these modules import each other, and Deno needs explicit `.ts` paths.
//
// Usage:  node scripts/sync-spotlight-edge.mjs [--check]

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'supabase', 'functions', '_shared', 'spotlight');

// Source (relative to src/lib) -> every file lands flat in _shared/spotlight/.
export const FILES = [
  'spotlight/types.ts', 'spotlight/facts.ts', 'spotlight/writer.ts', 'spotlight/display.ts',
  'spotlight/media.ts', 'spotlight/quality.ts', 'spotlight/formats.ts',
  'instagramCaptions.ts', 'stockImage.ts', 'videoEmbeds.ts', 'profileUrl.ts',
];

const banner = (src) => `/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/${src} by scripts/sync-spotlight-edge.mjs.
 * Edit the source and run \`npm run sync:spotlight-edge\`; \`npm run verify\`
 * fails if this file and its source have drifted.
 */

`;

/** `from './x'` / `from '../x'` -> `from './x.ts'` (everything is flat here). */
export function rewriteImports(source) {
  return source.replace(/(from\s+['"])(\.{1,2}\/)(?:spotlight\/)?([A-Za-z0-9_]+)(['"])/g, (_m, a, _rel, name, z) => `${a}./${name}.ts${z}`);
}

export function generate(source, src) {
  return `${banner(src)}${rewriteImports(source).trimEnd()}\n`;
}

const check = process.argv.includes('--check');
let drifted = false;
if (!check) mkdirSync(OUT, { recursive: true });

for (const src of FILES) {
  const target = join(OUT, basename(src));
  const expected = generate(readFileSync(join(ROOT, 'src', 'lib', src), 'utf8'), src);
  if (!check) {
    writeFileSync(target, expected);
    continue;
  }
  let actual = '';
  try { actual = readFileSync(target, 'utf8'); } catch {
    console.error(`supabase/functions/_shared/spotlight/${basename(src)} is missing. Run: npm run sync:spotlight-edge`);
    drifted = true;
    continue;
  }
  if (actual !== expected) {
    console.error(`The edge copy of src/lib/${src} has drifted. The Autopilot and the Studio would build different spotlights.\nRun: npm run sync:spotlight-edge`);
    drifted = true;
  }
}

if (check) {
  if (drifted) process.exit(1);
  console.log('✓ the edge Spotlight builder matches its source.');
} else {
  console.log(`Wrote ${FILES.length} files to supabase/functions/_shared/spotlight/`);
}
