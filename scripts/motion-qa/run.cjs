// Drives harness.js in headless Chrome over every template in the kit catalogue.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const fs = require('fs'); const path = require('path');
const [, , catalogue, outDir, only] = process.argv;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
(async () => {
  let ids = JSON.parse(fs.readFileSync(catalogue, 'utf8')).templates.map((t) => t.id);
  if (only) ids = ids.filter((i) => only.split(',').includes(i) || only === 'first10' && ids.indexOf(i) < 10);
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--font-render-hinting=none'] });
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.setContent('<!doctype html><meta charset=utf-8><body></body>');
  await page.addScriptTag({ path: path.join(__dirname, 'harness.js') });
  await page.waitForFunction('window.ready === true');
  const out = []; const t0 = Date.now();
  for (const id of ids) {
    const r = await page.evaluate((i) => window.qa(i), id);
    out.push(r);
    if (out.length % 25 === 0) console.error(`${out.length}/${ids.length} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  fs.writeFileSync(path.join(outDir, 'qa.json'), JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ n: out.length, pass: out.filter((r) => r.score >= 85).length, pageErrors: errors.slice(0, 5) }));
  await browser.close();
})();
