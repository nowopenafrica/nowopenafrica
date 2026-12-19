import { font, hexToRgb, rgba, rng, roundRect, text } from '../engine.ts';
import { mixHex } from '../templates/adKit.ts';
import type { Box } from '../templates/videoKit.ts';

// Product artwork drawn in code, so every launch design reads as finished
// before the customer adds a photo. None of it copies a real product: the
// can, phone, shoe, card and so on are generic shapes with the customer's
// brand name on them. A customer's own product photo replaces the drawing.

export type ArtKind = 'can' | 'phone' | 'sneaker' | 'bag' | 'card' | 'sim' | 'burger' | 'lipstick' | 'car' | 'handbag';

/** Width / height of each drawing, so it can be fitted inside a box. */
export const ART_ASPECT: Record<ArtKind, number> = {
  can: 0.46,
  phone: 0.49,
  sneaker: 2.25,
  bag: 0.86,
  card: 1.586,
  sim: 0.78,
  burger: 1.2,
  lipstick: 0.34,
  car: 2.3,
  handbag: 1.2,
};

/** In a range line-up, some products read better as a labelled pack. */
export const RANGE_KIND: Partial<Record<ArtKind, ArtKind>> = { bag: 'bag' };

export interface ArtOpts {
  color: string;
  accent: string;
  brand: string;
  /** Short label on the product (flavour, plan, shade). */
  label?: string;
  t: number;
  /** 'range': the simpler drawing used several times in a line-up. */
  mode?: 'hero' | 'range';
  /** 'front' or 'back' for the phone. */
  side?: 'front' | 'back';
}

const shade = (c: string, p: number) => mixHex(c, '#000000', p);
const tint = (c: string, p: number) => mixHex(c, '#ffffff', p);
const isLight = (c: string) => {
  const [r, g, b] = hexToRgb(c);
  return r * 0.299 + g * 0.587 + b * 0.114 > 160;
};

/** The largest box of the drawing's proportions that fits in `b`, centred. */
export function fitArt(kind: ArtKind, b: Box): Box {
  const a = ART_ASPECT[kind];
  let w = b.w;
  let h = w / a;
  if (h > b.h) {
    h = b.h;
    w = h * a;
  }
  return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h };
}

