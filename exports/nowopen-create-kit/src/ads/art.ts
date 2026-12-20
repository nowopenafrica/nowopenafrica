import { font, hexToRgb, onColor, rgba, rng, roundRect, text } from '../engine.ts';
import { mixHex } from '../templates/adKit.ts';
import type { Box } from '../templates/videoKit.ts';

// Product artwork drawn in code, so every launch design reads as finished
// before the customer adds a photo. None of it copies a real product: the
// can, phone, shoe, card and so on are generic shapes with the customer's
// brand name on them. A customer's own product photo replaces the drawing.

export type ArtKind = 'can' | 'phone' | 'sneaker' | 'bag' | 'card' | 'sim' | 'burger' | 'lipstick' | 'car' | 'handbag' | 'bottle' | 'tv' | 'plane' | 'hospital' | 'shield' | 'tower' | 'ring' | 'sofa' | 'washer';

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
  bottle: 0.56,
  tv: 1.62,
  plane: 2.4,
  hospital: 1.5,
  shield: 0.82,
  tower: 0.62,
  ring: 0.86,
  sofa: 2.3,
  washer: 0.84,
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
    case 'bottle':
      bottle(ctx, b, o);
      break;
    case 'tv':
      tv(ctx, b, o);
      break;
    case 'plane':
      if (o.mode === 'range') boardingPass(ctx, b, o);
      else plane(ctx, b, o);
      break;
    case 'hospital':
      if (o.mode === 'range') planCard(ctx, b, o, 'plus');
      else hospital(ctx, b, o);
      break;
    case 'shield':
      if (o.mode === 'range') planCard(ctx, b, o, 'shield');
      else shield(ctx, b, o);
      break;
    case 'ring':
      ring(ctx, b, o);
      break;
    case 'sofa':
      sofa(ctx, b, o);
      break;
    case 'washer':
      washer(ctx, b, o);
      break;
    case 'tower':
      if (o.mode === 'range') floorPlan(ctx, b, o);
      else tower(ctx, b, o);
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

/** Fit a one-line label to `maxW`, at most `size`. */
function fitText(ctx: CanvasRenderingContext2D, s: string, size: number, weight: number, maxW: number) {
  ctx.font = font(size, weight);
  return Math.min(size, (maxW * size) / Math.max(1, ctx.measureText(s).width));
}

function bottle(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  // A plastic supplement bottle: screw cap, white body, coloured wrap label.
  const { x, y, w, h } = b;
  const capX = x + w * 0.14;
  const capW = w * 0.72;
  roundRect(ctx, capX, y, capW, h * 0.17, w * 0.06);
  ctx.fillStyle = cylinderFill(ctx, capX, capW, o.color);
  ctx.fill();
  ctx.strokeStyle = rgba('#000000', 0.18);
  ctx.lineWidth = Math.max(1, w * 0.012);
  for (let i = 1; i < 12; i++) {
    const xx = capX + (capW * i) / 12;
    ctx.beginPath();
    ctx.moveTo(xx, y + h * 0.025);
    ctx.lineTo(xx, y + h * 0.15);
    ctx.stroke();
  }
  ctx.fillStyle = cylinderFill(ctx, x + w * 0.18, w * 0.64, '#E9ECEE');
  ctx.fillRect(x + w * 0.18, y + h * 0.165, w * 0.64, h * 0.04);
  // Shoulders and body.
  ctx.beginPath();
  ctx.moveTo(x + w * 0.16, y + h * 0.2);
  ctx.lineTo(x + w * 0.84, y + h * 0.2);
  ctx.quadraticCurveTo(x + w, y + h * 0.22, x + w, y + h * 0.3);
  ctx.lineTo(x + w, y + h * 0.95);
  ctx.quadraticCurveTo(x + w, y + h, x + w * 0.92, y + h);
  ctx.lineTo(x + w * 0.08, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h * 0.95);
  ctx.lineTo(x, y + h * 0.3);
  ctx.quadraticCurveTo(x, y + h * 0.22, x + w * 0.16, y + h * 0.2);
  ctx.closePath();
  ctx.fillStyle = cylinderFill(ctx, x, w, '#F4F5F4');
  ctx.fill();
  // Wrap label.
  const ly = y + h * 0.36;
  const lh = h * 0.5;
  ctx.fillStyle = cylinderFill(ctx, x, w, o.color);
  ctx.fillRect(x, ly, w, lh);
  ctx.fillStyle = rgba('#ffffff', 0.9);
  ctx.fillRect(x, ly + lh * 0.7, w, lh * 0.3);
  const ink = isLight(o.color) ? '#1a1a1a' : '#ffffff';
  // A plain plus in a circle (a general health sign, not any company's mark).
  const r = w * 0.09;
  const cx = x + w / 2;
  const cy = ly + lh * 0.16;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = o.color;
  ctx.fillRect(cx - r * 0.55, cy - r * 0.18, r * 1.1, r * 0.36);
  ctx.fillRect(cx - r * 0.18, cy - r * 0.55, r * 0.36, r * 1.1);
  const brand = o.brand.split(/\s+/)[0];
  text(ctx, brand, cx, ly + lh * 0.36, { size: fitText(ctx, brand, w * 0.15, 900, w * 0.8), weight: 900, color: ink });
  const label = o.label ?? '';
  if (label) text(ctx, label, cx, ly + lh * 0.55, { size: fitText(ctx, label, w * 0.13, 800, w * 0.82), weight: 800, color: ink });
  text(ctx, '60 TABLETS', cx, ly + lh * 0.85, { size: w * 0.075, weight: 700, color: '#333333', spacing: w * 0.006 });
  // Shine.
  ctx.fillStyle = rgba('#ffffff', 0.25);
  ctx.fillRect(x + w * 0.2, y + h * 0.24, w * 0.06, h * 0.7);
}

