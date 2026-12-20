/*
 * Template Bank: turn Claude Design artboards (*.dc.html) into what NowOpen
 * Create shows and the Studio opens, without changing how they look.
 *
 *   npx vite-node scripts/template-bank/faces.ts > <faces.json>
 *   NODE_PATH=<dir with playwright-core> node scripts/template-bank/convert.cjs \
 *     <canvas dir> <out dir> <faces.json> <board.dc.html> [...]
 *
 * For each board, rendered in real Chrome at its own size with its own fonts:
 *   preview/<id>.webp  the board exactly as designed (cards on Create)
 *   art/<id>.webp      the same board with its editable parts removed: the
 *                      locked artwork layer the editable parts sit on
 *   doc/<id>.json      a Studio document: that layer, plus every run of
 *                      words as a text object and every plain box as a shape
 *   stdout             one JSON line per board: what became editable, what
 *                      stayed in the artwork, and the fidelity score
 *
 * WHY RENDER AND MEASURE, NEVER PARSE: a board lays itself out with
 * absolute positions, flex and wrapping. Only a browser knows where a line
 * breaks. (Same rule as lib/create/measureArtboard.ts.)
 *
 * WHAT CAN BE EDITABLE: the editor draws text, rectangles, ellipses and
 * pictures, stacked with the artwork under the boxes and the boxes under the
 * words. A part comes out of the picture only when that stacking draws it
 * the same: nothing of the artwork painted over it, one style per run of
 * words, no shadow, outline or rotation. Everything else stays in the
 * artwork layer, so the design that opens looks like the card.
 *
 * THE FIDELITY CHECK: each document is drawn again the way the editor draws
 * it (DesignSurface: cqw font sizes, fontStack, nearestWeight, the shipped
 * font files from public/fonts/studio) and compared with the original,
 * pixel by pixel, over the parts that were made editable. The score is the
 * share of those pixels that match. A run of words that wraps differently
 * or is cut off by its box is reported by name.
 *
 * Security: the board HTML is the founder's own canvas export. It is loaded
 * into a headless page with JavaScript disabled; nothing from it runs.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const [canvasDir, outDir, facesFile, ...boards] = process.argv.slice(2);
if (!canvasDir || !outDir || !facesFile || !boards.length) {
  console.error('usage: convert.cjs <canvas dir> <out dir> <faces.json> <board.dc.html> [...]');
  process.exit(2);
}
const REPO = path.resolve(__dirname, '../..');
const PUBLIC = path.join(REPO, 'public');
const FACES = JSON.parse(fs.readFileSync(facesFile, 'utf8'));
/* Every @font-face the app declares, so the re-draw uses the shipped files. */
const FONT_FACES = (fs.readFileSync(path.join(REPO, 'src/index.css'), 'utf8').match(/@font-face\s*\{[^}]*\}/g) || []).join('\n');

/* The faces the boards use, as the Studio's typeface keys. */
const FACE = {
  'inter': 'neutral',
  'cormorant garamond': 'oldstyle',
  'space grotesk': 'grotesk',
  /* With optical sizes, as Google serves it: see typefaces.ts 'expressive-text'. */
  'bricolage grotesque': 'expressive-text',
  'archivo': 'archivo',
  /* Promotion-kit brands, faces the Studio already ships (typefaces.ts). */
  'outfit': 'sans', 'playfair display': 'serif', 'dm serif display': 'editorial', 'fraunces': 'soft',
  'jost': 'geometric', 'bodoni moda': 'didone', 'anton': 'impact', 'dm sans': 'clean',
};

/* Re-draw rounds: each moves what did not match into the artwork. Boards that match stop at the first. */
const PASSES = 5;

const idOf = (file) => file.replace(/\.dc\.html$/, '').toLowerCase();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function boardHtml(file) {
  let html = fs.readFileSync(path.join(canvasDir, file), 'utf8');
  /* The board's one colour prop, at the value the designer chose as default. */
  const props = html.match(/data-props='([^']*)'/);
  const accent = props ? JSON.parse(props[1]).accent?.default : null;
  if (accent) html = html.replace(/\{\{accent\}\}/g, accent);
  const body = html.split('<x-dc>')[1].split('</x-dc>')[0].replace(/<\/?helmet>/g, '');
  return { body, accent };
}