/** A soft elliptical floor shadow under a product. */
export function floorShadow(ctx: CanvasRenderingContext2D, cx: number, y: number, w: number, alpha = 0.45) {
  ctx.save();
  const g = ctx.createRadialGradient(cx, y, 0, cx, y, w / 2);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.translate(cx, y);
  ctx.scale(1, 0.16);
  ctx.beginPath();
  ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Draw the product of `kind` inside box `b` (fitted, centred). */
export function drawArt(ctx: CanvasRenderingContext2D, kind: ArtKind, box: Box, o: ArtOpts) {
  const b = fitArt(kind, box);
  if (b.w < 4) return;
  ctx.save();
  switch (kind) {
    case 'can':
      can(ctx, b, o);
      break;
    case 'phone':
      phone(ctx, b, o);
      break;
    case 'sneaker':
      sneaker(ctx, b, o);
      break;
    case 'bag':
      if (o.mode === 'range') pack(ctx, b, o);
      else groceryBag(ctx, b, o);
      break;
    case 'card':
      card(ctx, b, o);
      break;
    case 'sim':
      sim(ctx, b, o);
      break;
    case 'burger':
      burger(ctx, b, o);
      break;
    case 'lipstick':
      lipstick(ctx, b, o);
      break;
    case 'car':
      car(ctx, b, o);
      break;
    case 'handbag':
      handbag(ctx, b, o);
      break;
  }
  ctx.restore();
}

/** A product photo, fitted in the box with a soft shadow. */
export function drawPhoto(ctx: CanvasRenderingContext2D, photo: CanvasImageSource, b: Box) {
  const iw = (photo as HTMLImageElement).naturalWidth || (photo as HTMLVideoElement).videoWidth || (photo as HTMLCanvasElement).width || 1;
  const ih = (photo as HTMLImageElement).naturalHeight || (photo as HTMLVideoElement).videoHeight || (photo as HTMLCanvasElement).height || 1;
  const k = Math.min(b.w / iw, b.h / ih);
  const w = iw * k;
  const h = ih * k;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = Math.min(w, h) * 0.08;
  ctx.shadowOffsetY = Math.min(w, h) * 0.04;
  ctx.drawImage(photo, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// The drawings
// ---------------------------------------------------------------------------

function cylinderFill(ctx: CanvasRenderingContext2D, x: number, w: number, c: string) {
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(c, 0.45));
  g.addColorStop(0.18, tint(c, 0.12));
  g.addColorStop(0.32, tint(c, 0.45));
  g.addColorStop(0.5, c);
  g.addColorStop(0.85, shade(c, 0.35));
  g.addColorStop(1, shade(c, 0.6));
  return g;
}

function metal(ctx: CanvasRenderingContext2D, x: number, w: number) {
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, '#8a8f96');
  g.addColorStop(0.3, '#f2f4f6');
  g.addColorStop(0.55, '#b9bec5');
  g.addColorStop(1, '#6d7178');
  return g;
}

function can(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const rimH = h * 0.06;
  const ry = w * 0.12;
  // Body.
  ctx.beginPath();
  ctx.moveTo(x + w * 0.06, y + rimH);
  ctx.lineTo(x + w * 0.94, y + rimH);
  ctx.quadraticCurveTo(x + w, y + rimH * 1.6, x + w, y + rimH * 2.6);
  ctx.lineTo(x + w, y + h - rimH * 2.2);
  ctx.quadraticCurveTo(x + w, y + h - rimH * 1.2, x + w * 0.9, y + h - rimH * 0.6);
  ctx.lineTo(x + w * 0.1, y + h - rimH * 0.6);
  ctx.quadraticCurveTo(x, y + h - rimH * 1.2, x, y + h - rimH * 2.2);
  ctx.lineTo(x, y + rimH * 2.6);
  ctx.quadraticCurveTo(x, y + rimH * 1.6, x + w * 0.06, y + rimH);
  ctx.closePath();
  ctx.fillStyle = cylinderFill(ctx, x, w, o.color);
  ctx.fill();
  ctx.save();
  ctx.clip();
  // A wave band and the brand.
  const ink = isLight(o.color) ? '#1a1a1a' : '#ffffff';
  ctx.fillStyle = rgba(o.accent, 0.9);
  ctx.beginPath();
  ctx.moveTo(x, y + h * 0.62);
  ctx.bezierCurveTo(x + w * 0.35, y + h * 0.56, x + w * 0.6, y + h * 0.7, x + w, y + h * 0.6);
  ctx.lineTo(x + w, y + h * 0.7);
  ctx.bezierCurveTo(x + w * 0.6, y + h * 0.8, x + w * 0.35, y + h * 0.66, x, y + h * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(x + w / 2, y + h * 0.42);
  ctx.rotate(-Math.PI / 2);
  const bs = Math.min(w * 0.34, (h * 0.5) / Math.max(3, o.brand.length) * 1.6);
  text(ctx, o.brand.toUpperCase(), 0, 0, { size: bs, weight: 900, color: ink, spacing: bs * 0.04 });
  ctx.restore();
  if (o.label) text(ctx, o.label.toUpperCase(), x + w / 2, y + h * 0.82, { size: w * 0.11, weight: 800, color: ink, spacing: w * 0.01 });
  // Condensation.
  const r = rng(7);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < 46; i++) {
    const dx = x + r() * w;
    const dy = y + rimH * 3 + r() * (h - rimH * 6);
    ctx.beginPath();
    ctx.ellipse(dx, dy, w * 0.008 + r() * w * 0.012, w * 0.012 + r() * w * 0.016, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Highlight.
  const sweep = ((o.t * 0.25) % 1.6) - 0.3;
  const hg = ctx.createLinearGradient(x + w * sweep, 0, x + w * (sweep + 0.25), 0);
  hg.addColorStop(0, 'rgba(255,255,255,0)');
  hg.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  // Top lid and bottom rim.
  ctx.fillStyle = metal(ctx, x, w);
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + rimH, w * 0.44, ry * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + rimH, w * 0.36, ry * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c9ccd1';
  roundRect(ctx, x + w * 0.4, y + rimH - ry * 0.3, w * 0.2, ry * 0.45, ry * 0.2);
  ctx.fill();
  ctx.fillStyle = metal(ctx, x, w);
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h - rimH * 0.6, w * 0.4, ry * 0.45, 0, 0, Math.PI);
  ctx.fill();
}

function phone(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const r = w * 0.16;
  const back = o.side !== 'front';
  // Frame.
  roundRect(ctx, x, y, w, h, r);
  const fg = ctx.createLinearGradient(x, y, x + w, y + h);
  fg.addColorStop(0, tint(o.color, 0.35));
  fg.addColorStop(0.5, shade(o.color, 0.2));
  fg.addColorStop(1, tint(o.color, 0.2));
  ctx.fillStyle = fg;
  ctx.fill();
  const inset = w * 0.025;
  roundRect(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, r - inset);
  if (back) {
    const bg = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
    bg.addColorStop(0, tint(o.color, 0.12));
    bg.addColorStop(1, shade(o.color, 0.12));
    ctx.fillStyle = bg;
    ctx.fill();
    // Camera island with three lenses.
    const cs = w * 0.46;
    const cx = x + w * 0.07;
    const cy = y + w * 0.07;
    roundRect(ctx, cx, cy, cs, cs, cs * 0.26);
    ctx.fillStyle = shade(o.color, 0.18);
    ctx.fill();
    ctx.strokeStyle = rgba('#ffffff', 0.25);
    ctx.lineWidth = w * 0.008;
    ctx.stroke();
    const lens = (lx: number, ly: number, lr: number) => {
      ctx.fillStyle = '#15161a';
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5c6068';
      ctx.lineWidth = lr * 0.18;
      ctx.stroke();
      const lg = ctx.createRadialGradient(lx - lr * 0.3, ly - lr * 0.3, 0, lx, ly, lr * 0.7);
      lg.addColorStop(0, 'rgba(140,160,255,0.9)');
      lg.addColorStop(1, 'rgba(20,20,40,0.9)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, lr * 0.55, 0, Math.PI * 2);
      ctx.fill();
    };
    const lr = cs * 0.2;
    lens(cx + cs * 0.29, cy + cs * 0.29, lr);
    lens(cx + cs * 0.29, cy + cs * 0.71, lr);
    lens(cx + cs * 0.71, cy + cs * 0.5, lr);
    ctx.fillStyle = '#f6e7b0';
    ctx.beginPath();
    ctx.arc(cx + cs * 0.72, cy + cs * 0.18, lr * 0.25, 0, Math.PI * 2);
    ctx.fill();
    // Brand, small and centred low.
    text(ctx, o.brand.toLowerCase(), x + w / 2, y + h * 0.62, { size: w * 0.08, weight: 600, color: rgba(isLight(o.color) ? '#000000' : '#ffffff', 0.55), spacing: w * 0.004 });
  } else {
    ctx.fillStyle = '#050506';
    ctx.fill();
    const si = w * 0.05;
    roundRect(ctx, x + si, y + si, w - si * 2, h - si * 2, r - si);
    const sg = ctx.createLinearGradient(x, y, x + w, y + h);
    sg.addColorStop(0, o.accent);
    sg.addColorStop(0.55, mixHex(o.accent, o.color, 0.6));
    sg.addColorStop(1, shade(o.color, 0.5));
    ctx.fillStyle = sg;
    ctx.fill();
    // Light waves on the wallpaper.
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = rgba('#ffffff', 0.12 + i * 0.04);
      ctx.lineWidth = w * 0.03;
      ctx.beginPath();
      const yy = y + h * (0.45 + i * 0.1);
      ctx.moveTo(x, yy);
      ctx.bezierCurveTo(x + w * 0.3, yy - h * 0.12 + Math.sin(o.t + i) * h * 0.02, x + w * 0.7, yy + h * 0.1, x + w, yy - h * 0.05);
      ctx.stroke();
    }
    ctx.restore();
    roundRect(ctx, x + w * 0.36, y + si + h * 0.015, w * 0.28, h * 0.035, h * 0.0175);
    ctx.fillStyle = '#000';
    ctx.fill();
    text(ctx, '9:41', x + w / 2, y + h * 0.2, { size: w * 0.2, weight: 700, color: '#ffffff' });
  }
  // Side buttons.
  ctx.fillStyle = shade(o.color, 0.3);
  roundRect(ctx, x + w - w * 0.01, y + h * 0.22, w * 0.025, h * 0.1, w * 0.01);
  ctx.fill();
}

function sneaker(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const P = (px: number, py: number): [number, number] => [x + px * w, y + py * h];
  const light = isLight(o.color);
  // Upper: high heel collar, a dip at the ankle, the tongue, then the vamp
  // sloping down to a low toe.
  ctx.beginPath();
  ctx.moveTo(...P(0.03, 0.7));
  ctx.bezierCurveTo(...P(0.02, 0.4), ...P(0.05, 0.14), ...P(0.15, 0.1));
  ctx.bezierCurveTo(...P(0.21, 0.08), ...P(0.25, 0.18), ...P(0.31, 0.22));
  ctx.bezierCurveTo(...P(0.35, 0.12), ...P(0.41, 0.06), ...P(0.46, 0.1));
  ctx.bezierCurveTo(...P(0.58, 0.2), ...P(0.7, 0.38), ...P(0.8, 0.46));
  ctx.bezierCurveTo(...P(0.9, 0.52), ...P(0.99, 0.56), ...P(0.98, 0.7));
  ctx.closePath();
  const ug = ctx.createLinearGradient(x, y + h * 0.2, x, y + h * 0.75);
  ug.addColorStop(0, tint(o.color, 0.18));
  ug.addColorStop(1, shade(o.color, 0.25));
  ctx.fillStyle = ug;
  ctx.fill();
  // Mesh dots.
  ctx.save();
  ctx.clip();
  ctx.fillStyle = rgba(light ? '#000000' : '#ffffff', 0.08);
  for (let i = 0; i < 18; i++) for (let j = 0; j < 6; j++) {
    ctx.beginPath();
    ctx.arc(x + w * (0.5 + i * 0.03), y + h * (0.38 + j * 0.06), w * 0.004, 0, Math.PI * 2);
    ctx.fill();
  }
  // Heel counter and toe cap.
  ctx.fillStyle = shade(o.color, 0.32);
  ctx.beginPath();
  ctx.moveTo(...P(0, 0.72));
  ctx.bezierCurveTo(...P(0.02, 0.4), ...P(0.08, 0.3), ...P(0.18, 0.34));
  ctx.lineTo(...P(0.2, 0.72));
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = tint(o.color, 0.25);
  ctx.beginPath();
  ctx.moveTo(...P(0.82, 0.72));
  ctx.bezierCurveTo(...P(0.86, 0.56), ...P(0.94, 0.56), ...P(1, 0.7));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // The brand mark: a double chevron on the side.
  ctx.strokeStyle = o.accent === o.color ? (light ? '#111' : '#fff') : o.accent;
  ctx.lineWidth = h * 0.06;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const off of [0, 0.09]) {
    ctx.beginPath();
    ctx.moveTo(...P(0.34 + off, 0.62));
    ctx.lineTo(...P(0.44 + off, 0.46));
    ctx.lineTo(...P(0.54 + off, 0.62));
    ctx.stroke();
  }
  // Ankle opening and laces down the vamp.
  ctx.fillStyle = shade(o.color, 0.6);
  ctx.beginPath();
  ctx.ellipse(...P(0.23, 0.17), w * 0.07, h * 0.045, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = light ? '#222' : '#f4f4f4';
  ctx.lineWidth = h * 0.028;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(...P(0.42 + i * 0.065, 0.14 + i * 0.07));
    ctx.lineTo(...P(0.49 + i * 0.065, 0.12 + i * 0.07));
    ctx.stroke();
  }
  // Sole: midsole and outsole.
  ctx.beginPath();
  ctx.moveTo(...P(0.01, 0.68));
  ctx.lineTo(...P(0.99, 0.68));
  ctx.bezierCurveTo(...P(1.01, 0.76), ...P(0.99, 0.86), ...P(0.94, 0.88));
  ctx.lineTo(...P(0.05, 0.9));
  ctx.bezierCurveTo(...P(0, 0.88), ...P(-0.01, 0.76), ...P(0.01, 0.68));
  ctx.closePath();
  const sg = ctx.createLinearGradient(x, y + h * 0.68, x, y + h * 0.9);
  sg.addColorStop(0, '#ffffff');
  sg.addColorStop(1, '#d9d9d9');
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.fillStyle = o.accent;
  ctx.fillRect(x + w * 0.04, y + h * 0.77, w * 0.9, h * 0.025);
  ctx.fillStyle = '#2a2a2a';
  roundRect(ctx, x + w * 0.04, y + h * 0.88, w * 0.92, h * 0.08, h * 0.04);
  ctx.fill();
}

function groceryBag(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const top = y + h * 0.3;
  // Produce peeking out: baguette, leaves, apple, orange.
  ctx.save();
  ctx.translate(x + w * 0.3, y + h * 0.18);
  ctx.rotate(-0.35);
  roundRect(ctx, -w * 0.06, -h * 0.16, w * 0.12, h * 0.5, w * 0.06);
  ctx.fillStyle = '#D9A15B';
  ctx.fill();
  ctx.strokeStyle = '#B9803E';
  ctx.lineWidth = w * 0.01;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.04, -h * 0.1 + i * h * 0.07);
    ctx.lineTo(w * 0.03, -h * 0.13 + i * h * 0.07);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#3E9B4F';
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.translate(x + w * (0.55 + i * 0.05), top - h * 0.02);
    ctx.rotate(-0.6 + i * 0.3);
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.1, w * 0.04, h * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const fruit = (fx: number, fy: number, fr: number, c: string) => {
    const g = ctx.createRadialGradient(fx - fr * 0.3, fy - fr * 0.3, fr * 0.1, fx, fy, fr);
    g.addColorStop(0, tint(c, 0.4));
    g.addColorStop(1, c);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
  };
  fruit(x + w * 0.46, top - h * 0.01, w * 0.1, '#D62828');
  fruit(x + w * 0.7, top + h * 0.01, w * 0.09, '#F77F00');
  // The bag.
  ctx.beginPath();
  ctx.moveTo(x + w * 0.08, top);
  ctx.lineTo(x + w * 0.92, top);
  ctx.lineTo(x + w * 0.98, y + h);
  ctx.lineTo(x + w * 0.02, y + h);
  ctx.closePath();
  const kg = ctx.createLinearGradient(x, 0, x + w, 0);
  kg.addColorStop(0, '#B98A57');
  kg.addColorStop(0.4, '#D8AE7E');
  kg.addColorStop(1, '#A87947');
  ctx.fillStyle = kg;
  ctx.fill();
  // Folded rim.
  ctx.fillStyle = '#C79C6A';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.08, top);
  ctx.lineTo(x + w * 0.92, top);
  ctx.lineTo(x + w * 0.925, top + h * 0.06);
  ctx.lineTo(x + w * 0.075, top + h * 0.06);
  ctx.closePath();
  ctx.fill();
  // Label with the brand.
  const lw = w * 0.62;
  const lh = h * 0.26;
  roundRect(ctx, x + (w - lw) / 2, y + h * 0.52, lw, lh, lh * 0.18);
  ctx.fillStyle = o.color;
  ctx.fill();
  const ink = isLight(o.color) ? '#1a1a1a' : '#ffffff';
  ctx.font = font(lh * 0.34, 900);
  const words = o.brand.split(/\s+/).slice(0, 2);
  words.forEach((wd, i) => {
    const s = Math.min(lh * 0.34, (lw * 0.86) / Math.max(1, ctx.measureText(wd).width / (lh * 0.34)));
    text(ctx, wd, x + w / 2, y + h * 0.52 + lh * (words.length > 1 ? 0.32 + i * 0.38 : 0.5), { size: s, weight: 900, color: ink });
  });
}

