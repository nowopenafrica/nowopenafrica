import { SANS, clamp, ease, font, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import type { Box } from '../templates/videoKit.ts';
import { drawIcon, mixHex, parts, priceTag } from '../templates/adKit.ts';
import { ART_ASPECT, type ArtKind, ZOOM_POINTS } from './art.ts';
import type { ShowcaseArchetype } from './industries.ts';
import { type AdFrame, type Layout, artBox, background, brand, cta, drawPara, famOf, fit, glow, headW, legal, pal, pill, product, show, stack, unit } from './layouts.ts';

// The product showcase: five layouts that put one product (or two, compared)
// at the centre. Like the launch layouts they draw at any proportions. Every
// sequence finishes by about 6.5 seconds and then holds, so the frame at the
// poster time (and the print still) is the finished design.

/** Products shown as a labelled card, ticket or plan when the layout shows options. */
const RANGE_ART = new Set<ArtKind>(['bag', 'plane', 'hospital', 'shield', 'tower']);
/** Drawings that carry a printed name (flavour, plan, version). */
const LABELLED = new Set<ArtKind>(['can', 'card', 'bottle', 'sim']);

const list = (s: string | undefined, n: number) =>
  (s || '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, n);

/** A single hero product carries no option name (a bank card would say "Classic" on a Gold product). */
const heroLabel = (f: AdFrame) => (f.ind.art === 'card' ? '' : undefined);

/** Colours for option i: the customer's hex codes first, then the industry's. */
function optionColor(f: AdFrame, i: number) {
  const colors = (f.v.colors || '').split(/[\s,]+/).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  return colors[i] ?? f.ind.variants[i % f.ind.variants.length].color;
}

/** The product as one of several options (colour, size, plan). */
function option(f: AdFrame, b: Box, i: number, name: string, o: { p?: number; photoKey: string; shadow?: boolean }) {
  const art = f.ind.art;
  const range = RANGE_ART.has(art) && !f.img[o.photoKey];
  product(f, b, {
    p: o.p,
    variant: i,
    photoKey: o.photoKey,
    mode: range ? 'range' : 'hero',
    shadow: o.shadow,
    label: range || LABELLED.has(art) ? name || undefined : undefined,
  });
}

/** Where a photo lands when fitted inside b (as drawPhoto fits it). */
function photoBox(photo: CanvasImageSource, b: Box): Box {
  const iw = (photo as HTMLImageElement).naturalWidth || (photo as HTMLCanvasElement).width || 1;
  const ih = (photo as HTMLImageElement).naturalHeight || (photo as HTMLCanvasElement).height || 1;
  const k = Math.min(b.w / iw, b.h / ih);
  return { x: b.x + (b.w - iw * k) / 2, y: b.y + (b.h - ih * k) / 2, w: iw * k, h: ih * k };
}

/** A rounded chip with an optional icon. Returns its width. */
function chip(f: AdFrame, label: string, x: number, cy: number, maxW: number, p: number, o: { align?: 'left' | 'right' | 'center'; icon?: 'check' | 'plus'; fill: string; ink: string; iconColor?: string; size?: number; border?: string }) {
  if (!label) return 0;
  const { ctx } = f;
  const u = unit(f);
  const iconW = o.icon ? 40 * u : 0;
  const size = fit(ctx, label, maxW - iconW - 44 * u, 60 * u, (o.size ?? 30) * u, 700, SANS, 1, 1).size;
  ctx.font = font(size, 700);
  const cw = Math.min(maxW, ctx.measureText(label).width + iconW + 44 * u);
  const ch = size * 2;
  if (p <= 0) return cw;
  const left = o.align === 'right' ? x - cw : o.align === 'center' ? x - cw / 2 : x;
  ctx.save();
  ctx.globalAlpha *= clamp(p * 1.4);
  ctx.translate(left + cw / 2, cy);
  const s = 0.8 + 0.2 * ease.outBack(clamp(p));
  ctx.scale(s, s);
  roundRect(ctx, -cw / 2, -ch / 2, cw, ch, ch / 2);
  ctx.fillStyle = o.fill;
  ctx.fill();
  if (o.border) {
    ctx.lineWidth = 3 * u;
    ctx.strokeStyle = o.border;
    ctx.stroke();
  }
  if (o.icon) {
    ctx.lineWidth = 4 * u;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawIcon(ctx, o.icon, -cw / 2 + 22 * u + 12 * u, 0, 24 * u, o.iconColor ?? o.ink);
  }
  text(ctx, label, -cw / 2 + iconW + 22 * u, 1, { size, weight: 700, color: o.ink, align: 'left' });
  ctx.restore();
  return cw;
}

/** Width of a price tag drawn by priceTag() at this size. */
function tagWidth(ctx: CanvasRenderingContext2D, label: string, size: number) {
  ctx.font = font(size, 900);
  return ctx.measureText(label).width + size * 1.4 + size * 1.6 * 0.45;
}

/** Price tag that pops in at `at` and swings to rest. x is the left edge of the whole tag. */
function swingTag(f: AdFrame, label: string, x: number, cy: number, maxW: number, at: number, max = 64) {
  if (!label) return;
  const { ctx, t } = f;
  const u = unit(f);
  let size = max * u;
  while (size > 16 * u && tagWidth(ctx, label, size) > maxW) size -= 2 * u;
  const tt = Math.max(0, t - at);
  const tilt = -0.06 + 0.32 * Math.exp(-3.2 * tt) * Math.cos(9 * tt);
  const p = ease.outBack(seg(t, at, 0.5));
  priceTag(ctx, label, x + size * 1.6 * 0.45, cy, size, pal(f).accent, p, p > 0 ? tilt / Math.max(0.01, p) : 0);
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    if (i) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

/** A real rating only: "4.6" between 0 and 5, or nothing. */
function ratingOf(s: string | undefined) {
  const m = /^\s*([0-5](?:[.,]\d)?)\s*$/.exec(s || '');
  if (!m) return null;
  const r = Number(m[1].replace(',', '.'));
  return r >= 0 && r <= 5 ? r : null;
}

// ---------------------------------------------------------------------------
// 1. Spotlight: the product rises and turns under a light, selling points pop
// in around it, the price tag swings in.
// ---------------------------------------------------------------------------

function cone(f: AdFrame, cx: number, top: number, bottom: number, wTop: number, wBottom: number, a: number) {
  if (a <= 0) return;
  const { ctx } = f;
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  const light = onColor(pal(f).bg) === '#FFFFFF' ? '#FFFFFF' : pal(f).accent;
  g.addColorStop(0, rgba(light, 0.22 * a));
  g.addColorStop(1, rgba(light, 0));
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - wTop / 2, top);
  ctx.lineTo(cx + wTop / 2, top);
  ctx.lineTo(cx + wBottom / 2, bottom);
  ctx.lineTo(cx - wBottom / 2, bottom);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

/** The product turning into view: a squash in x that settles flat on. */
function turning(f: AdFrame, b: Box, at: number) {
  const { ctx, t } = f;
  const turn = ease.outCubic(seg(t, at, 1.6));
  const sx = Math.max(0.06, Math.abs(Math.cos(Math.PI * (1 - turn))));
  const cx = b.x + b.w / 2;
  ctx.save();
  ctx.translate(cx, 0);
  ctx.scale(sx, 1);
  ctx.translate(-cx, 0);
  product(f, b, { p: ease.outBack(seg(t, at - 0.2, 0.9)), label: heroLabel(f) });
  ctx.restore();
}

const spotlight: Layout = (f) => {
  const { ctx, t, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink, bg } = pal(f);
  const fam = famOf(ind);
  const chipFill = mixHex(bg, ink, 0.12);
  const specs = list(v.specs, 3);
  background(f);
  if (S.w / S.h > 1.2) {
    // Product on the left under the light, words on the right.
    const pb = { x: S.x + S.w * 0.04, y: S.y + S.h * 0.14, w: S.w * 0.46, h: S.h * 0.78 };
    const ab = artBox(f, pb);
    cone(f, ab.x + ab.w / 2, S.y - 80 * u, ab.y + ab.h, ab.w * 0.25, ab.w * 1.4, show(t, 0.1, 1));
    glow(ctx, ab.x + ab.w / 2, ab.y + ab.h * 0.6, Math.max(ab.w, ab.h) * 0.7, accent, 0.4 * show(t, 0.2, 1));
    turning(f, pb, 0.4);
    const x = S.x + S.w * 0.56;
    const cw = S.w * 0.44;
    brand(f, x, S.y + 30 * u, cw * 0.7, 'left', show(t, 0.2));
    const kick = fit(ctx, (v.kicker || '').toUpperCase(), cw, 50 * u, 30 * u, 800, SANS, 1.1, 1);
    const head = fit(ctx, v.headline, cw, S.h * 0.28, 110 * u, headW(ind), fam, 1.02, 3);
    const chipsH = specs.length * 74 * u;
    const total = stack([kick.height, head.height, chipsH, 100 * u, 92 * u], 24 * u);
    let y = S.y + Math.max(100 * u, (S.h - total) / 2 - 20 * u);
    drawPara(ctx, kick, x, y, { color: accent, weight: 800, family: SANS, p: seg(t, 1.0, 0.6), spacing: 4 * u });
    y += kick.height + 24 * u;
    drawPara(ctx, head, x, y, { color: ink, weight: headW(ind), family: fam, p: seg(t, 1.2, 0.8), slant: ind.slant });
    y += head.height + 24 * u;
    specs.forEach((s, i) => chip(f, s, x, y + 30 * u + i * 74 * u, cw, show(t, 2.0 + i * 0.35, 0.5), { icon: 'check', fill: chipFill, ink, iconColor: accent }));
    y += chipsH + 24 * u;
    swingTag(f, v.price, x, y + 46 * u, cw, 3.3);
    y += 100 * u + 24 * u;
    cta(f, x, y, cw, seg(t, 3.8, 0.6));
    const lh = legal(f, v.legal, x, S.y + S.h, cw, 'left', show(t, 4));
    text(ctx, v.contact, x, S.y + S.h - Math.max(40 * u, lh + 26 * u), { size: 26 * u, weight: 600, color: ink, align: 'left', alpha: 0.8 * show(t, 4) });
    return;
  }
  // Tall: words on top, the product in the light, selling points around it,
  // then the price tag and the button.
  const cx = S.x + S.w / 2;
  brand(f, cx, S.y + 30 * u, S.w * 0.5, 'center', show(t, 0.2));
  const kick = fit(ctx, (v.kicker || '').toUpperCase(), S.w, 50 * u, 30 * u, 800, SANS, 1.1, 1);
  const head = fit(ctx, v.headline, S.w * 0.94, S.h * 0.14, 110 * u, headW(ind), fam, 1.0, 2);
  let y = S.y + 100 * u;
  drawPara(ctx, kick, cx, y, { color: accent, weight: 800, family: SANS, align: 'center', p: seg(t, 1.0, 0.6), spacing: 4 * u });
  y += kick.height + 18 * u;
  drawPara(ctx, head, cx, y, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, 1.2, 0.8), slant: ind.slant });
  y += head.height + 30 * u;
  const lh = v.legal ? 56 * u : 0;
  const bottom = 100 * u + 20 * u + 92 * u + 20 * u + 40 * u + lh;
  const area = { x: S.x, y, w: S.w, h: S.y + S.h - bottom - y - 20 * u };
  const pb = { x: S.x + S.w * 0.2, y: area.y + 10 * u, w: S.w * 0.6, h: Math.max(80 * u, area.h - 20 * u) };
  const ab = artBox(f, pb);
  cone(f, ab.x + ab.w / 2, area.y - 60 * u, ab.y + ab.h, ab.w * 0.3, ab.w * 1.5, show(t, 0.1, 1));
  glow(ctx, ab.x + ab.w / 2, ab.y + ab.h * 0.6, Math.max(ab.w, ab.h) * 0.75, accent, 0.4 * show(t, 0.2, 1));
  turning(f, pb, 0.4);
  // Selling points alternate left and right of the product.
  specs.forEach((s, i) => {
    const left = i % 2 === 0;
    const cy = area.y + area.h * (0.22 + 0.3 * i);
    chip(f, s, left ? S.x : S.x + S.w, cy, S.w * 0.5, show(t, 2.0 + i * 0.35, 0.5), { align: left ? 'left' : 'right', icon: 'check', fill: chipFill, ink, iconColor: accent, size: 28 });
  });
  y = area.y + area.h + 20 * u;
  if (v.price) {
    const tw = Math.min(S.w * 0.8, tagWidth(ctx, v.price, 64 * u));
    swingTag(f, v.price, cx - tw / 2, y + 50 * u, S.w * 0.8, 3.3);
  }
  y += 100 * u + 20 * u;
  cta(f, cx, y, S.w * 0.8, seg(t, 3.8, 0.6), 'center');
  y += 92 * u + 20 * u;
  text(ctx, v.contact, cx, y + 14 * u, { size: 26 * u, weight: 600, color: ink, alpha: 0.8 * show(t, 4) });
  legal(f, v.legal, cx, S.y + S.h, S.w, 'center', show(t, 4));
};

// ---------------------------------------------------------------------------
// 2. Close-up: a lens visits three parts of the product, each explained in
// turn; numbered markers stay so the finished frame reads on its own.
// ---------------------------------------------------------------------------

const LENS_AT = 1.3;
const LENS_STEP = 1.5;

const closeup: Layout = (f) => {
  const { ctx, t, v, ind, S, img } = f;
  const u = unit(f);
  const { accent, ink, bg } = pal(f);
  const fam = famOf(ind);
  const details = list(v.details, 3).map((s) => {
    const [title, ...rest] = parts(s);
    return { title, note: rest.join(' · ') };
  });
  background(f);
  const side = S.w / S.h > 0.85;
  let pb: Box;
  let listBox: Box;
  const head = fit(ctx, v.headline, side ? S.w * 0.46 : S.w * 0.94, S.h * (side ? 0.2 : 0.12), 96 * u, headW(ind), fam, 1.02, side ? 3 : 2);
  const rowH = 96 * u;
  const listH = details.length * rowH;
  const tail = (side ? 80 * u + 20 * u : 0) + 92 * u + 20 * u + 40 * u + (v.legal ? 56 * u : 0);
  if (side) {
    brand(f, S.x, S.y + 30 * u, S.w * 0.4, 'left', show(t, 0.2));
    pb = { x: S.x + S.w * 0.5, y: S.y + S.h * 0.06, w: S.w * 0.5, h: S.h * 0.88 };
    const x = S.x;
    const total = head.height + 30 * u + listH + 20 * u + tail;
    let y = S.y + Math.max(90 * u, (S.h - total) / 2);
    drawPara(ctx, head, x, y, { color: ink, weight: headW(ind), family: fam, p: seg(t, 0.6, 0.8), slant: ind.slant });
    y += head.height + 30 * u;
    listBox = { x, y, w: S.w * 0.46, h: listH };
  } else {
    const cx = S.x + S.w / 2;
    brand(f, cx, S.y + 30 * u, S.w * 0.5, 'center', show(t, 0.2));
    let y = S.y + 100 * u;
    drawPara(ctx, head, cx, y, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, 0.6, 0.8), slant: ind.slant });
    y += head.height + 20 * u;
    const ph = Math.max(100 * u, S.y + S.h - y - listH - 30 * u - tail);
    pb = { x: S.x + S.w * 0.1, y, w: S.w * 0.8, h: ph };
    listBox = { x: S.x + S.w * 0.04, y: y + ph + 30 * u, w: S.w * 0.92, h: listH };
  }
  const photo = img.photo;
  const ab = photo ? photoBox(photo, pb) : artBox(f, pb);
  glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.7, accent, 0.35 * show(t, 0.1, 1));
  product(f, pb, { p: ease.outBack(seg(t, 0.2, 0.9)), float: false, label: heroLabel(f) });
  const pts = (ZOOM_POINTS[photo ? 'photo' : ind.art] ?? ZOOM_POINTS.photo).slice(0, Math.max(1, details.length)).map(([px, py]) => [ab.x + ab.w * px, ab.y + ab.h * py]);
  // Which point the lens is on, and how far it has moved towards it.
  const k = clamp(Math.floor((t - LENS_AT) / LENS_STEP), 0, pts.length - 1);
  const move = ease.inOutCubic(seg(t, LENS_AT + k * LENS_STEP, 0.5));
  const from = pts[Math.max(0, k - 1)];
  const to = pts[k];
  const lx = from[0] + (to[0] - from[0]) * (k === 0 ? 1 : move);
  const ly = from[1] + (to[1] - from[1]) * (k === 0 ? 1 : move);
  const end = LENS_AT + pts.length * LENS_STEP;
  const lensP = ease.outBack(seg(t, LENS_AT - 0.3, 0.5)) * (1 - ease.inCubic(seg(t, end, 0.5)));
  // Numbered markers: each stays once the lens has reached it.
  pts.forEach(([px, py], i) => {
    const p = ease.outBack(seg(t, LENS_AT + i * LENS_STEP + 0.4, 0.4));
    if (p <= 0) return;
    const r = 26 * u * p;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0, r + 4 * u), 0, Math.PI * 2);
    ctx.fillStyle = rgba(onColor(accent) === '#111111' ? '#111111' : '#FFFFFF', 0.9);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0, r), 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    text(ctx, String(i + 1), px, py + 1, { size: 28 * u * p, weight: 900, color: onColor(accent) });
  });
  if (lensP > 0) {
    const R = Math.max(70 * u, Math.min(ab.w, ab.h) * 0.3, 110 * u) * lensP;
    // The lens sits up and to the side of the point, with a line to it.
    const ox = lx + (lx > ab.x + ab.w / 2 ? -1 : 1) * R * 0.15;
    const oy = ly - R * 0.15;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ox, oy, Math.max(0, R), 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = mixHex(bg, '#FFFFFF', onColor(bg) === '#FFFFFF' ? 0.06 : 0.5);
    ctx.fillRect(ox - R, oy - R, R * 2, R * 2);
    ctx.translate(ox, oy);
    ctx.scale(2.2, 2.2);
    ctx.translate(-lx, -ly);
    product(f, pb, { p: 1, shadow: false, float: false, label: heroLabel(f) });
    ctx.restore();
    ctx.beginPath();
    ctx.arc(ox, oy, Math.max(0, R), 0, Math.PI * 2);
    ctx.lineWidth = 10 * u;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.lineWidth = 3 * u;
    ctx.strokeStyle = rgba('#FFFFFF', 0.7);
    ctx.beginPath();
    ctx.arc(ox, oy, Math.max(0, R - 9 * u), Math.PI * 1.1, Math.PI * 1.45);
    ctx.stroke();
  }
  // The numbered list: the one under the lens is bright.
  details.forEach((d, i) => {
    const appear = show(t, LENS_AT + i * LENS_STEP + 0.3, 0.5);
    if (appear <= 0) return;
    const active = t < end && i === k ? 1 : 0;
    const alpha = t >= end ? 1 : active ? 1 : 0.6;
    const y = listBox.y + i * rowH;
    const x = listBox.x;
    ctx.save();
    ctx.globalAlpha *= appear * alpha;
    if (active) {
      roundRect(ctx, x - 10 * u, y, listBox.w + 20 * u, rowH - 12 * u, 18 * u);
      ctx.fillStyle = rgba(ink, 0.08);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x + 26 * u, y + (rowH - 12 * u) / 2, Math.max(0, 24 * u), 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    text(ctx, String(i + 1), x + 26 * u, y + (rowH - 12 * u) / 2 + 1, { size: 26 * u, weight: 900, color: onColor(accent) });
    const tw = listBox.w - 70 * u;
    const tp = fit(ctx, d.title, tw, 40 * u, 34 * u, 800, SANS, 1, 1);
    const np = fit(ctx, d.note, tw, 34 * u, 26 * u, 500, SANS, 1, 1);
    drawPara(ctx, tp, x + 66 * u, y + 8 * u, { color: ink, weight: 800, family: SANS });
    drawPara(ctx, np, x + 66 * u, y + 14 * u + tp.height, { color: ink, weight: 500, family: SANS, alpha: 0.78 });
    ctx.restore();
  });
  // Price, button, contact, small print.
  const after = Math.min(end, 5.4);
  let y = listBox.y + listBox.h + 20 * u;
  const align = side ? 'left' : 'center';
  const x = side ? listBox.x : S.x + S.w / 2;
  const maxW = side ? S.w * 0.46 : S.w * 0.9;
  if (side) {
    if (v.price) pill(f, v.price, x, y, maxW, show(t, after, 0.5), { fill: rgba(ink, 0.12), color: ink, size: 32 });
    y += 80 * u + 20 * u;
    cta(f, x, y, maxW, seg(t, after + 0.3, 0.6));
  } else {
    // Price and button share one row, so the product keeps its room.
    const ps = fit(ctx, v.price, maxW * 0.45 - 50 * u, 60 * u, 32 * u, 800, SANS, 1, 1).size;
    ctx.font = font(ps, 800);
    const pw = v.price ? Math.min(maxW * 0.45, ctx.measureText(v.price).width + ps * 1.4) : 0;
    ctx.font = font(38 * u, 800);
    const cw = v.cta ? Math.min(maxW - pw - 24 * u, ctx.measureText(v.cta).width + 100 * u) : 0;
    const left = x - (pw + (pw && cw ? 24 * u : 0) + cw) / 2;
    if (v.price) pill(f, v.price, left, y + 46 * u - ps, pw, show(t, after, 0.5), { fill: rgba(ink, 0.12), color: ink, size: 32 });
    cta(f, left + pw + (pw ? 24 * u : 0), y, cw, seg(t, after + 0.3, 0.6));
  }
  y += 92 * u + 20 * u;
  text(ctx, v.contact, x, y + 14 * u, { size: 26 * u, weight: 600, color: ink, align, alpha: 0.8 * show(t, after + 0.5) });
  legal(f, v.legal, side ? S.x : S.x + S.w / 2, S.y + S.h, side ? S.w * 0.46 : S.w, align, show(t, after + 0.5));
};