function tv(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  // A flat TV on two feet, showing a simulated landscape picture.
  const { x, y, w, h } = b;
  const sh = h * 0.86;
  roundRect(ctx, x, y, w, sh, h * 0.02);
  ctx.fillStyle = '#121418';
  ctx.fill();
  const bz = w * 0.012;
  const sx = x + bz;
  const sy = y + bz;
  const sw = w - 2 * bz;
  const sH = sh - bz * 2.6;
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx, sy, sw, sH);
  ctx.clip();
  const sky = ctx.createLinearGradient(0, sy, 0, sy + sH);
  sky.addColorStop(0, shade(o.color, 0.55));
  sky.addColorStop(0.55, tint(o.color, 0.25));
  sky.addColorStop(1, mixHex(o.accent, '#ffffff', 0.3));
  ctx.fillStyle = sky;
  ctx.fillRect(sx, sy, sw, sH);
  // Sun and three layers of hills.
  const sun = ctx.createRadialGradient(sx + sw * 0.66, sy + sH * 0.55, 0, sx + sw * 0.66, sy + sH * 0.55, sH * 0.3);
  sun.addColorStop(0, rgba('#FFF4D6', 1));
  sun.addColorStop(0.35, rgba(o.accent, 0.8));
  sun.addColorStop(1, rgba(o.accent, 0));
  ctx.fillStyle = sun;
  ctx.fillRect(sx, sy, sw, sH);
  [0.62, 0.72, 0.84].forEach((base, i) => {
    ctx.fillStyle = shade(o.color, 0.35 + i * 0.2);
    ctx.beginPath();
    ctx.moveTo(sx, sy + sH);
    for (let k = 0; k <= 24; k++) {
      const fx = k / 24;
      ctx.lineTo(sx + sw * fx, sy + sH * (base - 0.08 * Math.sin(fx * Math.PI * (2 + i) + i * 1.7)));
    }
    ctx.lineTo(sx + sw, sy + sH);
    ctx.closePath();
    ctx.fill();
  });
  // Glass sheen that slides across.
  const k = ((o.t * 0.25) % 1.6) - 0.3;
  const g = ctx.createLinearGradient(sx + sw * k, sy, sx + sw * (k + 0.25), sy + sH);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(sx, sy, sw, sH);
  if (o.label) text(ctx, o.label, sx + sw / 2, sy + sH * 0.4, { size: sH * 0.3, weight: 900, color: '#ffffff', alpha: 0.95 });
  ctx.restore();
  text(ctx, o.brand.split(/\s+/)[0].toUpperCase(), x + w / 2, y + sh - bz * 0.85, { size: bz * 1.1, weight: 800, color: '#9aa0a8', spacing: bz * 0.2 });
  // Feet.
  ctx.fillStyle = '#23262b';
  for (const fx of [0.16, 0.84]) {
    ctx.beginPath();
    ctx.moveTo(x + w * fx - w * 0.01, y + sh);
    ctx.lineTo(x + w * fx + w * 0.01, y + sh);
    ctx.lineTo(x + w * fx + w * 0.05, y + h);
    ctx.lineTo(x + w * fx - w * 0.05, y + h);
    ctx.closePath();
    ctx.fill();
  }
}