function pack(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  // A stand-up pouch with a label, used for own-brand ranges.
  const { x, y, w, h } = b;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.1, y + h * 0.06);
  ctx.lineTo(x + w * 0.9, y + h * 0.06);
  ctx.quadraticCurveTo(x + w * 0.98, y + h * 0.5, x + w * 0.94, y + h);
  ctx.lineTo(x + w * 0.06, y + h);
  ctx.quadraticCurveTo(x + w * 0.02, y + h * 0.5, x + w * 0.1, y + h * 0.06);
  ctx.closePath();
  ctx.fillStyle = cylinderFill(ctx, x, w, o.color);
  ctx.fill();
  ctx.fillStyle = shade(o.color, 0.2);
  ctx.fillRect(x + w * 0.1, y + h * 0.02, w * 0.8, h * 0.06);
  roundRect(ctx, x + w * 0.16, y + h * 0.34, w * 0.68, h * 0.4, w * 0.06);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  const brand = o.brand.split(/\s+/)[0];
  ctx.font = font(w * 0.13, 900);
  const bs = Math.min(w * 0.13, (w * 0.6 * w * 0.13) / Math.max(1, ctx.measureText(brand).width));
  text(ctx, brand, x + w / 2, y + h * 0.44, { size: bs, weight: 900, color: o.color });
  if (o.label) {
    ctx.font = font(w * 0.12, 800);
    const ls = Math.min(w * 0.12, (w * 0.6 * w * 0.12) / Math.max(1, ctx.measureText(o.label).width));
    text(ctx, o.label, x + w / 2, y + h * 0.6, { size: ls, weight: 800, color: '#1a1a1a' });
  }
}

