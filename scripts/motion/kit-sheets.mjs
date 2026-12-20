// Contact sheets for the NowOpen Create kit: one JPEG per template group,
// each template's first size with its name and id, for reviewers who want
// to see a whole group at a glance. Drawn in headless Chromium (Playwright,
// as the scene tracer uses) from the kit's own thumbnails.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/**
 * groups: [{ file, title, items: [{ id, name, thumb }] }], thumb = absolute path.
 * Writes each sheet to `${outDir}/${file}`.
 */
export async function makeSheets(outDir, groups) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const g of groups) {
      const items = g.items.map((it) => ({ id: it.id, name: it.name, src: `data:image/jpeg;base64,${readFileSync(it.thumb).toString('base64')}` }));
      const data = await page.evaluate(async ({ title, items }) => {
        const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
        const imgs = await Promise.all(items.map((x) => load(x.src)));
        const cols = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(items.length * 1.6))));
        const cw = 260, pad = 16, imgH = 300, labelH = 46, head = 70;
        const rows = Math.ceil(items.length / cols);
        const cv = document.createElement('canvas');
        cv.width = cols * (cw + pad) + pad;
        cv.height = head + rows * (imgH + labelH + pad) + pad;
        const c = cv.getContext('2d');
        c.fillStyle = '#16181c'; c.fillRect(0, 0, cv.width, cv.height);
        c.fillStyle = '#fff'; c.font = '700 30px system-ui, sans-serif'; c.textBaseline = 'middle';
        c.fillText(`${title} (${items.length})`, pad, head / 2);
        items.forEach((it, i) => {
          const x = pad + (i % cols) * (cw + pad);
          const y = head + Math.floor(i / cols) * (imgH + labelH + pad);
          const im = imgs[i];
          if (im) {
            const k = Math.min(cw / im.width, imgH / im.height);
            const w = im.width * k, h = im.height * k;
            c.drawImage(im, x + (cw - w) / 2, y + (imgH - h) / 2, w, h);
          }
          c.fillStyle = '#fff'; c.font = '600 17px system-ui, sans-serif'; c.textBaseline = 'top';
          const fitText = (s, max) => { let t = s; while (t.length > 3 && c.measureText(t).width > max) t = t.slice(0, -2); return t === s ? s : t + '…'; };
          c.fillText(fitText(it.name, cw), x, y + imgH + 6);
          c.fillStyle = '#9aa0a8'; c.font = '14px ui-monospace, monospace';
          c.fillText(fitText(it.id, cw), x, y + imgH + 27);
        });
        return cv.toDataURL('image/jpeg', 0.82);
      }, { title: g.title, items });
      writeFileSync(`${outDir}/${g.file}`, Buffer.from(data.split(',')[1], 'base64'));
    }
  } finally {
    await browser.close();
  }
}
