/*
 * Template Bank converter: a Claude Design board (.dc.html) becomes a Studio
 * document in which every painted thing is a layer of its own. No locked
 * artwork underneath.
 *
 *   npx vite-node scripts/template-bank/faces.ts > faces.json
 *   NODE_PATH=<dir with playwright-core> node scripts/template-bank/layers.cjs \
 *     <out dir> <faces.json> <list.json> [id ...]
 *
 * list.json is [{ id, file, still? }]: the board to read, and whether to read
 * its reduced-motion still. For each board:
 *   layers/<id>.json   the Studio document
 *   art/<id>-t0.webp   a texture the editor cannot draw (film grain), if any
 *   report.jsonl       what it became, and how closely it matches
 *
 * HOW: src/lib/studio/walkPage.js follows the browser's own painting order in the live page and
 * writes down each box, line, drawing and run of words. The document is then
 * drawn by the real DesignSurface and compared with the board pixel by pixel.
 *
 * Security: a board is the founder's own canvas export, loaded in a headless
 * page with its JavaScript off.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const REPO = path.resolve(__dirname, '../..');
const esbuild = require(path.join(REPO, 'node_modules/esbuild'));
const PUBLIC = path.join(REPO, 'public');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const LANES = Number(process.env.LANES || 8);
const [outDir, facesFile, listFile, ...only] = process.argv.slice(2);
if (!listFile) { console.error('usage: layers.cjs <out dir> <faces.json> <list.json> [id ...]'); process.exit(2); }
const FACES = JSON.parse(fs.readFileSync(facesFile, 'utf8'));
const FONT_FACES = (fs.readFileSync(path.join(REPO, 'src/index.css'), 'utf8').match(/@font-face\s*\{[^}]*\}/g) || []).join('\n');

/* The faces the boards use, as the Studio's typeface keys. */
const FACE = {
  'inter': 'neutral', 'cormorant garamond': 'oldstyle', 'space grotesk': 'grotesk',
  /* With optical sizes, as Google serves it: see typefaces.ts 'expressive-text'. */
  'bricolage grotesque': 'expressive-text', 'archivo': 'archivo',
  'outfit': 'sans', 'playfair display': 'serif', 'dm serif display': 'editorial', 'fraunces': 'soft-text',
  'jost': 'geometric', 'bodoni moda': 'didone-text', 'anton': 'impact', 'dm sans': 'clean',
  'sora': 'future', 'figtree': 'everyday', 'gloock': 'newsstand', 'bowlby one': 'poster', 'manrope': 'modern',
};

const bundle = (contents, opts) => esbuild.buildSync({ stdin: { contents, resolveDir: REPO, loader: 'tsx' }, bundle: true, write: false, ...opts }).outputFiles[0].text;
const WALK = `${bundle(`export { walkPage } from './src/lib/studio/walkPage';`, { format: 'iife', globalName: 'WP' })};globalThis.walkBoard = () => WP.walkPage(document.querySelector('body > div'));`;
/* The editor's own renderer, so the check sees what a customer will. */
const drawFile = path.join(outDir, 'draw.cjs');
fs.mkdirSync(path.join(outDir, 'layers'), { recursive: true }); fs.mkdirSync(path.join(outDir, 'art'), { recursive: true }); fs.mkdirSync(path.join(outDir, 'shots'), { recursive: true });
const DRAW = `
  import { renderToStaticMarkup } from 'react-dom/server';
  import DesignSurface from './src/components/studio/DesignSurface';
  import { readDocument } from './src/lib/studio/designDocument';
  export { layersFromWalk } from './src/lib/studio/layersFromWalk';
  export const draw = (doc) => { const r = readDocument(doc); if (!r.ok) throw new Error(r.reason); return r.doc.pages.map((p) => renderToStaticMarkup(<DesignSurface page={p} accent={r.doc.accent ?? '#16a34a'} />)); };
`;
let draw; let layersFromWalk;
async function readyRenderer() {
  await esbuild.build({
    stdin: { contents: DRAW, resolveDir: REPO, loader: 'tsx' }, bundle: true, outfile: drawFile, format: 'cjs', platform: 'node', jsx: 'automatic', logLevel: 'error',
    define: { 'import.meta.env': JSON.stringify({ VITE_TEMPLATE_BANK_BASE: 'http://bank.local/template-bank/' }) },
    /* Nothing here signs in or reads a table. */
    plugins: [{ name: 'no-database', setup: (b) => b.onLoad({ filter: /[\\/]lib[\\/]supabase\.ts$/ }, () => ({ contents: 'export const supabase = {};' })) }],
  });
  ({ draw, layersFromWalk } = require(path.resolve(drawFile)));
}