/*
 * Runs in the page. Finds the editable parts, in page pixels. With hide set,
 * it then makes them invisible, so the next screenshot is the artwork layer.
 */
function analyse({ hide, skipTexts = [], skipShapes = [] }) {
  const root = document.querySelector('body > div');
  const R = root.getBoundingClientRect();
  const all = [...root.querySelectorAll('*')];
  const order = new Map(all.map((e, i) => [e, i]));
  const rel = (r) => ({ x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height });
  const hit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
  const solid = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map((v) => parseFloat(v)); return (p[3] ?? 1) > 0 ? p : null; };
  const hex = (p) => '#' + p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('') + ((p[3] ?? 1) < 1 ? Math.round(p[3] * 255).toString(16).padStart(2, '0') : '');
  const chain = (e) => { const out = []; for (let n = e; n && n !== root.parentElement; n = n.parentElement) out.push(n); return out; };
  const opacityOf = (e) => chain(e).reduce((o, n) => o * parseFloat(getComputedStyle(n).opacity), 1);
  const turned = (e) => chain(e).some((n) => n !== root && getComputedStyle(n).transform !== 'none');

  /* Painted things the editor cannot hold: they stay in the artwork. */
  const isArt = (e) => {
    if (e instanceof SVGElement || ['IMG', 'CANVAS', 'VIDEO', 'PICTURE'].includes(e.tagName)) return true;
    const cs = getComputedStyle(e);
    if (cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' || cs.filter !== 'none' || cs.clipPath !== 'none' || (cs.maskImage && cs.maskImage !== 'none')) return true;
    if (cs.mixBlendMode !== 'normal' || cs.backdropFilter && cs.backdropFilter !== 'none') return true;
    if (['dashed', 'dotted', 'double', 'groove', 'ridge', 'inset', 'outset'].includes(cs.borderTopStyle)) return true;
    for (const p of ['::before', '::after']) { const c = getComputedStyle(e, p).content; if (c !== 'none' && c !== 'normal') return true; }
    return e.hasAttribute('data-picture-slot');
  };
  const art = all.filter((e) => (e instanceof SVGElement ? e.ownerSVGElement === null : isArt(e)));
  const paintedOver = (e, box) => art.some((a) => !a.contains(e) && (e.contains(a) || order.get(a) > order.get(e)) && hit(rel(a.getBoundingClientRect()), box));

  /*
   * Plain boxes: one solid fill and/or one even solid border, upright, opaque,
   * with nothing of the artwork painted over them (an icon inside a pill would
   * vanish under the pill: the editor draws boxes above the artwork).
   */
  const shapes = []; const kept = [];
  let shapeIndex = -1;
  for (const e of all) {
    if (e instanceof SVGElement || e.closest('svg') || isArt(e)) continue;
    const cs = getComputedStyle(e);
    const fill = solid(cs.backgroundColor);
    const bw = parseFloat(cs.borderTopWidth) || 0;
    const even = ['Right', 'Bottom', 'Left'].every((s) => parseFloat(cs[`border${s}Width`]) === bw && cs[`border${s}Color`] === cs.borderTopColor && cs[`border${s}Style`] === cs.borderTopStyle);
    const stroke = bw > 0 && cs.borderTopStyle === 'solid' ? solid(cs.borderTopColor) : null;
    if (!fill && !stroke) continue;
    if (bw > 0 && !even) continue; /* a one-sided rule stays as art */
    if (opacityOf(e) < 0.999 || turned(e)) continue;
    const radii = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((c) => cs[`border${c}Radius`]);
    if (new Set(radii).size > 1 || radii[0].includes(' ')) continue; /* uneven corners stay as art */
    const box = rel(e.getBoundingClientRect());
    if (box.w < 1 || box.h < 1) continue;
    if (paintedOver(e, box)) continue;
    shapeIndex++;
    if (skipShapes.includes(shapeIndex)) { kept.push({ text: `box ${shapeIndex}`, why: 'did not match when re-drawn' }); continue; }
    const pct = radii[0].endsWith('%') ? parseFloat(radii[0]) : null;
    const ellipse = pct !== null && pct >= 50;
    const px = pct === null ? parseFloat(radii[0]) || 0 : (pct / 100) * Math.min(box.w, box.h);
    shapes.push({ key: shapeIndex, el: e, i: order.get(e), box, fill: fill ? hex(fill) : null, stroke: stroke ? hex(stroke) : null, strokeWidth: stroke ? bw : 0,
      ellipse, radius: Math.min(px, Math.min(box.w, box.h) / 2) });
  }
  const shapeEls = new Set(shapes.map((s) => s.el));

  /*
   * Turned groups (a "Just sold" stamp, the words on a box flap). The editor
   * turns each object about its own centre, so the words are measured upright
   * and their centres turned back the way the board turns the group. Only a
   * pure rotation of one group qualifies; anything skewed, scaled or turned
   * twice stays in the artwork.
   */
  const transformed = new Set(all.filter((e) => !(e instanceof SVGElement) && getComputedStyle(e).transform !== 'none'));
  const turns = new Map();
  for (const e of transformed) {
    const m = getComputedStyle(e).transform.match(/^matrix\(([^)]+)\)$/);
    if (!m) continue;
    const [a, b, c, d, tx, ty] = m[1].split(',').map(Number);
    if (Math.abs(a - d) > 1e-3 || Math.abs(b + c) > 1e-3 || Math.abs(a * a + b * b - 1) > 1e-3) continue;
    turns.set(e, { angle: Math.atan2(b, a) * 180 / Math.PI, tx, ty, inline: e.style.transform, origin: getComputedStyle(e).transformOrigin });
  }
  for (const e of turns.keys()) e.style.transform = 'none';
  for (const [e, t] of turns) { const r = rel(e.getBoundingClientRect()); const [ox, oy] = t.origin.split(' ').map(parseFloat); t.ox = r.x + ox; t.oy = r.y + oy; }
  const turnOf = (e) => {
    const on = chain(e).filter((n) => transformed.has(n) && n !== root);
    if (!on.length) return { ok: true, turn: null };
    if (on.length === 1 && turns.has(on[0])) { const { angle, tx, ty, ox, oy } = turns.get(on[0]); return { ok: true, turn: { angle, tx, ty, ox, oy } }; }
    return { ok: false };
  };

  /* Words: grouped by the block they flow in, with the breaks the browser made. */
  const blockOf = (n) => { let e = n.parentElement; while (e !== root && ['inline', 'contents'].includes(getComputedStyle(e).display)) e = e.parentElement; return e; };
  const blocks = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim() || n.parentElement.closest('svg')) continue;
    const b = blockOf(n);
    if (!blocks.has(b)) blocks.set(b, []);
    blocks.get(b).push(n);
  }
  const styleKey = (cs) => [cs.fontFamily, cs.fontSize, cs.fontWeight, cs.fontStyle, cs.color, cs.letterSpacing, cs.textTransform, cs.textDecorationLine].join('|');
  const texts = [];
  /* The lines of some of a block's words, as the browser broke them, with the nodes each line came from. */
  const runOf = (block, nodes) => {
    const size = parseFloat(getComputedStyle(nodes[0].parentElement).fontSize);
    const lines = []; let cur = null; let curTop = null;
    const pushLine = () => { if (cur && cur.text.trim()) lines.push({ ...cur, text: cur.text.replace(/\s+/g, ' ').trim() }); cur = null; };
    const own = new Set(nodes);
    const w2 = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w2.nextNode(); n; n = w2.nextNode()) {
      if (n.nodeName === 'BR' && blockOf(n) === block) { pushLine(); curTop = null; continue; }
      if (n.nodeType !== 3 || !own.has(n)) continue;
      const s = n.textContent;
      if (/^\s/.test(s) && cur) cur.text += ' ';
      const re = /\S+\s*/g; let m;
      while ((m = re.exec(s))) {
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].trimEnd().length);
        const rr = [...r.getClientRects()].find((q) => q.width > 0);
        if (!rr) continue;
        if (curTop !== null && rr.top > curTop + size * 0.5) pushLine();
        if (!cur) cur = { text: '', rects: [], nodes: new Set(), words: [] };
        curTop = rr.top; cur.rects.push(rr); cur.nodes.add(n); cur.text += m[0]; cur.words.push({ text: m[0], rect: rr, node: n });
      }
    }
    pushLine();
    return { nodes, lines };
  };
  const sameLine = (a, b) => a.lines.some((la) => b.lines.some((lb) => la.rects.some((r) => lb.rects.some((q) => Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 0.5 * Math.min(r.height, q.height)))));
  const label = (nodes) => [...nodes].map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  let textIndex = -1;
  for (const [block, nodes] of blocks) {
    /*
     * One style per text object, and one object per run of consecutive lines
     * in that style. "Inside the / waterfront / penthouse", with the middle
     * line in italic, is three objects; a block that mixes styles inside one
     * line stays in the artwork.
     */
    const groups = new Map();
    for (const n of nodes) { const k = styleKey(getComputedStyle(n.parentElement)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
    const runs = [...groups.values()].map((ns) => runOf(block, ns));
    const ordered = runs.flatMap((run) => run.lines.map((line) => ({ run, line }))).sort((a, b) => a.line.rects[0].top - b.line.rects[0].top);
    const segments = [];
    if (runs.some((a, i) => runs.some((b, j) => j > i && sameLine(a, b)))) {
      /*
       * Styles mixed inside a line ("Final [N] homes" with the number in the
       * accent, a dish and its price): each unbroken stretch of one style on
       * one line is its own object, placed where the browser put it.
       */
      const across = (r, q) => Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 0.5 * Math.min(r.height, q.height);
      for (const { run, line } of ordered) {
        const others = ordered.filter((o) => o.run !== run).flatMap((o) => o.line.words.map((w) => w.rect)).filter((q) => across(q, line.words[0].rect));
        let piece = [line.words[0]];
        const flush = () => segments.push({ run, piece: true, lines: [{ text: piece.map((w) => w.text).join('').replace(/\s+/g, ' ').trim(), rects: piece.map((w) => w.rect), nodes: new Set(piece.map((w) => w.node)) }] });
        for (let k = 1; k < line.words.length; k++) {
          const a = line.words[k - 1].rect; const b = line.words[k].rect;
          if (others.some((q) => q.left >= a.right - 1 && q.right <= b.left + 1)) { flush(); piece = []; }
          piece.push(line.words[k]);
        }
        flush();
      }
    } else {
      for (const item of ordered) {
        const last = segments[segments.length - 1];
        if (last && last.run === item.run) last.lines.push(item.line); else segments.push({ run: item.run, lines: [item.line] });
      }
    }
    for (const seg of segments) {
      const segNodes = new Set(seg.lines.flatMap((l) => [...l.nodes]));
      const owner = [...segNodes][0].parentElement;
      const cs = getComputedStyle(owner);
      const keep = (why) => kept.push({ text: label(segNodes), why });
      if ([...segNodes].some((n) => n.parentElement !== block && solid(getComputedStyle(n.parentElement).backgroundColor))) { keep('highlighted words'); continue; }
      if (cs.textShadow !== 'none' || parseFloat(cs.webkitTextStrokeWidth) > 0 || cs.webkitBackgroundClip === 'text' || cs.backgroundClip === 'text') { keep('shadow or outline'); continue; }
      const turn = turnOf(owner);
      if (cs.writingMode !== 'horizontal-tb' || !turn.ok) { keep('rotated'); continue; }
      if (cs.textDecorationLine !== 'none') { keep('underlined'); continue; }
      if (!['left', 'start', 'center', 'right', 'end'].includes(cs.textAlign)) { keep(`aligned ${cs.textAlign}`); continue; }
      const colour = solid(cs.color);
      if (!colour) continue;
      /* Words the board hides (a motion board's later frames) are not part of the still. */
      if (opacityOf(owner) < 0.01) continue;
      textIndex++;
      if (skipTexts.includes(textIndex)) { keep('did not match when re-drawn'); continue; }
      const size = parseFloat(cs.fontSize);
      const rects = seg.lines.flatMap((l) => l.rects);
      const x0 = Math.min(...rects.map((r) => r.left)); const x1 = Math.max(...rects.map((r) => r.right));
      const y0 = Math.min(...rects.map((r) => r.top));
      /* 'normal' leading is the face's own; the content box of one line measures it. */
      const lh = cs.lineHeight === 'normal' ? rects[0].height / size : parseFloat(cs.lineHeight) / size;
      const lineBoxH = lh * size;
      /* The line box, not the glyph box: the editor's text starts at the top of its box. */
      const top = y0 - (lineBoxH - rects[0].height) / 2;
      const box = { x: x0 - R.left, y: top - R.top, w: x1 - x0, h: seg.lines.length * lineBoxH };
      texts.push({
        key: textIndex, nodes: segNodes, text: seg.lines.map((l) => l.text).join('\n'),
        family: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase(),
        size, weight: parseInt(cs.fontWeight, 10) || 400, italic: cs.fontStyle === 'italic',
        tracking: cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) / size,
        lineHeight: lh, colour: hex(colour), opacity: opacityOf(owner),
        align: seg.piece ? 'left' : cs.textAlign === 'center' ? 'center' : ['right', 'end'].includes(cs.textAlign) ? 'right' : 'left',
        upper: cs.textTransform === 'uppercase', box, turn: turn.turn,
      });
    }
  }

  for (const [e, t] of turns) e.style.transform = t.inline;

  if (hide) {
    for (const s of shapes) { s.el.style.backgroundColor = 'transparent'; s.el.style.borderColor = 'transparent'; }
    const gone = new Set();
    for (const t of texts) for (const n of t.nodes) {
      if (gone.has(n) || !n.parentNode) continue;
      gone.add(n);
      const span = document.createElement('span'); span.style.color = 'transparent'; span.textContent = n.textContent; n.parentNode.replaceChild(span, n);
    }
  }
  const bg = solid(getComputedStyle(root).backgroundColor);
  const strip = ({ el, block, nodes, i, ...rest }) => rest;
  return { w: R.width, h: R.height, background: bg ? hex(bg) : null, shapes: shapes.map(strip), texts: texts.map(strip), kept, artCount: art.length };
}

