// Shared pieces for the industry advertising templates: the text-safe area of
// each size, a call-to-action pill, a price tag, simple drawn icons and an end
// card. Every industry template still has its own layout and signature
// element; this file only keeps the common parts consistent.
import { type Shape, contain, cover, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, paragraph } from './videoKit.ts';

/**
 * Where text may go in each size. Vertical keeps clear of the top ~250 px,
 * the bottom ~420 px and the right ~120 px, where Reels, Stories and TikTok
 * draw their own interface.
 */
export function safeArea(shape: Shape, w: number, h: number): Box {
  switch (shape) {
    case 'vertical':
      return { x: 80, y: 260, w: w - 80 - 160, h: h - 260 - 420 };
    case 'portrait':
      return { x: 70, y: 80, w: w - 140, h: h - 160 };
    case 'square':
      return { x: 70, y: 70, w: w - 140, h: h - 140 };
    default:
      return { x: 100, y: 90, w: w - 200, h: h - 180 };
  }
}

/** A rounded call-to-action button, scaled in by p. Returns its width. */
export function ctaPill(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  maxW: number,
  accent: string,
  p: number,
  opts: { align?: 'left' | 'center'; size?: number; height?: number } = {},
) {
  const hgt = opts.height ?? 104;
  const size = fitSize(ctx, label, maxW - 100, opts.size ?? 46, 800);
  ctx.font = font(size, 800);
  const bw = Math.min(maxW, ctx.measureText(label).width + 100);
  if (p <= 0) return bw;
  const left = opts.align === 'center' ? x - bw / 2 : x;
  ctx.save();
  ctx.translate(left + bw / 2, y);
  ctx.scale(p, p);
  roundRect(ctx, -bw / 2, -hgt / 2, bw, hgt, hgt / 2);
  ctx.fillStyle = accent;
  ctx.fill();
  text(ctx, label, 0, 2, { size, weight: 800, color: onColor(accent) });
  ctx.restore();
  return bw;
}

/** A price tag: a tilted label with a punched hole, popping in with p. */
export function priceTag(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, size: number, accent: string, p: number, tilt = -0.06) {
  if (p <= 0 || !label) return;
  ctx.font = font(size, 900);
  const tw = ctx.measureText(label).width;
  const pw = tw + size * 1.4;
  const ph = size * 1.6;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt * p);
  ctx.scale(p, p);
  ctx.beginPath();
  ctx.moveTo(-ph * 0.45, 0);
  ctx.lineTo(0, -ph / 2);
  ctx.lineTo(pw, -ph / 2);
  ctx.lineTo(pw, ph / 2);
  ctx.lineTo(0, ph / 2);
  ctx.closePath();
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-ph * 0.12, 0, size * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = rgba('#000000', 0.35);
  ctx.fill();
  text(ctx, label, pw / 2 + size * 0.05, 2, { size, weight: 900, color: onColor(accent) });
  ctx.restore();
}

export type IconName =
  | 'bed' | 'bath' | 'area' | 'pin' | 'clock' | 'phone' | 'car' | 'fuel' | 'gear' | 'calendar' | 'wifi' | 'pool' | 'plate' | 'bike' | 'star' | 'heart' | 'check'
  | 'cart' | 'tag' | 'bolt' | 'leaf' | 'drop' | 'shield' | 'sun' | 'download' | 'plus';

