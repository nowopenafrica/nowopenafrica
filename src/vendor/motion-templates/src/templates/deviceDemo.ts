import { type MotionTemplate, type Shape, ease, fitSize, footage, font, lerp, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, FOUR_SIZES, clipFields, paragraph } from './videoKit.ts';

// A screen recording playing inside a phone, with the app's name, a headline,
// feature points and a download call to action arranged around it.
interface Layout {
  phone: Box;
  head: Box;
  feats: Box | null; // null: features cycle one at a time in a pill
  pill: { x: number; y: number };
  cta: { x: number; y: number; align: 'center' | 'left' };
  headAlign: CanvasTextAlign;
}

const LAYOUT: Record<Shape, () => Layout> = {
  vertical: () => ({ phone: { x: 325, y: 480, w: 430, h: 860 }, head: { x: 90, y: 250, w: 900, h: 210 }, feats: null, pill: { x: 540, y: 1410 }, cta: { x: 540, y: 1400, align: 'center' }, headAlign: 'center' }),
  portrait: () => ({ phone: { x: 80, y: 260, w: 440, h: 880 }, head: { x: 80, y: 60, w: 920, h: 170 }, feats: { x: 580, y: 330, w: 440, h: 700 }, pill: { x: 0, y: 0 }, cta: { x: 580, y: 1230, align: 'left' }, headAlign: 'left' }),
  square: () => ({ phone: { x: 100, y: 270, w: 370, h: 740 }, head: { x: 90, y: 60, w: 900, h: 190 }, feats: { x: 540, y: 320, w: 470, h: 480 }, pill: { x: 0, y: 0 }, cta: { x: 540, y: 900, align: 'left' }, headAlign: 'left' }),
  landscape: () => ({ phone: { x: 1240, y: 70, w: 470, h: 940 }, head: { x: 120, y: 200, w: 940, h: 260 }, feats: { x: 120, y: 520, w: 940, h: 330 }, pill: { x: 0, y: 0 }, cta: { x: 120, y: 930, align: 'left' }, headAlign: 'left' }),
};

function phone(ctx: CanvasRenderingContext2D, b: Box, clip: CanvasImageSource | null | undefined, t: number, tint: string) {
  const r = b.w * 0.14;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 24;
  roundRect(ctx, b.x, b.y, b.w, b.h, r);
  ctx.fillStyle = '#0E0E12';
  ctx.fill();
  ctx.restore();
  const m = b.w * 0.035;
  ctx.save();
  roundRect(ctx, b.x + m, b.y + m, b.w - 2 * m, b.h - 2 * m, r - m);
  ctx.clip();
  footage(ctx, clip, b.x + m, b.y + m, b.w - 2 * m, b.h - 2 * m, t, tint);
  ctx.restore();
  // Camera island.
  roundRect(ctx, b.x + b.w / 2 - b.w * 0.14, b.y + m + 12, b.w * 0.28, b.w * 0.07, b.w * 0.035);
  ctx.fillStyle = '#0E0E12';
  ctx.fill();
}