function plane(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  // A generic twin-engine airliner, side view facing right, tail in the livery colour.
  const { x, y, w, h } = b;
  const P = (fx: number, fy: number): [number, number] => [x + fx * w, y + fy * h];
  // Tail fin.
  ctx.beginPath();
  ctx.moveTo(...P(0.05, 0.42));
  ctx.lineTo(...P(0.01, 0.04));
  ctx.lineTo(...P(0.08, 0.04));
  ctx.lineTo(...P(0.21, 0.4));
  ctx.closePath();
  const tg = ctx.createLinearGradient(...P(0, 0), ...P(0.2, 0.4));
  tg.addColorStop(0, tint(o.color, 0.15));
  tg.addColorStop(1, shade(o.color, 0.2));
  ctx.fillStyle = tg;
  ctx.fill();
  // Far wing (behind the body).
  ctx.beginPath();
  ctx.moveTo(...P(0.46, 0.5));
  ctx.lineTo(...P(0.56, 0.5));
  ctx.lineTo(...P(0.64, 0.28));
  ctx.lineTo(...P(0.6, 0.28));
  ctx.closePath();
  ctx.fillStyle = '#9AA6B2';
  ctx.fill();
  // Fuselage.
  ctx.beginPath();
  ctx.moveTo(...P(0.03, 0.42));
  ctx.lineTo(...P(0.14, 0.38));
  ctx.lineTo(...P(0.84, 0.38));
  ctx.bezierCurveTo(...P(0.93, 0.38), ...P(0.99, 0.48), ...P(0.995, 0.54));
  ctx.bezierCurveTo(...P(0.99, 0.6), ...P(0.95, 0.63), ...P(0.88, 0.63));
  ctx.lineTo(...P(0.2, 0.63));
  ctx.bezierCurveTo(...P(0.12, 0.63), ...P(0.06, 0.56), ...P(0.03, 0.42));
  ctx.closePath();
  const fg = ctx.createLinearGradient(0, y + h * 0.38, 0, y + h * 0.63);
  fg.addColorStop(0, '#FFFFFF');
  fg.addColorStop(0.6, '#E6EAEE');
  fg.addColorStop(1, '#B7C0C9');
  ctx.fillStyle = fg;
  ctx.fill();
  // Cheatline and belly in the livery colour.
  ctx.save();
  ctx.clip();
  ctx.fillStyle = o.color;
  ctx.fillRect(...P(0, 0.565), w, h * 0.025);
  ctx.fillStyle = shade(o.color, 0.25);
  ctx.fillRect(...P(0, 0.6), w, h * 0.05);
  ctx.restore();
  // Windows and cockpit.
  ctx.fillStyle = '#2A3440';
  for (let fx = 0.2; fx < 0.82; fx += 0.022) {
    roundRect(ctx, x + fx * w, y + h * 0.45, w * 0.009, h * 0.045, w * 0.004);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(...P(0.905, 0.44));
  ctx.lineTo(...P(0.95, 0.44));
  ctx.lineTo(...P(0.975, 0.49));
  ctx.lineTo(...P(0.91, 0.49));
  ctx.closePath();
  ctx.fill();
  // Door.
  ctx.strokeStyle = rgba('#5b6672', 0.7);
  ctx.lineWidth = Math.max(1, w * 0.002);
  roundRect(ctx, x + w * 0.86, y + h * 0.43, w * 0.02, h * 0.13, w * 0.004);
  ctx.stroke();
  // Brand on the fuselage.
  const brand = o.brand.toUpperCase();
  text(ctx, brand, x + w * 0.5, y + h * 0.415, { size: fitText(ctx, brand, h * 0.06, 900, w * 0.4), weight: 900, color: shade(o.color, 0.1), spacing: h * 0.006 });
  // Tailplane.
  ctx.beginPath();
  ctx.moveTo(...P(0.03, 0.44));
  ctx.lineTo(...P(0.16, 0.47));
  ctx.lineTo(...P(0.06, 0.52));
  ctx.closePath();
  ctx.fillStyle = shade(o.color, 0.1);
  ctx.fill();
  // Near wing and engine.
  ctx.beginPath();
  ctx.moveTo(...P(0.4, 0.58));
  ctx.lineTo(...P(0.57, 0.58));
  ctx.lineTo(...P(0.44, 0.93));
  ctx.lineTo(...P(0.38, 0.93));
  ctx.closePath();
  const wg = ctx.createLinearGradient(0, y + h * 0.58, 0, y + h * 0.93);
  wg.addColorStop(0, '#D5DCE3');
  wg.addColorStop(1, '#8E9AA6');
  ctx.fillStyle = wg;
  ctx.fill();
  roundRect(ctx, x + w * 0.44, y + h * 0.64, w * 0.13, h * 0.13, h * 0.06);
  const eg = ctx.createLinearGradient(0, y + h * 0.64, 0, y + h * 0.77);
  eg.addColorStop(0, '#F2F4F6');
  eg.addColorStop(1, '#9099A3');
  ctx.fillStyle = eg;
  ctx.fill();
  ctx.fillStyle = '#3A434D';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.57, y + h * 0.705, w * 0.008, h * 0.055, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = o.color;
  ctx.fillRect(x + w * 0.465, y + h * 0.64, w * 0.02, h * 0.13);
}

function boardingPass(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  // For a range of routes: a boarding pass with the destination code.
  const { x, y, w, h } = b;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = h * 0.08;
  ctx.shadowOffsetY = h * 0.03;
  roundRect(ctx, x, y, w, h, h * 0.08);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, h * 0.08);
  ctx.clip();
  ctx.fillStyle = o.color;
  ctx.fillRect(x, y, w, h * 0.26);
  ctx.restore();
  const ink = isLight(o.color) ? '#1a1a1a' : '#ffffff';
  text(ctx, o.brand.toUpperCase(), x + w * 0.05, y + h * 0.13, { size: fitText(ctx, o.brand.toUpperCase(), h * 0.12, 900, w * 0.3), weight: 900, color: ink, align: 'left' });
  text(ctx, 'BOARDING PASS', x + w * 0.95, y + h * 0.13, { size: fitText(ctx, 'BOARDING PASS', h * 0.08, 700, w * 0.28), weight: 700, color: ink, align: 'right', alpha: 0.85 });
  // Route: from a dot, a dashed line with a plane mark, to the code.
  const code = o.label ?? '';
  text(ctx, code, x + w * 0.5, y + h * 0.6, { size: fitText(ctx, code, h * 0.38, 900, w * 0.3), weight: 900, color: '#16202A' });
  ctx.strokeStyle = rgba('#16202A', 0.35);
  ctx.lineWidth = Math.max(1, h * 0.015);
  ctx.setLineDash([h * 0.04, h * 0.04]);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.08, y + h * 0.6);
  ctx.lineTo(x + w * 0.26, y + h * 0.6);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = o.color;
  ctx.beginPath();
  ctx.arc(x + w * 0.07, y + h * 0.6, h * 0.03, 0, Math.PI * 2);
  ctx.fill();
  // A simple plane mark.
  const px = x + w * 0.27;
  const py = y + h * 0.6;
  const s = h * 0.06;
  ctx.beginPath();
  ctx.moveTo(px + s * 1.4, py);
  ctx.lineTo(px - s * 1.2, py - s * 0.25);
  ctx.lineTo(px - s * 1.2, py + s * 0.25);
  ctx.closePath();
  ctx.moveTo(px + s * 0.2, py);
  ctx.lineTo(px - s * 0.4, py - s * 1.1);
  ctx.lineTo(px - s * 0.7, py - s * 1.1);
  ctx.lineTo(px - s * 0.4, py);
  ctx.lineTo(px - s * 0.7, py + s * 1.1);
  ctx.lineTo(px - s * 0.4, py + s * 1.1);
  ctx.closePath();
  ctx.fill();
  // Tear line and stub barcode.
  ctx.strokeStyle = rgba('#16202A', 0.25);
  ctx.setLineDash([h * 0.03, h * 0.03]);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.72, y + h * 0.3);
  ctx.lineTo(x + w * 0.72, y + h * 0.96);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#16202A';
  const r = rng(code.length * 7 + 3);
  for (let bx = x + w * 0.77; bx < x + w * 0.95; bx += w * 0.012) ctx.fillRect(bx, y + h * 0.36, w * (0.003 + r() * 0.005), h * 0.5);
}

/**
 * Points of interest on each drawing (fractions of its box), visited by the
 * magnifier in the close-up layout. Photos use the generic set.
 */