/* Runs in the re-drawn page: every text box that wraps differently or is cut off. */
function textProblems() {
  const out = [];
  for (const d of document.querySelectorAll('[data-text]')) {
    const turned = d.style.transform; d.style.transform = 'none';
    const want = d.textContent.split('\n').length;
    const r = document.createRange(); r.selectNodeContents(d);
    const tops = new Set([...r.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)));
    const got = [...tops].sort((a, b) => a - b).filter((t, i, a) => i === 0 || t - a[i - 1] > 2).length;
    const id = d.getAttribute('data-text');
    if (got !== want) out.push({ id, why: `"${d.textContent.slice(0, 30)}" wraps into ${got} lines, not ${want}` });
    if (d.scrollWidth > d.clientWidth + 1 || d.scrollHeight > d.clientHeight + 1) out.push({ id, why: `"${d.textContent.slice(0, 30)}" is cut off by its box` });
    d.style.transform = turned;
  }
  return out;
}

function nearestWeight(key, want) {
  const ws = FACES[key]?.weights ?? [400];
  return ws.reduce((best, w) => (Math.abs(w - want) < Math.abs(best - want) ? w : best), ws[0]);
}

/* The document drawn the way DesignSurface draws it. */
function rebuiltHtml(doc) {
  const p = doc.pages[0];
  const pct = (v) => `${v * 100}%`;
  const objs = p.objects.map((o) => {
    const common = `position:absolute;left:${pct(o.x)};top:${pct(o.y)};width:${pct(o.w)};height:${pct(o.h)};opacity:${o.opacity};pointer-events:none;${o.rotation ? `transform:rotate(${o.rotation}deg);` : ''}`;
    if (o.type === 'image') return `<img src="/template-bank/${o.assetId.slice(5)}" style="${common}display:block;object-fit:${o.fit};">`;
    if (o.type === 'shape') {
      const radius = o.shape === 'ellipse' ? '50%' : o.cornerRadius ? `${o.cornerRadius * 100}cqw` : '0%';
      const border = o.stroke ? `border:${(o.strokeWidth ?? 0.002) * 100}cqw solid ${o.stroke};` : '';
      return `<div style="${common}background:${o.fill};border-radius:${radius};${border}"></div>`;
    }
    const face = FACES[o.font];
    return `<div data-text="${o.id}" style="${common}color:${o.colour};font-size:${o.size * 100}cqw;font-weight:${nearestWeight(o.font, o.weight)};`
      + `${o.tracking ? `letter-spacing:${o.tracking}em;` : ''}line-height:${o.lineHeight};text-align:${o.align};`
      + `${o.upper ? 'text-transform:uppercase;' : ''}${o.italic ? 'font-style:italic;' : ''}font-family:${esc(face.stack)};white-space:pre-wrap;overflow:hidden;">${esc(o.text)}</div>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_FACES}*,*::before,*::after{box-sizing:border-box}</style></head>`
    + `<body style="margin:0"><div id="page" style="position:relative;width:${p.width}px;height:${p.height}px;overflow:hidden;container-type:inline-size;background:${p.background ?? '#ffffff'}">${objs}</div></body></html>`;
}

/* Runs in the tool page: share of the editable parts' pixels that match. */
async function compare({ a, art, b, w, boxes }) {
  const load = async (b64) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); return i; };
  const [A, X, B] = await Promise.all([load(a), load(art), load(b)]);
  const W = Math.min(w, 800); const H = Math.round(A.height * (W / A.width));
  const px = (img) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(img, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; };
  const [pa, px2, pb] = [px(A), px(X), px(B)];
  const T = 56; let ink = 0; let miss = 0; let outside = 0;
  const diff = (p, q, i) => Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
  const k = W / w;
  const unmatched = (p, q, i) => {
    const x = (i / 4) % W; const y = Math.floor(i / 4 / W);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx; const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      if (diff2(p, i, q, (yy * W + xx) * 4) <= T) return false;
    }
    return true;
  };
  const diff2 = (p, i, q, j) => Math.max(Math.abs(p[i] - q[j]), Math.abs(p[i + 1] - q[j + 1]), Math.abs(p[i + 2] - q[j + 2]));
  const per = boxes.map((b) => ({ id: b.id, x0: Math.floor(b.x * k), y0: Math.floor(b.y * k), x1: Math.ceil((b.x + b.w) * k), y1: Math.ceil((b.y + b.h) * k), ink: 0, miss: 0 }));
  for (let i = 0; i < pa.length; i += 4) {
    const editable = diff(pa, px2, i) > T || diff(pb, px2, i) > T;
    /* Wrong only when no pixel within one step of it matches, either way:
       a stroke half a pixel lower is the same design; a word moved is not. */
    const wrong = diff(pa, pb, i) > T && (unmatched(pa, pb, i) || unmatched(pb, pa, i));
    if (editable) { ink++; if (wrong) miss++; } else if (wrong) outside++;
    if (!editable) continue;
    const x = (i / 4) % W; const y = Math.floor(i / 4 / W);
    for (const o of per) if (x >= o.x0 && x < o.x1 && y >= o.y0 && y < o.y1) { o.ink++; if (wrong) o.miss++; }
  }
  return { score: ink ? Math.round(1000 * (1 - miss / ink)) / 10 : 100, ink, miss, outside,
    objects: per.map((o) => ({ id: o.id, ink: o.ink, ratio: o.ink ? o.miss / o.ink : 0 })) };
}