export const deviceDemo: MotionTemplate = {
  id: 'app-demo-video',
  name: 'App Demo in a Phone',
  description: 'Your screen recording plays inside a phone while the app name, headline, features and download button build around it. Four layouts: 9:16, 4:5, 1:1 and 16:9. 15, 20 or 30 seconds.',
  deliverableId: 'tech.app-and-software-motion.app-feature-demonstration',
  alsoFits: [
    'tech.app-and-software-motion.app-promotional-video',
    'tech.app-and-software-motion.ui-ux-demonstration',
    'product.product-advertising.product-demonstration',
    'digital.digital-campaign-advertising.app-download-advertisement',
  ],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'social-landscape-16x9'),
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 8,
  fields: [
    ...clipFields('Screen recording (portrait works best)'),
    { key: 'app', label: 'App name', type: 'text', default: 'PayLink', maxLength: 24 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Get paid by any bank or mobile money in seconds', maxLength: 70 },
    { key: 'features', label: 'Features (one per line, up to 3)', type: 'longtext', default: 'Share one payment link\nM-Pesa, MTN MoMo and cards\nInstant receipts on WhatsApp' },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Download free', maxLength: 30 },
    { key: 'stores', label: 'Line under the button', type: 'text', default: 'Google Play · App Store', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#3B5BFD' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#EEF1FF' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const L = LAYOUT[shape]();
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Big accent circle behind the phone.
    const P = L.phone;
    const gp = ease.outCubic(seg(t, 0, 1));
    ctx.fillStyle = rgba(accent, 0.18);
    ctx.beginPath();
    ctx.arc(P.x + P.w / 2, P.y + P.h * 0.45, P.h * 0.48 * gp, 0, Math.PI * 2);
    ctx.fill();

    // Phone rises in, then floats gently.
    const pp = ease.outCubic(seg(t, 0.3, 1.0));
    const fy = Math.sin(t * 1.2) * 8;
    phone(ctx, { ...P, y: lerp(h + 40, P.y, pp) + fy }, img.clip, t, accent);

    // App name + headline.
    const H = L.head;
    const ap = ease.outCubic(seg(t, 0.6, 0.6));
    const ax = L.headAlign === 'center' ? H.x + H.w / 2 : H.x;
    text(ctx, v.app.toUpperCase(), ax, H.y + 20, { size: 38, weight: 900, color: accent, align: L.headAlign, alpha: ap, spacing: 6 });
    paragraph(ctx, v.headline, ax, H.y + 60 + (1 - ap) * 20, H.w, H.h - 60, { max: shape === 'landscape' ? 84 : 66, weight: 900, color: ink, align: L.headAlign, alpha: ap, lineH: 1.08 });

    const feats = v.features.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 3);
    const ctaAt = d - 4;
    if (L.feats) {
      // Features stacked beside the phone, ticked in one by one.
      const F = L.feats;
      const rowH = Math.min(150, F.h / 3);
      feats.forEach((ft, i) => {
        const p = ease.outBack(seg(t, 2 + i * 0.8, 0.6));
        if (p <= 0) return;
        const y = F.y + i * rowH;
        ctx.save();
        ctx.translate(F.x, y);
        ctx.scale(p, p);
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(26, 26, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = onColor(accent);
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(15, 27);
        ctx.lineTo(23, 35);
        ctx.lineTo(38, 18);
        ctx.stroke();
        ctx.restore();
        paragraph(ctx, ft, F.x + 76, y + 4, F.w - 76, rowH - 20, { max: shape === 'landscape' ? 46 : 40, weight: 700, color: ink, alpha: seg(t, 2 + i * 0.8, 0.3) });
      });
    } else {
      // Vertical: features take turns in a pill under the phone.
      const span = Math.max(1, (ctaAt - 2) / Math.max(1, feats.length));
      const i = Math.floor((t - 2) / span);
      if (t >= 2 && t < ctaAt && feats[i]) {
        const local = t - 2 - i * span;
        const p = Math.min(ease.outBack(seg(local, 0, 0.5)), 1 - seg(local, span - 0.3, 0.3));
        const fs = fitSize(ctx, feats[i], 840, 44, 800);
        ctx.font = font(fs, 800);
        const pw = Math.min(940, ctx.measureText(feats[i]).width + 90);
        ctx.save();
        ctx.translate(L.pill.x, L.pill.y);
        ctx.scale(p, p);
        roundRect(ctx, -pw / 2, -50, pw, 100, 50);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        text(ctx, feats[i], 0, 2, { size: fs, weight: 800, color: '#111111' });
        ctx.restore();
      }
    }

    // Call to action.
    const cp = ease.outBack(seg(t, ctaAt, 0.6));
    if (cp > 0) {
      const cs = fitSize(ctx, v.cta, 460, 48, 900);
      ctx.font = font(cs, 900);
      const bw = Math.max(360, ctx.measureText(v.cta).width + 100);
      const bx = L.cta.align === 'center' ? L.cta.x - bw / 2 : L.cta.x;
      ctx.save();
      ctx.translate(bx + bw / 2, L.cta.y);
      ctx.scale(cp, cp);
      roundRect(ctx, -bw / 2, -50, bw, 100, 22);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.cta, 0, 2, { size: cs, weight: 900, color: onColor(accent) });
      ctx.restore();
      const sx = L.cta.align === 'center' ? L.cta.x : bx;
      text(ctx, v.stores, sx, L.cta.y + 84, { size: 32, weight: 600, color: ink, align: L.cta.align === 'center' ? 'center' : 'left', alpha: ease.outCubic(seg(t, ctaAt + 0.4, 0.5)) * 0.75 });
    }
  },
};