// ---------------------------------------------------------------------------
// 3. Colours and options: the product switches through its options with a
// circular wipe from each swatch, then settles back on the first.
// ---------------------------------------------------------------------------

const SWITCH_AT = 1.6;
const SWITCH_STEP = 1.2;

const colours: Layout = (f) => {
  const { ctx, t, v, ind, S } = f;
  const u = unit(f);
  const { ink, bg } = pal(f);
  const fam = famOf(ind);
  const sw = list(v.swatches, 4).map((s) => {
    const [name, ...rest] = parts(s);
    return { name, note: rest.join(' · ') };
  });
  const opts = sw.length ? sw : ind.variants.map((x) => ({ name: x.name, note: '' }));
  const n = opts.length;
  // Option shown now, the one before it, and the wipe between them.
  const step = n > 1 ? clamp(Math.floor((t - SWITCH_AT) / SWITCH_STEP) + 1, 0, n) : 0;
  const cur = step % n;
  const prev = (step - 1 + n) % n;
  const wipe = step === 0 ? 1 : ease.inOutCubic(seg(t, SWITCH_AT + (step - 1) * SWITCH_STEP, 0.7));
  background(f);
  const side = S.w / S.h > 0.85;
  const head = fit(ctx, v.headline, side ? S.w * 0.42 : S.w * 0.94, S.h * (side ? 0.22 : 0.12), 100 * u, headW(ind), fam, 1.02, side ? 3 : 2);
  let stage: Box;
  const dots: [number, number][] = [];
  const dotR = 34 * u;
  let x0: number;
  let yInfo: number;
  if (side) {
    brand(f, S.x, S.y + 30 * u, S.w * 0.4, 'left', show(t, 0.2));
    stage = { x: S.x + S.w * 0.43, y: S.y, w: S.w * 0.57 + (f.w - S.x - S.w) * 0.6, h: S.h };
    x0 = S.x;
    const rows = n * 84 * u;
    const total = head.height + 30 * u + rows + 30 * u + 70 * u + 20 * u + 92 * u + 60 * u;
    let y = S.y + Math.max(90 * u, (S.h - total) / 2);
    drawPara(ctx, head, x0, y, { color: ink, weight: headW(ind), family: fam, p: seg(t, 0.5, 0.8), slant: ind.slant });
    y += head.height + 30 * u;
    opts.forEach((_, i) => dots.push([x0 + dotR, y + i * 84 * u + 40 * u]));
    yInfo = y + rows + 30 * u;
  } else {
    const cx = S.x + S.w / 2;
    brand(f, cx, S.y + 30 * u, S.w * 0.5, 'center', show(t, 0.2));
    let y = S.y + 100 * u;
    drawPara(ctx, head, cx, y, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, 0.5, 0.8), slant: ind.slant });
    y += head.height + 20 * u;
    const tail = 110 * u + 80 * u + 70 * u + 20 * u + 92 * u + 60 * u;
    stage = { x: S.x, y, w: S.w, h: Math.max(120 * u, S.y + S.h - y - tail) };
    const gap = Math.min(150 * u, S.w / Math.max(1, n));
    const yd = stage.y + stage.h + 50 * u;
    opts.forEach((_, i) => dots.push([cx + (i - (n - 1) / 2) * gap, yd]));
    x0 = cx;
    yInfo = yd + 70 * u;
  }
  // The stage: a soft panel in the option's colour behind the product.
  const drawStage = (i: number) => {
    const col = optionColor(f, i);
    // A panel shaped roughly like the product, so wide and tall products both fill it.
    const aspect = clamp(f.img[`photo${i + 1}`] ? 1 : ART_ASPECT[ind.art], 0.75, 1.5);
    let pw = stage.w * 0.9;
    let ph = pw / aspect;
    if (ph > stage.h * 0.94) {
      ph = stage.h * 0.94;
      pw = Math.min(stage.w * 0.9, ph * aspect);
    }
    const panel = { x: stage.x + (stage.w - pw) / 2, y: stage.y + (stage.h - ph) / 2, w: pw, h: ph };
    roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 40 * u);
    ctx.fillStyle = mixHex(bg, col, 0.28);
    ctx.fill();
    const pb = { x: panel.x + panel.w * 0.07, y: panel.y + panel.h * 0.08, w: panel.w * 0.86, h: panel.h * 0.84 };
    const ab = artBox(f, pb);
    glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.6, col, 0.45);
    option(f, pb, i, opts[i].name, { p: ease.outBack(seg(t, 0.3, 0.9)), photoKey: `photo${i + 1}` });
  };
  const sp = show(t, 0.2, 0.7);
  ctx.save();
  ctx.globalAlpha *= sp;
  if (wipe < 1) drawStage(prev);
  if (wipe > 0) {
    ctx.save();
    if (wipe < 1) {
      const [ox, oy] = dots[cur];
      const far = Math.hypot(Math.max(Math.abs(ox - stage.x), Math.abs(ox - stage.x - stage.w)), Math.max(Math.abs(oy - stage.y), Math.abs(oy - stage.y - stage.h)));
      ctx.beginPath();
      ctx.arc(ox, oy, Math.max(0, far * wipe), 0, Math.PI * 2);
      ctx.clip();
    }
    drawStage(cur);
    ctx.restore();
  }
  ctx.restore();
  // Swatches, with a ring on the one shown.
  opts.forEach((o, i) => {
    const [dx, dy] = dots[i];
    const p = ease.outBack(seg(t, 0.8 + i * 0.12, 0.5));
    if (p <= 0) return;
    ctx.beginPath();
    ctx.arc(dx, dy, Math.max(0, dotR * p), 0, Math.PI * 2);
    ctx.fillStyle = optionColor(f, i);
    ctx.fill();
    ctx.lineWidth = 2 * u;
    ctx.strokeStyle = rgba(ink, 0.3);
    ctx.stroke();
    if (i === cur) {
      ctx.beginPath();
      ctx.arc(dx, dy, Math.max(0, (dotR + 10 * u) * p), 0, Math.PI * 2);
      ctx.lineWidth = 5 * u;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
    if (side) {
      const nameP = fit(ctx, o.name, S.w * 0.34, 40 * u, 34 * u, 800, SANS, 1, 1);
      const noteP = fit(ctx, o.note, S.w * 0.34, 30 * u, 24 * u, 500, SANS, 1, 1);
      const ty = dy - (nameP.height + (o.note ? noteP.height + 4 * u : 0)) / 2;
      drawPara(ctx, nameP, dx + dotR + 24 * u, ty, { color: ink, weight: 800, family: SANS, alpha: (i === cur ? 1 : 0.7) * p });
      if (o.note) drawPara(ctx, noteP, dx + dotR + 24 * u, ty + nameP.height + 4 * u, { color: ink, weight: 500, family: SANS, alpha: 0.7 * p });
    }
  });
  let y = yInfo;
  if (!side) {
    // The name and note of the option shown, under the swatches.
    const o = opts[cur];
    const label = o.note ? `${o.name} · ${o.note}` : o.name;
    const para = fit(ctx, label, S.w * 0.9, 50 * u, 36 * u, 700, SANS, 1, 1);
    drawPara(ctx, para, x0, y - 10 * u, { color: ink, weight: 700, family: SANS, align: 'center', alpha: show(t, 1) });
    y += 60 * u;
  }
  if (v.price) pill(f, v.price, x0, y, side ? S.w * 0.42 : S.w * 0.9, show(t, 1.4, 0.5), { align: side ? 'left' : 'center', fill: rgba(ink, 0.12), color: ink, size: 30 });
  y += 70 * u + 20 * u;
  cta(f, x0, y, side ? S.w * 0.42 : S.w * 0.8, seg(t, 1.8, 0.6), side ? 'left' : 'center');
  y += 92 * u + 20 * u;
  text(ctx, v.contact, x0, y + 14 * u, { size: 26 * u, weight: 600, color: ink, align: side ? 'left' : 'center', alpha: 0.8 * show(t, 2) });
};