export const ZOOM_POINTS: Record<ArtKind | 'photo', [number, number][]> = {
  ring: [[0.5, 0.17], [0.5, 0.34], [0.2, 0.68]],
  sofa: [[0.5, 0.3], [0.08, 0.55], [0.15, 0.95]],
  washer: [[0.5, 0.58], [0.56, 0.11], [0.82, 0.11]],
  can: [[0.5, 0.05], [0.5, 0.45], [0.5, 0.93]],
  phone: [[0.3, 0.12], [0.5, 0.5], [0.5, 0.93]],
  sneaker: [[0.3, 0.35], [0.55, 0.62], [0.5, 0.9]],
  bag: [[0.5, 0.15], [0.5, 0.55], [0.3, 0.85]],
  card: [[0.17, 0.45], [0.3, 0.7], [0.86, 0.83]],
  sim: [[0.5, 0.5], [0.5, 0.18], [0.5, 0.82]],
  burger: [[0.5, 0.15], [0.5, 0.5], [0.5, 0.82]],
  lipstick: [[0.5, 0.12], [0.5, 0.55], [0.5, 0.85]],
  car: [[0.92, 0.52], [0.3, 0.3], [0.2, 0.82]],
  handbag: [[0.5, 0.12], [0.5, 0.5], [0.5, 0.75]],
  bottle: [[0.5, 0.08], [0.5, 0.55], [0.5, 0.85]],
  tv: [[0.3, 0.4], [0.66, 0.55], [0.2, 0.92]],
  plane: [[0.93, 0.47], [0.5, 0.7], [0.06, 0.2]],
  hospital: [[0.5, 0.2], [0.3, 0.55], [0.5, 0.9]],
  shield: [[0.5, 0.18], [0.5, 0.52], [0.5, 0.85]],
  tower: [[0.5, 0.08], [0.5, 0.45], [0.5, 0.94]],
  photo: [[0.5, 0.25], [0.35, 0.55], [0.6, 0.8]],
};

function hospital(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  // A modern hospital: two wings, a taller centre block with a plain plus sign, an entrance canopy.
  const { x, y, w, h } = b;
  const facade = (bx: number, by: number, bw: number, bh: number) => {
    const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    g.addColorStop(0, '#E9EEF3');
    g.addColorStop(0.5, '#FFFFFF');
    g.addColorStop(1, '#C9D3DD');
    ctx.fillStyle = g;
    ctx.fillRect(bx, by, bw, bh);
  };
  const windows = (bx: number, by: number, bw: number, bh: number, cols: number, rows: number) => {
    const gw = bw / cols;
    const gh = bh / rows;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const g = ctx.createLinearGradient(0, by + r * gh, 0, by + (r + 1) * gh);
        g.addColorStop(0, '#7FA7C9');
        g.addColorStop(1, '#3E6A8F');
        ctx.fillStyle = g;
        ctx.fillRect(bx + c * gw + gw * 0.15, by + r * gh + gh * 0.2, gw * 0.7, gh * 0.6);
      }
  };
  // Wings.
  facade(x, y + h * 0.38, w * 0.36, h * 0.6);
  facade(x + w * 0.64, y + h * 0.38, w * 0.36, h * 0.6);
  windows(x + w * 0.02, y + h * 0.42, w * 0.32, h * 0.42, 4, 3);
  windows(x + w * 0.66, y + h * 0.42, w * 0.32, h * 0.42, 4, 3);
  // Centre block.
  facade(x + w * 0.33, y + h * 0.14, w * 0.34, h * 0.84);
  windows(x + w * 0.35, y + h * 0.3, w * 0.3, h * 0.46, 3, 4);
  ctx.fillStyle = shade(o.color, 0.1);
  ctx.fillRect(x + w * 0.33, y + h * 0.14, w * 0.34, h * 0.025);
  // Sign: a plain plus in a circle (a general health sign, not any organisation's emblem).
  const cx = x + w / 2;
  const cy = y + h * 0.08;
  const r = h * 0.075;
  ctx.fillStyle = o.color;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - r * 0.55, cy - r * 0.17, r * 1.1, r * 0.34);
  ctx.fillRect(cx - r * 0.17, cy - r * 0.55, r * 0.34, r * 1.1);
  // Entrance canopy with the brand, glass doors.
  ctx.fillStyle = '#3E6A8F';
  ctx.fillRect(x + w * 0.42, y + h * 0.84, w * 0.16, h * 0.14);
  ctx.fillStyle = o.color;
  roundRect(ctx, x + w * 0.31, y + h * 0.78, w * 0.38, h * 0.065, h * 0.01);
  ctx.fill();
  const brand = o.brand.toUpperCase();
  text(ctx, brand, cx, y + h * 0.813, { size: fitText(ctx, brand, h * 0.04, 800, w * 0.34), weight: 800, color: onColor(o.color), spacing: h * 0.004 });
  // Ground and a few trees.
  ctx.fillStyle = '#9AA6B2';
  ctx.fillRect(x - w * 0.02, y + h * 0.98, w * 1.04, h * 0.02);
  for (const fx of [0.06, 0.25, 0.75, 0.94]) {
    ctx.fillStyle = '#5E7F5B';
    ctx.fillRect(x + w * fx - w * 0.004, y + h * 0.9, w * 0.008, h * 0.08);
    ctx.fillStyle = '#7FA56F';
    ctx.beginPath();
    ctx.arc(x + w * fx, y + h * 0.88, h * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
}

function shield(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  // A plain protective shield with a check mark.
  const { x, y, w, h } = b;
  const path = (inset: number) => {
    const ix = w * inset;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y + ix * 0.9);
    ctx.quadraticCurveTo(x + w * 0.78, y + h * 0.1 + ix * 0.4, x + w - ix, y + h * 0.12 + ix * 0.4);
    ctx.bezierCurveTo(x + w - ix, y + h * 0.55, x + w * 0.8 - ix * 0.5, y + h * 0.82, x + w / 2, y + h - ix * 1.2);
    ctx.bezierCurveTo(x + w * 0.2 + ix * 0.5, y + h * 0.82, x + ix, y + h * 0.55, x + ix, y + h * 0.12 + ix * 0.4);
    ctx.quadraticCurveTo(x + w * 0.22, y + h * 0.1 + ix * 0.4, x + w / 2, y + ix * 0.9);
    ctx.closePath();
  };
  path(0);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, tint(o.color, 0.25));
  g.addColorStop(0.6, o.color);
  g.addColorStop(1, shade(o.color, 0.35));
  ctx.fillStyle = g;
  ctx.fill();
  path(0.07);
  ctx.strokeStyle = rgba('#ffffff', 0.55);
  ctx.lineWidth = w * 0.025;
  ctx.stroke();
  // Sheen on the left half.
  ctx.save();
  path(0);
  ctx.clip();
  const k = ((o.t * 0.25) % 1.8) - 0.4;
  const sg = ctx.createLinearGradient(x + w * k, y, x + w * (k + 0.35), y + h);
  sg.addColorStop(0, 'rgba(255,255,255,0)');
  sg.addColorStop(0.5, 'rgba(255,255,255,0.2)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  const ink = isLight(o.color) ? '#1a1a1a' : '#ffffff';
  ctx.strokeStyle = ink;
  ctx.lineWidth = w * 0.09;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.3, y + h * 0.5);
  ctx.lineTo(x + w * 0.45, y + h * 0.63);
  ctx.lineTo(x + w * 0.72, y + h * 0.36);
  ctx.stroke();
  const brand = o.brand.split(/\s+/)[0].toUpperCase();
  text(ctx, brand, x + w / 2, y + h * 0.82, { size: fitText(ctx, brand, w * 0.09, 900, w * 0.4), weight: 900, color: ink, spacing: w * 0.01 });
}

