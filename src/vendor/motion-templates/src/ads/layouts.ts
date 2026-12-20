import { SANS, SERIF, clamp, ease, font, onColor, rgba, roundRect, seg, text, wrap } from '../engine.ts';
import { type Box, brandMark, countUp, lines } from '../templates/videoKit.ts';
import { ctaPill, drawIcon, mixHex, parts } from '../templates/adKit.ts';
import { ART_ASPECT, type ArtKind, drawArt, drawMotif, drawPhoto, floorShadow, fitArt } from './art.ts';
import type { Industry, LaunchArchetype } from './industries.ts';

// The ten launch-campaign layouts. Each one is drawn for any proportions, so
// the same layout serves the animated sizes (story, feed, landscape, digital
// screen) and the print sizes (A-series posters and flyers, and billboards at
// the media owner's size). Animation settles within about four seconds; after
// that only gentle, looping movement remains, so a still taken later is the
// finished design.

export interface AdFrame {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  t: number;
  d: number;
  v: Record<string, string>;
  img: Record<string, CanvasImageSource | null>;
  ind: Industry;
  /** Content area: everything important stays inside it. */
  S: Box;
}

export type Layout = (f: AdFrame) => void;

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

export interface Para {
  size: number;
  lines: string[];
  lh: number;
  height: number;
}

/** Fit text into a box: the largest size up to `max` whose wrapped lines fit. */
export function fit(ctx: CanvasRenderingContext2D, s: string, maxW: number, maxH: number, max: number, weight: number, family: string, lh = 1.08, maxLines = 4): Para {
  let size = Math.max(10, max);
  let ls: string[] = [];
  for (; size > 10; size -= Math.max(1, size * 0.04)) {
    ctx.font = font(size, weight, family);
    ls = wrap(ctx, s, maxW);
    if (ls.length <= maxLines && ls.length * size * lh <= maxH && ls.every((l) => ctx.measureText(l).width <= maxW)) break;
  }
  return { size, lines: s ? ls : [], lh, height: s ? ls.length * size * lh : 0 };
}

interface DrawOpts {
  color: string;
  align?: CanvasTextAlign;
  weight: number;
  family: string;
  alpha?: number;
  /** Per-line rise-in progress (0..1); lines stagger. */
  p?: number;
  slant?: boolean;
  spacing?: number;
}