function card(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  roundRect(ctx, x, y, w, h, h * 0.07);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, tint(o.color, 0.18));
  g.addColorStop(0.55, o.color);
  g.addColorStop(1, shade(o.color, 0.35));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // Two big translucent arcs.
  ctx.strokeStyle = rgba('#ffffff', 0.1);
  ctx.lineWidth = h * 0.16;
  ctx.beginPath();
  ctx.arc(x + w * 0.95, y + h * 1.05, h * 0.75, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w * 0.95, y + h * 1.05, h * 0.38, 0, Math.PI * 2);
  ctx.stroke();
  // A sheen.
  const sw = ((o.t * 0.3) % 1.8) - 0.4;
  const sg = ctx.createLinearGradient(x + w * sw, y, x + w * (sw + 0.3), y + h);
  sg.addColorStop(0, 'rgba(255,255,255,0)');
  sg.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  const ink = isLight(o.color) ? '#1b1b1b' : '#ffffff';
  // Chip.
  const cx = x + w * 0.09;
  const cy = y + h * 0.36;
  roundRect(ctx, cx, cy, w * 0.13, h * 0.18, h * 0.03);
  const cg = ctx.createLinearGradient(cx, cy, cx + w * 0.13, cy + h * 0.18);
  cg.addColorStop(0, '#F3D98B');
  cg.addColorStop(1, '#B8913A');
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(80,60,10,0.5)';
  ctx.lineWidth = h * 0.006;
  ctx.beginPath();
  ctx.moveTo(cx, cy + h * 0.09);
  ctx.lineTo(cx + w * 0.13, cy + h * 0.09);
  ctx.moveTo(cx + w * 0.065, cy);
  ctx.lineTo(cx + w * 0.065, cy + h * 0.18);
  ctx.stroke();
  // Contactless waves.
  ctx.strokeStyle = rgba(ink, 0.8);
  ctx.lineWidth = h * 0.016;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + w * 0.27, y + h * 0.45, h * (0.04 + i * 0.035), -0.6, 0.6);
    ctx.stroke();
  }
  text(ctx, o.brand, x + w * 0.08, y + h * 0.17, { size: h * 0.1, weight: 800, color: ink, align: 'left' });
  if (o.label) text(ctx, o.label.toUpperCase(), x + w * 0.92, y + h * 0.17, { size: h * 0.07, weight: 700, color: rgba(ink, 0.85), align: 'right', spacing: h * 0.01 });
  text(ctx, '••••  ••••  ••••  4821', x + w * 0.08, y + h * 0.7, { size: h * 0.085, weight: 600, color: ink, align: 'left', spacing: h * 0.006 });
  text(ctx, 'YOUR NAME', x + w * 0.08, y + h * 0.86, { size: h * 0.06, weight: 600, color: rgba(ink, 0.8), align: 'left', spacing: h * 0.008 });
  // Generic network-style circles (not any real scheme's mark).
  ctx.fillStyle = rgba(ink, 0.55);
  ctx.beginPath();
  ctx.arc(x + w * 0.84, y + h * 0.83, h * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rgba(ink, 0.3);
  ctx.beginPath();
  ctx.arc(x + w * 0.89, y + h * 0.83, h * 0.07, 0, Math.PI * 2);
  ctx.fill();
}