function tower(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  // A residential tower with balconies, two lower wings, a roof garden and trees.
  const { x, y, w, h } = b;
  const glass = (bx: number, by: number, bw: number, bh: number) => {
    const g = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    g.addColorStop(0, '#9CC3DE');
    g.addColorStop(0.5, '#4E7A9C');
    g.addColorStop(1, '#2C4A63');
    ctx.fillStyle = g;
    ctx.fillRect(bx, by, bw, bh);
  };
  const concrete = (bx: number, by: number, bw: number, bh: number) => {
    const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    g.addColorStop(0, '#E8E4DC');
    g.addColorStop(0.6, '#F7F4EE');
    g.addColorStop(1, '#C9C3B8');
    ctx.fillStyle = g;
    ctx.fillRect(bx, by, bw, bh);
  };
  // Wings.
  concrete(x, y + h * 0.56, w * 0.3, h * 0.42);
  concrete(x + w * 0.7, y + h * 0.64, w * 0.3, h * 0.34);
  for (let r = 0; r < 4; r++) glass(x + w * 0.03, y + h * (0.59 + r * 0.095), w * 0.24, h * 0.06);
  for (let r = 0; r < 3; r++) glass(x + w * 0.73, y + h * (0.67 + r * 0.095), w * 0.24, h * 0.06);
  // Tower.
  concrete(x + w * 0.22, y + h * 0.06, w * 0.56, h * 0.92);
  const floors = 14;
  const fh = (h * 0.86) / floors;
  for (let r = 0; r < floors; r++) {
    const fy = y + h * 0.1 + r * fh;
    glass(x + w * 0.25, fy + fh * 0.12, w * 0.5, fh * 0.6);
    // Balcony slab and glass fin in the accent colour, alternating sides.
    ctx.fillStyle = '#FFFFFF';
    const left = r % 2 === 0;
    ctx.fillRect(x + w * (left ? 0.19 : 0.5), fy + fh * 0.72, w * 0.31, fh * 0.12);
    ctx.fillStyle = rgba(o.color, 0.75);
    ctx.fillRect(x + w * (left ? 0.19 : 0.5), fy + fh * 0.5, w * 0.31, fh * 0.22);
  }
  // Roof garden.
  ctx.fillStyle = '#6F9A63';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(x + w * (0.28 + i * 0.11), y + h * 0.055, h * 0.022, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = shade(o.color, 0.15);
  ctx.fillRect(x + w * 0.2, y + h * 0.06, w * 0.6, h * 0.012);
  // Ground and trees.
  ctx.fillStyle = '#8E8A80';
  ctx.fillRect(x - w * 0.02, y + h * 0.98, w * 1.04, h * 0.02);
  for (const fx of [0.05, 0.16, 0.84, 0.95]) {
    ctx.fillStyle = '#5E7F5B';
    ctx.fillRect(x + w * fx - w * 0.006, y + h * 0.93, w * 0.012, h * 0.05);
    ctx.fillStyle = '#7FA56F';
    ctx.beginPath();
    ctx.arc(x + w * fx, y + h * 0.92, w * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }
}

function planCard(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts, icon: 'plus' | 'shield') {
  // For a range of packages or plans: a card with a coloured header and the plan name.
  const { x, y, w, h } = b;
  const m = Math.min(w, h);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = m * 0.08;
  ctx.shadowOffsetY = m * 0.03;
  roundRect(ctx, x, y, w, h, m * 0.08);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, m * 0.08);
  ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + w, y + h * 0.45);
  g.addColorStop(0, tint(o.color, 0.1));
  g.addColorStop(1, shade(o.color, 0.2));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h * 0.45);
  ctx.restore();
  const ink = isLight(o.color) ? '#1a1a1a' : '#ffffff';
  const brand = o.brand.split(/\s+/)[0].toUpperCase();
  text(ctx, brand, x + w / 2, y + h * 0.1, { size: fitText(ctx, brand, m * 0.09, 800, w * 0.8), weight: 800, color: ink, alpha: 0.9, spacing: m * 0.008 });
  // Icon.
  const cx = x + w / 2;
  const cy = y + h * 0.28;
  const r = m * 0.12;
  ctx.fillStyle = rgba('#ffffff', 0.92);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = o.color;
  if (icon === 'plus') {
    ctx.fillRect(cx - r * 0.5, cy - r * 0.16, r, r * 0.32);
    ctx.fillRect(cx - r * 0.16, cy - r * 0.5, r * 0.32, r);
  } else {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.6);
    ctx.lineTo(cx + r * 0.5, cy - r * 0.4);
    ctx.quadraticCurveTo(cx + r * 0.5, cy + r * 0.35, cx, cy + r * 0.62);
    ctx.quadraticCurveTo(cx - r * 0.5, cy + r * 0.35, cx - r * 0.5, cy - r * 0.4);
    ctx.closePath();
    ctx.fill();
  }
  const label = o.label ?? '';
  text(ctx, label, cx, y + h * 0.62, { size: fitText(ctx, label, m * 0.17, 900, w * 0.84), weight: 900, color: '#16202A' });
  // Placeholder lines for the details.
  ctx.fillStyle = rgba('#16202A', 0.12);
  for (let i = 0; i < 2; i++) {
    roundRect(ctx, x + w * 0.18, y + h * (0.76 + i * 0.09), w * (i ? 0.44 : 0.64), h * 0.035, h * 0.017);
    ctx.fill();
  }
}