/** Simple line icons drawn on the canvas, centred at (x, y), s pixels across. */
export function drawIcon(ctx: CanvasRenderingContext2D, name: IconName, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.09);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const u = s / 2;
  ctx.beginPath();
  switch (name) {
    case 'bed':
      ctx.moveTo(-u, u * 0.6);
      ctx.lineTo(-u, -u * 0.6);
      ctx.moveTo(-u, u * 0.2);
      ctx.lineTo(u, u * 0.2);
      ctx.lineTo(u, u * 0.6);
      ctx.moveTo(-u * 0.6, u * 0.2);
      ctx.lineTo(-u * 0.6, -u * 0.15);
      ctx.lineTo(u * 0.9, -u * 0.15);
      ctx.lineTo(u * 0.9, u * 0.2);
      break;
    case 'bath':
      ctx.moveTo(-u, 0);
      ctx.lineTo(u, 0);
      ctx.moveTo(-u * 0.85, 0);
      ctx.quadraticCurveTo(-u * 0.85, u * 0.7, 0, u * 0.7);
      ctx.quadraticCurveTo(u * 0.85, u * 0.7, u * 0.85, 0);
      ctx.moveTo(-u * 0.6, 0);
      ctx.lineTo(-u * 0.6, -u * 0.8);
      ctx.lineTo(-u * 0.25, -u * 0.8);
      break;
    case 'area':
      ctx.rect(-u * 0.8, -u * 0.8, u * 1.6, u * 1.6);
      ctx.moveTo(-u * 0.4, u * 0.4);
      ctx.lineTo(u * 0.4, -u * 0.4);
      ctx.moveTo(u * 0.05, -u * 0.4);
      ctx.lineTo(u * 0.4, -u * 0.4);
      ctx.lineTo(u * 0.4, -u * 0.05);
      break;
    case 'pin':
      ctx.arc(0, -u * 0.25, u * 0.55, Math.PI * 0.85, Math.PI * 0.15);
      ctx.lineTo(0, u * 0.95);
      ctx.closePath();
      ctx.moveTo(u * 0.2, -u * 0.25);
      ctx.arc(0, -u * 0.25, u * 0.2, 0, Math.PI * 2);
      break;
    case 'clock':
      ctx.arc(0, 0, u * 0.9, 0, Math.PI * 2);
      ctx.moveTo(0, -u * 0.5);
      ctx.lineTo(0, 0);
      ctx.lineTo(u * 0.4, u * 0.25);
      break;
    case 'phone':
      roundRect(ctx, -u * 0.5, -u * 0.9, u, u * 1.8, u * 0.2);
      ctx.moveTo(-u * 0.15, u * 0.6);
      ctx.lineTo(u * 0.15, u * 0.6);
      break;
    case 'car':
      ctx.moveTo(-u, u * 0.3);
      ctx.lineTo(-u, -u * 0.05);
      ctx.lineTo(-u * 0.55, -u * 0.15);
      ctx.lineTo(-u * 0.3, -u * 0.55);
      ctx.lineTo(u * 0.35, -u * 0.55);
      ctx.lineTo(u * 0.65, -u * 0.15);
      ctx.lineTo(u, -u * 0.05);
      ctx.lineTo(u, u * 0.3);
      ctx.closePath();
      ctx.moveTo(-u * 0.35, u * 0.45);
      ctx.arc(-u * 0.55, u * 0.4, u * 0.2, 0, Math.PI * 2);
      ctx.moveTo(u * 0.75, u * 0.4);
      ctx.arc(u * 0.55, u * 0.4, u * 0.2, 0, Math.PI * 2);
      break;
    case 'fuel':
      roundRect(ctx, -u * 0.7, -u * 0.8, u * 0.9, u * 1.6, u * 0.1);
      ctx.moveTo(-u * 0.5, -u * 0.3);
      ctx.lineTo(0, -u * 0.3);
      ctx.moveTo(u * 0.2, -u * 0.4);
      ctx.lineTo(u * 0.6, 0);
      ctx.lineTo(u * 0.6, u * 0.5);
      break;
    case 'gear':
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.moveTo(Math.cos(a) * u * 0.6, Math.sin(a) * u * 0.6);
        ctx.lineTo(Math.cos(a) * u * 0.95, Math.sin(a) * u * 0.95);
      }
      ctx.moveTo(u * 0.6, 0);
      ctx.arc(0, 0, u * 0.6, 0, Math.PI * 2);
      ctx.moveTo(u * 0.25, 0);
      ctx.arc(0, 0, u * 0.25, 0, Math.PI * 2);
      break;
    case 'calendar':
      roundRect(ctx, -u * 0.85, -u * 0.7, u * 1.7, u * 1.55, u * 0.15);
      ctx.moveTo(-u * 0.85, -u * 0.25);
      ctx.lineTo(u * 0.85, -u * 0.25);
      ctx.moveTo(-u * 0.4, -u * 0.95);
      ctx.lineTo(-u * 0.4, -u * 0.5);
      ctx.moveTo(u * 0.4, -u * 0.95);
      ctx.lineTo(u * 0.4, -u * 0.5);
      break;
    case 'wifi':
      for (const r of [0.9, 0.6, 0.3]) {
        ctx.moveTo(Math.cos(Math.PI * 1.25) * u * r, u * 0.6 + Math.sin(Math.PI * 1.25) * u * r);
        ctx.arc(0, u * 0.6, u * r, Math.PI * 1.25, Math.PI * 1.75);
      }
      ctx.moveTo(u * 0.08, u * 0.6);
      ctx.arc(0, u * 0.6, u * 0.08, 0, Math.PI * 2);
      break;
    case 'pool':
      for (const yy of [0.1, 0.55]) {
        ctx.moveTo(-u, u * yy);
        for (let i = 0; i <= 4; i++) ctx.quadraticCurveTo(-u + (i + 0.5) * (u / 2.5), u * (yy - 0.2), -u + (i + 1) * (u / 2.5), u * yy);
      }
      ctx.moveTo(-u * 0.4, -u * 0.1);
      ctx.lineTo(-u * 0.4, -u * 0.9);
      ctx.moveTo(u * 0.3, -u * 0.1);
      ctx.lineTo(u * 0.3, -u * 0.9);
      break;
    case 'plate':
      ctx.arc(0, 0, u * 0.65, 0, Math.PI * 2);
      ctx.moveTo(u * 0.35, 0);
      ctx.arc(0, 0, u * 0.35, 0, Math.PI * 2);
      ctx.moveTo(-u * 0.95, -u * 0.7);
      ctx.lineTo(-u * 0.95, u * 0.7);
      ctx.moveTo(u * 0.95, -u * 0.7);
      ctx.lineTo(u * 0.95, u * 0.7);
      break;
    case 'bike':
      ctx.arc(-u * 0.55, u * 0.35, u * 0.35, 0, Math.PI * 2);
      ctx.moveTo(u * 0.9, u * 0.35);
      ctx.arc(u * 0.55, u * 0.35, u * 0.35, 0, Math.PI * 2);
      ctx.moveTo(-u * 0.55, u * 0.35);
      ctx.lineTo(-u * 0.1, -u * 0.3);
      ctx.lineTo(u * 0.35, -u * 0.3);
      ctx.lineTo(u * 0.55, u * 0.35);
      ctx.moveTo(u * 0.15, -u * 0.3);
      ctx.lineTo(u * 0.3, -u * 0.7);
      break;
    case 'star':
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? u * 0.42 : u * 0.95;
        if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      break;
    case 'heart':
      ctx.moveTo(0, u * 0.8);
      ctx.bezierCurveTo(-u * 1.2, -u * 0.1, -u * 0.6, -u * 1.0, 0, -u * 0.35);
      ctx.bezierCurveTo(u * 0.6, -u * 1.0, u * 1.2, -u * 0.1, 0, u * 0.8);
      break;
    case 'check':
      ctx.moveTo(-u * 0.6, 0);
      ctx.lineTo(-u * 0.15, u * 0.45);
      ctx.lineTo(u * 0.65, -u * 0.45);
      break;
    case 'cart':
      ctx.moveTo(-u, -u * 0.7);
      ctx.lineTo(-u * 0.65, -u * 0.7);
      ctx.lineTo(-u * 0.4, u * 0.35);
      ctx.lineTo(u * 0.7, u * 0.35);
      ctx.lineTo(u * 0.9, -u * 0.4);
      ctx.lineTo(-u * 0.55, -u * 0.4);
      ctx.moveTo(-u * 0.15, u * 0.72);
      ctx.arc(-u * 0.3, u * 0.72, u * 0.15, 0, Math.PI * 2);
      ctx.moveTo(u * 0.7, u * 0.72);
      ctx.arc(u * 0.55, u * 0.72, u * 0.15, 0, Math.PI * 2);
      break;
    case 'tag':
      ctx.moveTo(-u * 0.9, -u * 0.9);
      ctx.lineTo(0, -u * 0.9);
      ctx.lineTo(u * 0.9, 0);
      ctx.lineTo(0, u * 0.9);
      ctx.lineTo(-u * 0.9, 0);
      ctx.closePath();
      ctx.moveTo(-u * 0.3, -u * 0.45);
      ctx.arc(-u * 0.45, -u * 0.45, u * 0.15, 0, Math.PI * 2);
      break;
    case 'bolt':
      ctx.moveTo(u * 0.15, -u);
      ctx.lineTo(-u * 0.55, u * 0.1);
      ctx.lineTo(0, u * 0.1);
      ctx.lineTo(-u * 0.15, u);
      ctx.lineTo(u * 0.55, -u * 0.1);
      ctx.lineTo(0, -u * 0.1);
      ctx.closePath();
      break;
    case 'leaf':
      ctx.moveTo(-u * 0.8, u * 0.8);
      ctx.quadraticCurveTo(-u * 0.9, -u * 0.8, u * 0.85, -u * 0.85);
      ctx.quadraticCurveTo(u * 0.8, u * 0.9, -u * 0.8, u * 0.8);
      ctx.moveTo(-u * 0.8, u * 0.8);
      ctx.lineTo(u * 0.3, -u * 0.3);
      break;
    case 'drop':
      ctx.moveTo(0, -u * 0.95);
      ctx.bezierCurveTo(u * 0.3, -u * 0.45, u * 0.7, -u * 0.05, u * 0.7, u * 0.3);
      ctx.arc(0, u * 0.3, u * 0.7, 0, Math.PI);
      ctx.bezierCurveTo(-u * 0.7, -u * 0.05, -u * 0.3, -u * 0.45, 0, -u * 0.95);
      break;
    case 'shield':
      ctx.moveTo(0, -u * 0.95);
      ctx.lineTo(u * 0.8, -u * 0.6);
      ctx.quadraticCurveTo(u * 0.8, u * 0.55, 0, u * 0.95);
      ctx.quadraticCurveTo(-u * 0.8, u * 0.55, -u * 0.8, -u * 0.6);
      ctx.closePath();
      ctx.moveTo(-u * 0.3, 0);
      ctx.lineTo(-u * 0.05, u * 0.25);
      ctx.lineTo(u * 0.35, -u * 0.2);
      break;
    case 'sun':
      ctx.arc(0, 0, u * 0.42, 0, Math.PI * 2);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.moveTo(Math.cos(a) * u * 0.65, Math.sin(a) * u * 0.65);
        ctx.lineTo(Math.cos(a) * u * 0.95, Math.sin(a) * u * 0.95);
      }
      break;
    case 'download':
      ctx.moveTo(0, -u * 0.9);
      ctx.lineTo(0, u * 0.3);
      ctx.moveTo(-u * 0.45, -u * 0.15);
      ctx.lineTo(0, u * 0.3);
      ctx.lineTo(u * 0.45, -u * 0.15);
      ctx.moveTo(-u * 0.85, u * 0.5);
      ctx.lineTo(-u * 0.85, u * 0.85);
      ctx.lineTo(u * 0.85, u * 0.85);
      ctx.lineTo(u * 0.85, u * 0.5);
      break;
    case 'plus':
      ctx.moveTo(-u * 0.7, 0);
      ctx.lineTo(u * 0.7, 0);
      ctx.moveTo(0, -u * 0.7);
      ctx.lineTo(0, u * 0.7);
      break;
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * The closing card most ads share: logo or name, a call to action and up to
 * two contact lines, centred in `box`. `at` is when the card starts.
 */