async function webp(page, png, maxW, quality) {
  return page.evaluate(async ({ b64, maxW, quality }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const k = Math.min(1, maxW / img.width);
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/webp', quality));
    const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x);
    return btoa(s);
  }, { b64: png.toString('base64'), maxW, quality });
}

const round = (v) => Math.round(v * 1e5) / 1e5;

/* The Studio document: the locked artwork, then the boxes, then the words. */
function documentOf(id, file, accent, m, W, H) {
  const objects = [];
  let z = 0;
  const base = { rotation: 0, opacity: 1, visible: true, locked: false };
  objects.push({ ...base, id: 'art', type: 'image', name: 'Artwork (locked)', x: 0, y: 0, w: 1, h: 1, z: z++, locked: true,
    assetId: `bank:art/${id}.webp`, fit: 'cover' });
  for (const s of m.shapes) objects.push({
    ...base, id: `s${s.key}`, type: 'shape', name: s.ellipse ? 'Circle' : 'Box', z: z++,
    x: round(s.box.x / W), y: round(s.box.y / H), w: round(s.box.w / W), h: round(s.box.h / H),
    shape: s.ellipse ? 'ellipse' : 'rect', fill: s.fill ?? 'transparent',
    ...(s.stroke ? { stroke: s.stroke, strokeWidth: round(s.strokeWidth / W) } : {}),
    ...(s.radius > 0 && !s.ellipse ? { cornerRadius: round(s.radius / W) } : {}),
  });
  m.unknownFaces = [...new Set(m.texts.map((t) => t.family).filter((f) => !FACE[f]))];
  for (const t of m.texts) {
    /* Room to breathe: the editor wraps at the box edge, and the shipped
       subset of a face can set a line a hair wider than Google's copy. */
    const slack = t.box.w * 0.1 + t.size * 0.5;
    let x = t.align === 'center' ? t.box.x - slack / 2 : t.align === 'right' ? t.box.x - slack : t.box.x;
    let y = t.box.y;
    const w = t.box.w + slack; const h = t.box.h + t.size * 0.25;
    let rotation = 0;
    if (t.turn) {
      /* Turn the upright box's centre about the group's origin, as the board does; the editor turns the box about that centre. */
      const { angle, tx, ty, ox, oy } = t.turn;
      const a = angle * Math.PI / 180;
      const dx = x + w / 2 - ox; const dy = y + h / 2 - oy;
      const cx = ox + dx * Math.cos(a) - dy * Math.sin(a) + tx;
      const cy = oy + dx * Math.sin(a) + dy * Math.cos(a) + ty;
      x = cx - w / 2; y = cy - h / 2; rotation = Math.round(angle * 100) / 100;
    }
    objects.push({
      ...base, id: `t${t.key}`, type: 'text', name: t.text.split('\n')[0].slice(0, 40), z: z++, opacity: round(t.opacity), rotation,
      x: round(x / W), y: round(y / H), w: round(w / W), h: round(h / H),
      text: t.text, font: FACE[t.family] ?? 'neutral', size: round(t.size / W), weight: t.weight,
      ...(t.italic ? { italic: true } : {}),
      ...(t.tracking ? { tracking: round(t.tracking) } : {}),
      lineHeight: round(t.lineHeight), align: t.align, ...(t.upper ? { upper: true } : {}), colour: t.colour,
    });
  }
  return {
    schemaVersion: 2, title: file.replace(/\.dc\.html$/, ''), sourceTemplateKey: `bank:${id}`,
    ...(accent ? { accent } : {}),
    pages: [{ id: 'p1', name: 'Page 1', width: Math.round(W), height: Math.round(H), ...(m.background ? { background: m.background } : {}), objects }],
  };
}