function floorPlan(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  // For a range of apartment types: a simple floor plan sheet with the type name.
  const { x, y, w, h } = b;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = w * 0.06;
  ctx.shadowOffsetY = w * 0.02;
  ctx.fillStyle = '#FBFAF7';
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  const px = x + w * 0.1;
  const py = y + h * 0.08;
  const pw = w * 0.8;
  const ph = h * 0.66;
  // Rooms: living (accent tint), bedroom, kitchen, bath.
  ctx.fillStyle = rgba(o.color, 0.28);
  ctx.fillRect(px, py + ph * 0.45, pw, ph * 0.55);
  ctx.fillStyle = rgba(o.color, 0.12);
  ctx.fillRect(px, py, pw * 0.6, ph * 0.45);
  ctx.strokeStyle = '#2B2B2B';
  ctx.lineWidth = Math.max(1.5, w * 0.025);
  ctx.strokeRect(px, py, pw, ph);
  ctx.lineWidth = Math.max(1, w * 0.012);
  ctx.beginPath();
  ctx.moveTo(px, py + ph * 0.45);
  ctx.lineTo(px + pw * 0.4, py + ph * 0.45);
  ctx.moveTo(px + pw * 0.55, py + ph * 0.45);
  ctx.lineTo(px + pw, py + ph * 0.45);
  ctx.moveTo(px + pw * 0.6, py);
  ctx.lineTo(px + pw * 0.6, py + ph * 0.45);
  ctx.moveTo(px + pw * 0.6, py + ph * 0.22);
  ctx.lineTo(px + pw, py + ph * 0.22);
  ctx.stroke();
  // Door swing.
  ctx.strokeStyle = rgba('#2B2B2B', 0.5);
  ctx.beginPath();
  ctx.arc(px + pw * 0.4, py + ph * 0.45, pw * 0.15, 0, Math.PI / 2);
  ctx.stroke();
  // Balcony.
  ctx.setLineDash([w * 0.02, w * 0.015]);
  ctx.strokeRect(px + pw * 0.15, py + ph, pw * 0.7, h * 0.06);
  ctx.setLineDash([]);
  const label = o.label ?? '';
  text(ctx, label, x + w / 2, y + h * 0.88, { size: fitText(ctx, label, w * 0.14, 900, w * 0.84), weight: 900, color: '#1B1B1B' });
}

export type Motif = 'bubbles' | 'glow' | 'speed' | 'produce' | 'trust' | 'signal' | 'flame' | 'bokeh' | 'trails' | 'editorial' | 'care' | 'pixels' | 'sky';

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
    case 'care': {
      // Light and calm: soft plus signs drift upwards.
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, mixHex(bg, '#ffffff', 0.5));
      g.addColorStop(1, bg);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 16; i++) {
        const px = r() * w;
        const base = r();
        const size = u * (0.025 + r() * 0.05);
        const py = (((base - ph) % 1) + 1) % 1;
        ctx.save();
        ctx.translate(px, py * (h + size * 4) - size * 2);
        ctx.rotate((r() - 0.5) * 0.5);
        ctx.fillStyle = rgba(i % 3 ? accent : alt, 0.08);
        roundRect(ctx, -size / 2, -size * 0.16, size, size * 0.32, size * 0.08);
        ctx.fill();
        roundRect(ctx, -size * 0.16, -size / 2, size * 0.32, size, size * 0.08);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 'pixels': {
      // Dark showroom: a dot grid with a light sweep and two colour glows.
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      for (const [cx, cy, c] of [[0.15, 0.2, accent], [0.9, 0.85, alt]] as const) {
        const gg = ctx.createRadialGradient(w * cx, h * cy, 0, w * cx, h * cy, Math.max(w, h) * 0.55);
        gg.addColorStop(0, rgba(c, 0.22));
        gg.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = gg;
        ctx.fillRect(0, 0, w, h);
      }
      const step = u * 0.045;
      // Starts and ends off-screen, so the loop is seamless.
      const sweep = -u * 0.4 + ph * (w + h * 0.6 + u * 0.8);
      for (let yy = step / 2; yy < h; yy += step)
        for (let xx = step / 2; xx < w; xx += step) {
          const dd = Math.abs(xx + yy * 0.6 - sweep);
          const a = 0.06 + 0.3 * Math.max(0, 1 - dd / (u * 0.25));
          ctx.fillStyle = rgba(accent, a);
          ctx.fillRect(xx, yy, u * 0.004, u * 0.004);
        }
      break;
    }
    case 'sky': {
      // Open sky: deep blue fading lighter, slow clouds and a contrail.
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, mixHex(bg, '#000000', 0.2));
      g.addColorStop(0.6, bg);
      g.addColorStop(1, mixHex(bg, alt, 0.45));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 7; i++) {
        const base = r();
        const cy = h * (0.15 + r() * 0.75);
        const cw = u * (0.25 + r() * 0.35);
        const cx = ((((base + ph) % 1) + 1) % 1) * (w + cw * 2) - cw;
        ctx.fillStyle = rgba('#ffffff', 0.06 + r() * 0.05);
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.ellipse(cx + (k - 1.5) * cw * 0.25, cy - (k % 2) * cw * 0.06, cw * 0.22, cw * 0.1, 0, 0, tau);
          ctx.fill();
        }
      }
      ctx.strokeStyle = rgba('#ffffff', 0.12);
      ctx.lineWidth = u * 0.006;
      ctx.beginPath();
      ctx.moveTo(-w * 0.1, h * 0.95);
      ctx.quadraticCurveTo(w * 0.5, h * 0.55, w * 1.1, h * 0.12);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Jewellery, furniture and home appliances
// ---------------------------------------------------------------------------