export function endCard(
  ctx: CanvasRenderingContext2D,
  o: { box: Box; t: number; at: number; logo: CanvasImageSource | null | undefined; brand: string; cta: string; lines: string[]; ink: string; accent: string; big?: number },
) {
  const { box, t, at } = o;
  const cx = box.x + box.w / 2;
  const big = o.big ?? 1;
  const lp = ease.outBack(seg(t, at + 0.2, 0.7));
  let y = box.y + box.h * 0.3;
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(0.85 + 0.15 * lp, 0.85 + 0.15 * lp);
  brandMark(ctx, o.logo, o.brand, 0, 0, Math.min(box.w, 700), 170 * big, o.ink, 'center', Math.min(1, lp));
  ctx.restore();
  y += 150 * big;
  ctaPill(ctx, o.cta, cx, y, box.w, o.accent, ease.outBack(seg(t, at + 0.6, 0.6)), { align: 'center' });
  y += 120;
  o.lines.filter(Boolean).forEach((l, i) => {
    const p = ease.outCubic(seg(t, at + 0.9 + i * 0.15, 0.5));
    const para = paragraph(ctx, l, cx, y, box.w, 90, { max: 38, weight: 600, color: o.ink, align: 'center', alpha: p * 0.9, lineH: 1.2 });
    y += para.height + 16;
  });
}