const TYPES = { '.html': 'text/html', '.woff2': 'font/woff2', '.webp': 'image/webp', '.json': 'application/json', '.png': 'image/png' };

(async () => {
  for (const d of ['preview', 'art', 'doc']) fs.mkdirSync(path.join(outDir, d), { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME });
  /*
   * STILL=1: render motion boards as their designer's still, the
   * prefers-reduced-motion frame every looping board in the handoff carries.
   * Off by default so boards already published keep the frame they passed with.
   */
  const ctx = await browser.newContext({ javaScriptEnabled: false, deviceScaleFactor: 2, viewport: { width: 2000, height: 2000 }, ...(process.env.STILL === '1' ? { reducedMotion: 'reduce' } : {}) });
  /* One made-up origin serves the board, the re-draw, the app's fonts and the bank files. */
  let pageBody = '';
  await ctx.route('http://bank.local/**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/page') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: pageBody });
    const rel = decodeURIComponent(u.pathname);
    const file = rel.startsWith('/template-bank/') ? path.join(path.resolve(outDir), rel.slice(15)) : path.join(PUBLIC, rel);
    const inside = file.startsWith(path.resolve(outDir)) || file.startsWith(PUBLIC);
    if (!inside || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  const tool = await (await browser.newContext({ javaScriptEnabled: true })).newPage();
  await tool.setContent('<html><body></body></html>');
  const page = await ctx.newPage();
  const load = async (html) => {
    pageBody = html;
    await page.goto('http://bank.local/page', { waitUntil: 'networkidle' }).catch(() => {});
    await page.evaluate(() => document.fonts.ready);
  };
  const shot = () => page.locator('body > div').first().screenshot({ type: 'png', animations: 'disabled' });

  for (const file of boards) {
    const id = idOf(file);
    const { body, accent } = boardHtml(file);
    const boardPage = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">${body}</body></html>`;
    await load(boardPage);
    const original = await shot();
    /*
     * Up to PASSES passes. Each re-draws the document the editor's way; any
     * text or box that does not come out like the original (a line that
     * wraps, a glyph cut off by its box, a part the artwork paints over) goes
     * back into the artwork on the next pass, so what opens is what was drawn.
     */
    const skipTexts = []; const skipShapes = [];
    let m; let artPng; let doc; let qa; let problems; let W; let H;
    for (let pass = 0; pass < PASSES; pass++) {
      if (pass) await load(boardPage);
      m = await page.evaluate(analyse, { hide: true, skipTexts, skipShapes });
      artPng = await shot();
      W = m.w; H = m.h;
      doc = documentOf(id, file, accent, m, W, H);
      fs.writeFileSync(path.join(outDir, 'art', `${id}.webp`), Buffer.from(await webp(tool, artPng, Math.min(2 * W, 3200), 0.9), 'base64'));
      await load(rebuiltHtml(doc));
      const rebuilt = await shot();
      problems = await page.evaluate(textProblems);
      const boxes = doc.pages[0].objects.filter((o) => o.type !== 'image').map((o) => {
        const a = (o.rotation || 0) * Math.PI / 180; const w = o.w * W; const h = o.h * H;
        const bw = Math.abs(w * Math.cos(a)) + Math.abs(h * Math.sin(a)); const bh = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
        return { id: o.id, x: o.x * W + w / 2 - bw / 2, y: o.y * H + h / 2 - bh / 2, w: bw, h: bh };
      });
      qa = await tool.evaluate(compare, { a: original.toString('base64'), art: artPng.toString('base64'), b: rebuilt.toString('base64'), w: W, boxes });
      if (process.env.KEEP_REBUILT) fs.writeFileSync(path.join(outDir, `${id}.rebuilt${pass}.png`), rebuilt);
      if (process.env.DEBUG && pass === 0) for (const o of qa.objects.filter((x) => x.ink >= 20 && x.ratio > 0.2)) { const d = doc.pages[0].objects.find((y) => y.id === o.id); console.error(id, o.id, o.ratio.toFixed(2), d.type === "text" ? [d.font, d.weight, d.italic ? "i" : "", Math.round(d.size * W), d.tracking ?? 0, d.lineHeight, JSON.stringify(d.text.slice(0, 24))].join(" ") : d.shape); }
      const bad = new Set([...problems.map((p) => p.id), ...qa.objects.filter((o) => o.ink >= 20 && o.ratio > 0.2).map((o) => o.id)]);
      if (!bad.size || pass === PASSES - 1) break;
      for (const b of bad) {
        const key = Number(b.slice(1));
        if (b[0] === 't') skipTexts.push(key); else skipShapes.push(key);
      }
    }
    fs.writeFileSync(path.join(outDir, 'preview', `${id}.webp`), Buffer.from(await webp(tool, original, 800, 0.86), 'base64'));
    fs.writeFileSync(path.join(outDir, 'doc', `${id}.json`), JSON.stringify(doc));
    console.log(JSON.stringify({ id, file, w: Math.round(W), h: Math.round(H), texts: m.texts.length, shapes: m.shapes.length,
      artParts: m.artCount, kept: m.kept, unknownFaces: m.unknownFaces, score: qa.score, outside: qa.outside, problems: problems.map((p) => p.why) }));
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