/** A solitaire ring seen from slightly above: a metal band and a cut stone in prongs. */
function ring(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const cx = x + w / 2;
  const by = y + h * 0.66;
  const rx = w * 0.46;
  const ry = h * 0.3;
  const band = Math.max(2, w * 0.075);
  const metalG = (top: number, bottom: number) => {
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, tint(o.color, 0.55));
    g.addColorStop(0.35, o.color);
    g.addColorStop(0.6, shade(o.color, 0.35));
    g.addColorStop(0.8, tint(o.color, 0.3));
    g.addColorStop(1, shade(o.color, 0.5));
    return g;
  };
  // Band: the back half first, then the stone's setting, then the front half.
  ctx.lineWidth = band;
  ctx.strokeStyle = metalG(by - ry, by + ry);
  ctx.beginPath();
  ctx.ellipse(cx, by, rx - band / 2, ry - band / 2, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = rgba('#000000', 0.25);
  ctx.lineWidth = band * 0.25;
  ctx.beginPath();
  ctx.ellipse(cx, by + band * 0.2, rx - band, ry - band, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  // Setting: a small basket under the stone.
  const sy = y + h * 0.36;
  ctx.fillStyle = metalG(sy, by - ry + band);
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.13, sy);
  ctx.lineTo(cx + w * 0.13, sy);
  ctx.lineTo(cx + w * 0.07, by - ry + band * 0.6);
  ctx.lineTo(cx - w * 0.07, by - ry + band * 0.6);
  ctx.closePath();
  ctx.fill();
  // Stone: table, crown and pavilion facets.
  const gw = w * 0.42;
  const top = y + h * 0.05;
  const girdle = y + h * 0.17;
  const tip = y + h * 0.38;
  const table = gw * 0.5;
  const facet = (pts: number[][], c: string) => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
  };
  facet([[cx - table / 2, top], [cx + table / 2, top], [cx + gw / 2, girdle], [cx - gw / 2, girdle]], '#EAF6FF');
  facet([[cx - table / 2, top], [cx, top], [cx - gw * 0.18, girdle], [cx - gw / 2, girdle]], '#FFFFFF');
  facet([[cx + table / 2, top], [cx + gw / 2, girdle], [cx + gw * 0.2, girdle]], '#B9D8EE');
  facet([[cx - gw / 2, girdle], [cx, tip], [cx - gw * 0.15, girdle]], '#CFE6F7');
  facet([[cx - gw * 0.15, girdle], [cx, tip], [cx + gw * 0.15, girdle]], '#F7FCFF');
  facet([[cx + gw * 0.15, girdle], [cx, tip], [cx + gw / 2, girdle]], '#9DC3E0');
  ctx.strokeStyle = rgba('#5C7F99', 0.5);
  ctx.lineWidth = Math.max(1, w * 0.004);
  ctx.beginPath();
  ctx.moveTo(cx - gw / 2, girdle);
  ctx.lineTo(cx + gw / 2, girdle);
  ctx.stroke();
  // Prongs.
  ctx.fillStyle = metalG(top, tip);
  for (const px of [-0.48, 0.48]) {
    roundRect(ctx, cx + gw * px - w * 0.013, girdle - h * 0.035, w * 0.026, h * 0.12, w * 0.013);
    ctx.fill();
  }
  // Front half of the band over the setting.
  ctx.lineWidth = band;
  ctx.strokeStyle = metalG(by - ry, by + ry);
  ctx.beginPath();
  ctx.ellipse(cx, by, rx - band / 2, ry - band / 2, 0, 0, Math.PI);
  ctx.stroke();
  ctx.strokeStyle = rgba('#ffffff', 0.55);
  ctx.lineWidth = band * 0.18;
  ctx.beginPath();
  ctx.ellipse(cx, by - band * 0.18, rx - band / 2, ry - band / 2, 0, Math.PI * 0.15, Math.PI * 0.55);
  ctx.stroke();
  // Sparkle on the stone, gently pulsing.
  const sp = 0.6 + 0.4 * Math.sin(o.t * 2.4);
  const sx = cx - gw * 0.12;
  const sy2 = top + (girdle - top) * 0.4;
  const sr = w * 0.07 * sp;
  ctx.fillStyle = rgba('#ffffff', 0.9);
  ctx.beginPath();
  ctx.moveTo(sx, sy2 - sr);
  ctx.lineTo(sx + sr * 0.18, sy2 - sr * 0.18);
  ctx.lineTo(sx + sr, sy2);
  ctx.lineTo(sx + sr * 0.18, sy2 + sr * 0.18);
  ctx.lineTo(sx, sy2 + sr);
  ctx.lineTo(sx - sr * 0.18, sy2 + sr * 0.18);
  ctx.lineTo(sx - sr, sy2);
  ctx.lineTo(sx - sr * 0.18, sy2 - sr * 0.18);
  ctx.closePath();
  ctx.fill();
}