export function drawPara(ctx: CanvasRenderingContext2D, para: Para, x: number, y: number, o: DrawOpts) {
  para.lines.forEach((ln, i) => {
    const p = o.p === undefined ? 1 : ease.outCubic(clamp(o.p * 1.4 - i * 0.2));
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha *= (o.alpha ?? 1) * p;
    const ly = y + i * para.size * para.lh + (1 - p) * para.size * 0.5;
    ctx.translate(x, ly);
    if (o.slant) ctx.transform(1, 0, -0.16, 1, 0, 0);
    ctx.font = font(para.size, o.weight, o.family);
    ctx.textAlign = o.align ?? 'left';
    ctx.textBaseline = 'top';
    if (o.spacing) (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${o.spacing}px`;
    ctx.fillStyle = o.color;
    ctx.fillText(ln, 0, 0);
    ctx.restore();
  });
}

export const famOf = (ind: Industry) => (ind.serif ? SERIF : SANS);
export const headW = (ind: Industry) => (ind.serif ? 700 : 900);

/** Colours of the design: background, accent and the ink that reads on them. */
export function pal(f: AdFrame) {
  const bg = f.v.background || f.ind.bg;
  const accent = f.v.accent || f.ind.accent;
  return { bg, accent, ink: onColor(bg), onAccent: onColor(accent) };
}

export const unit = (f: AdFrame) => Math.min(f.w, f.h) / 1080;
export const show = (t: number, at: number, dur = 0.6) => ease.outCubic(seg(t, at, dur));

export function background(f: AdFrame) {
  const { ctx, w, h, t, d, ind } = f;
  const { bg, accent } = pal(f);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  drawMotif(ctx, ind.motif, w, h, t, d, accent, ind.alt, bg);
}

export function glow(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, a = 0.4) {
  if (r <= 0) return;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, rgba(color, a));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
}

/** Which art box the product drawing would take inside `b`. */
export const artBox = (f: AdFrame, b: Box) => fitArt(f.ind.art, b);

/**
 * The product: the customer's photo if there is one, otherwise the drawing.
 * `p` scales and fades it in; it floats gently once in.
 */
export function product(f: AdFrame, b: Box, o: { p?: number; variant?: number; photoKey?: string; mode?: 'hero' | 'range'; shadow?: boolean; side?: 'front' | 'back'; float?: boolean; kind?: ArtKind; label?: string } = {}) {
  const { ctx, t, d, ind, img } = f;
  const p = o.p ?? 1;
  if (p <= 0 || b.w < 4 || b.h < 4) return;
  const photo = img[o.photoKey ?? 'photo'];
  const vi = o.variant ?? 0;
  const variant = ind.variants[vi % ind.variants.length];
  const colors = (f.v.colors || '').split(/[\s,]+/).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  const color = colors[vi] ?? variant.color;
  const float = o.float === false ? 0 : Math.sin((t / Math.max(1, d)) * Math.PI * 2 * Math.max(1, Math.round(d / 5))) * Math.min(b.w, b.h) * 0.015;
  const fitted = photo ? b : fitArt(o.kind ?? ind.art, b);
  ctx.save();
  ctx.globalAlpha *= clamp(p * 1.5);
  const cx = fitted.x + fitted.w / 2;
  const cy = fitted.y + fitted.h / 2;
  const s = 0.82 + 0.18 * p;
  if (o.shadow !== false) floorShadow(ctx, cx, fitted.y + fitted.h * 1.01, fitted.w * 0.9, 0.35 * p);
  ctx.translate(cx, cy + (1 - p) * fitted.h * 0.25 + float);
  ctx.scale(s, s);
  ctx.translate(-cx, -cy);
  if (photo) drawPhoto(ctx, photo, b);
  else {
    const label = o.label ?? (ind.art === 'can' || ind.art === 'card' || ind.art === 'bottle' || o.mode === 'range' ? variant.name : undefined);
    drawArt(ctx, o.kind ?? ind.art, b, { color, accent: pal(f).accent, brand: f.v.brand || ind.brand, label: ind.art === 'sim' && o.mode !== 'range' && !o.label ? undefined : label, t, mode: o.mode, side: o.side });
  }
  ctx.restore();
}

export function legal(f: AdFrame, s: string, x: number, y: number, maxW: number, align: CanvasTextAlign = 'left', alpha = 1) {
  if (!s) return 0;
  const { ctx } = f;
  const u = unit(f);
  const para = fit(ctx, s, maxW, 80 * u, 22 * u, 500, SANS, 1.25, 3);
  drawPara(ctx, para, x, y - para.height, { color: pal(f).ink, align, weight: 500, family: SANS, alpha: 0.72 * alpha });
  return para.height;
}

export function pill(f: AdFrame, label: string, x: number, y: number, maxW: number, p: number, o: { align?: 'left' | 'center'; fill?: string; color?: string; size?: number } = {}) {
  if (!label || p <= 0) return { w: 0, h: 0 };
  const { ctx } = f;
  const u = unit(f);
  const size = fit(ctx, label, maxW - 50 * u, 60 * u, (o.size ?? 32) * u, 800, SANS, 1, 1).size;
  ctx.font = font(size, 800);
  const pw = Math.min(maxW, ctx.measureText(label).width + size * 1.4);
  const ph = size * 2;
  const left = o.align === 'center' ? x - pw / 2 : x;
  ctx.save();
  ctx.globalAlpha *= clamp(p * 1.4);
  ctx.translate(left + pw / 2, y + ph / 2);
  ctx.scale(0.85 + 0.15 * p, 0.85 + 0.15 * p);
  roundRect(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
  ctx.fillStyle = o.fill ?? pal(f).accent;
  ctx.fill();
  text(ctx, label, 0, 1, { size, weight: 800, color: o.color ?? onColor(o.fill ?? pal(f).accent) });
  ctx.restore();
  return { w: pw, h: ph };
}

export function cta(f: AdFrame, x: number, y: number, maxW: number, p: number, align: 'left' | 'center' = 'left') {
  const u = unit(f);
  if (!f.v.cta) return 0;
  ctaPill(f.ctx, f.v.cta, x, y + 46 * u, maxW, pal(f).accent, ease.outBack(clamp(p)) * (p > 0 ? 1 : 0), { align, size: 38 * u, height: 92 * u });
  return 92 * u;
}

export function brand(f: AdFrame, x: number, y: number, maxW: number, align: 'left' | 'center' | 'right', p = 1, maxH = 64) {
  const u = unit(f);
  brandMark(f.ctx, f.img.logo, f.v.brand || f.ind.brand, x, y, maxW, maxH * u, pal(f).ink, align, p);
}

/** "15 March" → ["15", "MARCH"]; anything else → [whole, ""] */
function splitDate(s: string): [string, string] {
  const m = /^(\d{1,2}(?:\s*[–-]\s*\d{1,2})?)\s+(.+)$/.exec(s.trim());
  return m ? [m[1].replace(/\s+/g, ''), m[2].toUpperCase()] : [s, ''];
}

export const stack = (ys: number[], gap: number) => ys.reduce((a, b) => a + b + (b > 0 ? gap : 0), 0);

// ---------------------------------------------------------------------------
// 1. Launch poster
// ---------------------------------------------------------------------------

const launch: Layout = (f) => {
  const { ctx, t, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink } = pal(f);
  const fam = famOf(ind);
  background(f);
  const wide = S.w / S.h > 0.95;
  if (wide) {
    // Product on the left half, words on the right.
    const pb = { x: S.x, y: S.y + S.h * 0.08, w: S.w * 0.5, h: S.h * 0.84 };
    const ab = artBox(f, pb);
    glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.75, accent, 0.45 * show(t, 0.1, 1));
    product(f, pb, { p: ease.outBack(seg(t, 0.3, 1)) });
    const x = S.x + S.w * 0.55;
    const cw = S.w * 0.45;
    const kick = fit(ctx, (v.kicker || '').toUpperCase(), cw, 50 * u, 30 * u, 800, SANS, 1.1, 1);
    const head = fit(ctx, v.headline, cw, S.h * 0.38, 120 * u, headW(ind), fam, 1.02, 3);
    const tag = fit(ctx, v.tagline, cw, S.h * 0.16, 44 * u, 500, SANS, 1.2, 3);
    const total = stack([kick.height, head.height, tag.height, 70 * u, 92 * u], 26 * u);
    let y = S.y + (S.h - total) / 2;
    brand(f, x, S.y + 30 * u, cw * 0.7, 'left', show(t, 0.2));
    drawPara(ctx, kick, x, y, { color: accent, weight: 800, family: SANS, p: seg(t, 0.9, 0.6), spacing: 4 * u });
    y += kick.height + 26 * u;
    drawPara(ctx, head, x, y, { color: ink, weight: headW(ind), family: fam, p: seg(t, 1.1, 0.8), slant: ind.slant });
    y += head.height + 26 * u;
    drawPara(ctx, tag, x, y, { color: ink, weight: 500, family: SANS, alpha: 0.85, p: seg(t, 1.6, 0.6) });
    y += tag.height + 26 * u;
    pill(f, v.date, x, y, cw, show(t, 2, 0.5), { fill: rgba(ink, 0.12), color: ink, size: 28 });
    y += 70 * u + 26 * u;
    cta(f, x, y, cw, seg(t, 2.4, 0.6));
    // Small print first, so the contact line sits clear above it however many lines it takes.
    const lh = legal(f, v.legal, x, S.y + S.h, cw, 'left', show(t, 2.6));
    text(ctx, v.contact, x, S.y + S.h - Math.max(70 * u, lh + 26 * u), { size: 26 * u, weight: 600, color: ink, align: 'left', alpha: 0.8 * show(t, 2.6) });
    return;
  }
  // Stacked: brand, product, then the words.
  brand(f, S.x + S.w / 2, S.y + 36 * u, S.w * 0.5, 'center', show(t, 0.2));
  const kick = fit(ctx, (v.kicker || '').toUpperCase(), S.w, 50 * u, 32 * u, 800, SANS, 1.1, 1);
  const head = fit(ctx, v.headline, S.w * 0.96, S.h * 0.16, 120 * u, headW(ind), fam, 1.0, 2);
  const tag = fit(ctx, v.tagline, S.w * 0.9, S.h * 0.07, 40 * u, 500, SANS, 1.2, 2);
  const words = stack([kick.height, head.height, tag.height, 64 * u, 92 * u, 40 * u], 22 * u);
  const legalH = v.legal ? 50 * u : 0;
  const top = S.y + 90 * u;
  const pb = { x: S.x + S.w * 0.08, y: top, w: S.w * 0.84, h: Math.max(80 * u, S.h - 90 * u - words - legalH - 40 * u) };
  const ab = artBox(f, pb);
  glow(ctx, ab.x + ab.w / 2, ab.y + ab.h * 0.55, Math.max(ab.w, ab.h) * 0.8, accent, 0.5 * show(t, 0.1, 1));
  product(f, pb, { p: ease.outBack(seg(t, 0.3, 1)) });
  let y = pb.y + pb.h + 30 * u;
  const cx = S.x + S.w / 2;
  drawPara(ctx, kick, cx, y, { color: accent, weight: 800, family: SANS, align: 'center', p: seg(t, 0.9, 0.6), spacing: 4 * u });
  y += kick.height + 22 * u;
  drawPara(ctx, head, cx, y, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, 1.1, 0.8), slant: ind.slant });
  y += head.height + 22 * u;
  drawPara(ctx, tag, cx, y, { color: ink, weight: 500, family: SANS, align: 'center', alpha: 0.85, p: seg(t, 1.6, 0.6) });
  y += tag.height + 22 * u;
  pill(f, v.date, cx, y, S.w * 0.9, show(t, 2, 0.5), { align: 'center', fill: rgba(ink, 0.12), color: ink, size: 28 });
  y += 64 * u + 22 * u;
  cta(f, cx, y, S.w * 0.8, seg(t, 2.4, 0.6), 'center');
  y += 92 * u + 22 * u;
  text(ctx, v.contact, cx, y + 14 * u, { size: 26 * u, weight: 600, color: ink, alpha: 0.8 * show(t, 2.6) });
  legal(f, v.legal, cx, S.y + S.h, S.w, 'center', show(t, 2.6));
};

// ---------------------------------------------------------------------------
// 2. Billboard: few words, big product. Loops: the headline gives way to the
// second line half way and comes back, so the end meets the start.
// ---------------------------------------------------------------------------

const billboard: Layout = (f) => {
  const { ctx, t, d, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink } = pal(f);
  const fam = famOf(ind);
  background(f);
  const swap = v.line2 ? ease.inOutCubic(seg(t, d * 0.45, 0.5)) - ease.inOutCubic(seg(t, d - 0.5, 0.5)) : 0;
  const land = S.w / S.h > 1.2;
  const lines2 = [v.headline, v.line2];
  if (land) {
    const textW = S.w * (S.w / S.h > 2.4 ? 0.5 : 0.54);
    const pb = { x: S.x + textW + S.w * 0.03, y: S.y, w: S.w - textW - S.w * 0.03, h: S.h };
    const ab = artBox(f, pb);
    glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.7, accent, 0.5);
    product(f, pb, {});
    brand(f, S.x, S.y + 40 * u, textW * 0.5, 'left', 1, 80);
    const area = { y: S.y + 110 * u, h: S.h - 110 * u - 140 * u };
    lines2.forEach((s, i) => {
      if (!s) return;
      const a = i === 0 ? 1 - swap : swap;
      if (a <= 0) return;
      const para = fit(ctx, s, textW, area.h, (i === 0 ? 200 : 140) * u, headW(ind), fam, 1.0, 3);
      drawPara(ctx, para, S.x, area.y + (area.h - para.height) / 2, { color: ink, weight: headW(ind), family: fam, alpha: a, slant: ind.slant });
    });
    // Call to action as a strip.
    const ct = v.cta;
    if (ct) {
      const size = fit(ctx, ct, textW * 0.9, 70 * u, 56 * u, 800, SANS, 1, 1).size;
      ctx.font = font(size, 800);
      const cw = ctx.measureText(ct).width + size;
      ctx.fillStyle = accent;
      ctx.fillRect(S.x, S.y + S.h - size * 1.9, cw, size * 1.7);
      text(ctx, ct, S.x + size / 2, S.y + S.h - size * 1.05, { size, weight: 800, color: onColor(accent), align: 'left' });
    }
    legal(f, v.legal, S.x + S.w, S.y + S.h, S.w * 0.3, 'right');
    return;
  }
  // Tall screen or tall print: words at the top, product in the middle.
  brand(f, S.x + S.w / 2, S.y + 50 * u, S.w * 0.5, 'center', 1, 90);
  const area = { y: S.y + 130 * u, h: S.h * 0.3 };
  lines2.forEach((s, i) => {
    if (!s) return;
    const a = i === 0 ? 1 - swap : swap;
    if (a <= 0) return;
    const para = fit(ctx, s, S.w, area.h, (i === 0 ? 170 : 120) * u, headW(ind), fam, 1.0, 3);
    drawPara(ctx, para, S.x + S.w / 2, area.y + (area.h - para.height) / 2, { color: ink, weight: headW(ind), family: fam, align: 'center', alpha: a, slant: ind.slant });
  });
  const pb = { x: S.x, y: area.y + area.h + 40 * u, w: S.w, h: S.h - (area.y + area.h + 40 * u - S.y) - 220 * u };
  const ab = artBox(f, pb);
  glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.7, accent, 0.5);
  product(f, pb, {});
  if (v.cta) pill(f, v.cta, S.x + S.w / 2, S.y + S.h - 170 * u, S.w, 1, { align: 'center', size: 44 });
  legal(f, v.legal, S.x + S.w / 2, S.y + S.h, S.w, 'center');
};

// ---------------------------------------------------------------------------
// 3. Offer flyer: a list of items with prices (deals, plans, rates, menu).
// ---------------------------------------------------------------------------

const offer: Layout = (f) => {
  const { ctx, t, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink, bg } = pal(f);
  const fam = famOf(ind);
  background(f);
  const items = lines(v.items, 6).map(parts);
  const land = S.w / S.h > 1.2;
  const card = mixHex(bg, ink === '#FFFFFF' ? '#ffffff' : '#000000', 0.1);
  const header = (x: number, y: number, w: number, hgt: number, center = false) => {
    brand(f, center ? x + w / 2 : x, y + 30 * u, w * 0.55, center ? 'center' : 'left', show(t, 0.1));
    const title = fit(ctx, v.title, w, hgt * 0.55, 130 * u, headW(ind), fam, 1.0, 2);
    drawPara(ctx, title, center ? x + w / 2 : x, y + 80 * u, { color: ink, weight: headW(ind), family: fam, align: center ? 'center' : 'left', p: seg(t, 0.3, 0.8), slant: ind.slant });
    const vy = y + 80 * u + title.height + 20 * u;
    pill(f, v.valid, center ? x + w / 2 : x, vy, w, show(t, 0.8, 0.5), { align: center ? 'center' : 'left', size: 28 });
    return vy + 64 * u;
  };
  const list = (x0: number, y: number, w0: number, hgt: number) => {
    if (!items.length) return;
    const gap = 14 * u;
    // Short, wide spaces take two columns, so six items stay readable.
    const cols = items.length > 4 && hgt < w0 * 0.75 ? 2 : 1;
    const per = Math.ceil(items.length / cols);
    const w = (w0 - gap * (cols - 1)) / cols;
    const rowH = Math.min(150 * u, (hgt - gap * (per - 1)) / per);
    items.forEach((it, i) => {
      const p = ease.outCubic(seg(t, 1 + i * 0.15, 0.6));
      if (p <= 0) return;
      const x = x0 + Math.floor(i / per) * (w + gap);
      const ry = y + (i % per) * (rowH + gap);
      ctx.save();
      ctx.globalAlpha *= p;
      ctx.translate((1 - p) * 80 * u, 0);
      roundRect(ctx, x, ry, w, rowH, Math.min(22 * u, rowH / 3));
      ctx.fillStyle = card;
      ctx.fill();
      const [name, price, note] = it;
      const priceSize = Math.min(rowH * 0.36, 46 * u);
      ctx.font = font(priceSize, 900);
      const pw = price ? Math.min(w * 0.42, ctx.measureText(price).width + priceSize * 1.1) : 0;
      const nameW = w - pw - 60 * u;
      const np = fit(ctx, name, nameW, rowH * (note ? 0.42 : 0.7), Math.min(rowH * 0.34, 42 * u), 800, SANS, 1.05, 2);
      const notep = note ? fit(ctx, note, nameW, rowH * 0.3, Math.min(rowH * 0.22, 28 * u), 500, SANS, 1.1, 1) : null;
      const blockH = np.height + (notep ? notep.height + 6 * u : 0);
      let ty = ry + (rowH - blockH) / 2;
      drawPara(ctx, np, x + 26 * u, ty, { color: ink, weight: 800, family: SANS });
      ty += np.height + 6 * u;
      if (notep) drawPara(ctx, notep, x + 26 * u, ty, { color: ink, weight: 500, family: SANS, alpha: 0.7 });
      if (price) {
        const pp = ease.outBack(seg(t, 1.3 + i * 0.15, 0.5));
        const ph = Math.min(rowH * 0.66, priceSize * 1.7);
        const px = x + w - pw - 18 * u;
        ctx.save();
        ctx.translate(px + pw / 2, ry + rowH / 2);
        ctx.scale(pp, pp);
        roundRect(ctx, -pw / 2, -ph / 2, pw, ph, ph / 2);
        ctx.fillStyle = accent;
        ctx.fill();
        const fs = fit(ctx, price, pw - priceSize * 0.6, ph, priceSize, 900, SANS, 1, 1).size;
        text(ctx, price, 0, 1, { size: fs, weight: 900, color: onColor(accent) });
        ctx.restore();
      }
      ctx.restore();
    });
  };
  if (land) {
    const lw = S.w * 0.4;
    const y = header(S.x, S.y, lw, S.h * 0.5);
    const pb = { x: S.x, y, w: lw, h: S.y + S.h - y - 200 * u };
    product(f, pb, { p: ease.outBack(seg(t, 0.5, 0.9)) });
    cta(f, S.x, S.y + S.h - 160 * u, lw, seg(t, 2.2, 0.6));
    text(ctx, v.contact, S.x, S.y + S.h - 40 * u, { size: 26 * u, weight: 600, color: ink, align: 'left', alpha: 0.85 * show(t, 2.4) });
    list(S.x + S.w * 0.45, S.y, S.w * 0.55, S.h - 60 * u);
    legal(f, v.legal, S.x + S.w, S.y + S.h, S.w * 0.55, 'right', show(t, 2.4));
    return;
  }
  // Header with the product beside the title.
  const headW2 = S.w * 0.64;
  const y0 = header(S.x, S.y, headW2, S.h * 0.32);
  const pb = { x: S.x + S.w * 0.66, y: S.y + 40 * u, w: S.w * 0.34, h: y0 - S.y - 40 * u };
  product(f, pb, { p: ease.outBack(seg(t, 0.5, 0.9)) });
  const footer = 92 * u + 40 * u + (v.legal ? 60 * u : 0) + 30 * u;
  list(S.x, y0 + 20 * u, S.w, S.y + S.h - footer - y0 - 40 * u);
  const fy = S.y + S.h - footer + 20 * u;
  cta(f, S.x, fy, S.w * 0.55, seg(t, 2.2, 0.6));
  text(ctx, v.contact, S.x + S.w, fy + 46 * u, { size: 26 * u, weight: 700, color: ink, align: 'right', alpha: 0.9 * show(t, 2.4) });
  legal(f, v.legal, S.x, S.y + S.h, S.w, 'left', show(t, 2.4));
};

// ctaPill only aligns left or centre; the feature poster places it flush right.
export function rightPill(f: AdFrame, label: string, right: number, cy: number, maxW: number, p: number) {
  const { ctx } = f;
  const u = unit(f);
  const size = fit(ctx, label, maxW - 90 * u, 60 * u, 36 * u, 800, SANS, 1, 1).size;
  ctx.font = font(size, 800);
  const bw = Math.min(maxW, ctx.measureText(label).width + 90 * u);
  ctaPill(ctx, label, right - bw, cy, maxW, pal(f).accent, p, { size: 36 * u, height: 92 * u });
}

// ---------------------------------------------------------------------------
// 4. Feature poster: the product with four labelled call-outs.
// ---------------------------------------------------------------------------

const features: Layout = (f) => {
  const { ctx, t, v, ind, S, img } = f;
  const u = unit(f);
  const { accent, ink } = pal(f);
  const fam = famOf(ind);
  background(f);
  const feats = lines(v.features, 4).map(parts);
  const head = fit(ctx, v.headline, S.w, S.h * 0.14, 120 * u, headW(ind), fam, 1.0, 2);
  brand(f, S.x + S.w / 2, S.y + 30 * u, S.w * 0.4, 'center', show(t, 0.1));
  drawPara(ctx, head, S.x + S.w / 2, S.y + 80 * u, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, 0.2, 0.8), slant: ind.slant });
  const top = S.y + 80 * u + head.height + 30 * u;
  const bottom = S.y + S.h - 92 * u - 80 * u - (v.legal ? 50 * u : 0);
  const wideArt = !img.photo && ART_ASPECT[ind.art] > 1.3;
  const land = S.w / S.h > 1.2;
  const sideBySide = !wideArt || land;
  const labelW = sideBySide ? S.w * (land ? 0.26 : 0.3) : S.w * 0.46;
  const pb = sideBySide
    ? { x: S.x + labelW + 30 * u, y: top, w: S.w - 2 * labelW - 60 * u, h: bottom - top }
    : { x: S.x, y: top + (bottom - top) * 0.3, w: S.w, h: (bottom - top) * 0.4 };
  const ab = img.photo ? pb : artBox(f, pb);
  glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.7, accent, 0.4 * show(t, 0.2, 1));
  product(f, pb, { p: ease.outBack(seg(t, 0.4, 0.9)) });
  const anchors: [number, number][] = sideBySide ? [[0.3, 0.28], [0.3, 0.72], [0.7, 0.3], [0.7, 0.7]] : [[0.3, 0.3], [0.7, 0.3], [0.3, 0.75], [0.7, 0.75]];
  feats.forEach(([title, detail], i) => {
    const at = 1.3 + i * 0.35;
    const lp = ease.inOutCubic(seg(t, at, 0.5));
    if (lp <= 0) return;
    const [axf, ayf] = anchors[i];
    const ax = ab.x + ab.w * axf;
    const ay = ab.y + ab.h * ayf;
    const left = sideBySide ? i < 2 : i % 2 === 0;
    const upper = !sideBySide && i < 2;
    const lx = sideBySide ? (left ? S.x : S.x + S.w - labelW) : left ? S.x : S.x + S.w - labelW;
    const tp = fit(ctx, title, labelW, 100 * u, 40 * u, 800, SANS, 1.05, 2);
    const dp = fit(ctx, detail || '', labelW, 110 * u, 28 * u, 500, SANS, 1.2, 3);
    const bh = tp.height + (detail ? dp.height + 8 * u : 0);
    const ly = sideBySide ? top + (bottom - top) * (i % 2 ? 0.66 : 0.12) : upper ? top + 10 * u : bottom - bh - 10 * u;
    // Leader line from the label to the product.
    const ex = sideBySide ? (left ? lx + labelW + 10 * u : lx - 10 * u) : lx + (left ? labelW * 0.5 : labelW * 0.5);
    const ey = sideBySide ? ly + tp.size * 0.6 : upper ? ly + bh + 12 * u : ly - 12 * u;
    ctx.save();
    ctx.strokeStyle = rgba(ink, 0.6);
    ctx.lineWidth = 3 * u;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex + (ax - ex) * lp, ey + (ay - ey) * lp);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(ax, ay, 10 * u * ease.outBack(seg(t, at + 0.4, 0.4)), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const a = show(t, at + 0.3, 0.5);
    const align: CanvasTextAlign = sideBySide ? (left ? 'right' : 'left') : 'left';
    const tx = sideBySide && left ? lx + labelW : lx;
    drawPara(ctx, tp, tx, ly, { color: accent === ink ? ink : accent, weight: 800, family: SANS, align, alpha: a });
    if (detail) drawPara(ctx, dp, tx, ly + tp.height + 8 * u, { color: ink, weight: 500, family: SANS, align, alpha: a * 0.85 });
  });
  const cy = S.y + S.h - 92 * u - 40 * u - (v.legal ? 50 * u : 0);
  const price = v.price;
  if (price) {
    const pp = fit(ctx, price, S.w * 0.45, 80 * u, 56 * u, 900, SANS, 1, 1);
    drawPara(ctx, pp, S.x, cy + (92 * u - pp.height) / 2, { color: ink, weight: 900, family: SANS, alpha: show(t, 2.8) });
  }
  if (v.cta) rightPill(f, v.cta, S.x + S.w, cy + 46 * u, S.w * 0.5, ease.outBack(seg(t, 3, 0.6)));
  legal(f, v.legal, S.x + S.w / 2, S.y + S.h, S.w, 'center', show(t, 3));
};


// ---------------------------------------------------------------------------
// 5. Teaser: the product in shadow, a light sweeps over it, a date to remember.
// ---------------------------------------------------------------------------

const teaser: Layout = (f) => {
  const { ctx, t, d, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink, bg } = pal(f);
  const fam = famOf(ind);
  ctx.fillStyle = mixHex(bg, '#000000', ink === '#FFFFFF' ? 0.55 : 0.1);
  ctx.fillRect(0, 0, f.w, f.h);
  drawMotif(ctx, ind.motif, f.w, f.h, t, d, accent, ind.alt, mixHex(bg, '#000000', ink === '#FFFFFF' ? 0.55 : 0.1));
  ctx.fillStyle = rgba('#000000', ink === '#FFFFFF' ? 0.45 : 0.05);
  ctx.fillRect(0, 0, f.w, f.h);
  const wide = S.w / S.h > 1.05;
  const kick = fit(ctx, (v.kicker || '').toUpperCase(), S.w, 50 * u, 32 * u, 800, SANS, 1.1, 2);
  const head = fit(ctx, v.headline, wide ? S.w * 0.5 : S.w, S.h * 0.14, 100 * u, headW(ind), fam, 1.02, 2);
  const date = fit(ctx, v.date, wide ? S.w * 0.5 : S.w * 0.8, S.h * (wide ? 0.3 : 0.15), 260 * u, 900, SANS, 1, 1);
  const days = (v.days || '').trim();
  const daysLabel = days ? (/^\d+$/.test(days) ? `${days} ${days === '1' ? 'day' : 'days'} to go` : days) : '';
  const gap = 24 * u;
  const pillH = daysLabel ? 64 * u : 0;
  const ctaH = v.cta ? 92 * u : 0;
  const contactH = v.contact ? 44 * u : 0;
  const topH = kick.height + 16 * u + head.height;
  const bottomH = date.height + gap + (pillH ? pillH + gap : 0) + (ctaH ? ctaH + gap : 0) + contactH;
  const pb = wide
    ? { x: S.x + S.w * 0.52, y: S.y + S.h * 0.06, w: S.w * 0.48, h: S.h * 0.88 }
    : { x: S.x + S.w * 0.1, y: S.y + topH + 40 * u, w: S.w * 0.8, h: Math.max(60 * u, S.h - topH - bottomH - 80 * u) };
  const ab = artBox(f, pb);
  // Silhouette, then the true colours inside a moving band of light.
  glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.7, accent, 0.25);
  ctx.save();
  ctx.filter = 'brightness(0.18) saturate(0.4)';
  product(f, pb, { p: show(t, 0.2, 1.2), shadow: false });
  ctx.restore();
  const sweep = 0.15 + 0.7 * ((Math.sin((t / Math.max(1, d)) * Math.PI * 2 - Math.PI / 2) + 1) / 2);
  const bx = ab.x - ab.w * 0.2 + ab.w * 1.4 * sweep;
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx - ab.w * 0.14, ab.y - ab.h, ab.w * 0.28, ab.h * 3);
  ctx.clip();
  product(f, pb, { p: show(t, 0.6, 1.2), shadow: false });
  ctx.restore();
  // Words.
  const cx = wide ? S.x : S.x + S.w / 2;
  const align: CanvasTextAlign = wide ? 'left' : 'center';
  let y = wide ? S.y + (S.h - topH - 40 * u - bottomH) / 2 : S.y;
  drawPara(ctx, kick, cx, y, { color: accent, weight: 800, family: SANS, align, p: seg(t, 0.8, 0.6), spacing: 4 * u });
  y += kick.height + 16 * u;
  drawPara(ctx, head, cx, y, { color: ink, weight: headW(ind), family: fam, align, p: seg(t, 1.1, 0.8), slant: ind.slant });
  y = wide ? y + head.height + 40 * u : S.y + S.h - bottomH;
  // The date, outlined, filling in.
  const dp = show(t, 1.6, 1);
  ctx.save();
  ctx.font = font(date.size, 900);
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.lineWidth = Math.max(2, date.size * 0.025);
  ctx.strokeStyle = rgba(ink, 0.9 * dp);
  ctx.strokeText(date.lines[0] ?? '', cx, y);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y + date.size * (1 - dp), f.w, date.size * 1.1);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillText(date.lines[0] ?? '', cx, y);
  ctx.restore();
  ctx.restore();
  y += date.height + gap;
  if (daysLabel) {
    pill(f, daysLabel, cx, y, S.w * 0.8, show(t, 2.2, 0.5), { align: wide ? 'left' : 'center', fill: rgba(ink, 0.14), color: ink, size: 30 });
    y += pillH + gap;
  }
  if (ctaH) {
    cta(f, cx, y, wide ? S.w * 0.48 : S.w * 0.8, seg(t, 2.6, 0.6), wide ? 'left' : 'center');
    y += ctaH + gap;
  }
  text(ctx, v.contact, cx, y + contactH / 2, { size: 28 * u, weight: 700, color: ink, align, alpha: 0.85 * show(t, 2.8) });
};

// ---------------------------------------------------------------------------
// 6. Lifestyle ad: the customer's photo full-bleed, headline over a scrim,
// and a pack shot card.
// ---------------------------------------------------------------------------

const lifestyle: Layout = (f) => {
  const { ctx, t, d, v, ind, S, img, w, h } = f;
  const u = unit(f);
  const { accent, ink, bg } = pal(f);
  const fam = famOf(ind);
  const photo = img.photo;
  const land = S.w / S.h > 1.2;
  if (photo) {
    const z = 1.1 - 0.1 * ease.outCubic(seg(t, 0, Math.min(d, 6)));
    const iw = (photo as HTMLImageElement).naturalWidth || (photo as HTMLCanvasElement).width || 1;
    const ih = (photo as HTMLImageElement).naturalHeight || (photo as HTMLCanvasElement).height || 1;
    const k = Math.max(w / iw, h / ih) * z;
    ctx.drawImage(photo, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
  } else {
    background(f);
    const sb = land ? { x: w * 0.45, y: h * 0.08, w: w * 0.5, h: h * 0.8 } : { x: w * 0.12, y: h * 0.08, w: w * 0.76, h: h * (w / h > 0.9 ? 0.38 : 0.5) };
    const ab = artBox(f, sb);
    glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.8, accent, 0.45);
    product(f, sb, { p: ease.outBack(seg(t, 0.2, 1)) });
  }
  // Scrim for the words.
  const textInk = photo ? '#FFFFFF' : ink;
  const scrimC = photo ? '#000000' : bg;
  const g = land ? ctx.createLinearGradient(0, 0, w * 0.65, 0) : ctx.createLinearGradient(0, h * 0.4, 0, h);
  g.addColorStop(0, land ? rgba(scrimC, 0.8) : rgba(scrimC, 0));
  g.addColorStop(land ? 1 : 0.55, rgba(scrimC, land ? 0 : 0.75));
  if (!land) g.addColorStop(1, rgba(scrimC, 0.9));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  brandMark(ctx, img.logo, v.brand || ind.brand, S.x, S.y + 36 * u, S.w * 0.4, 64 * u, textInk, 'left', show(t, 0.2));
  const colW = land ? S.w * 0.5 : S.w * 0.66;
  const head = fit(ctx, v.headline, colW, S.h * (land ? 0.4 : 0.2), 130 * u, headW(ind), fam, 1.02, 3);
  const sub = fit(ctx, v.sub, colW, S.h * 0.1, 40 * u, 500, SANS, 1.2, 3);
  const legalH = v.legal ? 50 * u : 0;
  let y = S.y + S.h - legalH - 92 * u - 40 * u - sub.height - 24 * u - head.height;
  if (land) y = S.y + (S.h - (head.height + sub.height + 24 * u + 92 * u + 40 * u)) / 2;
  drawPara(ctx, head, S.x, y, { color: textInk, weight: headW(ind), family: fam, p: seg(t, 0.6, 0.9), slant: ind.slant });
  y += head.height + 24 * u;
  drawPara(ctx, sub, S.x, y, { color: textInk, weight: 500, family: SANS, alpha: 0.9, p: seg(t, 1.2, 0.6) });
  y += sub.height + 40 * u;
  const cw = ctaPill(ctx, v.cta, S.x, y + 46 * u, colW, accent, ease.outBack(seg(t, 1.8, 0.6)), { size: 36 * u, height: 92 * u });
  text(ctx, v.contact, S.x + (v.cta ? cw + 30 * u : 0), y + 46 * u, { size: 26 * u, weight: 700, color: textInk, align: 'left', alpha: 0.9 * show(t, 2.1) });
  // Pack shot card.
  const cs = Math.min(S.w * (land ? 0.2 : 0.28), S.h * 0.26);
  const cp = ease.outBack(seg(t, 1.5, 0.7));
  if (cp > 0) {
    const cx = S.x + S.w - cs;
    const cyy = land ? S.y + S.h - cs : y - cs - 30 * u;
    ctx.save();
    ctx.translate(cx + cs / 2, cyy + cs / 2);
    ctx.rotate(0.04 * (1 - cp) + 0.03);
    ctx.scale(cp, cp);
    roundRect(ctx, -cs / 2, -cs / 2, cs, cs, 24 * u);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 30 * u;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.restore();
    ctx.save();
    ctx.translate(cx + cs / 2, cyy + cs / 2);
    ctx.rotate(0.04 * (1 - cp) + 0.03);
    ctx.scale(cp, cp);
    ctx.translate(-(cx + cs / 2), -(cyy + cs / 2));
    product(f, { x: cx + cs * 0.12, y: cyy + cs * 0.1, w: cs * 0.76, h: cs * 0.8 }, { photoKey: 'pack', shadow: false, float: false });
    ctx.restore();
  }
  if (v.legal) {
    const para = fit(ctx, v.legal, S.w, 80 * u, 22 * u, 500, SANS, 1.25, 3);
    drawPara(ctx, para, S.x, S.y + S.h - para.height, { color: textInk, weight: 500, family: SANS, alpha: 0.75 * show(t, 2.2) });
  }
};

// ---------------------------------------------------------------------------
// 7. Range line-up: the range side by side on a shelf.
// ---------------------------------------------------------------------------

const lineup: Layout = (f) => {
  const { ctx, t, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink } = pal(f);
  const fam = famOf(ind);
  background(f);
  const items = lines(v.items, 4).map(parts);
  const n = Math.max(1, items.length);
  brand(f, S.x + S.w / 2, S.y + 30 * u, S.w * 0.4, 'center', show(t, 0.1));
  const head = fit(ctx, v.headline, S.w, S.h * 0.14, 120 * u, headW(ind), fam, 1.0, 2);
  drawPara(ctx, head, S.x + S.w / 2, S.y + 80 * u, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, 0.2, 0.8), slant: ind.slant });
  const sub = fit(ctx, v.sub, S.w * 0.9, 60 * u, 38 * u, 500, SANS, 1.2, 2);
  drawPara(ctx, sub, S.x + S.w / 2, S.y + 80 * u + head.height + 16 * u, { color: ink, weight: 500, family: SANS, align: 'center', alpha: 0.85, p: seg(t, 0.6, 0.6) });
  const top = S.y + 80 * u + head.height + 16 * u + sub.height + 40 * u;
  const bottom = S.y + S.h - 92 * u - 70 * u;
  const kind: ArtKind = ind.art;
  const wideArt = ART_ASPECT[kind] > 1.3;
  const land = S.w / S.h > 1.2;
  const grid = wideArt && !land && n > 2;
  const cols = grid ? 2 : n;
  const rows = grid ? Math.ceil(n / 2) : 1;
  const cellW = S.w / cols;
  const cellH = (bottom - top) / rows;
  items.forEach(([name, note], i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const cx = S.x + cellW * c;
    const cy = top + cellH * r;
    const labelH = 110 * u;
    const pb = { x: cx + cellW * 0.08, y: cy, w: cellW * 0.84, h: cellH - labelH };
    const p = ease.outBack(seg(t, 0.8 + i * 0.2, 0.8));
    product(f, pb, { p, variant: i, mode: 'range', photoKey: `photo${i + 1}`, float: false });
    const a = show(t, 1.2 + i * 0.2, 0.5);
    const np = fit(ctx, name, cellW * 0.9, 60 * u, 40 * u, 800, SANS, 1.05, 1);
    drawPara(ctx, np, cx + cellW / 2, cy + cellH - labelH + 14 * u, { color: ink, weight: 800, family: SANS, align: 'center', alpha: a });
    if (note) {
      const tp = fit(ctx, note, cellW * 0.9, 50 * u, 26 * u, 500, SANS, 1.15, 2);
      drawPara(ctx, tp, cx + cellW / 2, cy + cellH - labelH + 14 * u + np.height + 6 * u, { color: ink, weight: 500, family: SANS, align: 'center', alpha: a * 0.75 });
    }
  });
  // Shelf line.
  ctx.fillStyle = rgba(accent, 0.6 * show(t, 0.6));
  if (!grid) ctx.fillRect(S.x, bottom - 110 * u + 4 * u, S.w * show(t, 0.6, 0.8), 4 * u);
  const fy = S.y + S.h - 92 * u;
  cta(f, S.x + S.w / 2, fy - 10 * u, S.w * 0.7, seg(t, 2.2, 0.6), 'center');
  text(ctx, v.contact, S.x + S.w / 2, S.y + S.h + 10 * u, { size: 24 * u, weight: 600, color: ink, alpha: 0.75 * show(t, 2.4) });
};

// ---------------------------------------------------------------------------
// 8. Big-number offer: one big figure (a discount, a rate, double data) with
// the terms in plain view.
// ---------------------------------------------------------------------------

const BOLD: Industry['id'][] = ['drinks', 'supermarket', 'food', 'sportswear', 'telecom', 'electronics'];

const bignum: Layout = (f) => {
  const { ctx, t, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink } = pal(f);
  const fam = famOf(ind);
  background(f);
  const land = S.w / S.h > 1.2;
  const colW = land ? S.w * 0.56 : S.w;
  const cx = land ? S.x + colW / 2 : S.x + S.w / 2;
  brand(f, land ? S.x : S.x + S.w / 2, S.y + 30 * u, S.w * 0.4, land ? 'left' : 'center', show(t, 0.1));
  const kick = fit(ctx, (v.kicker || '').toUpperCase(), colW, 50 * u, 36 * u, 800, SANS, 1.1, 2);
  const figure = countUp(v.figure, ease.outCubic(seg(t, 0.6, 1.2)));
  const fig = fit(ctx, v.figure, colW * 0.92, S.h * (land ? 0.42 : 0.26), 420 * u, 900, SANS, 0.95, 1);
  const lab = fit(ctx, (v.label || '').toUpperCase(), colW * 0.8, 120 * u, 110 * u, 900, SANS, 1, 1);
  const head = fit(ctx, v.headline, colW, S.h * 0.12, 72 * u, headW(ind), fam, 1.05, 2);
  const terms = fit(ctx, v.terms, colW * 0.92, 110 * u, 26 * u, 600, SANS, 1.25, 4);
  const block = stack([kick.height, fig.height, lab.height, head.height], 18 * u);
  let y = land ? S.y + (S.h - block - 200 * u) / 2 + 40 * u : S.y + 110 * u;
  // Burst or ring behind the figure.
  const bp = ease.outBack(seg(t, 0.3, 0.8));
  const by = y + kick.height + 18 * u + fig.height * 0.5;
  const br = Math.min(colW * 0.5, fig.height * 1.15 + lab.height * 0.5);
  ctx.save();
  ctx.translate(cx, by);
  ctx.rotate(t * 0.15);
  ctx.scale(bp, bp);
  if (BOLD.includes(ind.id)) {
    ctx.beginPath();
    const spikes = 18;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const rr = i % 2 ? br * 0.82 : br;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = rgba(accent, 0.22);
    ctx.fill();
  } else {
    ctx.strokeStyle = rgba(accent, 0.5);
    ctx.lineWidth = 6 * u;
    ctx.beginPath();
    ctx.arc(0, 0, br * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([4 * u, 14 * u]);
    ctx.beginPath();
    ctx.arc(0, 0, br, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  drawPara(ctx, kick, cx, y, { color: ink, weight: 800, family: SANS, align: 'center', p: seg(t, 0.4, 0.6), spacing: 3 * u });
  y += kick.height + 18 * u;
  const fp = ease.outBack(seg(t, 0.6, 0.7));
  if (fp > 0) {
    ctx.save();
    ctx.translate(cx, y + fig.height / 2);
    ctx.scale(fp, fp);
    if (ind.slant) ctx.transform(1, 0, -0.14, 1, 0, 0);
    text(ctx, figure, 0, 0, { size: fig.size, weight: 900, color: accent === ink ? ink : accent });
    ctx.restore();
  }
  y += fig.height + 18 * u;
  drawPara(ctx, lab, cx, y, { color: ink, weight: 900, family: SANS, align: 'center', p: seg(t, 1.2, 0.5), spacing: 6 * u });
  y += lab.height + 18 * u;
  drawPara(ctx, head, cx, y, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, 1.5, 0.6) });
  y += head.height + 30 * u;
  // Product: beside the words (landscape) or in the space left (others).
  const space = S.y + S.h - 92 * u - terms.height - 120 * u - y;
  if (land) product(f, { x: S.x + colW + 40 * u, y: S.y + 60 * u, w: S.w - colW - 40 * u, h: S.h - 120 * u }, { p: ease.outBack(seg(t, 1, 0.9)) });
  else if (space > 120 * u) {
    product(f, { x: S.x + S.w * 0.15, y, w: S.w * 0.7, h: space }, { p: ease.outBack(seg(t, 1, 0.9)) });
    y += space + 20 * u;
  }
  const ty = land ? S.y + S.h - 92 * u - 40 * u - terms.height : S.y + S.h - 92 * u - 50 * u - terms.height;
  drawPara(ctx, terms, cx, ty, { color: ink, weight: 600, family: SANS, align: 'center', alpha: 0.85 * show(t, 2) });
  cta(f, cx, S.y + S.h - 92 * u - 20 * u, colW * 0.8, seg(t, 2.2, 0.6), 'center');
  text(ctx, v.contact, cx, S.y + S.h + 6 * u, { size: 24 * u, weight: 600, color: ink, alpha: 0.75 * show(t, 2.4) });
};

// ---------------------------------------------------------------------------
// 9. Launch event: date tile, time and place, what happens, RSVP.
// ---------------------------------------------------------------------------

const event: Layout = (f) => {
  const { ctx, t, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink, onAccent } = pal(f);
  const fam = famOf(ind);
  background(f);
  const land = S.w / S.h > 1.2;
  const colW = land ? S.w * 0.55 : S.w;
  const kick = fit(ctx, (v.kicker || '').toUpperCase(), colW, 50 * u, 32 * u, 800, SANS, 1.1, 1);
  const headMaxW = land ? colW : S.w * 0.62;
  const head = fit(ctx, v.headline, headMaxW, S.h * (land ? 0.3 : 0.2), 120 * u, headW(ind), fam, 1.02, 3);
  brand(f, S.x, S.y + 30 * u, S.w * 0.35, 'left', show(t, 0.1));
  let y = S.y + 100 * u;
  drawPara(ctx, kick, S.x, y, { color: accent === ink ? ink : accent, weight: 800, family: SANS, p: seg(t, 0.3, 0.6), spacing: 4 * u });
  y += kick.height + 16 * u;
  drawPara(ctx, head, S.x, y, { color: ink, weight: headW(ind), family: fam, p: seg(t, 0.5, 0.8), slant: ind.slant });
  // Product, tilted, to the right of the headline (portrait) or right column (landscape).
  const pb = land ? { x: S.x + colW + 40 * u, y: S.y + 40 * u, w: S.w - colW - 40 * u, h: S.h * 0.55 } : { x: S.x + S.w * 0.64, y: S.y + 60 * u, w: S.w * 0.36, h: Math.max(head.height + kick.height + 80 * u, S.h * 0.2) };
  ctx.save();
  const pc = { x: pb.x + pb.w / 2, y: pb.y + pb.h / 2 };
  ctx.translate(pc.x, pc.y);
  ctx.rotate(-0.08);
  ctx.translate(-pc.x, -pc.y);
  product(f, pb, { p: ease.outBack(seg(t, 0.6, 0.9)) });
  ctx.restore();
  y = Math.max(y + head.height, land ? 0 : pb.y + pb.h) + 50 * u;
  // Date tile, time and venue.
  const [day, month] = splitDate(v.date || '');
  const tile = land ? 240 * u : Math.min(260 * u, S.w * 0.3);
  const tx = land ? S.x + colW + 40 * u : S.x;
  const ty = land ? S.y + S.h * 0.6 : y;
  const tp = ease.outBack(seg(t, 1.1, 0.7));
  if (tp > 0) {
    ctx.save();
    ctx.translate(tx + tile / 2, ty + tile / 2);
    ctx.scale(tp, tp);
    roundRect(ctx, -tile / 2, -tile / 2, tile, tile, 28 * u);
    ctx.fillStyle = accent;
    ctx.fill();
    const ds = fit(ctx, day, tile * 0.86, tile * (month ? 0.55 : 0.8), tile * 0.5, 900, SANS, 1, month ? 1 : 3);
    drawPara(ctx, ds, 0, -tile * (month ? 0.36 : 0.4), { color: onAccent, weight: 900, family: SANS, align: 'center' });
    if (month) {
      const ms = fit(ctx, month, tile * 0.86, tile * 0.2, tile * 0.16, 800, SANS, 1, 1);
      drawPara(ctx, ms, 0, tile * 0.16, { color: onAccent, weight: 800, family: SANS, align: 'center', spacing: 2 * u });
    }
    ctx.restore();
  }
  const ix = land ? tx + tile + 30 * u : S.x + tile + 36 * u;
  const iw = land ? S.x + S.w - ix : S.x + S.w - ix;
  const rowsInfo: [string, string][] = [['clock', v.time], ['pin', v.venue]];
  let iy = ty + 10 * u;
  rowsInfo.forEach(([icon, s], i) => {
    if (!s) return;
    const a = show(t, 1.4 + i * 0.2);
    const para = fit(ctx, s, iw - 60 * u, tile / 2 - 10 * u, 40 * u, 700, SANS, 1.15, 2);
    ctx.save();
    ctx.globalAlpha *= a;
    drawIcon(ctx, icon as 'clock', ix + 20 * u, iy + Math.min(para.size, 40 * u) * 0.6, 40 * u, accent === ink ? ink : accent);
    ctx.restore();
    drawPara(ctx, para, ix + 54 * u, iy, { color: ink, weight: 700, family: SANS, alpha: a });
    iy += Math.max(para.height, 44 * u) + 20 * u;
  });
  y = land ? S.y + 100 * u + kick.height + 16 * u + head.height + 40 * u : ty + tile + 40 * u;
  // What happens.
  const ds = lines(v.details, 4);
  const lim = land ? S.y + S.h - 92 * u - 60 * u : S.y + S.h - 92 * u - 80 * u;
  const rowH = Math.min(96 * u, (lim - y) / Math.max(1, ds.length));
  // Centre the list in the space it has.
  y += Math.max(0, (lim - y - rowH * ds.length) / 2 - 20 * u);
  ds.forEach((s, i) => {
    const a = show(t, 1.8 + i * 0.2);
    const para = fit(ctx, s, colW - 70 * u, rowH * 0.8, 42 * u, 600, SANS, 1.1, 1);
    ctx.save();
    ctx.globalAlpha *= a;
    drawIcon(ctx, 'check', S.x + 20 * u, y + rowH * 0.42, 34 * u, accent === ink ? ink : accent);
    ctx.restore();
    drawPara(ctx, para, S.x + 56 * u, y + (rowH - para.height) / 2 - 4 * u, { color: ink, weight: 600, family: SANS, alpha: a });
    y += rowH;
  });
  const fy = S.y + S.h - 92 * u;
  const cw = ctaPill(ctx, v.cta, S.x, fy + 46 * u, S.w * 0.5, accent, ease.outBack(seg(t, 2.4, 0.6)), { size: 36 * u, height: 92 * u });
  text(ctx, v.contact, S.x + (v.cta ? cw + 30 * u : 0), fy + 46 * u, { size: 28 * u, weight: 700, color: ink, align: 'left', alpha: 0.85 * show(t, 2.6) });
};

// ---------------------------------------------------------------------------
// 10. Story ad: three beats (the problem, the product, the offer). The last
// beat keeps the first line as a kicker, so the final frame works on its own
// (and as a tall printed banner).
// ---------------------------------------------------------------------------

const story: Layout = (f) => {
  const { ctx, t, d, v, ind, S } = f;
  const u = unit(f);
  const { accent, ink } = pal(f);
  const fam = famOf(ind);
  background(f);
  const b2 = d * 0.3;
  const b3 = d * 0.62;
  const p2 = ease.inOutCubic(seg(t, b2, 0.8));
  const p3 = ease.inOutCubic(seg(t, b3, 0.8));
  const cx = S.x + S.w / 2;
  brand(f, cx, S.y + 30 * u, S.w * 0.4, 'center', show(t, 0.1));
  // Beat 1: big in the middle, then up to the top as a kicker.
  const big = fit(ctx, v.beat1, S.w, S.h * 0.3, 150 * u, headW(ind), fam, 1.02, 4);
  const small = fit(ctx, v.beat1, S.w, S.h * 0.1, 64 * u, headW(ind), fam, 1.05, 2);
  const y1a = S.y + (S.h - big.height) / 2;
  const y1b = S.y + 90 * u;
  const para1 = p2 < 0.5 ? big : small;
  const y1 = y1a + (y1b - y1a) * p2;
  drawPara(ctx, para1, cx, p2 < 0.5 ? y1 : y1b + (1 - p2) * 40 * u, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, 0.3, 0.8), alpha: p2 > 0.4 && p2 < 0.6 ? 0.3 : p2 >= 0.6 ? 0.85 : 1, slant: ind.slant });
  // Beat 2: the product and its line.
  const pTop = y1b + small.height + 50 * u;
  const lineB = fit(ctx, v.beat2, S.w, S.h * 0.12, 80 * u, headW(ind), fam, 1.05, 3);
  const offerP = fit(ctx, v.beat3, S.w, S.h * 0.1, 90 * u, 900, SANS, 1.05, 2);
  const tail = lineB.height + 30 * u + offerP.height + 40 * u + 92 * u + 60 * u + (v.legal ? 50 * u : 0);
  const pbFull = { x: S.x + S.w * 0.08, y: pTop, w: S.w * 0.84, h: S.y + S.h - pTop - lineB.height - 60 * u };
  const pbEnd = { x: S.x + S.w * 0.14, y: pTop, w: S.w * 0.72, h: Math.max(100 * u, S.y + S.h - pTop - tail - 20 * u) };
  const pb = { x: pbFull.x + (pbEnd.x - pbFull.x) * p3, y: pTop, w: pbFull.w + (pbEnd.w - pbFull.w) * p3, h: pbFull.h + (pbEnd.h - pbFull.h) * p3 };
  const ab = artBox(f, pb);
  glow(ctx, ab.x + ab.w / 2, ab.y + ab.h / 2, Math.max(ab.w, ab.h) * 0.75, accent, 0.45 * p2);
  product(f, pb, { p: ease.outBack(seg(t, b2 + 0.1, 0.9)) });
  let y = pb.y + pb.h + 30 * u;
  drawPara(ctx, lineB, cx, y, { color: ink, weight: headW(ind), family: fam, align: 'center', p: seg(t, b2 + 0.5, 0.7) });
  y += lineB.height + 30 * u;
  // Beat 3: the offer and the button.
  if (p3 > 0) {
    const op = ease.outBack(seg(t, b3 + 0.2, 0.7));
    ctx.save();
    ctx.translate(cx, y + offerP.height / 2);
    ctx.scale(op, op);
    ctx.translate(-cx, -(y + offerP.height / 2));
    drawPara(ctx, offerP, cx, y, { color: accent === ink ? ink : accent, weight: 900, family: SANS, align: 'center', slant: ind.slant });
    ctx.restore();
    y += offerP.height + 40 * u;
    cta(f, cx, y, S.w * 0.86, seg(t, b3 + 0.6, 0.6), 'center');
    y += 92 * u + 20 * u;
    text(ctx, v.contact, cx, y + 16 * u, { size: 28 * u, weight: 700, color: ink, alpha: 0.85 * show(t, b3 + 0.8) });
    legal(f, v.legal, cx, S.y + S.h, S.w, 'center', show(t, b3 + 0.8));
  }
};

export const LAUNCH_LAYOUTS: Record<LaunchArchetype, Layout> = {
  launch,
  billboard,
  offer,
  features,
  teaser,
  lifestyle,
  lineup,
  bignum,
  event,
  story,
};