function boardHtml(file) {
  let html = fs.readFileSync(file, 'utf8');
  const props = html.match(/data-props='([^']*)'/);
  const parsed = props ? JSON.parse(props[1]) : {};
  html = html.replace(/\{\{(\w+)\}\}/g, (all, k) => parsed[k]?.default ?? all);
  /* The brand was renamed on the live boards with the founder's approval. */
  html = html.replace(/(Kora(?:&nbsp;|\s)+)Labs/g, '$1Ledger').replace(/(KORA(?:&nbsp;|\s)+)LABS/g, '$1LEDGER').replace(/(kora(?:&nbsp;|\s)+)labs/g, '$1ledger');
  const body = html.split('<x-dc>')[1].split('</x-dc>')[0].replace(/<\/?helmet>/g, '');
  return { body, accent: parsed.accent?.default ?? null, holes: (body.match(/\{\{\w+\}\}/g) || []).length };
}

function documentOf(id, title, accent, m) {
  const texts = m.items.filter((i) => i.kind === 'text');
  /* A board that needs a weight or an italic its face lacks is set in the fuller cut of it throughout. */
  const faceOf = (f) => { const key = FACE[f]; const full = `${key}-full`; return FACES[full] && texts.some((t) => t.family === f && !FACES[key][t.italic ? 'italics' : 'weights'].includes(t.weight)) ? full : key; };
  const { objects, flags } = layersFromWalk(m, { faceOf, assetOf: (i) => `bank:art/${id}-t${i.piece}.webp` });
  return { flags, doc: { schemaVersion: 2, title, sourceTemplateKey: `bank:${id}`, ...(accent ? { accent } : {}), pages: [{ id: 'p1', name: 'Page 1', width: Math.round(m.w), height: Math.round(m.h), ...(m.background ? { background: m.background } : {}), objects }] } };
}

/* Runs in the page: words that wrap differently or are cut off by their box. */
function textProblems() {
  const out = [];
  for (const d of document.querySelectorAll('div[data-object-id]')) {
    if (!d.textContent || d.querySelector('img,svg')) continue;
    const t = d.style.transform; const c = d.style.clipPath; d.style.transform = 'none'; d.style.clipPath = 'none';
    const want = d.textContent.split('\n').length; const r = document.createRange(); r.selectNodeContents(d);
    const tops = [...new Set([...r.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)))].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 2).length;
    if (tops !== want) out.push(`"${d.textContent.slice(0, 30)}" is ${tops} lines, not ${want}`);
    d.style.transform = t; d.style.clipPath = c;
  }
  return out;
}

/* Runs in the tool page: where two pictures of the same board differ. */
async function compare({ a, b, w }) {
  const load = async (x) => { const i = new Image(); i.src = 'data:image/png;base64,' + x; await i.decode(); return i; };
  const [A, B] = await Promise.all([load(a), load(b)]);
  const W = Math.min(w, 800); const H = Math.max(1, Math.round(A.height * (W / A.width)));
  const px = (img) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(img, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; };
  const [p, q] = [px(A), px(B)]; const T = 40;
  const d = (x, i, y, j) => Math.max(Math.abs(x[i] - y[j]), Math.abs(x[i + 1] - y[j + 1]), Math.abs(x[i + 2] - y[j + 2]));
  const lost = (x, y, i) => { const X = (i / 4) % W; const Y = Math.floor(i / 4 / W); for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const s = X + u; const t = Y + v; if (s >= 0 && t >= 0 && s < W && t < H && d(x, i, y, (t * W + s) * 4) <= T) return false; } return true; };
  let miss = 0; const C = 24; const cells = new Map(); let ink = 0;
  for (let i = 0; i < p.length; i += 4) {
    if (d(p, i, p, 0) > 24) ink++;
    if (d(p, i, q, i) > T && (lost(p, q, i) || lost(q, p, i))) { miss++; const k = Math.floor(((i / 4) % W) / C) + ',' + Math.floor(i / 4 / W / C); cells.set(k, (cells.get(k) || 0) + 1); }
  }
  const worst = [...cells].sort((x, y) => y[1] - x[1])[0];
  return { miss: Math.round((1e5 * miss) / (W * H)) / 1e3, ofInk: Math.round((1e4 * miss) / Math.max(ink, 1)) / 100, worst: worst ? { at: worst[0].split(',').map((v) => Math.round((Number(v) * C * w) / W)), share: Math.round((100 * worst[1]) / C / C) } : null };
}
const toWebp = async ({ b64, max, q }) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const k = Math.min(1, max / img.width); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/webp', q).split(',')[1]; };

const TYPES = { '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png' };