// ---------------------------------------------------------------------------
// 4. Shop card: a product listing builds up, the button is tapped and the cart
// count goes up.
// ---------------------------------------------------------------------------

const TAP_AT = 4.4;

const shopcard: Layout = (f) => {
  const { ctx, t, v, S } = f;
  const u = unit(f);
  const { accent, ink, bg } = pal(f);
  const cardInk = '#14161A';
  const options = list(v.options, 4);
  const rating = ratingOf(v.rating);
  background(f);
  // Top row: brand and the cart.
  const cartX = S.x + S.w - 40 * u;
  const cartY = S.y + 40 * u;
  brand(f, S.x, S.y + 8 * u, S.w * 0.5, 'left', show(t, 0.2));
  ctx.save();
  ctx.lineWidth = 5 * u;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha *= show(t, 0.3);
  drawIcon(ctx, 'cart', cartX, cartY, 64 * u, ink);
  ctx.restore();
  const added = seg(t, TAP_AT + 0.9, 0.01) > 0 ? 1 : 0;
  const bump = ease.outBack(seg(t, TAP_AT + 0.9, 0.4));
  if (added) {
    const r = 20 * u * (0.6 + 0.4 * bump);
    ctx.beginPath();
    ctx.arc(cartX + 30 * u, cartY - 26 * u, Math.max(0, r), 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    text(ctx, '1', cartX + 30 * u, cartY - 25 * u, { size: 24 * u * (0.6 + 0.4 * bump), weight: 900, color: onColor(accent) });
  }
  // The card.
  const bottomH = 50 * u + (v.legal ? 60 * u : 0);
  const card = { x: S.x, y: S.y + 100 * u, w: S.w, h: S.h - 100 * u - bottomH };
  const cp = ease.outCubic(seg(t, 0.2, 0.8));
  ctx.save();
  ctx.globalAlpha *= cp;
  ctx.translate(0, (1 - cp) * 80 * u);
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 40 * u;
  ctx.shadowOffsetY = 14 * u;
  roundRect(ctx, card.x, card.y, card.w, card.h, 36 * u);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  const pad = 36 * u;
  const side = card.w / card.h > 1.05;
  const panelCol = mixHex(bg, '#FFFFFF', onColor(bg) === '#FFFFFF' ? 0.82 : 0.4);
  // Information column measured first, so the image takes what is left.
  const infoW = side ? card.w * 0.52 - pad * 1.5 : card.w - pad * 2;
  const name = fit(ctx, v.headline, infoW, 120 * u, 50 * u, 800, SANS, 1.1, 2);
  const blocks = {
    name: name.height,
    rating: rating !== null ? 40 * u : 0,
    price: 64 * u,
    options: options.length ? 60 * u : 0,
    delivery: v.delivery ? 36 * u : 0,
    button: 92 * u,
  };
  const gap = 20 * u;
  const infoH = stack(Object.values(blocks), gap);
  let img: Box;
  let ix: number;
  let iy: number;
  if (side) {
    img = { x: card.x + pad, y: card.y + pad, w: card.w * 0.48 - pad, h: card.h - pad * 2 };
    ix = card.x + card.w * 0.48 + pad * 0.5;
    iy = card.y + Math.max(pad, (card.h - infoH) / 2);
  } else {
    const ih = Math.max(120 * u, card.h - pad * 3 - infoH);
    img = { x: card.x + pad, y: card.y + pad, w: card.w - pad * 2, h: ih };
    ix = card.x + pad;
    iy = img.y + ih + pad;
  }
  roundRect(ctx, img.x, img.y, img.w, img.h, 24 * u);
  ctx.fillStyle = panelCol;
  ctx.fill();
  ctx.restore();
  const lift = (1 - cp) * 80 * u;
  const pb = { x: img.x + img.w * 0.1, y: img.y + img.h * 0.1 + lift, w: img.w * 0.8, h: img.h * 0.8 };
  product(f, pb, { p: ease.outBack(seg(t, 0.6, 0.8)), float: false, label: heroLabel(f) });
  // Badge on the image corner.
  if (v.badge) pill(f, v.badge.toUpperCase(), img.x + 18 * u, img.y + 18 * u + lift, img.w * 0.6, show(t, 1.0, 0.4), { size: 26 });
  let y = iy + lift;
  drawPara(ctx, name, ix, y, { color: cardInk, weight: 800, family: SANS, p: seg(t, 1.3, 0.6) });
  y += name.height + gap;
  if (rating !== null) {
    const a = show(t, 1.6, 0.5);
    ctx.save();
    ctx.globalAlpha *= a;
    for (let i = 0; i < 5; i++) {
      const sx = ix + 16 * u + i * 36 * u;
      const sy = y + 18 * u;
      star(ctx, sx, sy, 15 * u);
      ctx.fillStyle = '#D9DCE1';
      ctx.fill();
      const fill = clamp(rating - i);
      if (fill > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(sx - 16 * u, sy - 16 * u, 32 * u * fill, 32 * u);
        ctx.clip();
        star(ctx, sx, sy, 15 * u);
        ctx.fillStyle = '#F5A623';
        ctx.fill();
        ctx.restore();
      }
    }
    const rv = (v.reviews || '').trim();
    const label = `${rating.toFixed(1)}${rv ? ` · ${rv}${/^[\d,.]+$/.test(rv) ? ' reviews' : ''}` : ''}`;
    text(ctx, label, ix + 16 * u + 5 * 36 * u, y + 19 * u, { size: 26 * u, weight: 600, color: cardInk, align: 'left', alpha: 0.75 });
    ctx.restore();
    y += blocks.rating + gap;
  }
  // Price, and the was price struck through.
  {
    const a = show(t, 1.9, 0.5);
    const size = fit(ctx, v.price, v.was ? infoW * 0.6 : infoW, 64 * u, 56 * u, 900, SANS, 1, 1).size;
    text(ctx, v.price, ix, y + 32 * u, { size, weight: 900, color: cardInk, align: 'left', alpha: a });
    ctx.font = font(size, 900);
    const pw = ctx.measureText(v.price || '').width;
    if (v.was) {
      const ws = Math.min(size * 0.6, 34 * u);
      const wx = ix + pw + 22 * u;
      const wa = show(t, 2.2, 0.4);
      text(ctx, v.was, wx, y + 34 * u, { size: ws, weight: 600, color: cardInk, align: 'left', alpha: 0.55 * wa });
      ctx.font = font(ws, 600);
      const ww = ctx.measureText(v.was).width;
      const strike = ease.outCubic(seg(t, 2.4, 0.4));
      if (strike > 0) {
        ctx.beginPath();
        ctx.moveTo(wx - 4 * u, y + 34 * u);
        ctx.lineTo(wx - 4 * u + (ww + 8 * u) * strike, y + 34 * u);
        ctx.lineWidth = 3 * u;
        ctx.strokeStyle = '#D0342C';
        ctx.stroke();
      }
    }
    y += blocks.price + gap;
  }
  if (options.length) {
    let cx = ix;
    options.forEach((o, i) => {
      if (cx > ix + infoW - 60 * u) return;
      const sel = i === 0;
      const w = chip(f, o, cx, y + 28 * u, ix + infoW - cx, show(t, 2.5 + i * 0.12, 0.4), {
        fill: sel ? cardInk : '#FFFFFF',
        ink: sel ? '#FFFFFF' : cardInk,
        border: sel ? undefined : '#C9CDD3',
        size: 24,
      });
      cx += w + 12 * u;
    });
    y += blocks.options + gap;
  }
  if (v.delivery) {
    const a = show(t, 3.0, 0.4);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.lineWidth = 4 * u;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawIcon(ctx, 'check', ix + 14 * u, y + 18 * u, 24 * u, '#1E9E5A');
    ctx.restore();
    const para = fit(ctx, v.delivery, infoW - 40 * u, 36 * u, 26 * u, 600, SANS, 1, 1);
    drawPara(ctx, para, ix + 40 * u, y + 18 * u - para.height / 2, { color: cardInk, weight: 600, family: SANS, alpha: 0.8 * a });
    y += blocks.delivery + gap;
  }
  // The button, pressed at the tap.
  const press = 1 - 0.06 * Math.sin(Math.PI * seg(t, TAP_AT + 0.1, 0.3));
  const bx = side ? ix : card.x + card.w / 2;
  const bw = side ? infoW : card.w - pad * 2;
  if (v.cta) {
    ctx.save();
    ctx.translate(bx + (side ? bw / 2 : 0), y + 46 * u);
    ctx.scale(press, press);
    ctx.translate(-(bx + (side ? bw / 2 : 0)), -(y + 46 * u));
    const p = ease.outBack(seg(t, 3.3, 0.5));
    if (p > 0) {
      ctx.save();
      ctx.globalAlpha *= clamp(p);
      const left = side ? bx : bx - bw / 2;
      roundRect(ctx, left, y, bw, 92 * u, 46 * u);
      ctx.fillStyle = accent;
      ctx.fill();
      const size = fit(ctx, v.cta, bw - 60 * u, 50 * u, 38 * u, 800, SANS, 1, 1).size;
      text(ctx, v.cta, left + bw / 2, y + 47 * u, { size, weight: 800, color: onColor(accent) });
      ctx.restore();
    }
    ctx.restore();
  }
  // The tap: a fingertip ripple, then a dot flies to the cart.
  const tx = (side ? bx + bw * 0.7 : bx + bw * 0.2);
  const ty = y + 46 * u;
  const tap = seg(t, TAP_AT - 0.2, 0.9);
  if (tap > 0 && tap < 1) {
    const r = 24 * u + 60 * u * ease.outCubic(tap);
    ctx.beginPath();
    ctx.arc(tx, ty, Math.max(0, r), 0, Math.PI * 2);
    ctx.fillStyle = rgba('#FFFFFF', 0.45 * (1 - tap));
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tx, ty, Math.max(0, 22 * u), 0, Math.PI * 2);
    ctx.fillStyle = rgba(cardInk, 0.35 * Math.sin(Math.PI * tap));
    ctx.fill();
  }
  const fly = seg(t, TAP_AT + 0.3, 0.6);
  if (fly > 0 && fly < 1) {
    const e = ease.inOutCubic(fly);
    const fx = tx + (cartX - tx) * e;
    const fy = ty + (cartY - ty) * e - Math.sin(Math.PI * e) * 160 * u;
    ctx.beginPath();
    ctx.arc(fx, fy, Math.max(0, 16 * u * (1 - 0.4 * e)), 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  }
  // Under the card.
  const ca = show(t, 3.6);
  text(ctx, v.contact, S.x + S.w / 2, card.y + card.h + 34 * u, { size: 26 * u, weight: 600, color: ink, alpha: 0.85 * ca });
  legal(f, v.legal, S.x + S.w / 2, S.y + S.h, S.w, 'center', ca);
};

// ---------------------------------------------------------------------------
// 5. Compare: two products side by side, a table filling row by row, both
// prices and one button.
// ---------------------------------------------------------------------------

const ROWS_AT = 2.0;

const compare: Layout = (f) => {
  const { ctx, t, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink, bg } = pal(f);
  const fam = famOf(ind);
  const rows = list(v.rows, 4).map((s) => {
    const [what, a = '', b = ''] = parts(s);
    return { what, a, b };
  });
  background(f);
  const wide = S.w / S.h > 1.2;
  // Grid: the two columns, products on top, the table below.
  let G: Box;
  const head = fit(ctx, v.title, wide ? S.w * 0.34 : S.w * 0.94, wide ? S.h * 0.36 : S.h * 0.1, 96 * u, headW(ind), fam, 1.02, wide ? 4 : 2);
  const footH = 92 * u + 20 * u + 40 * u + (v.legal ? 56 * u : 0);
  if (wide) {
    brand(f, S.x, S.y + 30 * u, S.w * 0.3, 'left', show(t, 0.2));
    const y = S.y + Math.max(110 * u, (S.h - head.height - 40 * u - 92 * u) / 2 - 40 * u);
    drawPara(ctx, head, S.x, y, { color: ink, weight: headW(ind), family: fam, p: seg(t, 0.4, 0.8), slant: ind.slant });
    const by = y + head.height + 40 * u;
    cta(f, S.x, by, S.w * 0.34, seg(t, 4.4, 0.6));
    const lh = legal(f, v.legal, S.x, S.y + S.h, S.w * 0.34, 'left', show(t, 4.6));
    text(ctx, v.contact, S.x, S.y + S.h - Math.max(40 * u, lh + 26 * u), { size: 26 * u, weight: 600, color: ink, align: 'left', alpha: 0.8 * show(t, 4.6) });
    G = { x: S.x + S.w * 0.4, y: S.y, w: S.w * 0.6, h: S.h };
  } else {
    const cx = S.x + S.w / 2;
    brand(f, cx, S.y + 30 * u, S.w * 0.5, 'center', show(t, 0.2));
    drawPara(ctx, head, cx, S.y + 100 * u, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, 0.4, 0.8), slant: ind.slant });
    const gy = S.y + 100 * u + head.height + 30 * u;
    G = { x: S.x, y: gy, w: S.w, h: S.y + S.h - gy - footH - 20 * u };
    let y = G.y + G.h + 20 * u;
    cta(f, cx, y, S.w * 0.8, seg(t, 4.4, 0.6), 'center');
    y += 92 * u + 20 * u;
    text(ctx, v.contact, cx, y + 14 * u, { size: 26 * u, weight: 600, color: ink, alpha: 0.8 * show(t, 4.6) });
    legal(f, v.legal, cx, S.y + S.h, S.w, 'center', show(t, 4.6));
  }
  const colX = [G.x + G.w * 0.27, G.x + G.w * 0.73];
  const colW = G.w * 0.44;
  const rowH = Math.min(96 * u, (G.h * 0.48) / Math.max(1, rows.length));
  const tableH = rows.length * rowH;
  const labelsH = 60 * u + 60 * u;
  const prodH = Math.max(100 * u, G.h - tableH - labelsH - 30 * u);
  // Panels behind each column.
  [0, 1].forEach((i) => {
    const p = ease.outCubic(seg(t, 0.3 + i * 0.25, 0.7));
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha *= p;
    roundRect(ctx, colX[i] - colW / 2, G.y + (1 - p) * 40 * u, colW, G.h - (1 - p) * 40 * u, 32 * u);
    ctx.fillStyle = mixHex(bg, optionColor(f, i), 0.16);
    ctx.fill();
    ctx.restore();
  });
  const names = [v.nameA, v.nameB];
  const prices = [v.priceA, v.priceB];
  [0, 1].forEach((i) => {
    const pb = { x: colX[i] - colW * 0.4, y: G.y + 20 * u, w: colW * 0.8, h: prodH - 20 * u };
    const ab = artBox(f, pb);
    glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.6, optionColor(f, i), 0.4 * show(t, 0.5 + i * 0.25));
    option(f, pb, i, names[i], { p: ease.outBack(seg(t, 0.4 + i * 0.3, 0.9)), photoKey: `photo${i + 1}` });
    const np = fit(ctx, names[i], colW * 0.9, 50 * u, 40 * u, 800, SANS, 1, 1);
    drawPara(ctx, np, colX[i], G.y + prodH + 6 * u, { color: ink, weight: 800, family: SANS, align: 'center', p: seg(t, 1.4 + i * 0.15, 0.5) });
    const pp = fit(ctx, prices[i], colW * 0.9, 50 * u, 40 * u, 900, SANS, 1, 1);
    drawPara(ctx, pp, colX[i], G.y + prodH + 62 * u, { color: onColor(bg) === '#FFFFFF' ? accent : ink, weight: 900, family: SANS, align: 'center', p: seg(t, 3.9 + i * 0.15, 0.5) });
  });
  // "VS" between the two.
  const vp = ease.outBack(seg(t, 1.2, 0.5));
  if (vp > 0) {
    const vx = G.x + G.w / 2;
    const vy = G.y + prodH * 0.5;
    ctx.beginPath();
    ctx.arc(vx, vy, Math.max(0, 40 * u * vp), 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    text(ctx, 'VS', vx, vy + 1, { size: 30 * u * vp, weight: 900, color: onColor(accent) });
  }
  // The table: what is compared, then each product's value under it.
  const ty0 = G.y + prodH + labelsH + 10 * u;
  rows.forEach((r, i) => {
    const p = show(t, ROWS_AT + i * 0.45, 0.5);
    if (p <= 0) return;
    const y = ty0 + i * rowH;
    ctx.save();
    ctx.globalAlpha *= p;
    ctx.beginPath();
    ctx.moveTo(G.x + G.w * 0.06, y);
    ctx.lineTo(G.x + G.w * 0.94, y);
    ctx.lineWidth = 2 * u;
    ctx.strokeStyle = rgba(ink, 0.18);
    ctx.stroke();
    const lp = fit(ctx, r.what.toUpperCase(), G.w * 0.9, 30 * u, 22 * u, 800, SANS, 1, 1);
    drawPara(ctx, lp, G.x + G.w / 2, y + 8 * u, { color: ink, weight: 800, family: SANS, align: 'center', alpha: 0.6, spacing: 2 * u });
    [r.a, r.b].forEach((val, j) => {
      const vp2 = fit(ctx, val, colW * 0.9, rowH - 40 * u, 32 * u, 700, SANS, 1, 1);
      drawPara(ctx, vp2, colX[j] + (1 - p) * (j ? 30 : -30) * u, y + 8 * u + lp.height + 6 * u, { color: ink, weight: 700, family: SANS, align: 'center' });
    });
    ctx.restore();
  });
};

export const SHOWCASE_LAYOUTS: Record<ShowcaseArchetype, Layout> = { spotlight, closeup, colours, shopcard, compare };
