// npm run truehost:build — turns dist/ (after `npm run snapshot:build` and
// `npm run build`) into dist-truehost/, the backup copy served from Truehost.
//
// Contents:
//   everything in dist/ (the app, /snapshot/, icons, the TikTok file)
//   .htaccess          headers, caching, SPA fallback (src/lib/truehost/htaccess.ts)
//   _crawler/*.html    a pre-rendered profile per saved business, for link
//                      previews (PHP cannot run the TypeScript renderer, so it
//                      is run here, once, with the same code Vercel uses)
//   _unavailable.html  what search engines get with the 503
//   health.php         GET /health on this host
//   release.json       which commit and snapshot this copy is
//
// The copy talks to the same Supabase project as Vercel. If only Vercel is
// down, sign-in and live data still work from here; if Supabase is down too,
// the app's limited mode and the saved listings take over, as on Vercel.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { buildHtaccess } from '../../src/lib/truehost/htaccess';
import { renderBusinessPage, type ProfileBusiness } from '../../src/lib/businessPageRender';
import { SEARCH_CRAWLER, PREVIEW_CRAWLER } from '../../src/lib/crawlerPatterns';

const SITE_URL = 'https://www.nowopenafrica.com';
const SUPABASE_FUNCTIONS = 'https://wvayqqfqqocwjripugnb.supabase.co/functions/v1';
const DIST = 'dist';
// Public by design (it ships in every page's JavaScript); health.php needs it
// so Supabase answers 402 when restricted instead of 401 for "no key".
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || readEnvFile('.env', 'VITE_SUPABASE_ANON_KEY');

function readEnvFile(path: string, name: string): string {
  if (!existsSync(path)) return '';
  const line = readFileSync(path, 'utf8').split(String.fromCharCode(10)).map((l) => l.trim()).find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '') : '';
}
const OUT = 'dist-truehost';

function main(): void {
  if (!/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(ANON_KEY)) throw new Error('VITE_SUPABASE_ANON_KEY is not set (load .env)');
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('dist/ is missing: run npm run build first');
  if (!existsSync(join(DIST, 'snapshot', 'meta.json'))) throw new Error('dist/snapshot is missing: run npm run snapshot:build, then npm run build');

  rmSync(OUT, { recursive: true, force: true });
  cpSync(DIST, OUT, { recursive: true });

  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };
  const security = vercel.headers.find((h) => h.source === '/(.*)')?.headers ?? [];
  if (!security.some((h) => h.key === 'Content-Security-Policy')) throw new Error('vercel.json has no CSP to copy');
  writeFileSync(
    join(OUT, '.htaccess'),
    buildHtaccess({ headers: security, supabaseFunctionsUrl: SUPABASE_FUNCTIONS, searchCrawler: SEARCH_CRAWLER, previewCrawler: PREVIEW_CRAWLER }),
  );

  const meta = JSON.parse(readFileSync(join(OUT, 'snapshot', 'meta.json'), 'utf8')) as { generated_at: string; count: number };
  mkdirSync(join(OUT, '_crawler'), { recursive: true });
  let pages = 0;
  for (const file of readdirSync(join(OUT, 'snapshot', 'p'))) {
    const shard = JSON.parse(readFileSync(join(OUT, 'snapshot', 'p', file), 'utf8')) as Record<string, Record<string, unknown>>;
    for (const [username, row] of Object.entries(shard)) {
      if (!/^[a-z0-9._-]+$/.test(username)) continue;
      // Same rule as the Vercel fallback: no hours, so no live open/closed line.
      const business = { ...(row as unknown as ProfileBusiness), opening_hours: null, hours: null, open_status: null };
      const html = renderBusinessPage({ business, products: [], services: [], reviews: [], reviewCount: 0, locations: [], siteUrl: SITE_URL });
      writeFileSync(join(OUT, '_crawler', `${username}.html`), html);
      pages += 1;
    }
  }

  writeFileSync(
    join(OUT, '_unavailable.html'),
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex">'
      + '<title>Temporarily unavailable — NowOpen Africa</title></head><body>'
      + '<h1>NowOpen Africa is temporarily unavailable</h1><p>Please try again later.</p></body></html>',
  );

  let commit = 'unknown';
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    // leave unknown
  }
  const release = { host: 'truehost-backup', commit, built_at: new Date().toISOString(), snapshot_generated_at: meta.generated_at, businesses: meta.count, crawler_pages: pages };
  writeFileSync(join(OUT, 'release.json'), JSON.stringify(release, null, 2));

  writeFileSync(
    join(OUT, 'health.php'),
    `<?php
// GET /health on the Truehost backup copy. Says which host is answering and
// which release and snapshot it serves; probes Supabase the same way the
// Vercel check does (402 = restricted). No secrets: the anon key is public.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-cache');
$release = json_decode(@file_get_contents(__DIR__ . '/release.json'), true) ?: [];
$sb = 'https://wvayqqfqqocwjripugnb.supabase.co';
$anon = '${ANON_KEY}';
function probe($url, $headers = []) {
  $ch = curl_init($url);
  curl_setopt_array($ch, [CURLOPT_NOBODY => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 5, CURLOPT_HTTPHEADER => $headers]);
  $t = microtime(true); curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  $state = $code === 0 ? 'down' : ($code === 402 ? 'restricted' : ($code >= 500 ? 'down' : 'up'));
  return ['state' => $state, 'ms' => $code === 0 ? null : (int) round((microtime(true) - $t) * 1000)];
}
$checks = [
  'database' => probe($sb . '/rest/v1/businesses?select=id&limit=1', ["apikey: $anon", "Authorization: Bearer $anon"]),
  'auth' => probe($sb . '/auth/v1/health', ["apikey: $anon"]),
  'storage' => probe($sb . '/storage/v1/object/public/business-images/__health__'),
  'functions' => probe($sb . '/functions/v1/__health__', ["apikey: $anon", "Authorization: Bearer $anon"]),
];
$states = array_column($checks, 'state');
$status = count(array_unique($states)) === 1 && $states[0] === 'up' ? 'HEALTHY' : (in_array('restricted', $states) ? 'SUPABASE_RESTRICTED' : 'DEGRADED');
http_response_code(200);
echo json_encode(['host' => 'truehost-backup', 'status' => $status, 'checks' => $checks, 'release' => $release, 'checked_at' => gmdate('c')]);
`,
  );

  process.stdout.write(`truehost build: ${pages} crawler pages, snapshot ${meta.generated_at}, commit ${commit}\n`);
}

main();