/**
 * A product photo set on the scene with a soft floor shadow, fitted inside
 * `b`. With no photo yet, a plain stand-in shape in the accent colour, so the
 * thumbnail still reads as "your product goes here".
 */
export function productShot(ctx: CanvasRenderingContext2D, photo: CanvasImageSource | null | undefined, b: Box, tint: string, opts: { shadow?: boolean; alpha?: number } = {}) {
  if (b.w <= 2 || b.h <= 2) return;
  ctx.save();
  ctx.globalAlpha *= opts.alpha ?? 1;
  if (opts.shadow !== false) {
    const g = ctx.createRadialGradient(b.x + b.w / 2, b.y + b.h * 0.97, 0, b.x + b.w / 2, b.y + b.h * 0.97, b.w * 0.45);
    g.addColorStop(0, 'rgba(0,0,0,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(b.x + b.w / 2, b.y + b.h * 0.97);
    ctx.scale(1, 0.18);
    ctx.translate(-(b.x + b.w / 2), -(b.y + b.h * 0.97));
    ctx.fillStyle = g;
    ctx.fillRect(b.x - b.w * 0.1, b.y + b.h * 0.97 - b.w * 0.5, b.w * 1.2, b.w);
    ctx.restore();
  }
  if (photo) {
    contain(ctx, photo, b.x, b.y, b.w, b.h);
  } else {
    // Stand-in: a bottle-and-box pair, lit from the top left.
    const s = Math.min(b.w / 1.1, b.h);
    const cx = b.x + b.w / 2;
    const base = b.y + b.h * 0.95;
    const bw = s * 0.36;
    const bh = s * 0.82;
    const lg = ctx.createLinearGradient(cx - bw, 0, cx + bw, 0);
    lg.addColorStop(0, mix(tint, '#ffffff', 0.35));
    lg.addColorStop(0.5, tint);
    lg.addColorStop(1, mix(tint, '#000000', 0.35));
    roundRect(ctx, cx - s * 0.32 - bw / 2, base - bh, bw, bh, bw * 0.28);
    ctx.fillStyle = lg;
    ctx.fill();
    roundRect(ctx, cx - s * 0.32 - bw * 0.2, base - bh - s * 0.1, bw * 0.4, s * 0.12, s * 0.02);
    ctx.fillStyle = mix(tint, '#000000', 0.5);
    ctx.fill();
    roundRect(ctx, cx - s * 0.32 - bw * 0.36, base - bh * 0.62, bw * 0.72, bh * 0.3, s * 0.02);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
    const kw = s * 0.46;
    const kh = s * 0.56;
    roundRect(ctx, cx + s * 0.05, base - kh, kw, kh, s * 0.03);
    ctx.fillStyle = mix(tint, '#ffffff', 0.7);
    ctx.fill();
    roundRect(ctx, cx + s * 0.05, base - kh, kw, kh * 0.22, s * 0.03);
    ctx.fillStyle = tint;
    ctx.fill();
  }
  ctx.restore();
}

/** Ease in at `at`, ease out ending at `until`: 0..1..0 visibility. */
export const showFor = (t: number, at: number, until: number, fade = 0.45) =>
  Math.min(ease.outCubic(seg(t, at, fade)), 1 - ease.inCubic(seg(t, until - fade, fade)));

/** Split "Name — detail — more" on dashes. */
export const parts = (s: string) => s.split(/\s+(?:—|–|-|\|)\s+/).map((x) => x.trim());

/** Like mix(), but returns #rrggbb so the result can go into rgba() or onColor(). */
export function mixHex(a: string, b: string, p: number) {
  const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(mix(a, b, p));
  return m ? '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('') : a;
}

/**
 * A person's photo in a circle with a ring. With no photo yet, a plain
 * head-and-shoulders silhouette on the tint, so layouts still read.
 */
export function personCircle(ctx: CanvasRenderingContext2D, photo: CanvasImageSource | null | undefined, cx: number, cy: number, r: number, tint: string, ring: string, ringW = 8) {
  if (r <= 1) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (photo) {
    cover(ctx, photo, cx - r, cy - r, r * 2, r * 2);
  } else {
    const g = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    g.addColorStop(0, mix(tint, '#ffffff', 0.25));
    g.addColorStop(1, mix(tint, '#000000', 0.3));
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.18, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.78, r * 0.62, r * 0.5, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
  if (ringW > 0) {
    ctx.save();
    ctx.strokeStyle = ring;
    ctx.lineWidth = ringW;
    ctx.beginPath();
    ctx.arc(cx, cy, r + ringW / 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** Seconds as m:ss. */
export const clock = (s: number) => {
  const x = Math.max(0, Math.ceil(s));
  return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
};