function sim(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const cut = w * 0.22;
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w - w * 0.05, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + w * 0.05);
  ctx.lineTo(x + w, y + h - w * 0.05);
  ctx.quadraticCurveTo(x + w, y + h, x + w - w * 0.05, y + h);
  ctx.lineTo(x + w * 0.05, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - w * 0.05);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, tint(o.color, 0.2));
  g.addColorStop(1, shade(o.color, 0.3));
  ctx.fillStyle = g;
  ctx.fill();
  const ink = isLight(o.color) ? '#1a1a1a' : '#ffffff';
  // Gold contact pad.
  const px = x + w * 0.22;
  const py = y + h * 0.36;
  const pw = w * 0.56;
  const ph = h * 0.3;
  roundRect(ctx, px, py, pw, ph, w * 0.05);
  const cg = ctx.createLinearGradient(px, py, px + pw, py + ph);
  cg.addColorStop(0, '#F6DE8D');
  cg.addColorStop(1, '#B58B2E');
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,10,0.55)';
  ctx.lineWidth = w * 0.012;
  ctx.beginPath();
  ctx.moveTo(px, py + ph / 3);
  ctx.lineTo(px + pw * 0.35, py + ph / 3);
  ctx.moveTo(px, py + (ph * 2) / 3);
  ctx.lineTo(px + pw * 0.35, py + (ph * 2) / 3);
  ctx.moveTo(px + pw, py + ph / 3);
  ctx.lineTo(px + pw * 0.65, py + ph / 3);
  ctx.moveTo(px + pw, py + (ph * 2) / 3);
  ctx.lineTo(px + pw * 0.65, py + (ph * 2) / 3);
  ctx.moveTo(px + pw * 0.35, py);
  ctx.lineTo(px + pw * 0.35, py + ph);
  ctx.moveTo(px + pw * 0.65, py);
  ctx.lineTo(px + pw * 0.65, py + ph);
  ctx.stroke();
  ctx.font = font(w * 0.14, 900);
  const bs = Math.min(w * 0.14, (w * 0.8 * w * 0.14) / Math.max(1, ctx.measureText(o.brand).width));
  text(ctx, o.brand, x + w / 2, y + h * 0.18, { size: bs, weight: 900, color: ink });
  if (o.label) {
    ctx.font = font(w * 0.16, 900);
    const ls = Math.min(w * 0.16, (w * 0.8 * w * 0.16) / Math.max(1, ctx.measureText(o.label).width));
    text(ctx, o.label, x + w / 2, y + h * 0.82, { size: ls, weight: 900, color: ink });
  } else {
    text(ctx, '5G', x + w / 2, y + h * 0.82, { size: w * 0.16, weight: 900, color: ink });
  }
}

function burger(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const cx = x + w / 2;
  const layer = (yy: number, hh: number, ww: number, fill: string | CanvasGradient, r = hh / 2) => {
    roundRect(ctx, cx - ww / 2, yy, ww, hh, r);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  // Bottom bun.
  const bun = ctx.createLinearGradient(0, y + h * 0.78, 0, y + h * 0.94);
  bun.addColorStop(0, '#E9A54D');
  bun.addColorStop(1, '#B86B22');
  layer(y + h * 0.78, h * 0.15, w * 0.88, bun, h * 0.06);
  // Patty (the variant colour), with grill marks.
  const pg = ctx.createLinearGradient(0, y + h * 0.6, 0, y + h * 0.8);
  pg.addColorStop(0, tint(o.color, 0.1));
  pg.addColorStop(1, shade(o.color, 0.35));
  layer(y + h * 0.6, h * 0.2, w * 0.94, pg);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = h * 0.012;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.36 + i * w * 0.11, y + h * 0.64);
    ctx.lineTo(cx - w * 0.4 + i * w * 0.11, y + h * 0.76);
    ctx.stroke();
  }
  // Cheese with drips.
  ctx.fillStyle = '#F7B32B';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.48, y + h * 0.56);
  ctx.lineTo(cx + w * 0.48, y + h * 0.56);
  for (let i = 0; i <= 8; i++) {
    const px = cx + w * 0.48 - (i * w * 0.96) / 8;
    ctx.lineTo(px, y + h * (i % 2 ? 0.68 : 0.62));
  }
  ctx.closePath();
  ctx.fill();
  // Tomato and lettuce.
  layer(y + h * 0.5, h * 0.08, w * 0.88, '#E0412B');
  ctx.fillStyle = '#4CAF50';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.5, y + h * 0.5);
  for (let i = 0; i <= 12; i++) ctx.lineTo(cx - w * 0.5 + (i * w) / 12, y + h * (i % 2 ? 0.44 : 0.52));
  ctx.lineTo(cx + w * 0.5, y + h * 0.5);
  ctx.closePath();
  ctx.fill();
  // Top bun with sesame.
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.47, y + h * 0.46);
  ctx.bezierCurveTo(cx - w * 0.47, y + h * 0.02, cx + w * 0.47, y + h * 0.02, cx + w * 0.47, y + h * 0.46);
  ctx.closePath();
  const tb = ctx.createLinearGradient(0, y, 0, y + h * 0.46);
  tb.addColorStop(0, '#F2B866');
  tb.addColorStop(0.7, '#D98A33');
  tb.addColorStop(1, '#B86B22');
  ctx.fillStyle = tb;
  ctx.fill();
  const r = rng(3);
  ctx.fillStyle = '#FFF3D6';
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI;
    const rr = 0.25 + r() * 0.7;
    ctx.save();
    ctx.translate(cx - Math.cos(a) * w * 0.4 * rr, y + h * 0.4 - Math.sin(a) * h * 0.3 * rr);
    ctx.rotate(r() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.012, w * 0.022, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Glossy top.
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.12, y + h * 0.16, w * 0.16, h * 0.05, -0.2, 0, Math.PI * 2);
  ctx.fill();
}

