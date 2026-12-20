// Thumbnail (WebP, poster moment) and preview (H.264 MP4, 540 px, 15 fps, no sound) for each passing template.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const FPS = 15;
(async () => {
  const qa = JSON.parse(fs.readFileSync(path.join(__dirname, 'qa.json'), 'utf8'));
  const ids = qa.filter((r) => r.score >= 85).map((r) => r.id);
  const out = path.join(__dirname, 'out');
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' }); const p = await b.newPage();
  await p.setContent('<!doctype html><body></body>'); await p.addScriptTag({ path: path.join(__dirname, 'harness.js') });
  await p.waitForFunction('window.ready === true');
  let n = 0;
  for (const id of ids) {
    const mp4 = path.join(out, 'preview', id + '.mp4');
    if (fs.existsSync(mp4) && fs.statSync(mp4).size > 1000) { n++; continue; }
    const url = await p.evaluate((i) => window.thumb(i, 720), id);
    fs.writeFileSync(path.join(out, 'thumb', id + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
    const first = await p.evaluate((i) => window.frame(i, 0, 540), id);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', '-preset', 'medium', '-movflags', '+faststart', '-an', mp4 + '.tmp.mp4']);
    let err = ''; ff.stderr.on('data', (d) => err += d);
    const frames = Math.round(first.d * FPS);
    for (let f = 0; f < frames; f++) {
      const fr = f === 0 ? first : await p.evaluate(([i, t]) => window.frame(i, t, 540), [id, f / FPS]);
      if (!ff.stdin.write(Buffer.from(fr.jpg, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    const code = await new Promise((r) => ff.on('close', r));
    if (code !== 0) { console.error(id, 'ffmpeg failed', err); continue; }
    fs.renameSync(mp4 + '.tmp.mp4', mp4);
    if (++n % 20 === 0) console.error(`${n}/${ids.length}`);
  }
  console.log('done', n, ids.length); await b.close();
})();