(async () => {
  await readyRenderer();
  const list = JSON.parse(fs.readFileSync(listFile, 'utf8')).filter((b) => !only.length || only.includes(b.id));
  const cache = new Map();
  const report = fs.createWriteStream(path.join(outDir, only.length ? 'report-some.jsonl' : 'report.jsonl'));
  /* A browser each: one browser takes its pictures one at a time. */
  const lane = async () => {
    const browser = await chromium.launch({ executablePath: CHROME });
    const make = async (still) => {
      const ctx = await browser.newContext({ javaScriptEnabled: false, deviceScaleFactor: 2, viewport: { width: 2000, height: 2000 }, ...(still ? { reducedMotion: 'reduce' } : {}) });
      const page = await ctx.newPage(); let html = '';
      await ctx.route('**/*', async (route) => {
        const u = new URL(route.request().url());
        if (u.host !== 'bank.local') {
          /* Google's font files, fetched once for all boards. */
          const key = u.href; if (!cache.has(key)) cache.set(key, route.fetch().then(async (r) => ({ status: r.status(), headers: r.headers(), body: await r.body() })).catch(() => ({ status: 404, body: '' })));
          return route.fulfill(await cache.get(key));
        }
        if (u.pathname === '/page') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
        const file = u.pathname.startsWith('/template-bank/') ? path.join(path.resolve(outDir), u.pathname.slice(15)) : path.join(PUBLIC, decodeURIComponent(u.pathname));
        if (!(file.startsWith(path.resolve(outDir)) || file.startsWith(PUBLIC)) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
      });
      return { page, load: async (h) => { html = h; await page.goto('http://bank.local/page', { waitUntil: 'load' }); await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); }); } };
    };
    const [normal, calm] = [await make(false), await make(true)];
    const tool = await (await browser.newContext()).newPage(); await tool.setContent('<html><body></body></html>');
    for (let b = list.shift(); b; b = list.shift()) {
      const t0 = Date.now();
      try {
        const { body, accent, holes } = boardHtml(b.file); const v = b.still ? calm : normal;
        const shot = () => v.page.locator('body > div').first().screenshot({ type: 'png', animations: 'disabled' });
        await v.load(`<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">${body}</body></html>`);
        const before = await shot();
        await v.page.evaluate(WALK);
        const m = await v.page.evaluate('walkBoard()');
        for (const p of m.pieces) {
          await v.page.evaluate((n) => { const e = document.querySelector(`[data-piece="${n}"]`); const s = document.createElement('style'); s.id = 'only'; s.textContent = `html,body,body *{visibility:hidden!important;background:transparent!important;box-shadow:none!important}[data-piece="${n}"],[data-piece="${n}"] *{visibility:visible!important}`; document.head.append(s); for (let x = e; x; x = x.parentElement) { x.style.setProperty('opacity', '1', 'important'); x.style.setProperty('mix-blend-mode', 'normal', 'important'); } }, p.n);
          const png = await v.page.screenshot({ type: 'png', omitBackground: true, clip: { x: p.x, y: p.y, width: p.w, height: p.h } });
          await v.page.evaluate(() => document.getElementById('only').remove());
          fs.writeFileSync(path.join(outDir, 'art', `${b.id}-t${p.n}.webp`), Buffer.from(await tool.evaluate(toWebp, { b64: png.toString('base64'), max: 1600, q: 0.8 }), 'base64'));
        }
        const { doc, flags } = documentOf(b.id, path.basename(b.file).replace(/\.dc\.html$/, ''), accent, m);
        const text = JSON.stringify(doc); fs.writeFileSync(path.join(outDir, 'layers', `${b.id}.json`), text);
        const P = doc.pages[0];
        await v.load(`<!doctype html><html><head><meta charset="utf-8"><style>${FONT_FACES}*,*::before,*::after{box-sizing:border-box}.relative{position:relative}.w-full{width:100%}.overflow-hidden{overflow:hidden}</style></head><body style="margin:0"><div style="width:${P.width}px;height:${P.height}px">${draw(doc)[0]}</div></body></html>`);
        const after = await shot(); const problems = await v.page.evaluate(textProblems);
        const qa = await tool.evaluate(compare, { a: before.toString('base64'), b: after.toString('base64'), w: m.w });
        for (const [k, png] of [['a', before], ['b', after]]) fs.writeFileSync(path.join(outDir, 'shots', `${b.id}.${k}.webp`), Buffer.from(await tool.evaluate(toWebp, { b64: png.toString('base64'), max: 900, q: 0.85 }), 'base64'));
        const by = {}; for (const o of P.objects) by[o.type] = (by[o.type] || 0) + 1;
        report.write(JSON.stringify({ id: b.id, ...qa, by, kb: Math.round(text.length / 1024), holes, flags, problems, ms: Date.now() - t0 }) + '\n');
      } catch (e) { report.write(JSON.stringify({ id: b.id, error: String(e.stack || e).slice(0, 500) }) + '\n'); }
    }
    await browser.close();
  };
  await Promise.all(Array.from({ length: Math.min(LANES, list.length) }, lane));
  await new Promise((r) => report.end(r));
})().catch((e) => { console.error(e); process.exit(1); });