function lipstick(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const gold = metal(ctx, x, w);
  // Bullet.
  ctx.beginPath();
  ctx.moveTo(x + w * 0.2, y + h * 0.42);
  ctx.lineTo(x + w * 0.2, y + h * 0.12);
  ctx.quadraticCurveTo(x + w * 0.24, y + h * 0.04, x + w * 0.8, y);
  ctx.lineTo(x + w * 0.8, y + h * 0.42);
  ctx.closePath();
  ctx.fillStyle = cylinderFill(ctx, x + w * 0.2, w * 0.6, o.color);
  ctx.fill();
  // Inner sleeve.
  ctx.fillStyle = gold;
  ctx.fillRect(x + w * 0.14, y + h * 0.4, w * 0.72, h * 0.16);
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.fillRect(x + w * 0.14, y + h * 0.4, w * 0.72, h * 0.015);
  // Case.
  roundRect(ctx, x, y + h * 0.55, w, h * 0.45, w * 0.06);
  ctx.fillStyle = cylinderFill(ctx, x, w, '#1E1A1C');
  ctx.fill();
  ctx.fillStyle = gold;
  ctx.fillRect(x, y + h * 0.55, w, h * 0.03);
  ctx.save();
  ctx.translate(x + w / 2, y + h * 0.78);
  ctx.rotate(-Math.PI / 2);
  text(ctx, o.brand.toUpperCase(), 0, 0, { size: Math.min(w * 0.3, (h * 0.36) / Math.max(4, o.brand.length) * 1.5), weight: 700, color: '#E9D8A6', spacing: w * 0.03 });
  ctx.restore();
}

