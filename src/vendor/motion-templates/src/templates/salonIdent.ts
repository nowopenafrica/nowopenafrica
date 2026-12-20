import { type MotionTemplate, SERIF, SIZE, contain, ease, fitSize, mix, rgba, rng, seg, text } from '../engine.ts';
import { safeArea } from './adKit.ts';

// Beauty brand ident: a pair of scissors (or a comb, or a sparkle) glides
// across and snips a gold line; the line opens like a curtain to show the
// salon name in a serif, sparkles twinkle, and the services spread out
// letter-spaced beneath. A short sting for the start or end of your videos.
// Vertical reel, portrait and square.

function scissors(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, open: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.06;
  [-1, 1].forEach((side) => {
    ctx.save();
    ctx.rotate(side * open * 0.35);
    // Blade.
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(s * 0.9, side * s * 0.03);
    ctx.lineTo(0, side * s * 0.1);
    ctx.closePath();
    ctx.fill();
    // Handle ring.
    ctx.beginPath();
    ctx.ellipse(-s * 0.32, side * s * 0.16, s * 0.17, s * 0.11, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, side * s * 0.12);
    ctx.lineTo(0, side * s * 0.03);
    ctx.stroke();
    ctx.restore();
  });
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function comb(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.fillRect(-s * 0.5, -s * 0.16, s, s * 0.12);
  for (let i = 0; i < 14; i++) ctx.fillRect(-s * 0.48 + i * (s * 0.96) / 14, -s * 0.04, s * 0.03, s * (i < 5 ? 0.18 : 0.24));
  ctx.restore();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const r = i % 2 ? s * 0.16 : s * 0.5;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export const salonIdent: MotionTemplate = {
  id: 'beauty-brand-ident',
  name: 'Salon & Beauty Ident',
  description: 'A pair of scissors (or a comb, or a sparkle) glides across and snips a gold line; the line opens like a curtain to show your salon name in a serif, sparkles twinkle and your services spread out beneath. A short sting for the start or end of your videos. Vertical reel, portrait and square. Choose 5, 6 or 8 seconds.',
  deliverableId: 'lifestyle.beauty.beauty-brand-ident',
  alsoFits: [],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 6,
  durations: [5, 6, 8],
  loop: false,
  posterTime: 3.6,
  fields: [
    { key: 'logo', label: 'Logo (optional, replaces the name)', type: 'image' },
    { key: 'brand', label: 'Salon name', type: 'text', default: 'Glow Studio', maxLength: 30 },
    { key: 'tagline', label: 'Services or tagline', type: 'text', default: 'Hair · Nails · Lashes', maxLength: 40 },
    { key: 'motif', label: 'Motif', type: 'select', default: 'Scissors', options: ['Scissors', 'Comb', 'Sparkle'] },
    { key: 'accent', label: 'Accent (gold)', type: 'color', default: '#D8B26E' },
    { key: 'background', label: 'Background', type: 'color', default: '#140F12' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const k = d / 6;
    const cy = shape === 'vertical' ? h * 0.46 : h / 2;
    const ink = '#FFFFFF';

    const g = ctx.createRadialGradient(w / 2, cy, 0, w / 2, cy, Math.max(w, h) * 0.7);
    g.addColorStop(0, mix(bg, '#ffffff', 0.08));
    g.addColorStop(1, bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // The line draws across, then the motif snips it at the centre.
    const lineW = S.w * 0.9;
    const lx = w / 2 - lineW / 2;
    const lp = ease.inOutCubic(seg(t, 0.1, 0.9 * k));
    const cut = seg(t, 1.0 * k, 0.4);
    const open = ease.outCubic(seg(t, 1.4 * k, 0.9));
    const gapH = (shape === 'vertical' ? 300 : 260) * open;
    ctx.fillStyle = accent;
    if (cut < 1) ctx.fillRect(lx, cy - 2, lineW * lp, 4);
    else {
      // Two halves curl up and down, opening a window.
      [-1, 1].forEach((side) => {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.fillRect(lx, cy - 2 + (side * gapH) / 2, lineW, 4);
        ctx.restore();
      });
    }

    // Motif travelling along the line to the centre.
    const mp = ease.outCubic(seg(t, 0.3, 0.8 * k));
    const mx = lx + (w / 2 - lx) * mp;
    const ms = shape === 'vertical' ? 170 : 150;
    const leave = ease.inCubic(seg(t, 1.5 * k, 0.5));
    if (leave < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - leave;
      const my = cy - leave * 120;
      if (v.motif === 'Comb') comb(ctx, mx, my - ms * 0.1, ms, accent);
      else if (v.motif === 'Sparkle') sparkle(ctx, mx, my, ms * 0.8 * (1 + 0.15 * Math.sin(t * 12)), accent);
      else scissors(ctx, mx - ms * 0.45, my, ms, Math.abs(Math.sin(t * 9)) * (cut > 0 && cut < 1 ? 0 : 1), accent);
      ctx.restore();
    }

    // Name in the window.
    if (open > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, cy - gapH / 2 + 2, w, gapH - 4);
      ctx.clip();
      const np = ease.outCubic(seg(t, 1.6 * k, 0.8));
      const ny = cy + (1 - np) * 80;
      if (img.logo) contain(ctx, img.logo, w / 2 - S.w * 0.35, ny - gapH * 0.35, S.w * 0.7, gapH * 0.7);
      else text(ctx, v.brand, w / 2, ny, { size: fitSize(ctx, v.brand, S.w * 0.9, shape === 'vertical' ? 150 : 130, 400, SERIF), weight: 400, family: SERIF, color: ink, alpha: np });
      ctx.restore();
    }

    // Tagline spreads out beneath.
    const tp = ease.outCubic(seg(t, 2.4 * k, 0.9));
    const spacing = 2 + 10 * tp;
    text(ctx, v.tagline.toUpperCase(), w / 2, cy + gapH / 2 + 70, { size: fitSize(ctx, v.tagline.toUpperCase(), S.w * 0.8, shape === 'vertical' ? 40 : 34, 600), weight: 600, color: accent, alpha: tp, spacing });

    // Twinkles.
    const r = rng(5);
    for (let i = 0; i < 12; i++) {
      const x = w / 2 + (r() - 0.5) * S.w;
      const y = cy + (r() - 0.5) * gapH * 1.6;
      const ph = r() * 6;
      const at = 1.8 * k + r() * 2;
      const a = t > at ? Math.max(0, Math.sin((t - at) * 3 + ph)) : 0;
      if (a > 0.05) sparkle(ctx, x, y, 26 + r() * 20, rgba(accent, a * 0.9));
    }

    // Fade out at the end, so it cuts cleanly into the video.
    const fo = seg(t, d - 0.4, 0.4);
    if (fo > 0) {
      ctx.fillStyle = rgba(bg, fo);
      ctx.fillRect(0, 0, w, h);
    }
  },
};