/** A three-seat sofa: back cushions, rolled arms, seat cushions and wooden legs. */
function sofa(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const c = o.color;
  const soft = (bx: number, by: number, bw: number, bh: number, r: number, base: string) => {
    const g = ctx.createLinearGradient(0, by, 0, by + bh);
    g.addColorStop(0, tint(base, 0.18));
    g.addColorStop(0.55, base);
    g.addColorStop(1, shade(base, 0.22));
    roundRect(ctx, bx, by, bw, bh, r);
    ctx.fillStyle = g;
    ctx.fill();
  };
  // Legs.
  ctx.fillStyle = '#7A5230';
  for (const lx of [0.1, 0.87]) {
    ctx.beginPath();
    ctx.moveTo(x + w * lx, y + h * 0.86);
    ctx.lineTo(x + w * (lx + 0.03), y + h * 0.86);
    ctx.lineTo(x + w * (lx + 0.025), y + h);
    ctx.lineTo(x + w * (lx + 0.008), y + h);
    ctx.closePath();
    ctx.fill();
  }
  // Frame and back.
  soft(x + w * 0.06, y + h * 0.04, w * 0.88, h * 0.62, h * 0.1, shade(c, 0.12));
  for (let i = 0; i < 3; i++) soft(x + w * (0.12 + i * 0.255), y + h * 0.1, w * 0.245, h * 0.42, h * 0.1, c);
  // Seat base and cushions.
  soft(x + w * 0.06, y + h * 0.6, w * 0.88, h * 0.28, h * 0.06, shade(c, 0.18));
  for (let i = 0; i < 3; i++) soft(x + w * (0.115 + i * 0.257), y + h * 0.5, w * 0.252, h * 0.2, h * 0.07, tint(c, 0.05));
  // Arms.
  soft(x, y + h * 0.3, w * 0.12, h * 0.58, h * 0.08, c);
  soft(x + w * 0.88, y + h * 0.3, w * 0.12, h * 0.58, h * 0.08, c);
  ctx.fillStyle = rgba('#ffffff', 0.16);
  roundRect(ctx, x + w * 0.012, y + h * 0.32, w * 0.096, h * 0.08, h * 0.04);
  ctx.fill();
  roundRect(ctx, x + w * 0.892, y + h * 0.32, w * 0.096, h * 0.08, h * 0.04);
  ctx.fill();
  // Seams.
  ctx.strokeStyle = rgba('#000000', 0.18);
  ctx.lineWidth = Math.max(1, h * 0.008);
  for (let i = 1; i < 3; i++) {
    const sx = x + w * (0.115 + i * 0.257) - w * 0.003;
    ctx.beginPath();
    ctx.moveTo(sx, y + h * 0.52);
    ctx.lineTo(sx, y + h * 0.69);
    ctx.stroke();
  }
  // A throw cushion in the accent colour.
  ctx.save();
  ctx.translate(x + w * 0.24, y + h * 0.38);
  ctx.rotate(-0.12);
  soft(-w * 0.075, -h * 0.13, w * 0.15, h * 0.24, h * 0.07, o.accent);
  ctx.restore();
}

/** A front-loading washing machine: control panel, display, dial and a round door with turning water. */
function washer(ctx: CanvasRenderingContext2D, b: Box, o: ArtOpts) {
  const { x, y, w, h } = b;
  const c = o.color;
  const ink = isLight(c) ? '#2A2F36' : '#F2F4F6';
  // Body.
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(c, 0.12));
  g.addColorStop(0.25, tint(c, 0.15));
  g.addColorStop(0.7, c);
  g.addColorStop(1, shade(c, 0.2));
  roundRect(ctx, x, y, w, h * 0.97, w * 0.05);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = shade(c, 0.4);
  ctx.fillRect(x + w * 0.06, y + h * 0.965, w * 0.12, h * 0.035);
  ctx.fillRect(x + w * 0.82, y + h * 0.965, w * 0.12, h * 0.035);
  // Control panel.
  const ph = h * 0.17;
  roundRect(ctx, x + w * 0.04, y + h * 0.025, w * 0.92, ph, w * 0.03);
  ctx.fillStyle = shade(c, 0.08);
  ctx.fill();
  ctx.strokeStyle = rgba('#000000', 0.12);
  ctx.lineWidth = Math.max(1, w * 0.004);
  ctx.stroke();
  text(ctx, o.brand.split(/\s+/)[0].toUpperCase(), x + w * 0.09, y + h * 0.025 + ph / 2, { size: fitText(ctx, o.brand.split(/\s+/)[0].toUpperCase(), ph * 0.22, 800, w * 0.28), weight: 800, color: ink, align: 'left', spacing: w * 0.004 });
  // Display.
  roundRect(ctx, x + w * 0.44, y + h * 0.055, w * 0.24, ph * 0.6, w * 0.015);
  ctx.fillStyle = '#10161D';
  ctx.fill();
  text(ctx, o.label || '1:25', x + w * 0.56, y + h * 0.055 + ph * 0.3, { size: fitText(ctx, o.label || '1:25', ph * 0.3, 700, w * 0.2), weight: 700, color: o.accent, family: 'monospace' });
  // Dial.
  const dx = x + w * 0.82;
  const dy = y + h * 0.025 + ph / 2;
  ctx.beginPath();
  ctx.arc(dx, dy, ph * 0.33, 0, Math.PI * 2);
  ctx.fillStyle = metal(ctx, dx - ph * 0.33, ph * 0.66);
  ctx.fill();
  ctx.save();
  ctx.translate(dx, dy);
  ctx.rotate(-0.6);
  ctx.fillStyle = '#333333';
  ctx.fillRect(-ph * 0.025, -ph * 0.3, ph * 0.05, ph * 0.16);
  ctx.restore();
  // Door: chrome ring, dark glass, turning water and clothes.
  const cx = x + w / 2;
  const cy = y + h * 0.58;
  const R = w * 0.36;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = metal(ctx, cx - R, R * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.8, 0, Math.PI * 2);
  ctx.fillStyle = '#1C2A36';
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.78, 0, Math.PI * 2);
  ctx.clip();
  const spin = o.t * 2.2;
  ctx.fillStyle = rgba('#5FB7E8', 0.55);
  ctx.beginPath();
  ctx.moveTo(cx - R, cy + R * 0.15);
  for (let i = 0; i <= 20; i++) {
    const px = cx - R + (i / 20) * R * 2;
    ctx.lineTo(px, cy + R * 0.12 + Math.sin(i * 0.9 + spin * 2) * R * 0.05);
  }
  ctx.lineTo(cx + R, cy + R);
  ctx.lineTo(cx - R, cy + R);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * R * 0.38, cy + Math.sin(a) * R * 0.38, R * 0.2, R * 0.12, a, 0, Math.PI * 2);
    ctx.fillStyle = [o.accent, '#F4F1EA', '#E06B5A'][i];
    ctx.globalAlpha = 0.75;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  // Glass shine and handle.
  ctx.strokeStyle = rgba('#ffffff', 0.4);
  ctx.lineWidth = R * 0.06;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.62, Math.PI * 1.1, Math.PI * 1.45);
  ctx.stroke();
  roundRect(ctx, cx + R * 0.82, cy - R * 0.25, R * 0.12, R * 0.5, R * 0.05);
  ctx.fillStyle = shade(c, 0.35);
  ctx.fill();
}