function car(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const P = (px: number, py: number): [number, number] => [x + px * w, y + py * h];
  // Body: a seven-seat SUV, upright tail, long flat roof.
  ctx.beginPath();
  ctx.moveTo(...P(0.02, 0.7));
  ctx.bezierCurveTo(...P(0.01, 0.5), ...P(0.02, 0.2), ...P(0.06, 0.1));
  ctx.lineTo(...P(0.1, 0.05));
  ctx.lineTo(...P(0.66, 0.05));
  ctx.bezierCurveTo(...P(0.72, 0.05), ...P(0.78, 0.22), ...P(0.82, 0.35));
  ctx.bezierCurveTo(...P(0.93, 0.38), ...P(0.99, 0.43), ...P(0.99, 0.62));
  ctx.bezierCurveTo(...P(0.99, 0.76), ...P(0.96, 0.8), ...P(0.92, 0.8));
  ctx.lineTo(...P(0.08, 0.8));
  ctx.bezierCurveTo(...P(0.03, 0.8), ...P(0.02, 0.76), ...P(0.02, 0.7));
  ctx.closePath();
  const bg = ctx.createLinearGradient(0, y, 0, y + h * 0.8);
  bg.addColorStop(0, tint(o.color, 0.35));
  bg.addColorStop(0.45, o.color);
  bg.addColorStop(0.55, shade(o.color, 0.15));
  bg.addColorStop(1, shade(o.color, 0.5));
  ctx.fillStyle = bg;
  ctx.fill();
  // Shoulder line.
  ctx.strokeStyle = rgba('#ffffff', 0.35);
  ctx.lineWidth = h * 0.012;
  ctx.beginPath();
  ctx.moveTo(...P(0.06, 0.5));
  ctx.lineTo(...P(0.96, 0.46));
  ctx.stroke();
  // Windows.
  ctx.beginPath();
  ctx.moveTo(...P(0.07, 0.36));
  ctx.lineTo(...P(0.1, 0.12));
  ctx.lineTo(...P(0.64, 0.12));
  ctx.bezierCurveTo(...P(0.69, 0.12), ...P(0.73, 0.24), ...P(0.77, 0.36));
  ctx.closePath();
  const wg = ctx.createLinearGradient(x, y + h * 0.14, x + w, y + h * 0.38);
  wg.addColorStop(0, '#1d2733');
  wg.addColorStop(0.5, '#3d5266');
  wg.addColorStop(1, '#141b23');
  ctx.fillStyle = wg;
  ctx.fill();
  ctx.strokeStyle = shade(o.color, 0.4);
  ctx.lineWidth = w * 0.008;
  for (const px of [0.3, 0.52]) {
    ctx.beginPath();
    ctx.moveTo(...P(px, 0.12));
    ctx.lineTo(...P(px, 0.37));
    ctx.stroke();
  }
  // Lights.
  ctx.fillStyle = '#fff6d8';
  roundRect(ctx, x + w * 0.925, y + h * 0.42, w * 0.06, h * 0.06, h * 0.03);
  ctx.fill();
  const glow = ctx.createRadialGradient(x + w * 0.97, y + h * 0.45, 0, x + w * 0.97, y + h * 0.45, w * 0.12);
  glow.addColorStop(0, 'rgba(255,246,216,0.55)');
  glow.addColorStop(1, 'rgba(255,246,216,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x + w * 0.85, y + h * 0.3, w * 0.25, h * 0.3);
  ctx.fillStyle = '#d0202a';
  roundRect(ctx, x + w * 0.012, y + h * 0.3, w * 0.022, h * 0.16, h * 0.01);
  ctx.fill();
  // Wheels.
  const wheel = (cx: number) => {
    const r = h * 0.17;
    const cy = y + h * 0.8;
    ctx.fillStyle = '#0d0d0f';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9aa0a8';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#4a4f56';
    ctx.lineWidth = r * 0.12;
    for (let i = 0; i < 5; i++) {
      const a = o.t * 2 + (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.15, cy + Math.sin(a) * r * 0.15);
      ctx.lineTo(cx + Math.cos(a) * r * 0.58, cy + Math.sin(a) * r * 0.58);
      ctx.stroke();
    }
    ctx.fillStyle = '#2a2d31';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  };
  wheel(x + w * 0.21);
  wheel(x + w * 0.79);
}

function handbag(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  // Handle.
  ctx.strokeStyle = shade(o.color, 0.35);
  ctx.lineWidth = h * 0.06;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.3, y + h * 0.36);
  ctx.bezierCurveTo(x + w * 0.3, y, x + w * 0.7, y, x + w * 0.7, y + h * 0.36);
  ctx.stroke();
  // Body.
  ctx.beginPath();
  ctx.moveTo(x + w * 0.12, y + h * 0.34);
  ctx.lineTo(x + w * 0.88, y + h * 0.34);
  ctx.lineTo(x + w, y + h * 0.94);
  ctx.quadraticCurveTo(x + w, y + h, x + w * 0.94, y + h);
  ctx.lineTo(x + w * 0.06, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h * 0.94);
  ctx.closePath();
  const g = ctx.createLinearGradient(x, y + h * 0.34, x + w, y + h);
  g.addColorStop(0, tint(o.color, 0.2));
  g.addColorStop(1, shade(o.color, 0.35));
  ctx.fillStyle = g;
  ctx.fill();
  // An adire-style resist pattern, faint.
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = rgba(isLight(o.color) ? '#000000' : '#ffffff', 0.12);
  ctx.lineWidth = w * 0.008;
  for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
    ctx.beginPath();
    ctx.arc(x + w * (0.08 + i * 0.14), y + h * (0.5 + j * 0.14), w * 0.035, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  // Flap and clasp.
  ctx.beginPath();
  ctx.moveTo(x + w * 0.12, y + h * 0.34);
  ctx.lineTo(x + w * 0.88, y + h * 0.34);
  ctx.lineTo(x + w * 0.8, y + h * 0.62);
  ctx.quadraticCurveTo(x + w * 0.5, y + h * 0.7, x + w * 0.2, y + h * 0.62);
  ctx.closePath();
  ctx.fillStyle = shade(o.color, 0.12);
  ctx.fill();
  ctx.setLineDash([w * 0.015, w * 0.012]);
  ctx.strokeStyle = rgba('#ffffff', 0.35);
  ctx.lineWidth = w * 0.005;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = metal(ctx, x + w * 0.44, w * 0.12);
  roundRect(ctx, x + w * 0.44, y + h * 0.58, w * 0.12, h * 0.1, h * 0.03);
  ctx.fill();
  text(ctx, o.brand.toUpperCase(), x + w / 2, y + h * 0.84, { size: Math.min(h * 0.07, (w * 0.7) / Math.max(6, o.brand.length) * 1.5), weight: 600, color: rgba(isLight(o.color) ? '#000000' : '#ffffff', 0.7), spacing: w * 0.012, family: 'Georgia, serif' });
}

// ---------------------------------------------------------------------------
// Background motifs, one per industry. Every motion repeats over the whole
// length `d`, so the billboard versions loop without a jump.
// ---------------------------------------------------------------------------

export type Motif = 'bubbles' | 'glow' | 'speed' | 'produce' | 'trust' | 'signal' | 'flame' | 'bokeh' | 'trails' | 'editorial';

export function drawMotif(ctx: CanvasRenderingContext2D, m: Motif, w: number, h: number, t: number, d: number, accent: string, alt: string, bg: string) {
  const ph = d > 0 ? t / d : 0;
  const tau = Math.PI * 2;
  const r = rng(11);
  const u = Math.min(w, h);
  ctx.save();
  switch (m) {
    case 'bubbles': {
      const g = ctx.createRadialGradient(w * 0.5, h * 0.55, 0, w * 0.5, h * 0.55, Math.max(w, h) * 0.7);
      g.addColorStop(0, mixHex(bg, accent, 0.28));
      g.addColorStop(1, bg);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        const bx = r() * w;
        const sp = 1 + Math.floor(r() * 3);
        const by = h - ((((r() + ph * sp) % 1) + 1) % 1) * (h + 40);
        const br = u * (0.004 + r() * 0.014);
        ctx.strokeStyle = rgba('#ffffff', 0.25 + r() * 0.3);
        ctx.lineWidth = Math.max(1, br * 0.25);
        ctx.beginPath();
        ctx.arc(bx + Math.sin(ph * tau * sp + i) * u * 0.01, by, br, 0, tau);
        ctx.stroke();
      }
      break;
    }
    case 'glow': {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const gx = w * (0.5 + 0.12 * Math.sin(ph * tau));
      const gy = h * (0.45 + 0.08 * Math.cos(ph * tau));
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(w, h) * 0.55);
      g.addColorStop(0, rgba(accent, 0.45));
      g.addColorStop(0.5, rgba(accent, 0.1));
      g.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = rgba(alt, 0.12);
      ctx.lineWidth = Math.max(1, u * 0.002);
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.ellipse(w / 2, h * 0.5, u * (0.3 + i * 0.12), u * (0.1 + i * 0.04), ph * tau * (i % 2 ? 1 : -1) * 0.25, 0, tau);
        ctx.stroke();
      }
      break;
    }
    case 'speed': {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-0.32);
      for (let i = 0; i < 26; i++) {
        const len = Math.max(w, h) * (0.15 + r() * 0.35);
        const yy = (r() - 0.5) * Math.max(w, h) * 1.4;
        const sp = 1 + Math.floor(r() * 3);
        const xx = ((((r() + ph * sp) % 1) + 1) % 1) * Math.max(w, h) * 2.4 - Math.max(w, h) * 1.2;
        ctx.fillStyle = i % 5 === 0 ? rgba(accent, 0.5) : rgba('#ffffff', 0.05 + r() * 0.07);
        ctx.fillRect(xx, yy, len, u * (0.004 + r() * 0.01));
      }
      ctx.restore();
      break;
    }
    case 'produce': {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const cols = ['#E63946', '#FFD23F', '#F77F00', '#7BC950', '#ffffff'];
      for (let i = 0; i < 26; i++) {
        const px = r() * w;
        const py = r() * h + Math.sin(ph * tau + i) * u * 0.012;
        const pr = u * (0.01 + r() * 0.03);
        ctx.fillStyle = rgba(cols[i % cols.length], 0.14);
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, tau);
        ctx.fill();
      }
      ctx.fillStyle = rgba('#ffffff', 0.06);
      const step = u * 0.05;
      for (let yy = step / 2; yy < h; yy += step) for (let xx = step / 2; xx < w; xx += step) {
        ctx.beginPath();
        ctx.arc(xx, yy, u * 0.003, 0, tau);
        ctx.fill();
      }
      break;
    }
    case 'trust': {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, mixHex(bg, '#ffffff', 0.06));
      g.addColorStop(1, mixHex(bg, '#000000', 0.25));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = rgba(accent, 0.18);
      ctx.lineWidth = Math.max(1, u * 0.002);
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.arc(w * 0.95, h * 0.05, u * (0.12 + i * 0.11) + Math.sin(ph * tau) * u * 0.006 * i, 0, tau);
        ctx.stroke();
      }
      ctx.strokeStyle = rgba('#ffffff', 0.04);
      for (let i = -10; i < 20; i++) {
        ctx.beginPath();
        ctx.moveTo(i * u * 0.12, h);
        ctx.lineTo(i * u * 0.12 + h * 0.6, 0);
        ctx.stroke();
      }
      break;
    }
    case 'signal': {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, bg);
      g.addColorStop(1, mixHex(bg, alt, 0.25));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const ox = w * 0.85;
      const oy = h * 0.2;
      for (let i = 0; i < 8; i++) {
        const k = (i / 8 + ph * 2) % 1;
        ctx.strokeStyle = rgba(i % 2 ? alt : accent, 0.35 * (1 - k));
        ctx.lineWidth = u * 0.006;
        ctx.beginPath();
        ctx.arc(ox, oy, u * 0.05 + k * Math.max(w, h) * 0.9, 0, tau);
        ctx.stroke();
      }
      ctx.fillStyle = rgba('#ffffff', 0.12);
      for (let i = 0; i < 40; i++) {
        ctx.beginPath();
        ctx.arc(r() * w, r() * h, u * 0.003, 0, tau);
        ctx.fill();
      }
      break;
    }
    case 'flame': {
      const g = ctx.createRadialGradient(w * 0.5, h * 1.05, 0, w * 0.5, h * 1.05, Math.max(w, h) * 0.9);
      g.addColorStop(0, rgba(accent, 0.75));
      g.addColorStop(0.35, mixHex(bg, accent, 0.25));
      g.addColorStop(1, bg);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 50; i++) {
        const sp = 1 + Math.floor(r() * 2);
        const ex = r() * w + Math.sin(ph * tau * 2 + i) * u * 0.02;
        const ey = h - ((((r() + ph * sp) % 1) + 1) % 1) * h * 1.1;
        ctx.fillStyle = rgba(i % 3 ? alt : accent, 0.5 * (ey / h));
        ctx.beginPath();
        ctx.arc(ex, ey, u * (0.002 + r() * 0.005), 0, tau);
        ctx.fill();
      }
      break;
    }
    case 'bokeh': {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 16; i++) {
        const bx = r() * w + Math.sin(ph * tau + i) * u * 0.03;
        const by = r() * h + Math.cos(ph * tau + i) * u * 0.03;
        const br = u * (0.05 + r() * 0.12);
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, rgba(i % 2 ? accent : '#ffffff', 0.22));
        g.addColorStop(1, rgba(i % 2 ? accent : '#ffffff', 0));
        ctx.fillStyle = g;
        ctx.fillRect(bx - br, by - br, br * 2, br * 2);
      }
      ctx.strokeStyle = rgba(accent, 0.16);
      ctx.lineWidth = u * 0.05;
      ctx.beginPath();
      ctx.moveTo(-u * 0.1, h * 0.75);
      ctx.bezierCurveTo(w * 0.3, h * (0.55 + 0.04 * Math.sin(ph * tau)), w * 0.6, h * 0.95, w + u * 0.1, h * 0.7);
      ctx.stroke();
      break;
    }
    case 'trails': {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, mixHex(bg, '#2a3442', 0.4));
      g.addColorStop(0.62, bg);
      g.addColorStop(1, mixHex(bg, '#000000', 0.4));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 14; i++) {
        const yy = h * (0.55 + r() * 0.4);
        const sp = 1 + Math.floor(r() * 3);
        const xx = ((((r() + ph * sp) % 1) + 1) % 1) * w * 1.6 - w * 0.3;
        const len = w * (0.12 + r() * 0.25);
        const lg = ctx.createLinearGradient(xx, 0, xx + len, 0);
        const c = i % 3 === 0 ? accent : '#ffffff';
        lg.addColorStop(0, rgba(c, 0));
        lg.addColorStop(1, rgba(c, 0.35));
        ctx.fillStyle = lg;
        ctx.fillRect(xx, yy, len, u * 0.004);
      }
      // Horizon glow.
      const hg = ctx.createRadialGradient(w / 2, h * 0.62, 0, w / 2, h * 0.62, w * 0.6);
      hg.addColorStop(0, rgba(alt, 0.16));
      hg.addColorStop(1, rgba(alt, 0));
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'editorial': {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = rgba(alt, 0.08);
      ctx.lineWidth = Math.max(1, u * 0.0015);
      const step = u * 0.1;
      for (let xx = step; xx < w; xx += step) {
        ctx.beginPath();
        ctx.moveTo(xx, 0);
        ctx.lineTo(xx, h);
        ctx.stroke();
      }
      // Indigo resist circles.
      ctx.strokeStyle = rgba(accent, 0.1);
      ctx.lineWidth = u * 0.008;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(w * 0.88, h * (0.12 + i * 0.16), u * 0.05 + Math.sin(ph * tau + i) * u * 0.004, 0, tau);
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}

