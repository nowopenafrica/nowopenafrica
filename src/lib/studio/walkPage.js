/*
 * Reads something drawn with HTML and SVG the way the browser paints it, and
 * returns one layer for every painted thing, bottom first, in page pixels.
 * layersFromWalk.ts turns that into a Studio page.
 *
 * Two things use it: the Template Bank converter (scripts/template-bank), and
 * opening a gallery layout in the Studio (lib/create/openTemplate.tsx). It
 * needs a real browser: it asks for computed styles and measured boxes. It
 * also changes what it is given (pseudo-elements made real, transforms taken
 * off), so give it a copy.
 */
/* eslint-disable */
import * as path_ from './vectorPath';
import { gradientLine, toHex } from './paint';

const VP = { ...path_, gradientLine, toHex };

export function walkPage(root, { skip, flow } = {}) {
  const notes = [];
  const note = (what) => { if (!notes.includes(what)) notes.push(what); };

  /* The still the screenshot shows: finished animations at their end, endless ones not started. */
  for (const a of root.getAnimations({ subtree: true })) { const end = a.effect.getComputedTiming().endTime; if (end === Infinity) a.cancel(); else a.finish(); }

  /* ── make everything painted a real element ─────────────────────────── */
  const style = document.createElement('style');
  style.textContent = '.np-b::before{content:none!important}.np-a::after{content:none!important}';
  document.head.appendChild(style);
  for (const e of [...root.querySelectorAll('*')]) {
    if (e instanceof SVGElement) continue;
    for (const p of ['::before', '::after']) {
      const cs = getComputedStyle(e, p);
      if (cs.content === 'none' || cs.content === 'normal' || cs.display === 'none') continue;
      const s = document.createElement('span');
      for (const k of cs) if (k !== 'content') s.style.setProperty(k, cs.getPropertyValue(k));
      s.textContent = /^"(.*)"$/s.test(cs.content) ? JSON.parse(cs.content) : '';
      if (p === '::before') { e.classList.add('np-b'); e.prepend(s); } else { e.classList.add('np-a'); e.append(s); }
    }
    if (e.tagName === 'INPUT') {
      const cs = getComputedStyle(e); const d = document.createElement('div'); const r = e.getBoundingClientRect();
      for (const k of cs) d.style.setProperty(k, cs.getPropertyValue(k));
      d.style.width = `${r.width}px`; d.style.height = `${r.height}px`; d.style.display = 'flex'; d.style.alignItems = 'center'; d.style.color = getComputedStyle(e, '::placeholder').color;
      d.textContent = e.value || e.placeholder; e.replaceWith(d);
    }
  }
  const SVGNS = 'http://www.w3.org/2000/svg';
  for (let u = root.querySelector('use'); u; u = root.querySelector('use')) {
    const t = root.querySelector(u.getAttribute('href') || u.getAttribute('xlink:href') || '#none');
    const g = document.createElementNS(SVGNS, 'g');
    for (const a of u.attributes) if (!['x', 'y', 'href', 'xlink:href', 'width', 'height', 'transform'].includes(a.name)) g.setAttribute(a.name, a.value);
    g.setAttribute('transform', `${u.getAttribute('transform') || ''} translate(${u.getAttribute('x') || 0} ${u.getAttribute('y') || 0})`);
    if (t) { const c = t.cloneNode(true); c.removeAttribute('id'); if (t.tagName === 'symbol') { g.append(...c.childNodes); } else g.append(c); }
    u.replaceWith(g);
  }

  const R = root.getBoundingClientRect();
  const PW = R.width; const PH = R.height;

  /* ── transforms, taken off so everything can be measured upright ─────── */
  const css = new Map();
  const cs = (e) => { let c = css.get(e); if (!c) { c = getComputedStyle(e); css.set(e, c); } return c; };
  const isSvgInner = (e) => e instanceof SVGElement && !!e.ownerSVGElement;
  const turned = [];
  for (const e of [root, ...root.querySelectorAll('*')]) {
    if (isSvgInner(e)) continue;
    const c = getComputedStyle(e);
    if (c.transform !== 'none' || c.perspective !== 'none') turned.push([e, { m: c.transform === 'none' ? null : new DOMMatrix(c.transform), origin: c.transformOrigin, persp: c.perspective === 'none' ? 0 : parseFloat(c.perspective), po: c.perspectiveOrigin, keep3d: c.transformStyle === 'preserve-3d' }]);
  }
  for (const [e] of turned) e.style.setProperty('transform', 'none', 'important');
  const T = new Map(turned);
  const rel = (r) => ({ x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height });
  const boxOf = (e) => rel(e.getBoundingClientRect());
  const about = (x, y, m) => new DOMMatrix().translate(x, y).multiply(m).translate(-x, -y);
  const mats = new Map();
  const matOf = (e) => {
    if (!e || e === root.parentElement) return new DOMMatrix();
    if (mats.has(e)) return mats.get(e);
    let m = matOf(e.parentElement);
    const p = T.get(e.parentElement);
    if (p && !p.keep3d) { m = DOMMatrix.fromMatrix(m); m.m13 = m.m23 = m.m43 = m.m31 = m.m32 = m.m34 = 0; m.m33 = 1; }
    if (p?.persp) { const b = boxOf(e.parentElement); const [x, y] = p.po.split(' ').map(parseFloat); const v = new DOMMatrix(); v.m34 = -1 / p.persp; m = m.multiply(about(b.x + x, b.y + y, v)); }
    const t = T.get(e);
    if (t?.m) { const b = boxOf(e); const [x, y] = t.origin.split(' ').map(parseFloat); m = m.multiply(about(b.x + x, b.y + y, t.m)); }
    mats.set(e, m);
    return m;
  };
  const pt = (m, x, y) => { const p = new DOMPoint(x, y).matrixTransform(m); return [p.x / p.w, p.y / p.w]; };
  /* The flat transform nearest to `m` round a point: exact unless the board uses perspective. */
  const flat = (m, x, y) => {
    if (!m.m14 && !m.m24) return [m.a, m.b, m.c, m.d, m.e, m.f];
    const [ox, oy] = pt(m, x, y); const [ax, ay] = pt(m, x + 0.5, y); const [bx, by] = pt(m, x, y + 0.5); const [cx, cy] = pt(m, x - 0.5, y); const [dx, dy] = pt(m, x, y - 0.5);
    const [a, b, c, d] = [ax - cx, ay - cy, bx - dx, by - dy];
    note('perspective');
    return [a, b, c, d, ox - a * x - c * y, oy - b * x - d * y];
  };
  const parts2 = ([a, b, c, d]) => {
    const sx = Math.hypot(a, b) || 1e-6; const sy = (a * d - b * c) / sx || 1e-6;
    return { sx, sy: Math.abs(sy), flip: sy < 0, angle: (Math.atan2(b, a) * 180) / Math.PI, skew: (Math.atan((a * c + b * d) / sx / sy) * 180) / Math.PI };
  };
  const by = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const mul = (m, n) => VP.multiply(m, n);
  const similar = (m) => { const p = parts2(m); return Math.abs(p.sx - p.sy) / p.sx < 0.01 && Math.abs(p.skew) < 0.3; };

  /* ── colours ─────────────────────────────────────────────────────────── */
  const rgba = (c) => { const h = VP.toHex(c); if (!h) return null; const n = (i) => parseInt(h.slice(i, i + 2), 16); const a = h.length > 7 ? n(7) / 255 : 1; return a > 0 ? { hex: h, six: h.slice(0, 7), a } : null; };
  const fade = (h, k) => { if (!h || k >= 0.999) return h; const a = (h.length > 7 ? parseInt(h.slice(7), 16) / 255 : 1) * k; return h.slice(0, 7) + Math.round(a * 255).toString(16).padStart(2, '0'); };
  const top = (s, sep = ',') => { const out = []; let d = 0; let f = 0; [...s].forEach((c, i) => { if (c === '(') d++; else if (c === ')') d--; else if (!d && (sep === ' ' ? c === ' ' : c === sep)) { out.push(s.slice(f, i)); f = i + 1; } }); out.push(s.slice(f)); return out.map((x) => x.trim()).filter(Boolean); };
  const mix = (a, b, t) => { const v = (h, i) => (i < 7 ? parseInt(h.slice(i, i + 2), 16) : h.length > 7 ? parseInt(h.slice(7), 16) : 255); return '#' + [1, 3, 5, 7].map((i) => Math.round(v(a, i) + (v(b, i) - v(a, i)) * t).toString(16).padStart(2, '0')).join(''); };
  /* Stops given along t, said again along a line that runs from t = a to t = b. */
  const restop = (stops, a, b) => {
    let s = stops.map((q) => ({ colour: q.colour, at: (q.at - a) / (b - a) }));
    if (b < a) s = s.reverse();
    const at = (x) => { if (x <= s[0].at) return s[0].colour; for (let i = 1; i < s.length; i++) if (x <= s[i].at) return s[i].at === s[i - 1].at ? s[i].colour : mix(s[i - 1].colour, s[i].colour, (x - s[i - 1].at) / (s[i].at - s[i - 1].at)); return s[s.length - 1].colour; };
    const inside = s.filter((q) => q.at > 0 && q.at < 1);
    const out = [{ colour: at(0), at: 0 }, ...inside, { colour: at(1), at: 1 }];
    return out.map((q) => ({ ...q, colour: q.colour.endsWith('ff') && q.colour.length === 9 ? q.colour.slice(0, 7) : q.colour }));
  };

  /* ── geometry of outlines, in page pixels ────────────────────────────── */
  const flatten = (seg, step = 8) => {
    const out = []; let from = [0, 0];
    for (const s of seg) {
      if (s.c === 'Z') continue;
      if (s.c === 'C') { const [a, b, c, d, e, f] = s.p; for (let i = 1; i <= step; i++) { const t = i / step; const u = 1 - t; out.push([u * u * u * from[0] + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * e, u * u * u * from[1] + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * f]); } from = [e, f]; }
      else { out.push(s.p); from = s.p; }
    }
    return out;
  };
  const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
  const convex = (p) => { let sign = 0; for (let i = 0; i < p.length; i++) { const [a, b, c] = [p[i], p[(i + 1) % p.length], p[(i + 2) % p.length]]; const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(z) < 0.5) continue; if (sign && Math.sign(z) !== sign) return false; sign = Math.sign(z); } return true; };
  /* What of `subject` lies inside the convex polygon `by`. */
  const clipPoly = (subject, by) => {
    let out = subject; const dir = area(by) > 0 ? 1 : -1;
    for (let i = 0; i < by.length && out.length; i++) {
      const a = by[i]; const b = by[(i + 1) % by.length];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) continue;
      const side = (p) => dir * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
      const next = [];
      out.forEach((p, k) => { const q = out[(k + 1) % out.length]; const [sp, sq] = [side(p), side(q)]; if (sp >= 0) next.push(p); if (sp * sq < 0) { const t = sp / (sp - sq); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
      out = next;
    }
    return out;
  };
  const near = (p, poly) => { /* inside, or within a pixel of it */
    let inside = false; let gap = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, ay] = poly[i]; const [bx, by_] = poly[j];
      if ((ay > p[1]) !== (by_ > p[1]) && p[0] < ((bx - ax) * (p[1] - ay)) / (by_ - ay) + ax) inside = !inside;
      const l = (bx - ax) ** 2 + (by_ - ay) ** 2; const t = l ? Math.max(0, Math.min(1, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by_ - ay)) / l)) : 0;
      gap = Math.min(gap, Math.hypot(p[0] - ax - t * (bx - ax), p[1] - ay - t * (by_ - ay)));
    }
    return inside || gap < 0.8;
  };
  const PAGE = [[0, 0], [PW, 0], [PW, PH], [0, PH]];
  const bounds = (p) => { const xs = p.map((q) => q[0]); const ys = p.map((q) => q[1]); const x = Math.min(...xs); const y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
  const cornerPath = (b, r) => { /* r: [tl, tr, br, bl] as [rx, ry] */
    const { x, y, w, h } = b; const [tl, tr, br, bl] = r;
    const a = (q, ex, ey) => (q[0] > 0 && q[1] > 0 ? `A${q[0]} ${q[1]} 0 0 1 ${ex} ${ey}` : `L${ex} ${ey}`);
    return VP.parsePath(`M${x + tl[0]} ${y}L${x + w - tr[0]} ${y}${a(tr, x + w, y + tr[1])}L${x + w} ${y + h - br[1]}${a(br, x + w - br[0], y + h)}L${x + bl[0]} ${y + h}${a(bl, x, y + h - bl[1])}L${x} ${y + tl[1]}${a(tl, x + tl[0], y)}Z`);
  };
  const seg = (path, m) => (Array.isArray(m) ? VP.transformPath(path, m) : path.map((s) => { if (s.c === 'Z') return s; const p = []; for (let i = 0; i < s.p.length; i += 2) p.push(...pt(m, s.p[i], s.p[i + 1])); return { c: s.c, p }; }));
  const polySeg = (polys) => polys.filter((p) => p.length > 2).flatMap((p) => [{ c: 'M', p: p[0] }, ...p.slice(1).map((q) => ({ c: 'L', p: q })), { c: 'Z' }]);

  /* ── the layers ──────────────────────────────────────────────────────── */
  const items = []; const groups = []; const pieces = [];
  const newGroup = (name, st) => { groups.push({ id: groups.length, name, parent: st.group ?? null }); return groups.length - 1; };
  /*
   * `at` is the state a thing is painted in: how faint, what it is cut to, its
   * group. `outline` is its edge, to tell whether a cut touches it at all.
   */
  const emit = (st, item, outline) => {
    if (st.opacity < 0.01) return null;
    const grow = item.blur ? item.blur * 2 : 0;
    const b = bounds(outline);
    if (b.x - grow > PW || b.y - grow > PH || b.x + b.w + grow < 0 || b.y + b.h + grow < 0) return null;
    let cut = null;
    for (const c of st.clips) {
      const test = grow ? [[b.x - grow, b.y - grow], [b.x + b.w + grow, b.y - grow], [b.x + b.w + grow, b.y + b.h + grow], [b.x - grow, b.y + b.h + grow]] : outline;
      if (test.every((p) => near(p, c))) continue;
      cut = !cut ? c : convex(c) ? clipPoly(cut, c) : clipPoly(c, cut);
      if (cut.length < 3) return null;
    }
    if (cut) { const seen = clipPoly([[b.x - grow, b.y - grow], [b.x + b.w + grow, b.y - grow], [b.x + b.w + grow, b.y + b.h + grow], [b.x - grow, b.y + b.h + grow]], convex(cut) ? cut : PAGE); if (seen.length < 3 || Math.abs(area(seen)) < 0.5) return null; }
    /* A plain box cut to a wedge or a strip is that wedge: its handles belong round what is seen. */
    if (cut && item.kind === 'shape' && !item.ellipse && !item.radius && !item.stroke && !item.blur && !item.shadow && item.fill && !item.fill.includes('gradient') && outline.length === 4) {
      const seen = convex(cut) ? clipPoly(outline, cut) : clipPoly(cut, outline);
      if (seen.length >= 3 && seen.length <= 40) {
        const q = bounds(seen); const square = seen.every(([x, y]) => (Math.abs(x - q.x) < 0.05 || Math.abs(x - q.x - q.w) < 0.05) && (Math.abs(y - q.y) < 0.05 || Math.abs(y - q.y - q.h) < 0.05));
        const { x: _x, y: _y, w: _w, h: _h, ...kept } = item;
        item = square ? { ...kept, x: q.x, y: q.y, w: q.w, h: q.h, angle: 0, skew: 0, flip: false } : { kind: 'vector', name: item.name, parts: [{ seg: polySeg([seen]), part: { fill: item.fill } }] };
        cut = null; Object.assign(b, q);
      }
    }
    const out = { ...item, opacity: st.opacity, group: st.group ?? null, ...(cut ? { cut } : {}), ...(st.blend ? { blend: st.blend } : {}), ...(st.blur ? { blur: st.blur } : {}), ...(st.role ? { role: st.role } : {}), bounds: b };
    items.push(out);
    return out;
  };
  const vector = (st, name, list, extra = {}) => { /* list: [{ seg (page), part }] */
    const live = list.filter((l) => l.seg.length > 1);
    if (!live.length) return null;
    return emit(st, { kind: 'vector', name, parts: live, ...extra }, live.flatMap((l) => flatten(l.seg)));
  };
  /* A plain box or ellipse in layout pixels, turned by `m`. */
  const shape = (st, name, b, m, o) => {
    const f = flat(m, b.x + b.w / 2, b.y + b.h / 2); const p = parts2(f);
    const path = o.ellipse ? VP.ellipsePath(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2) : cornerPath(b, Array(4).fill([o.radius || 0, o.radius || 0]));
    const page = seg(path, m.m14 || m.m24 ? m : f);
    const uneven = Math.abs(p.sx - p.sy) / p.sx > 0.02 && (o.radius || o.stroke);
    if (uneven || m.m14 || m.m24) return vector(st, name, [{ seg: page, part: { ...(o.fill && !o.fill.includes('gradient') ? { fill: o.fill } : {}), ...(o.stroke ? { stroke: o.stroke, strokeWidth: o.strokeWidth * p.sx } : {}) } }]);
    const [cx, cy] = by(f, b.x + b.w / 2, b.y + b.h / 2); const w = b.w * p.sx; const h = b.h * p.sy;
    return emit(st, { kind: 'shape', name, ellipse: !!o.ellipse, x: cx - w / 2, y: cy - h / 2, w, h, angle: p.angle, skew: p.skew, flip: p.flip, fill: o.fill || null, stroke: o.stroke || null, strokeWidth: (o.strokeWidth || 0) * p.sx, radius: (o.radius || 0) * p.sx, ...(o.blur ? { blur: o.blur * p.sx } : {}), ...(o.shadow ? { shadow: { ...o.shadow, x: o.shadow.x * p.sx, y: o.shadow.y * p.sx, blur: o.shadow.blur * p.sx } } : {}) }, flatten(page));
  };

  /* ── CSS gradients ───────────────────────────────────────────────────── */
  const len = (v, full) => (v.endsWith('%') ? (parseFloat(v) / 100) * full : parseFloat(v));
  const stopsOf = (list, full) => {
    const s = [];
    for (const p of list) { const bits = top(p, ' '); const colour = VP.toHex(bits[0]) ?? null; if (!colour) { note(`stop ${p}`); continue; } const at = bits.slice(1).map((v) => len(v, full)); if (!at.length) s.push({ colour, at: null }); for (const a of at) s.push({ colour, at: a }); }
    if (s[0].at === null) s[0].at = 0; if (s[s.length - 1].at === null) s[s.length - 1].at = full;
    for (let i = 1; i < s.length; i++) if (s[i].at === null) { let j = i; while (s[j].at === null) j++; const n = j - i + 1; for (let k = i; k < j; k++) s[k].at = s[i - 1].at + ((s[j].at - s[i - 1].at) * (k - i + 1)) / n; }
    for (let i = 1; i < s.length; i++) s[i].at = Math.max(s[i].at, s[i - 1].at);
    return s;
  };
  const readGradient = (g, b) => {
    const [, repeat, kind, inner] = /^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/s.exec(g) || [];
    if (!kind) return null;
    const list = top(inner);
    if (kind === 'linear') {
      let a = 180;
      const deg = /^(-?[\d.]+)deg$/.exec(list[0]); const to = /^to (.*)$/.exec(list[0]);
      if (deg) { a = Number(deg[1]); list.shift(); } else if (to) {
        list.shift(); const v = to[1].includes('top') ? -1 : to[1].includes('bottom') ? 1 : 0; const h = to[1].includes('right') ? 1 : to[1].includes('left') ? -1 : 0;
        a = v && h ? (Math.atan2(h * b.h, -v * b.w) * 180) / Math.PI : (Math.atan2(h, -v) * 180) / Math.PI;
      }
      const r = (a * Math.PI) / 180; const L = Math.abs(b.w * Math.sin(r)) + Math.abs(b.h * Math.cos(r));
      return { kind, repeat: !!repeat, angle: ((a % 360) + 360) % 360, L, stops: stopsOf(list, L) };
    }
    if (kind === 'radial') {
      let cx = b.w / 2; let cy = b.h / 2; let size = 'farthest-corner'; let circle = false;
      if (!VP.toHex(top(list[0], ' ')[0])) {
        const [s, at] = list.shift().split(/\s*\bat\s+/);
        if (at) { const [x, y] = at.split(' '); cx = len(x, b.w); cy = len(y, b.h); }
        circle = /circle/.test(s); size = s.replace(/circle|ellipse/, '').trim() || size;
      }
      let rx; let ry; const dx = Math.max(cx, b.w - cx); const dy = Math.max(cy, b.h - cy); const nx = Math.min(cx, b.w - cx); const ny = Math.min(cy, b.h - cy);
      const nums = size.split(' ');
      if (/^[\d.]/.test(size)) { rx = len(nums[0], b.w); ry = nums[1] ? len(nums[1], b.h) : rx; if (!nums[1]) circle = true; }
      else if (size === 'closest-side') { [rx, ry] = circle ? [Math.min(nx, ny), Math.min(nx, ny)] : [nx, ny]; }
      else if (size === 'farthest-side') { [rx, ry] = circle ? [Math.max(dx, dy), Math.max(dx, dy)] : [dx, dy]; }
      else if (size === 'closest-corner') { [rx, ry] = circle ? [Math.hypot(nx, ny), Math.hypot(nx, ny)] : [nx * Math.SQRT2, ny * Math.SQRT2]; }
      else [rx, ry] = circle ? [Math.hypot(dx, dy), Math.hypot(dx, dy)] : [dx * Math.SQRT2, dy * Math.SQRT2];
      return { kind, repeat: !!repeat, cx, cy, rx, ry, circle, stops: stopsOf(list, rx) };
    }
    let from = 0; const f = /^from ([\d.-]+)deg/.exec(list[0]); if (f) { from = Number(f[1]); list.shift(); }
    const stops = stopsOf(list.map((s) => s.replace(/([\d.]+)deg/g, (_, d) => `${Number(d) / 3.6}%`)), 1);
    return { kind, repeat: !!repeat, from, stops };
  };
  const pc = (v) => `${Math.round(v * 1000) / 10}%`;
  const line = (stops) => stops.map((s) => `${s.colour} ${pc(s.at)}`).join(', ');
  const gradientCss = (g, b) => {
    if (g.kind === 'linear') return `linear-gradient(${Math.round(g.angle * 10) / 10}deg, ${line(restop(g.stops, 0, g.L))})`;
    return `radial-gradient(${pc(g.rx / b.w)} ${pc(g.ry / b.h)} at ${pc(g.cx / b.w)} ${pc(g.cy / b.h)}, ${line(restop(g.stops, 0, g.rx))})`;
  };
  /* Flat bands of a gradient; a soft change between two is cut into thin steps. */
  const bandsOf = (stops) => {
    const out = [];
    for (let i = 1; i < stops.length; i++) {
      const [a, b] = [stops[i - 1], stops[i]];
      if (b.at - a.at < 0.02) continue;
      if (a.colour === b.colour) { if (rgba(a.colour)) out.push({ colour: a.colour, from: a.at, to: b.at }); continue; }
      const n = b.at - a.at < 1.5 ? 1 : 12;
      for (let k = 0; k < n; k++) { const c = mix(a.colour, b.colour, (k + 0.5) / n); if (rgba(c) && rgba(c).a > 0.02) out.push({ colour: c, from: a.at + ((b.at - a.at) * k) / n, to: a.at + ((b.at - a.at) * (k + 1)) / n }); }
    }
    return out;
  };
  /* Polygons of a gradient's flat bands inside `b` (layout pixels), by colour. */
  const bandPolys = (g, b) => {
    const by = new Map(); const add = (c, p) => { if (p.length < 3) return; if (!by.has(c)) by.set(c, []); by.get(c).push(p); };
    const box = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
    if (g.kind === 'linear') {
      const r = (g.angle * Math.PI) / 180; const d = [Math.sin(r), -Math.cos(r)]; const n = [-d[1], d[0]];
      const o = [b.x + b.w / 2 - (d[0] * g.L) / 2, b.y + b.h / 2 - (d[1] * g.L) / 2]; const far = b.w + b.h;
      const first = g.stops[0].at; const period = g.stops[g.stops.length - 1].at - first;
      const bands = bandsOf(g.stops);
      if (!g.repeat) { const s0 = g.stops[0]; const s1 = g.stops[g.stops.length - 1]; if (s0.at > 0 && rgba(s0.colour)) bands.push({ colour: s0.colour, from: 0, to: s0.at }); if (s1.at < g.L && rgba(s1.colour)) bands.push({ colour: s1.colour, from: s1.at, to: g.L }); }
      const [k0, k1] = g.repeat ? [Math.floor(-first / period) - 1, Math.ceil(g.L / period) + 1] : [0, 0];
      for (let k = k0; k <= k1; k++) for (const s of bands) {
        const [u, v] = [Math.max(-0.01, s.from + k * period), Math.min(g.L + 0.01, s.to + k * period)];
        if (v <= u) continue;
        add(s.colour, clipPoly([[o[0] + d[0] * u - n[0] * far, o[1] + d[1] * u - n[1] * far], [o[0] + d[0] * v - n[0] * far, o[1] + d[1] * v - n[1] * far], [o[0] + d[0] * v + n[0] * far, o[1] + d[1] * v + n[1] * far], [o[0] + d[0] * u + n[0] * far, o[1] + d[1] * u + n[1] * far]], box));
      }
    } else if (g.kind === 'conic') {
      const c = [b.x + b.w / 2, b.y + b.h / 2]; const far = b.w + b.h; const period = g.stops[g.stops.length - 1].at;
      for (let k = 0; k < (g.repeat ? Math.ceil(1 / period) : 1); k++) for (const s of bandsOf(g.stops.map((q) => ({ ...q, at: q.at * 100 })))) {
        const [u, v] = [s.from / 100 + k * period, Math.min(1, s.to / 100 + k * period)]; const n = Math.max(1, Math.ceil((v - u) * 40));
        const ray = (t) => { const a = ((g.from + t * 360) * Math.PI) / 180; return [c[0] + Math.sin(a) * far, c[1] - Math.cos(a) * far]; };
        if (v > u) for (let i = 0; i < n; i++) add(s.colour, clipPoly([c, ray(u + ((v - u) * i) / n), ray(u + ((v - u) * (i + 1)) / n)], box));
      }
    } else note('tiled glow');
    return by;
  };
  const patternName = (n) => (n > 1 ? 'Pattern' : 'Stripes');

  /* ── one element's own box ───────────────────────────────────────────── */
  const words = (e) => e.textContent.replace(/\s+/g, ' ').trim();
  const nameOf = (e, plain) => { if (e.dataset?.name) return e.dataset.name; const w = words(e); return w && w.length <= 28 ? `${plain} behind “${w}”` : plain; };
  const shadowsOf = (v) => (v === 'none' ? [] : top(v).map((s) => { const c = /rgba?\([^)]*\)|#\w+/.exec(s)[0]; const [x, y, b = 0, sp = 0] = s.replace(c, '').replace('inset', '').trim().split(/\s+/).map(parseFloat); return { c: rgba(c), x, y, blur: b, spread: sp, inset: /inset/.test(s) }; }).filter((s) => s.c));
  const radiiOf = (c, b) => {
    const r = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((k) => { const [x, y = x] = c[`border${k}Radius`].split(' '); return [len(x, b.w), len(y, b.h)]; });
    const k = Math.min(1, b.w / (r[0][0] + r[1][0] || 1), b.w / (r[3][0] + r[2][0] || 1), b.h / (r[0][1] + r[3][1] || 1), b.h / (r[1][1] + r[2][1] || 1));
    return r.map(([x, y]) => [x * k, y * k]);
  };
  const dashFor = (L, w, closed, dotted) => {
    if (dotted && w > 3) { const n = Math.max(1, Math.round(L / (2 * w))); return { dash: [0, L / n], cap: undefined }; }
    const [d, g] = dotted ? [w, w] : [w * (w >= 3 ? 2 : 3), w * (w >= 3 ? 1 : 2)];
    const n = Math.floor((closed ? L : L + g) / (d + g)); const gap = (k) => (L - k * d) / (closed ? k : k - 1);
    if (n < 2) return { dash: [d, g], cap: 'butt' };
    const [lo, hi] = [gap(n), gap(n + 1)];
    return { dash: [d, hi <= 0 || Math.abs(lo - g) < Math.abs(hi - g) ? lo : hi], cap: 'butt' };
  };

  /* A photograph: a picture layer in the same frame, at the same focal point. */
  const photo = (e, st, b, m) => {
    const c = cs(e); const f = flat(m, b.x + b.w / 2, b.y + b.h / 2); const p = parts2(f); const [cx, cy] = by(f, b.x + b.w / 2, b.y + b.h / 2); const r = radiiOf(c, b)[0][0];
    const [fx, fy] = c.objectPosition.split(' ').map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : 0.5));
    emit(st, { kind: 'image', name: e.alt || 'Photo', src: e.getAttribute('src'), fit: c.objectFit === 'contain' ? 'contain' : 'cover', focus: [fx, fy ?? 0.5], ...(e.dataset.duotone ? { duotone: e.dataset.duotone.split(' ') } : {}), x: cx - (b.w * p.sx) / 2, y: cy - (b.h * p.sy) / 2, w: b.w * p.sx, h: b.h * p.sy, angle: p.angle, radius: r * p.sx }, [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => by(f, x, y)));
  };
  const paintBox = (e, st, b, m) => {
    paintGround(e, st, b, m);
    if (e.tagName !== 'IMG') return;
    const c = cs(e); const w = (k) => parseFloat(c[`padding${k}`]) + parseFloat(c[`border${k}Width`]);
    photo(e, st, { x: b.x + w('Left'), y: b.y + w('Top'), w: b.w - w('Left') - w('Right'), h: b.h - w('Top') - w('Bottom') }, m);
  };
  const paintGround = (e, st, b, m) => {
    const c = cs(e);
    if (b.w <= 0 && b.h <= 0) return;
    const slot = st.slot === e;
    const f = flat(m, b.x + b.w / 2, b.y + b.h / 2); const scale = parts2(f).sx;
    const warped = m.m14 || m.m24 ? m : f;
    const r = radiiOf(c, b);
    const even = r.every(([x, y]) => Math.abs(x - r[0][0]) < 0.3 && Math.abs(y - r[0][1]) < 0.3);
    const ellipse = even && Math.abs(r[0][0] - b.w / 2) < 0.6 && Math.abs(r[0][1] - b.h / 2) < 0.6 && b.w > 1;
    const plain = even && (ellipse || Math.abs(r[0][0] - r[0][1]) < 0.3);
    const radius = ellipse ? 0 : r[0][0];
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((s) => ({ w: c[`border${s}Style`] === 'none' ? 0 : parseFloat(c[`border${s}Width`]), c: rgba(c[`border${s}Color`]), s: c[`border${s}Style`] }));
    const bordered = sides.some((s) => s.w > 0 && s.c);
    const same = sides.every((s) => s.w === sides[0].w && s.s === sides[0].s && (s.c?.hex ?? '') === (sides[0].c?.hex ?? ''));
    const fill = rgba(c.backgroundColor);
    const clipText = c.webkitBackgroundClip === 'text' || c.backgroundClip === 'text';
    const images = c.backgroundImage === 'none' || clipText ? [] : top(c.backgroundImage);
    const shadows = shadowsOf(c.boxShadow);
    const outer = shadows.filter((s) => !s.inset); const inset = shadows.filter((s) => s.inset);
    const solidLine = bordered && same && sides[0].s === 'solid' && plain && sides[0].w * 2 < Math.min(b.w, b.h);
    const simple = plain && !images.length;
    const asShadow = outer.length === 1 && !outer[0].spread && fill && fill.a > 0.98 && plain && similar(f) ? outer[0] : null;
    const count = (asShadow ? 0 : outer.length) + (fill || slot ? 1 : 0) + images.length + inset.length + (bordered && !(simple && solidLine && fill) ? 1 : 0);
    if (!count) return;
    const own = count > 1 && !slot ? { ...st, group: newGroup(nameOf(e, 'Box'), st) } : st;
    const extra = slot ? { ...own, role: 'picture-note' } : own;
    const kind = ellipse ? 'Circle' : b.h <= 4 || b.w <= 4 ? 'Line' : 'Box';
    const grown = (d) => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });
    const rGrown = (d) => r.map(([x, y]) => [x > 0 ? Math.max(0, x + d) : 0, y > 0 ? Math.max(0, y + d) : 0]);

    for (const s of asShadow ? [] : [...outer].reverse()) {
      if (ellipse && s.blur && !fill && !images.length && !s.x && !s.y && Math.abs(b.w - b.h) < 0.5) {
        /* A glow round an empty circle: nothing is painted inside it. */
        const edge0 = b.w / 2; const reach = edge0 + s.spread + s.blur; const out = (d) => 1 / (1 + Math.exp((1.7 * (d - edge0 - s.spread)) / (s.blur / 2)));
        const at = (d) => `${Math.round((d / reach) * 10000) / 100}%`; const n = 10;
        const stops = [`${s.c.six}00 0%`, `${s.c.six}00 ${at(edge0 - 0.01)}`, ...Array.from({ length: n + 1 }, (_, i) => { const d = edge0 + ((reach - edge0) * i) / n; return `${fade(s.c.hex, i === n ? 0 : Math.min(0.998, out(d)))} ${at(d)}`; })];
        shape(extra, 'Glow', grown(s.spread + s.blur), m, { ellipse: true, fill: `radial-gradient(50% 50% at 50% 50%, ${stops.join(', ')})` }); continue;
      }
      const g = grown(s.spread); g.x += s.x; g.y += s.y;
      if (!s.blur && !(fill?.a > 0.98)) { /* only the part outside the box is painted */
        vector(extra, 'Edge', [{ seg: seg([...cornerPath(g, rGrown(s.spread)), ...cornerPath(b, r)], warped), part: { fill: s.c.hex, evenOdd: true } }]);
      } else if (plain) shape(extra, s.blur ? 'Shadow' : 'Edge', g, m, { ellipse, radius: radius ? Math.max(0, radius + s.spread) : 0, fill: s.c.hex, blur: s.blur / 2 });
      else vector(extra, 'Shadow', [{ seg: seg(cornerPath(g, rGrown(s.spread)), warped), part: { fill: s.c.hex } }], s.blur ? { blur: (s.blur / 2) * scale } : {});
    }
    const joined = simple && solidLine && (fill || slot);
    if (fill || slot) {
      const o = { ellipse, radius, fill: fill?.hex ?? 'transparent', ...(joined ? { stroke: sides[0].c.hex, strokeWidth: sides[0].w } : {}), ...(asShadow ? { shadow: { x: asShadow.x, y: asShadow.y, blur: asShadow.blur, colour: asShadow.c.six, opacity: asShadow.c.a } } : {}) };
      if (plain) shape(slot ? { ...own, role: 'picture' } : own, slot ? 'Picture' : nameOf(e, kind), b, m, o);
      else if (slot) shape({ ...own, role: 'picture', clips: [...own.clips, flatten(seg(cornerPath(b, r), warped))] }, 'Picture', b, m, { fill: o.fill });
      else vector(own, nameOf(e, 'Box'), [{ seg: seg(cornerPath(b, r), warped), part: { fill: o.fill } }], outer.length ? {} : {});
    }
    /* Layers of the background, the last one lowest. */
    const inner = { x: b.x + sides[3].w, y: b.y + sides[0].w, w: b.w - sides[3].w - sides[1].w, h: b.h - sides[0].w - sides[2].w };
    const at = (list, i) => list[i % list.length];
    const [sizes, posX, posY] = [top(c.backgroundSize), top(c.backgroundPositionX), top(c.backgroundPositionY)]; const reps = top(c.backgroundRepeat);
    for (let i = images.length - 1; i >= 0; i--) {
      const size = at(sizes, i); const whole = size === 'auto' || size === 'cover' || size === '100% 100%';
      const [sw, sh = 'auto'] = size.split(' ');
      const tile = whole ? inner : { w: sw === 'auto' ? inner.w : len(sw, inner.w), h: sh === 'auto' ? inner.h : len(sh, inner.h) };
      if (!whole) { tile.x = inner.x + (at(posX, i).endsWith('%') ? (parseFloat(at(posX, i)) / 100) * (inner.w - tile.w) : parseFloat(at(posX, i))); tile.y = inner.y + (at(posY, i).endsWith('%') ? (parseFloat(at(posY, i)) / 100) * (inner.h - tile.h) : parseFloat(at(posY, i))); }
      const g = readGradient(images[i], tile);
      if (!g) { note(`background ${images[i].slice(0, 60)}`); continue; }
      const once = whole || at(reps, i) === 'no-repeat';
      if (once && !g.repeat && g.kind !== 'conic') {
        const css = gradientCss(g, tile);
        const full = whole && plain;
        if (full && inner.w === b.w && inner.h === b.h) shape(extra, g.kind === 'radial' ? 'Glow' : 'Gradient', b, m, { ellipse, radius, fill: css });
        else if (full) shape(extra, g.kind === 'radial' ? 'Glow' : 'Gradient', inner, m, { ellipse, radius: Math.max(0, radius - sides[0].w), fill: css });
        else shape({ ...extra, clips: [...extra.clips, flatten(seg(cornerPath(b, r), warped))] }, 'Gradient', tile, m, { fill: css });
        continue;
      }
      /* Stripes, checks and grids: every band as a real path. */
      const edge = flatten(cornerPath(b, r)); const by = new Map();
      const tiles = [];
      if (once) tiles.push([0, 0]); else for (let y = tile.y - Math.ceil((tile.y - b.y) / tile.h) * tile.h; y < b.y + b.h; y += tile.h) for (let x = tile.x - Math.ceil((tile.x - b.x) / tile.w) * tile.w; x < b.x + b.w; x += tile.w) tiles.push([x - tile.x, y - tile.y]);
      if (g.kind === 'radial') {
        const dot = bandsOf([...(g.stops[0].at > 0 ? [{ colour: g.stops[0].colour, at: 0 }] : []), ...g.stops])[0];
        if (dot) by.set(dot.colour, { dots: tiles.map(([x, y]) => VP.ellipsePath(tile.x + x + g.cx, tile.y + y + g.cy, dot.to, (dot.to * g.ry) / g.rx)) });
        if (g.repeat || bandsOf(g.stops).length > 2) note('rings');
      } else {
        const base = bandPolys(g, tile);
        for (const [colour, polys] of base) {
          const out = [];
          for (const [x, y] of tiles) for (const p of polys) { const q = p.map(([px, py]) => [px + x, py + y]); const inBox = q.every(([px, py]) => px >= b.x - 0.01 && px <= b.x + b.w + 0.01 && py >= b.y - 0.01 && py <= b.y + b.h + 0.01); out.push(inBox && !radius && even ? q : clipPoly(q, edge)); }
          by.set(colour, { polys: out });
        }
      }
      const list = [...by].map(([colour, v]) => ({ seg: seg(v.dots ? v.dots.flat() : polySeg(v.polys), warped), part: { fill: colour } }));
      vector(v2(extra, by, edge, warped), g.kind === 'radial' ? 'Dots' : once ? 'Stripes' : 'Pattern', list);
    }
    for (const s of [...inset].reverse()) {
      /* Inside the border, where CSS paints it. */
      if (!s.blur && !s.x && !s.y) { if (plain) shape(extra, 'Edge', inner, m, { ellipse, radius: Math.max(0, radius - sides[0].w), fill: 'transparent', stroke: s.c.hex, strokeWidth: s.spread }); else vector(extra, 'Edge', [{ seg: seg([...cornerPath(b, r), ...cornerPath(grown(-s.spread), rGrown(-s.spread))], warped), part: { fill: s.c.hex, evenOdd: true } }]); continue; }
      const h = grown(-s.spread); h.x += s.x; h.y += s.y;
      const ring = seg([...cornerPath(grown(s.blur + s.spread + 40), rGrown(0)), ...cornerPath(h, rGrown(-s.spread))], warped);
      vector({ ...extra, clips: [...extra.clips, flatten(seg(cornerPath(b, r), warped))] }, s.blur ? 'Inner shadow' : 'Edge', [{ seg: ring, part: { fill: s.c.hex, evenOdd: true } }], s.blur ? { blur: (s.blur / 2) * scale } : {});
    }
    if (bordered && !joined) {
      if (solidLine) shape(extra, 'Outline', b, m, { ellipse, radius, fill: 'transparent', stroke: sides[0].c.hex, strokeWidth: sides[0].w });
      else if (same && ['dashed', 'dotted'].includes(sides[0].s)) {
        const w = sides[0].w; const mid = grown(-w / 2); const dotted = sides[0].s === 'dotted';
        const look = { stroke: sides[0].c.hex, strokeWidth: w * scale };
        const run = (d, L, closed) => { const k = dashFor(L, w, closed, dotted); return { seg: seg(d, warped), part: { ...look, dash: k.dash.map((v) => v * scale), ...(k.cap ? { cap: k.cap, join: 'miter' } : {}) } }; };
        if (r.some(([x]) => x > 0)) { const d = cornerPath(mid, rGrown(-w / 2)); const pl = flatten(d, 16); const L = pl.reduce((s, p, i) => s + Math.hypot(p[0] - pl[(i + 1) % pl.length][0], p[1] - pl[(i + 1) % pl.length][1]), 0); vector(extra, 'Dashed outline', [run(d, L, true)]); }
        else vector(extra, 'Dashed outline', [[mid.x - w / 2, mid.y, mid.x + mid.w + w / 2, mid.y], [mid.x + mid.w, mid.y - w / 2, mid.x + mid.w, mid.y + mid.h + w / 2], [mid.x - w / 2, mid.y + mid.h, mid.x + mid.w + w / 2, mid.y + mid.h], [mid.x, mid.y - w / 2, mid.x, mid.y + mid.h + w / 2]].map(([x1, y1, x2, y2]) => run(VP.parsePath(`M${x1} ${y1}L${x2} ${y2}`), Math.hypot(x2 - x1, y2 - y1), false)));
      } else if (r.every(([x]) => x === 0)) {
        /* Each side is its own mitred strip; a lone side is a plain line. */
        const O = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]; const I = [[inner.x, inner.y], [inner.x + inner.w, inner.y], [inner.x + inner.w, inner.y + inner.h], [inner.x, inner.y + inner.h]];
        sides.forEach((s, k) => {
          if (!s.w || !s.c) return;
          const quad = [O[k], O[(k + 1) % 4], I[(k + 1) % 4], I[k]];
          const alone = !sides[(k + 1) % 4].w && !sides[(k + 3) % 4].w;
          if (s.s === 'dashed' || s.s === 'dotted') { const h = k % 2 === 0; const [x1, y1] = h ? [b.x, k ? b.y + b.h - s.w / 2 : b.y + s.w / 2] : [k === 1 ? b.x + b.w - s.w / 2 : b.x + s.w / 2, b.y]; const L = h ? b.w : b.h; const q = dashFor(L, s.w, false, s.s === 'dotted'); vector(extra, 'Dashed line', [{ seg: seg(VP.parsePath(h ? `M${x1} ${y1}L${x1 + L} ${y1}` : `M${x1} ${y1}L${x1} ${y1 + L}`), warped), part: { stroke: s.c.hex, strokeWidth: s.w * scale, dash: q.dash.map((v) => v * scale), ...(q.cap ? { cap: q.cap } : {}) } }]); return; }
          if (s.s === 'double') note('double line');
          if (alone) { const q = bounds(quad); shape(extra, 'Line', q, m, { fill: s.c.hex }); } else vector(extra, 'Side', [{ seg: seg(polySeg([quad]), warped), part: { fill: s.c.hex } }]);
        });
      } else {
        const colour = sides.find((s) => s.w && s.c); const ri = r.map(([x, y], k) => [Math.max(0, x - (k === 0 || k === 3 ? sides[3].w : sides[1].w)), Math.max(0, y - (k < 2 ? sides[0].w : sides[2].w))]);
        if (sides.some((s) => s.w && s.c && s.c.hex !== colour.c.hex)) note('rounded border in two colours');
        if (colour.s !== 'solid') note(`rounded ${colour.s} side`);
        const bare = sides.map((s) => s.w && !s.c); let st2 = extra;
        if (bare.some(Boolean)) { const mid = [b.x + b.w / 2, b.y + b.h / 2]; const O = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]; const keep = []; sides.forEach((s, k) => { if (!bare[k]) keep.push(O[k], O[(k + 1) % 4]); else keep.push(O[k], mid, O[(k + 1) % 4]); }); st2 = { ...extra, clips: [...extra.clips, keep.map(([x, y]) => (Array.isArray(warped) ? by_(warped, x, y) : pt(warped, x, y)))] }; }
        vector(st2, 'Outline', [{ seg: seg([...cornerPath(b, r), ...cornerPath(inner, ri)], warped), part: { fill: colour.c.hex, evenOdd: true } }]);
      }
    }
  };
  const by_ = by;
  /* CSS `outline`: drawn round the box, over it. */
  const paintOutline = (e, st, b, m) => {
    const c = cs(e); const w = c.outlineStyle === 'none' ? 0 : parseFloat(c.outlineWidth); const col = rgba(c.outlineColor); if (!w || !col) return;
    const d = (parseFloat(c.outlineOffset) || 0) + w; const r = radiiOf(c, b)[0][0]; const g = { x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d };
    if (c.outlineStyle === 'solid') { shape(st, 'Outline', g, m, { fill: 'transparent', radius: r ? Math.max(0, r + d) : 0, stroke: col.hex, strokeWidth: w }); return; }
    const f = flat(m, b.x, b.y); const k = parts2(f).sx; const q = { x: g.x + w / 2, y: g.y + w / 2, w: g.w - w, h: g.h - w };
    const side = (x1, y1, x2, y2) => { const z = dashFor(Math.hypot(x2 - x1, y2 - y1), w, false, c.outlineStyle === 'dotted'); return { seg: seg(VP.parsePath(`M${x1} ${y1}L${x2} ${y2}`), f), part: { stroke: col.hex, strokeWidth: w * k, dash: z.dash.map((v) => v * k), ...(z.cap ? { cap: z.cap } : {}) } }; };
    vector(st, 'Dashed outline', [side(g.x, q.y, g.x + g.w, q.y), side(q.x + q.w, g.y, q.x + q.w, g.y + g.h), side(g.x, q.y + q.h, g.x + g.w, q.y + q.h), side(q.x, g.y, q.x, g.y + g.h)]);
  };
  /* Dots at the edge of a box are cut by it; bands were clipped as they were made. */
  const v2 = (st, made, edge, m) => ([...made.values()].some((v) => v.dots) ? { ...st, clips: [...st.clips, edge.map(([x, y]) => (Array.isArray(m) ? by_(m, x, y) : pt(m, x, y)))] } : st);

  /* ── words ───────────────────────────────────────────────────────────── */
  const blockOf = (n) => { let e = n.parentElement; while (e !== root && ['inline', 'contents'].includes(cs(e).display)) e = e.parentElement; return e; };
  const styleKey = (c) => [c.fontFamily, c.fontSize, c.fontWeight, c.fontStyle, c.color, c.letterSpacing, c.textTransform, c.textDecorationLine, c.textShadow, c.webkitTextStrokeWidth, c.opacity].join('|');
  const familyOf = (c) => c.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
  const textLook = (c, k, inkBox) => {
    const size = parseFloat(c.fontSize); const stroke = parseFloat(c.webkitTextStrokeWidth) || 0;
    const all = shadowsOf(c.textShadow).map((s) => ({ x: s.x * k, y: s.y * k, blur: s.blur * k, colour: s.c.six, opacity: s.c.a }));
    /* A run of hard shadows a step apart is the side of a solid letter. */
    const hard = []; while (all.length && all[0].blur === 0 && (hard.length ? all[0].colour === hard[0].colour : true) && (all[0].opacity > 0.98)) hard.push(all.shift());
    const last = hard[hard.length - 1];
    if (/small-caps/.test(c.fontVariantCaps)) note('small caps');
    const grad = c.webkitBackgroundClip === 'text' || c.backgroundClip === 'text';
    const ink = grad ? readGradient(top(c.backgroundImage)[0], { x: 0, y: 0, ...inkBox }) : null;
    return {
      family: familyOf(c), weight: drawnWeight(c), ...(flow && !stroke && faked(c) ? { outline: { colour: rgba(c.color)?.six ?? '#000000', width: (size * k) / Math.min(32, Math.max(24, 24 + ((size - 9) * 8) / 27)) } } : {}), italic: c.fontStyle !== 'normal',
      tracking: c.letterSpacing === 'normal' ? 0 : parseFloat(c.letterSpacing) / size, upper: c.textTransform === 'uppercase',
      underline: c.textDecorationLine.includes('underline'), strike: c.textDecorationLine.includes('line-through'),
      colour: rgba(c.webkitTextFillColor && c.webkitTextFillColor !== c.color ? c.webkitTextFillColor : c.color)?.hex ?? 'transparent', ...(ink ? { colour: VP.toHex(ink.stops[0].colour).slice(0, 7), gradient: gradientCss(ink, { x: 0, y: 0, ...inkBox }) } : {}),
      ...(stroke ? { outline: { colour: rgba(c.webkitTextStrokeColor)?.six ?? '#000000', width: stroke * k } } : {}),
      ...(last ? { depth: { x: last.x, y: last.y, colour: last.colour } } : {}),
      ...(all.length ? { shadow: all[0] } : {}), ...(all.length > 1 ? { shadows: all.slice(1) } : {}),
    };
  };
  /* A face with no bold of its own is thickened by the browser, by this much of its size. Told by the ink it lays down. */
  const inked = new Map();
  const faked = (c) => {
    const want = parseInt(c.fontWeight, 10) || 400; const got = drawnWeight(c); if (want < 600) return false;
    const has = [...document.fonts].filter((f) => f.family.replace(/["']/g, '').toLowerCase() === familyOf(c)).map((f) => Number(f.weight.replace('normal', '400').replace('bold', '700').split(' ').pop()));
    if (!has.length || Math.max(...has) >= 600) return false;
    const ink = (w) => {
      const key = `${w} 60px ${c.fontFamily}`; if (inked.has(key)) return inked.get(key);
      const g = Object.assign(document.createElement('canvas'), { width: 200, height: 90 }).getContext('2d', { willReadFrequently: true }); g.font = key; g.fillText('Hon', 5, 65);
      const d = g.getImageData(0, 0, 200, 90).data; let n = 0; for (let k = 3; k < d.length; k += 4) n += d[k]; inked.set(key, n); return n;
    };
    return ink(got) > ink(Math.max(...has)) * 1.03;
  };
  /* The weight the browser really drew: a board that loads only Inter 600 shows its 400s in 600. */
  const drawnWeight = (c) => {
    const want = parseInt(c.fontWeight, 10) || 400; const fam = familyOf(c); const italic = c.fontStyle !== 'normal';
    let faces = [...document.fonts].filter((f) => f.family.replace(/["']/g, '').toLowerCase() === fam);
    if (faces.some((f) => (f.style !== 'normal') === italic)) faces = faces.filter((f) => (f.style !== 'normal') === italic);
    const has = [...new Set(faces.flatMap((f) => { const [a, b = a] = f.weight.replace('normal', '400').replace('bold', '700').split(' ').map(Number); return want >= a && want <= b ? [want] : [a, b]; }))].sort((a, b) => a - b);
    if (!has.length || has.includes(want)) return want;
    const up = has.filter((w) => w > want); const down = has.filter((w) => w < want).reverse();
    const got = want >= 400 && want <= 500 ? up.find((w) => w <= 500) ?? down[0] ?? up[0] : want < 400 ? down[0] ?? up[0] : up[0] ?? down[0];
    /* Too light a face is thickened by the browser, so the real bold is nearer. */
    return want >= 600 && got < 600 ? want : got;
  };
  const textBlock = (block, st, m) => {
    const nodes = []; const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent.trim() && !n.parentElement.closest('svg') && blockOf(n) === block && cs(n.parentElement).visibility !== 'hidden') nodes.push(n);
    if (!nodes.length) return;
    const bc = cs(block); const vert = bc.writingMode.startsWith('vertical');
    const uv = (r) => (vert ? { left: r.top, right: r.bottom, top: -r.right, bottom: -r.left, width: r.height, height: r.width } : r);
    const runs = []; const groupsBy = new Map();
    for (const n of nodes) { const k = styleKey(cs(n.parentElement)); if (!groupsBy.has(k)) groupsBy.set(k, []); groupsBy.get(k).push(n); }
    const runOf = (own) => {
      const size = parseFloat(cs(own[0].parentElement).fontSize); const set = new Set(own); const lines = []; let cur = null; let curTop = null;
      const push = () => { if (cur && cur.text.trim()) lines.push({ ...cur, text: cur.text.replace(/\s+/g, ' ').trim() }); cur = null; };
      const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (n.nodeName === 'BR' && blockOf(n) === block) { push(); curTop = null; continue; }
        if (n.nodeType !== 3 || !set.has(n)) continue;
        const s = n.textContent; if (/^\s/.test(s) && cur) cur.text += ' ';
        const re = /\S+\s*/g; let x;
        while ((x = re.exec(s))) {
          const word = x[0].trimEnd(); const range = document.createRange(); range.setStart(n, x.index); range.setEnd(n, x.index + word.length);
          const rects = [...range.getClientRects()].map(uv).filter((q) => q.width > 0);
          if (!rects.length) continue;
          /* A long word can itself be broken over lines, at a hyphen or anywhere. */
          let pieces = [{ text: x[0], rect: rects[0] }];
          if (new Set(rects.map((q) => Math.round(q.top))).size > 1) {
            pieces = []; for (let i = 0; i < word.length; i++) { range.setStart(n, x.index + i); range.setEnd(n, x.index + i + 1); const q = uv(range.getClientRects()[0]); const l = pieces[pieces.length - 1]; if (l && Math.abs(l.rect.top - q.top) < size * 0.5) { l.text += word[i]; l.rect = { left: l.rect.left, right: q.right, top: l.rect.top, bottom: l.rect.bottom, width: q.right - l.rect.left, height: l.rect.height }; } else pieces.push({ text: word[i], rect: { left: q.left, right: q.right, top: q.top, bottom: q.bottom, width: q.width, height: q.height } }); }
            pieces[pieces.length - 1].text += x[0].slice(word.length);
          }
          for (const p of pieces) { if (curTop !== null && p.rect.top > curTop + size * 0.5) push(); if (!cur) cur = { text: '', rects: [], words: [], node: n }; curTop = p.rect.top; cur.rects.push(p.rect); cur.text += p.text; cur.words.push({ text: p.text, rect: p.rect }); }
        }
      }
      push();
      return { own, lines };
    };
    for (const own of groupsBy.values()) runs.push(runOf(own));
    const across = (r, q) => Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 0.5 * Math.min(r.height, q.height);
    const ordered = runs.flatMap((run) => run.lines.map((l) => ({ run, line: l }))).sort((a, b) => a.line.rects[0].top - b.line.rects[0].top);
    const mixed = runs.some((a, i) => runs.some((b, j) => j > i && a.lines.some((la) => b.lines.some((lb) => la.rects.some((r) => lb.rects.some((q) => across(r, q)))))));
    const segments = [];
    if (mixed) {
      for (const { run, line: l } of ordered) {
        const others = ordered.filter((o) => o.run !== run).flatMap((o) => o.line.words.map((w) => w.rect)).filter((q) => across(q, l.words[0].rect));
        let piece = [l.words[0]];
        const flush = () => segments.push({ run, piece: true, lines: [{ text: piece.map((w) => w.text).join('').replace(/\s+/g, ' ').trim(), rects: piece.map((w) => w.rect), node: l.node }] });
        for (let k = 1; k < l.words.length; k++) { const a = l.words[k - 1].rect; const b = l.words[k].rect; if (others.some((q) => q.left >= a.right - 1 && q.right <= b.left + 1)) { flush(); piece = []; } piece.push(l.words[k]); }
        flush();
      }
    } else for (const o of ordered) { const last = segments[segments.length - 1]; if (last && last.run === o.run) last.lines.push(o.line); else segments.push({ run: o.run, lines: [o.line] }); }

    const f0 = vert ? m.multiply(new DOMMatrix([0, 1, -1, 0, 0, 0])) : m;
    for (const s of segments) {
      const owner = s.lines[0].node.parentElement; const c = cs(owner); const size = parseFloat(c.fontSize);
      let faint = 1; for (let e = owner; e !== block; e = e.parentElement) faint *= parseFloat(cs(e).opacity);
      const rects = s.lines.flatMap((l) => l.rects);
      const off = vert ? { x: R.top, y: -R.left } : { x: R.left, y: R.top };
      const x0 = Math.min(...rects.map((q) => q.left)); const x1 = Math.max(...rects.map((q) => q.right)); const y0 = Math.min(...rects.map((q) => q.top));
      const tops = s.lines.map((l) => l.rects[0].top);
      /* With several lines, what they really stand apart by; one line keeps its own leading. */
      const lh = s.lines.length > 1 ? (tops[tops.length - 1] - tops[0]) / (s.lines.length - 1) / size : c.lineHeight === 'normal' ? rects[0].height / size : parseFloat(c.lineHeight) / size;
      const box = { x: x0 - off.x, y: y0 - (lh * size - rects[0].height) / 2 - off.y + (vert ? size * 0.09 : 0), w: x1 - x0, h: s.lines.length * lh * size };
      let align = s.piece ? 'left' : c.textAlign === 'center' ? 'center' : ['right', 'end'].includes(c.textAlign) ? 'right' : 'left';
      if (c.textAlign === 'justify') note('justified');
      /* One plain paragraph can go on wrapping by itself, in the box the design gave it. */
      const room = flow && !vert && segments.length === 1 && bc.display === 'block' && !block.querySelector('br') && !bc.whiteSpace.startsWith('pre') ? (() => { const q = boxOf(block); const l = parseFloat(bc.paddingLeft) + parseFloat(bc.borderLeftWidth); return { x: q.x + l, w: q.w - l - parseFloat(bc.paddingRight) - parseFloat(bc.borderRightWidth) }; })() : null;
      if (room && bc.textWrapStyle === 'balance' && s.lines.length > 1) Object.assign(room, { x: box.x - 1, w: box.w + 2 });
      const flows = room && room.w >= box.w - 1;
      if (flows) { box.x = room.x; box.w = room.w; }
      const raw = s.lines.map((l) => l.text).join(flows ? ' ' : '\n');
      const text = c.textTransform === 'capitalize' ? raw.replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase()) : c.textTransform === 'lowercase' ? raw.toLowerCase() : raw;
      const role = owner.closest('[data-slot]')?.dataset.slot;
      words2({ ...st, opacity: st.opacity * faint, ...(role && !st.role ? { role } : {}) }, text, box, f0, size, lh, align, c, flows ? { tight: true } : {});
    }
  };
  /* Words in a box of their own, with room to breathe: the editor wraps at the edge. */
  const words2 = (st, text, box, m, size, lh, align, c, over = {}) => {
    const f = flat(m, box.x + box.w / 2, box.y + box.h / 2); const p = parts2(f);
    if (p.flip) note('mirrored words');
    const { tight, ...more } = over;
    const slack = tight ? 0.5 : box.w * 0.1 + size * 0.5;
    const x = align === 'center' ? box.x - slack / 2 : align === 'right' ? box.x - slack : box.x;
    const w = box.w + slack; const h = box.h + size * 0.25;
    const [cx, cy] = by(f, x + w / 2, box.y + h / 2);
    const quad = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]].map(([a, b]) => by(f, a, b));
    const W = w * p.sx; const H = h * p.sy;
    return emit(st, { kind: 'text', name: text.split('\n')[0].slice(0, 40), text, x: cx - W / 2, y: cy - H / 2, w: W, h: H, angle: p.angle, skew: p.skew, size: size * p.sy, stretch: p.sx / p.sy, lineHeight: lh, align, ...textLook(c, p.sy, { w: box.w, h: box.h }), ...more }, quad);
  };

  /* ── SVG ─────────────────────────────────────────────────────────────── */
  const SKIP = new Set(['defs', 'clipPath', 'pattern', 'symbol', 'style', 'title', 'desc', 'filter', 'linearGradient', 'radialGradient', 'marker', 'mask', 'script', 'metadata']);
  const localPath = (e) => {
    const v = (k) => e[k]?.baseVal?.value ?? 0;
    switch (e.tagName) {
      case 'rect': { let rx = e.hasAttribute('rx') || getComputedStyle(e).rx !== 'auto' ? v('rx') : null; let ry = e.hasAttribute('ry') ? v('ry') : null; rx = rx ?? ry ?? 0; ry = ry ?? rx; return VP.rectPath(v('x'), v('y'), v('width'), v('height'), Math.min(rx, v('width') / 2), Math.min(ry, v('height') / 2)); }
      case 'circle': return VP.ellipsePath(v('cx'), v('cy'), v('r'), v('r'));
      case 'ellipse': return VP.ellipsePath(v('cx'), v('cy'), v('rx'), v('ry'));
      case 'line': return VP.parsePath(`M${v('x1')} ${v('y1')}L${v('x2')} ${v('y2')}`);
      case 'polyline': case 'polygon': { const p = [...e.points].map((q) => `${q.x} ${q.y}`); return p.length ? VP.parsePath(`M${p.join('L')}${e.tagName === 'polygon' ? 'Z' : ''}`) : []; }
      case 'path': return VP.parsePath(e.getAttribute('d') || '');
      default: return null;
    }
  };
  const byUrl = (v) => { const x = /url\(["']?#([^"')]+)/.exec(v || ''); return x ? root.querySelector(`[id="${CSS.escape(x[1])}"]`) : null; };
  const ctmOf = (e, svgM) => { const q = e.getScreenCTM(); return svgM.multiply(new DOMMatrix([q.a, q.b, q.c, q.d, q.e - R.left, q.f - R.top])); };
  /* A gradient on an SVG shape, said across the box of the path it fills. */
  const svgGradient = (g, e, page, m) => {
    let src = g; while (!src.querySelector('stop') && byUrl(`url(${src.getAttribute('href')})`)) src = byUrl(`url(${src.getAttribute('href')})`);
    const stops = [...src.querySelectorAll('stop')].map((s) => { const c = getComputedStyle(s); return { colour: fade(VP.toHex(c.stopColor), parseFloat(c.stopOpacity)), at: s.offset.baseVal }; });
    if (stops.length < 2) return stops[0]?.colour ?? null;
    const box = e.getBBox(); const unit = g.gradientUnits.baseVal === 2; const own = g.gradientTransform.baseVal.consolidate()?.matrix; if (own) note('gradientTransform');
    const L = (k) => { const l = g[k].baseVal; return unit ? (l.unitType === 2 ? l.valueInSpecifiedUnits / 100 : l.value) : l.value; };
    const P = (x, y) => (unit ? [box.x + x * box.width, box.y + y * box.height] : [x, y]);
    const b = VP.pathBox(page); if (!b || !b.w || !b.h) return stops[0].colour;
    if (g.tagName === 'linearGradient') {
      /* t is a flat slope over the page; read it at three corners of the box. */
      const [u1, v1, u2, v2_] = [L('x1'), L('y1'), L('x2'), L('y2')]; const inv = new DOMMatrix(m).inverse();
      const t = (px, py) => { const q = new DOMPoint(px, py).matrixTransform(inv); const [x, y] = unit ? [(q.x - box.x) / (box.width || 1), (q.y - box.y) / (box.height || 1)] : [q.x, q.y]; return ((x - u1) * (u2 - u1) + (y - v1) * (v2_ - v1)) / ((u2 - u1) ** 2 + (v2_ - v1) ** 2 || 1); };
      const t0 = t(b.x, b.y); const gx = t(b.x + b.w, b.y) - t0; const gy = t(b.x, b.y + b.h) - t0;
      const angle = Math.round(((((Math.atan2(gx, -gy) * 180) / Math.PI) % 360) + 360) % 360 * 10) / 10;
      const l = VP.gradientLine(angle); const at = (x, y) => t0 + gx * x + gy * y;
      return `linear-gradient(${angle}deg, ${line(restop(stops, at(l.x1, l.y1), at(l.x2, l.y2)))})`;
    }
    const [cx, cy] = P(L('cx'), L('cy')); const r = L('r'); const s = parts2([m.a, m.b, m.c, m.d]);
    const [px, py] = by([m.a, m.b, m.c, m.d, m.e, m.f], cx, cy);
    const [rx, ry] = unit ? [r * box.width * s.sx, r * box.height * s.sy] : [r * s.sx, r * s.sy];
    return `radial-gradient(${pc(rx / b.w)} ${pc(ry / b.h)} at ${pc((px - b.x) / b.w)} ${pc((py - b.y) / b.h)}, ${line(restop(stops, 0, 1))})`;
  };
  const strokeLook = (c, k) => {
    const col = rgba(c.stroke); const w = parseFloat(c.strokeWidth);
    if (/url/.test(c.stroke)) note('gradient line');
    if (!col || !(w > 0) || parseFloat(c.strokeOpacity) === 0) return null;
    const dash = c.strokeDasharray === 'none' ? null : c.strokeDasharray.split(/[ ,]+/).map((v) => parseFloat(v) * k); const off = parseFloat(c.strokeDashoffset) || 0;
    if (off && dash) note('dash offset');
    return { stroke: fade(col.hex, parseFloat(c.strokeOpacity)), strokeWidth: w * k, ...(dash?.some((v) => v > 0) ? { dash: dash.length % 2 ? [...dash, ...dash] : dash } : {}), ...(c.strokeLinecap === 'round' ? {} : { cap: c.strokeLinecap }), ...(c.strokeLinejoin === 'round' ? {} : { join: c.strokeLinejoin === 'bevel' ? 'bevel' : 'miter' }) };
  };

  /* A tiled fill, laid out for real: dots and bars as dashed rows, anything else repeated. */
  const patternFill = (p, st, e, page, m) => {
    const u = p.patternUnits.baseVal === 1; if (!u) note('pattern in box units');
    const [tw, th] = [p.width.baseVal.value, p.height.baseVal.value]; const [ox, oy] = [p.x.baseVal.value, p.y.baseVal.value];
    const own = p.patternTransform.baseVal.consolidate()?.matrix; const M = own ? m.multiply(new DOMMatrix([own.a, own.b, own.c, own.d, own.e, own.f])) : m;
    const M6 = [M.a, M.b, M.c, M.d, M.e, M.f]; const k = parts2(M6).sx; const inv = M.inverse(); const pb = VP.pathBox(page);
    const vis = clipPoly([[pb.x, pb.y], [pb.x + pb.w, pb.y], [pb.x + pb.w, pb.y + pb.h], [pb.x, pb.y + pb.h]], PAGE); if (vis.length < 3) return;
    const L = bounds(vis.map(([x, y]) => { const q = new DOMPoint(x, y).matrixTransform(inv); return [q.x, q.y]; }));
    const [i0, i1, j0, j1] = [Math.floor((L.x - ox) / tw) - 1, Math.ceil((L.x + L.w - ox) / tw), Math.floor((L.y - oy) / th) - 1, Math.ceil((L.y + L.h - oy) / th)];
    const inside = { ...st, group: newGroup('Pattern', st), clips: [...st.clips, flatten(page, 12)] };
    /* Drawn once in a corner of the sheet to be measured, then repeated. */
    const holder = document.createElementNS(SVGNS, 'g'); holder.append(...[...p.childNodes].map((n) => n.cloneNode(true))); e.ownerSVGElement.append(holder);
    const base = holder.getScreenCTM().inverse(); const vb = p.viewBox.baseVal;
    if (vb?.width) holder.setAttribute('transform', `scale(${tw / vb.width} ${th / vb.height}) translate(${-vb.x} ${-vb.y})`);
    const leaves = [...holder.querySelectorAll('*')].filter((x) => x.closest('defs') === null);
    for (const x of leaves) {
      const c = getComputedStyle(x); const q = base.multiply(x.getScreenCTM()); const lm = [q.a, q.b, q.c, q.d, q.e, q.f];
      let faint = 1; for (let y = x; y !== holder.parentElement; y = y.parentElement) faint *= parseFloat(getComputedStyle(y).opacity);
      const s2 = { ...inside, opacity: inside.opacity * faint };
      if (x.tagName === 'text') { for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) svgText(x, s2, M.multiply(new DOMMatrix([1, 0, 0, 1, ox + i * tw, oy + j * th])).multiply(new DOMMatrix(lm))); continue; }
      const d = localPath(x); if (!d || !d.length) continue;
      const path = VP.transformPath(d, lm); const fill = c.fill === 'none' ? null : rgba(c.fill); const b = VP.pathBox(path);
      const straight = !lm[1] && !lm[2]; const x0 = ox + i0 * tw; const X1 = ox + (i1 + 1) * tw;
      const rows = (y, w, dash, cap) => { const out = []; for (let j = j0; j <= j1; j++) out.push(`M${x0 + b.x + (cap ? 0 : b.w / 2)} ${oy + j * th + y}L${X1 + tw} ${oy + j * th + y}`); return { seg: VP.transformPath(VP.parsePath(out.join('')), M6), part: { stroke: fade(fill.hex, parseFloat(c.fillOpacity)), strokeWidth: w * k, dash: dash.map((v) => v * k), ...(cap ? { cap } : {}) } }; };
      if (fill && c.stroke === 'none' && x.tagName === 'circle') { vector(s2, 'Dots', [rows(b.y + b.h / 2, b.w, [0, tw])]); continue; }
      if (fill && c.stroke === 'none' && x.tagName === 'rect' && straight && !x.getAttribute('rx') && b.x >= -0.01 && b.x + b.w <= tw + 0.01) { vector(s2, 'Stripes', [b.w >= tw - 0.01 ? { ...rows(b.y + b.h / 2, b.h, [1], 'butt'), part: { stroke: fade(fill.hex, parseFloat(c.fillOpacity)), strokeWidth: b.h * k, cap: 'butt' } } : rows(b.y + b.h / 2, b.h, [b.w, tw - b.w], 'butt')]); continue; }
      const all = []; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) all.push(...VP.transformPath(path, [1, 0, 0, 1, ox + i * tw, oy + j * th]));
      vector(s2, 'Motif', [{ seg: VP.transformPath(all, M6), part: { ...(fill ? { fill: fade(fill.hex, parseFloat(c.fillOpacity)) } : {}), ...(c.fillRule === 'evenodd' ? { evenOdd: true } : {}), ...(strokeLook(c, k * parts2(lm).sx) ?? {}) } }]);
    }
    holder.remove();
  };

  const svgText = (e, st, m) => {
    /* Spaces as the browser shows them, so character numbers and letters agree. */
    const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); const nodes = []; let prev = ' ';
    for (let n = tw.nextNode(); n; n = tw.nextNode()) { let t = n.textContent.replace(/\s+/g, ' '); if (prev.endsWith(' ')) t = t.replace(/^ /, ''); n.textContent = t; if (t) { prev = t; nodes.push(n); } }
    if (!nodes.length) return; nodes[nodes.length - 1].textContent = nodes[nodes.length - 1].textContent.trimEnd();
    let i = 0;
    for (const n of nodes) {
      const t = n.textContent; const owner = n.parentElement; const c = getComputedStyle(owner); const size = parseFloat(c.fontSize); const from = i; i += t.length;
      if (!t.trim() || c.visibility === 'hidden') continue;
      let faint = 1; for (let x = owner; x !== e; x = x.parentElement) faint *= parseFloat(getComputedStyle(x).opacity);
      const s2 = { ...st, opacity: st.opacity * faint };
      const fill = c.fill === 'none' ? null : rgba(c.fill); if (/url/.test(c.fill)) note('gradient SVG words');
      const f = flat(m, 0, 0); const k = parts2(f);
      const sw = c.stroke === 'none' ? 0 : parseFloat(c.strokeWidth);
      const over = { colour: fill ? fade(fill.hex, parseFloat(c.fillOpacity)) : 'transparent', ...(sw && rgba(c.stroke) ? { outline: { colour: rgba(c.stroke).six, width: sw * k.sx } } : {}) };
      const onPath = owner.closest('textPath');
      const P = (a) => { const q = e.getStartPositionOfChar(a); return [q.x, q.y]; }; const Q = (a) => { const q = e.getEndPositionOfChar(a); return [q.x, q.y]; };
      if (onPath) {
        const path = root.querySelector(onPath.getAttribute('href')); const total = path.getTotalLength(); const g = (v) => { const q = path.getPointAtLength(total * v); return [q.x, q.y]; };
        /* The circle through three points of the path. */
        const [a, b, d] = [g(0.05), g(0.35), g(0.65)]; const D = 2 * (a[0] * (b[1] - d[1]) + b[0] * (d[1] - a[1]) + d[0] * (a[1] - b[1])); const sq = (q) => q[0] ** 2 + q[1] ** 2;
        const cx = (sq(a) * (b[1] - d[1]) + sq(b) * (d[1] - a[1]) + sq(d) * (a[1] - b[1])) / D; const cy = (sq(a) * (d[0] - b[0]) + sq(b) * (a[0] - d[0]) + sq(d) * (b[0] - a[0])) / D; const r = Math.hypot(a[0] - cx, a[1] - cy);
        const own = path.getCTM ? path.transform.baseVal.consolidate() : null; if (own) note('turned text path');
        const cw = (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) > 0; const bot = !cw;
        const ang = (q) => Math.atan2(q[0] - cx, -(q[1] - cy)); /* 0 at the top, clockwise */
        const [s0, s1] = [ang(P(from)), ang(Q(from + t.length - 1))]; let span = cw ? s1 - s0 : s0 - s1; while (span <= 0.01) span += 2 * Math.PI;
        const mid = s0 + (cw ? span / 2 : -span / 2);
        let tracking; const holds = e.closest('text').getAttribute('textLength') || onPath.getAttribute('textLength');
        if (holds) { const cv = document.createElement('canvas').getContext('2d'); cv.font = `${c.fontStyle} ${c.fontWeight} ${size}px ${c.fontFamily}`; tracking = (r * span - cv.measureText(c.textTransform === 'uppercase' ? t.toUpperCase() : t).width) / Math.max(1, t.length) / size; }
        const [X, Y] = by(f, cx, cy); const rad = r * k.sx; const deg = (mid * 180) / Math.PI + k.angle; const arcSpan = total / r;
        const base = { kind: 'text', name: t.slice(0, 40), text: t.trim(), size: size * k.sy, stretch: 1, skew: 0, lineHeight: 1.1, align: 'center', ...textLook(c, k.sy), ...over, ...(tracking !== undefined ? { tracking } : {}) };
        const pts = Array.from({ length: 24 }, (_, q) => [X + rad * Math.sin(mid - span / 2 + (span * q) / 23), Y - rad * Math.cos(mid - span / 2 + (span * q) / 23)]);
        if (arcSpan < 2.6 && span < 2.4) {
          const turn = Math.min(arcSpan, Math.max(span * 1.15, 0.05)); const chord = 2 * rad * Math.sin(turn / 2); const rise = rad * (1 - Math.cos(turn / 2)); const z = size * k.sy; const H = z * 1.3 + rise;
          const ends = H / 2 + z * 0.35 + (bot ? -rise / 2 : rise / 2); /* where the drawing puts the ends of the arc, from the top */
          const dn = bot ? 1 : -1; const theta = bot ? deg - 180 : deg; /* centre of the chord, then to the middle of the box, along the turned axes */
          const cr = (theta * Math.PI) / 180; const cd = dn * rad * Math.cos(turn / 2); const [ux, uy] = [-Math.sin(cr), Math.cos(cr)]; const off = cd + H / 2 - ends;
          emit(s2, { ...base, x: X + ux * off - chord / 2, y: Y + uy * off - H / 2, w: chord, h: H, angle: theta, curve: (bot ? -1 : 1) * (turn / Math.PI) * 100 }, pts);
        } else emit(s2, { ...base, x: X - rad, y: Y - rad, w: 2 * rad, h: 2 * rad, angle: bot ? deg - 180 : deg, ring: bot ? 'inside' : 'outside' }, pts);
        continue;
      }
      /* A new object wherever the letters jump: a line, a column. */
      let a = 0;
      for (let q = 1; q <= t.length; q++) {
        if (q < t.length) { const [ex, ey] = Q(from + q - 1); const [nx, ny] = P(from + q); if (Math.abs(ny - ey) < size * 0.05 && Math.abs(nx - ex) < size * 0.6 + Math.abs(parseFloat(c.letterSpacing) || 0)) continue; }
        const str = t.slice(a, q); const lead = str.length - str.trimStart().length; const s0 = from + a + lead; const s1 = from + a + str.trimEnd().length - 1; a = q;
        if (!str.trim()) continue;
        const [x0, y0] = P(s0); const [x1] = Q(s1); const ext = e.getExtentOfChar(s0); const lh = 1.1;
        const track = c.letterSpacing === 'normal' ? 0 : parseFloat(c.letterSpacing); const rot = e.getRotationOfChar(s0); if (rot) note('turned letters');
        const box = { x: x0, y: ext.y - (lh * size - ext.height) / 2, w: x1 - x0 - (track > 0 ? track : 0), h: lh * size };
        words2(s2, str.trim(), box, m, size, lh, c.textAnchor === 'middle' ? 'center' : c.textAnchor === 'end' ? 'right' : 'left', c, over);
      }
    }
  };

  const svgNode = (e, st, svgM) => {
    if (SKIP.has(e.tagName)) return;
    const c = getComputedStyle(e); if (c.display === 'none') return;
    const next = { ...st, opacity: st.opacity * parseFloat(c.opacity) };
    if (next.opacity < 0.01) return;
    if (c.mixBlendMode !== 'normal') next.blend = c.mixBlendMode;
    const m = e.getScreenCTM ? ctmOf(e, svgM) : svgM;
    const cp = byUrl(c.clipPath);
    if (cp) { const kids = [...cp.children].map((x) => { const d = localPath(x); const own = x.transform?.baseVal.consolidate()?.matrix; return d && flatten(VP.transformPath(VP.transformPath(d, own ? [own.a, own.b, own.c, own.d, own.e, own.f] : VP.IDENTITY), [m.a, m.b, m.c, m.d, m.e, m.f]), 24); }).filter(Boolean); if (kids.length > 1) note('clip of several shapes'); if (kids[0]) next.clips = [...st.clips, kids[0]]; }
    const start = items.length;
    const effect = filterOf(c, e, next, parts2([m.a, m.b, m.c, m.d]).sx);
    if (effect === 'piece') { piece(e, next); return; }
    if (['g', 'svg', 'a'].includes(e.tagName)) { for (const k of e.children) svgNode(k, next, svgM); } else if (e.tagName === 'text') { if (c.visibility !== 'hidden') svgText(e, next, m); } else if (c.visibility !== 'hidden') {
      const d = localPath(e); if (!d) { note(`svg ${e.tagName}`); return; } if (!d.length) return;
      const f = flat(m, 0, 0); const page = VP.transformPath(d, f); const k = parts2(f);
      const pat = byUrl(c.fill)?.tagName === 'pattern' ? byUrl(c.fill) : null; if (pat) patternFill(pat, next, e, page, m);
      const grad = !pat && /url/.test(c.fill) ? byUrl(c.fill) : null;
      const flatFill = c.fill === 'none' || pat || e.tagName === 'line' ? null : grad ? svgGradient(grad, e, page, m) : rgba(c.fill) ? fade(rgba(c.fill).hex, parseFloat(c.fillOpacity)) : null;
      const stroke = strokeLook(c, Math.sqrt(k.sx * k.sy));
      if (!flatFill && !stroke) { /* nothing painted */ } else {
        const part = { ...(flatFill ? { fill: flatFill } : {}), ...(stroke ?? {}), ...(c.fillRule === 'evenodd' ? { evenOdd: true } : {}) };
        const it = vector(next, svgName(e, c, d), [{ seg: page, part }]);
        /* A plain box or circle is easier to change as one. */
        if (it && ['rect', 'circle', 'ellipse'].includes(e.tagName) && !grad && !stroke?.dash && similar(f)) {
          const b = VP.pathBox(d); const sw = stroke ? stroke.strokeWidth : 0; const rx = e.tagName === 'rect' ? Math.min(e.rx.baseVal.value || e.ry.baseVal.value || 0, b.w / 2, b.h / 2) : 0; const ry = e.tagName === 'rect' && e.hasAttribute('ry') ? e.ry.baseVal.value : rx;
          if (!(sw && stroke.join === 'miter' && false) && sw < Math.min(b.w, b.h) * k.sx && Math.abs(rx - ry) < 0.1) {
            const w = b.w * k.sx + sw; const h = b.h * k.sy + sw; const [cx, cy] = by(f, b.x + b.w / 2, b.y + b.h / 2);
            it.asShape = { ellipse: e.tagName !== 'rect', x: cx - w / 2, y: cy - h / 2, w, h, angle: k.angle, skew: 0, flip: k.flip, fill: flatFill ?? 'transparent', stroke: stroke?.stroke ?? null, strokeWidth: sw, radius: rx ? rx * k.sx + sw / 2 : 0 };
          }
        }
      }
    }
    if (!effect) return;
    const one = effect.shadow && !effect.blur && oneShadow(effect.shadow, start, next); const { shadow: _, ...rest } = effect;
    for (const it of items.slice(one ? start + 1 : start)) Object.assign(it, { ...(one ? rest : effect), ...(it.shadow ? { shadow: it.shadow } : {}) });
  };
  const svgName = (e, c, d) => (e.tagName === 'circle' || e.tagName === 'ellipse' ? 'Circle' : e.tagName === 'rect' ? 'Box' : c.fill === 'none' || e.tagName === 'line' ? 'Line' : 'Shape');
  /* A filter as the editor's own blur and shadow; 'piece' when it has none. */
  const filterOf = (c, e, st, k) => {
    if (c.filter === 'none' || e.dataset?.duotone) return null;
    const out = {};
    for (const f of top(c.filter, ' ')) {
      const [, name, arg] = /^([\w-]+)\((.*)\)$/s.exec(f) || [];
      if (name === 'brightness') out.light = parseFloat(arg) / (arg.trim().endsWith('%') ? 100 : 1);
      else if (name === 'blur') out.blur = parseFloat(arg) * k;
      else if (name === 'drop-shadow') { const s = shadowsOf(arg)[0]; if (s) out.shadow = { x: s.x * k, y: s.y * k, blur: s.blur * k, colour: s.c.six, opacity: s.c.a }; } else if (name === 'url') {
        const el = byUrl(f); if (!el || el.querySelector('feTurbulence')) return 'piece';
        const b = el.querySelector('feGaussianBlur'); const s = el.querySelector('feDropShadow');
        if (b) out.blur = b.stdDeviationX.baseVal * k; else if (s) { const sc = getComputedStyle(s); out.shadow = { x: s.dx.baseVal * k, y: s.dy.baseVal * k, blur: s.stdDeviationX.baseVal * k, colour: VP.toHex(sc.floodColor).slice(0, 7), opacity: parseFloat(sc.floodOpacity) }; } else return 'piece';
      } else return 'piece';
    }
    return out;
  };
  /* What the editor has no word for: this one element alone, as a picture. */
  const piece = (e, st) => {
    const b = isSvgInner(e) ? rel(e.getBoundingClientRect()) : boxOf(e); const n = pieces.length;
    const x = Math.max(0, b.x); const y = Math.max(0, b.y); const box = { x, y, w: Math.min(PW, b.x + b.w) - x, h: Math.min(PH, b.y + b.h) - y };
    if (box.w <= 0 || box.h <= 0) return;
    e.setAttribute('data-piece', String(n)); pieces.push({ n, ...box });
    emit(st, { kind: 'image', name: 'Texture', piece: n, ...box }, [[x, y], [x + box.w, y], [x + box.w, y + box.h], [x, y + box.h]]);
  };
  const paintSvg = (e, st) => {
    const m = matOf(e); const b = boxOf(e); const c = cs(e); const start = items.length;
    const s = { ...st, group: newGroup(e.getAttribute('aria-label') || e.querySelector(':scope > title')?.textContent || 'Drawing', st) };
    if (c.overflow !== 'visible') s.clips = [...st.clips, [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => pt(m, x, y))];
    for (const k of e.children) svgNode(k, s, m);
    /* A drawing of very many strokes is one object that can be broken apart. */
    if (items.length - start > 40) {
      const made = []; const key = (i) => JSON.stringify([i.kind, i.opacity, i.blend, i.blur, i.shadow, i.cut, i.group, i.role]);
      for (const i of items.splice(start)) { const last = made[made.length - 1]; if (last && i.kind === 'vector' && key(last) === key(i)) { last.parts = [...last.parts, ...i.parts]; last.name = 'Drawing'; delete last.asShape; } else made.push(i); }
      items.push(...made);
    }
  };

  /* ── painting order ──────────────────────────────────────────────────── */
  const layered = (e, parent) => { const c = cs(e); return c.position !== 'static' || parseFloat(c.opacity) < 1 || T.get(e)?.m || c.filter !== 'none' || c.mixBlendMode !== 'normal' || c.clipPath !== 'none' || c.isolation === 'isolate' || (c.zIndex !== 'auto' && /flex|grid/.test(cs(parent).display)); };
  const context = (e, st0, up) => {
    const c = cs(e); const st = { ...st0, opacity: st0.opacity * parseFloat(c.opacity) };
    if (c.display === 'none' || st.opacity < 0.01) return;
    if (c.mixBlendMode !== 'normal') st.blend = c.mixBlendMode;
    const start = items.length; const m = matOf(e);
    const b = boxOf(e); const warped = (p) => pt(m, p[0], p[1]);
    const effect = filterOf(c, e, st, parts2(flat(m, 0, 0)).sx);
    if (effect === 'piece') { piece(e, st); return; }
    if (c.clipPath !== 'none') {
      const g = /^polygon\((.*)\)$/s.exec(c.clipPath); const circle = /^circle\(([^)]*)\)/.exec(c.clipPath); const ins = /^inset\(([^)]*)\)/.exec(c.clipPath);
      if (g) st.clips = [...st.clips, top(g[1].replace(/^(evenodd|nonzero),/, '')).map((p) => { const [x, y] = top(p, ' ').map((v) => v.replace(/calc\((.*)\)/, '$1')); const v = (s, full) => s.split(/\s\+\s|\s(?=-)/).reduce((n, q) => n + len(q.replace(/^- /, '-'), full), 0); return warped([b.x + v(x, b.w), b.y + v(y, b.h)]); })];
      else if (circle) { const [r, at = '50% 50%'] = circle[1].split(' at '); const [x, y] = at.split(' '); const R1 = len(r, Math.hypot(b.w, b.h) / Math.SQRT2); st.clips = [...st.clips, flatten(VP.ellipsePath(b.x + len(x, b.w), b.y + len(y, b.h), R1, R1), 16).map(warped)]; } else if (ins) { const v = ins[1].split(' round ')[0].split(' '); const [t, r = t, bt = t, l = r] = v; st.clips = [...st.clips, [[b.x + len(l, b.w), b.y + len(t, b.h)], [b.x + b.w - len(r, b.w), b.y + len(t, b.h)], [b.x + b.w - len(r, b.w), b.y + b.h - len(bt, b.h)], [b.x + len(l, b.w), b.y + b.h - len(bt, b.h)]].map(warped)]; } else note(`clip-path ${c.clipPath.slice(0, 40)}`);
    }
    if (e.dataset?.group) st.group = newGroup(e.dataset.group, st);
    if (e.hasAttribute('data-picture-slot') && !st.slot) { st.group = newGroup('Picture', st); st.slot = e; }
    if (c.visibility !== 'hidden' && e !== root) paintBox(e, st, b, m);
    if (e === root) { const o = { ...st }; if (c.backgroundImage !== 'none' || c.borderTopWidth !== '0px' || c.boxShadow.includes('inset')) paintBox(e, o, b, m); }
    const layers = []; const boxes = []; const inline = []; const seen = new Set();
    const real = e === root || c.zIndex !== 'auto' || parseFloat(c.opacity) < 1 || T.get(e)?.m || c.filter !== 'none' || c.mixBlendMode !== 'normal';
    const gather = (p, s) => {
      const pc_ = cs(p);
      const inner = { ...s, ...(st.slot && p === st.slot ? { role: 'picture-note' } : {}) };
      /* Words cut short with an ellipsis come whole: the editor shows what was typed. */
      const cutShort = pc_.textOverflow === 'ellipsis' || (pc_.webkitLineClamp && pc_.webkitLineClamp !== 'none');
      if (pc_.overflowX !== 'visible' && p !== root && !cutShort) { const pb = boxOf(p); const r = radiiOf(pc_, pb); const w = (k) => (pc_[`border${k}Style`] === 'none' ? 0 : parseFloat(pc_[`border${k}Width`])); const pad = { x: pb.x + w('Left'), y: pb.y + w('Top'), w: pb.w - w('Left') - w('Right'), h: pb.h - w('Top') - w('Bottom') }; const pm = matOf(p); inner.clips = [...inner.clips, flatten(cornerPath(pad, r.map(([x, y]) => [Math.max(0, x - w('Left')), Math.max(0, y - w('Top'))]))).map(([x, y]) => pt(pm, x, y))]; }
      if (pc_.display === 'list-item' && pc_.listStyleType !== 'none') note('list marker');
      for (const n of p.childNodes) {
        if (n.nodeType === 3) { if (!n.textContent.trim()) continue; const bl = blockOf(n); if (seen.has(bl)) continue; seen.add(bl); inline.push(() => textBlock(bl, inner, matOf(bl))); continue; }
        if (n.nodeType !== 1 || ['STYLE', 'SCRIPT', 'BR', 'TEMPLATE'].includes(n.tagName) || (skip && n.matches(skip))) continue;
        const nc = cs(n); if (nc.display === 'none') continue;
        const svg = n.tagName === 'svg';
        if (layered(n, p)) { const z = nc.zIndex === 'auto' ? 0 : Number(nc.zIndex); const run = () => (svg ? layeredSvg(n, inner) : context(n, inner, layers)); const target = nc.zIndex !== 'auto' && !real && up ? up : layers; target.push({ z, run, n: target.length }); continue; }
        if (svg) { inline.push(() => paintSvg(n, inner)); continue; }
        if (nc.display === 'contents') { gather(n, inner); continue; }
        if (nc.display === 'inline') { inline.push(() => { if (nc.visibility !== 'hidden') for (const q of n.getClientRects()) paintBox(n, inner, rel(q), matOf(n)); }); gather(n, inner); continue; }
        if (/flex|grid/.test(pc_.display) || nc.display.startsWith('inline') || nc.float !== 'none') { inline.push(() => context(n, inner, layers)); continue; }
        boxes.push(() => { if (nc.visibility !== 'hidden') { paintBox(n, inner, boxOf(n), matOf(n)); paintOutline(n, inner, boxOf(n), matOf(n)); } });
        gather(n, inner);
      }
    };
    gather(e, st);
    const sorted = () => layers.map((l, i) => ({ ...l, i })).sort((a, b2) => a.z - b2.z || a.i - b2.i);
    for (const l of sorted()) if (l.z < 0) l.run();
    boxes.forEach((r) => r()); inline.forEach((r) => r());
    const done = new Set(layers.filter((l) => l.z < 0));
    for (;;) { const l = layers.map((x, i) => ({ x, i })).filter(({ x }) => !done.has(x)).sort((a, b2) => a.x.z - b2.x.z || a.i - b2.i)[0]; if (!l) break; done.add(l.x); l.x.run(); }
    if (e !== root) paintOutline(e, st, b, m);
    if (effect) spread(effect, start, st);
  };
  /* A drawing that repeats is one layer of many parts, not hundreds of layers. */
  const layeredSvg = (e, st0) => {
    const from = items.length; const had = groups.length; drawSvg(e, st0);
    if (!e.dataset.merge || items.length - from < 2) return;
    const made = items.slice(from); const same = (k) => made.every((i) => JSON.stringify(i[k]) === JSON.stringify(made[0][k]));
    if (!made.every((i) => i.kind === 'vector') || !same('opacity') || !same('cut')) return;
    items.length = from; groups.length = had; const { asShape: _, ...one } = made[0];
    items.push({ ...one, name: e.dataset.merge, group: st0.group ?? null, parts: made.flatMap((i) => i.parts), bounds: bounds(made.flatMap(({ bounds: q }) => [[q.x, q.y], [q.x + q.w, q.y + q.h]])) });
  };
  const drawSvg = (e, st0) => {
    const c = cs(e); const st = { ...st0, opacity: st0.opacity * parseFloat(c.opacity) }; if (st.opacity < 0.01) return;
    if (c.mixBlendMode !== 'normal') st.blend = c.mixBlendMode;
    const start = items.length; const effect = filterOf(c, e, st, parts2(flat(matOf(e), 0, 0)).sx);
    if (effect === 'piece' || e.querySelector('feTurbulence') && e.children.length <= 3) { if (e.querySelector('feTurbulence') || effect === 'piece') { piece(e, st); return; } }
    paintSvg(e, st); if (effect) spread(effect, start, st);
  };
  /* A shadow under a whole group belongs to its ground when the ground covers it all. */
  const lit = (v, k) => (typeof v === 'string' ? v.replace(/#([0-9a-f]{6})([0-9a-f]{2})?/gi, (_, h, a = '') => `#${[0, 2, 4].map((i) => Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('')}${a}`) : v);
  /* Shapes that share a shadow cast one between them, not one each on the shape below. */
  const oneShadow = (s, start, st) => {
    const all = items.slice(start); const list = all.filter((i) => i.kind === 'vector');
    /* Words printed on a shape are inside its outline, so they add nothing to the shadow. */
    const on = (t) => list.some(({ bounds: q }) => t.bounds.x >= q.x - 1 && t.bounds.y >= q.y - 1 && t.bounds.x + t.bounds.w <= q.x + q.w + 1 && t.bounds.y + t.bounds.h <= q.y + q.h + 1);
    if (list.length < 2 || !all.every((i) => !i.shadow && !i.blend && !i.blur && (i.kind === 'vector' || (i.kind === 'text' && on(i))))) return false;
    const ink = (i) => `${s.colour}${Math.round(255 * Math.min(1, i.opacity / st.opacity)).toString(16).padStart(2, '0')}`;
    const parts = list.flatMap((i) => i.parts.map(({ seg: d, part: p }) => ({ seg: VP.transformPath(d, [1, 0, 0, 1, s.x, s.y]), part: { ...p, ...(p.fill ? { fill: ink(i) } : {}), ...(p.stroke ? { stroke: ink(i) } : {}) } })));
    const made = vector({ ...st, opacity: st.opacity * s.opacity, group: list[0].group }, 'Shadow', parts, s.blur ? { blur: s.blur } : {}); /* drop-shadow() names its deviation */
    if (!made) return false;
    items.splice(items.indexOf(made), 1); items.splice(start, 0, made); return true;
  };
  const spread = (effect, start, st) => {
    const list = items.slice(start); if (!list.length) return;
    if (effect.light !== undefined) for (const i of list) { for (const o of [i, i.asShape, ...(i.parts ?? []).map((p) => p.part)]) if (o) for (const q of ['fill', 'stroke', 'colour']) if (o[q]) o[q] = lit(o[q], effect.light); if (i.outline) i.outline.colour = lit(i.outline.colour, effect.light); }
    const g = list[0].bounds; const covered = list.every((i) => i.bounds.x >= g.x - 2 && i.bounds.y >= g.y - 2 && i.bounds.x + i.bounds.w <= g.x + g.w + 2 && i.bounds.y + i.bounds.h <= g.y + g.h + 2);
    if (effect.shadow && !effect.blur && !covered && oneShadow(effect.shadow, start, st)) return;
    for (const i of list) { if (effect.blur) i.blur = effect.blur; if (effect.shadow && !i.shadow && (!covered || i === list[0])) i.shadow = effect.shadow; }
  };

  const ground = rgba(cs(root).backgroundColor);
  context(root, { opacity: 1, clips: [], group: null }, null);
  style.remove();
  return { w: PW, h: PH, background: ground?.hex ?? null, items, groups, pieces, notes };
};
