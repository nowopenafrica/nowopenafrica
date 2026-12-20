import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, mixHex, safeArea } from './adKit.ts';

// App launch: your screen recording plays inside a phone that swings in on a
// gradient, feature cards pop out beside it one by one, then the app icon,
// name and where to download it. Landscape, vertical and square.

/** A phone body with the clip on its screen. (cx, cy) is the centre. */
function phone(ctx: CanvasRenderingContext2D, clip: CanvasImageSource | null | undefined, cx: number, cy: number, ph: number, t: number, tint: string, rot: number) {
  const pw = ph * 0.49;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 30;
  roundRect(ctx, -pw / 2, -ph / 2, pw, ph, pw * 0.16);
  ctx.fillStyle = '#0D0D0F';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  const bez = pw * 0.04;
  const sb: Box = { x: -pw / 2 + bez, y: -ph / 2 + bez, w: pw - bez * 2, h: ph - bez * 2 };
  ctx.save();
  roundRect(ctx, sb.x, sb.y, sb.w, sb.h, pw * 0.13);
  ctx.clip();
  footage(ctx, clip, sb.x, sb.y, sb.w, sb.h, t, tint);
  ctx.restore();
  // Camera pill.
  roundRect(ctx, -pw * 0.14, -ph / 2 + bez * 2.2, pw * 0.28, bez * 2.2, bez * 1.1);
  ctx.fillStyle = '#0D0D0F';
  ctx.fill();
  // Glass sheen.
  const g = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.10)');
  g.addColorStop(0.45, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  roundRect(ctx, sb.x, sb.y, sb.w, sb.h, pw * 0.13);
  ctx.fill();
  ctx.restore();
}

export const appLaunch: MotionTemplate = {
  id: 'app-launch-ad',
  name: 'App Launch',
  description: 'Your screen recording plays inside a phone that swings in on a gradient, feature cards pop out beside it one by one, then the app icon, name and where to download it. For apps, fintech, delivery platforms and online services. Landscape, vertical and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'tech.app-and-software-motion.digital-platform-launch-video',
  alsoFits: ['tech.app-and-software-motion.mobile-screen-mockup-animation', 'tech.app-and-software-motion.software-promotional-video'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7,
  fields: [
    ...clipFields('Screen recording'),
    { key: 'logo', label: 'App icon', type: 'image', help: 'Square image. Leave empty to use the first letter of the name.' },
    { key: 'brand', label: 'App name', type: 'text', default: 'Kudi Wallet', maxLength: 24 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Send money home in seconds', maxLength: 50 },
    { key: 'features', label: 'Features (one per line, up to 3)', type: 'longtext', default: 'Pay bills and buy airtime\nSplit costs with friends\nSee every naira you spend', maxLength: 150 },
    { key: 'available', label: 'Where to get it', type: 'text', default: 'Available on Android and iPhone', maxLength: 50, help: 'Only list the stores your app is really in.' },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Download free', maxLength: 24 },
    { key: 'contact', label: 'Link', type: 'text', default: 'kudiwallet.app', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#22D3A6' },
    { key: 'background', label: 'Background', type: 'color', default: '#3A1C71' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const feats = lines(v.features, 3);
    const endAt = d - 4;
    const featAt = 2.4;
    const slot = (endAt - featAt - 0.5) / Math.max(1, feats.length);

    // Gradient with soft moving blobs.
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, bg);
    g.addColorStop(1, mixHex(bg, accent, 0.35));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const bx = w * (0.2 + 0.3 * i) + Math.sin(t * 0.4 + i * 2) * 120;
      const by = h * (0.3 + 0.2 * (i % 2)) + Math.cos(t * 0.3 + i) * 100;
      const rg = ctx.createRadialGradient(bx, by, 0, bx, by, Math.max(w, h) * 0.35);
      rg.addColorStop(0, rgba(i === 1 ? accent : '#FFFFFF', 0.14));
      rg.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }

    // Phone swings in, then moves aside for the end card.
    const pin = ease.outBack(seg(t, 0.2, 1));
    const out = ease.inOutCubic(seg(t, endAt, 0.8));
    const ph = land ? 900 : vert ? 900 : 760;
    const px0 = land ? 1300 : vert ? w / 2 + 120 : w * 0.66;
    const py = land ? h / 2 + 20 : vert ? S.y + 750 : h / 2 + 60;
    const px = px0 + (1 - pin) * 500 + out * 900;
    phone(ctx, img.clip, px, py + Math.sin(t * 1.2) * 8, ph, t, accent, (1 - pin) * 0.4 - 0.04 + out * 0.3);

    // Headline.
    const hp = ease.outCubic(seg(t, 0.6, 0.6)) * (1 - out);
    const hx = land ? 140 : S.x;
    const hw = land ? 820 : vert ? S.w : 450;
    brandMark(ctx, null, v.brand, hx, land ? 170 : S.y + 30, 400, 56, accent, 'left', hp);
    const hd = paragraph(ctx, v.headline, hx, land ? 220 : S.y + 80, hw, land ? 280 : vert ? 380 : 300, { max: land ? 88 : vert ? 76 : 62, weight: 900, color: ink, alpha: hp, lineH: 1.03 });

    // Feature cards beside the phone.
    const fy0 = (land ? 220 : S.y + 80) + hd.height + (land ? 60 : 50);
    feats.forEach((f, i) => {
      const p = ease.outBack(seg(t, featAt + i * slot, 0.55)) * (1 - out);
      if (p <= 0) return;
      const cw = land ? 760 : 520;
      const chh = land ? 110 : vert ? 120 : 96;
      const cy = fy0 + i * (chh + 24);
      ctx.save();
      ctx.translate(hx + cw / 2, cy + chh / 2);
      ctx.scale(p, p);
      roundRect(ctx, -cw / 2, -chh / 2, cw, chh, 24);
      // Nearly solid so the text reads where a card overlaps the phone.
      ctx.fillStyle = rgba(mixHex(bg, '#FFFFFF', 0.14), 0.94);
      ctx.fill();
      ctx.strokeStyle = rgba('#FFFFFF', 0.25);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-cw / 2 + chh / 2, 0, chh * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      drawIcon(ctx, 'check', -cw / 2 + chh / 2, 1, chh * 0.34, onColor(accent));
      ctx.restore();
      const fs = fitSize(ctx, f, cw - chh - 40, land ? 40 : vert ? 40 : 32, 700);
      text(ctx, f, hx + chh + 10, cy + chh / 2 + 2, { size: fs, weight: 700, color: ink, align: 'left', alpha: Math.min(1, p) });
    });

    // End card: app icon, name, availability, button.
    if (out > 0) {
      const cx = w / 2;
      const cy = land ? h / 2 - 120 : S.y + S.h * 0.32;
      const ip = ease.outBack(seg(t, endAt + 0.4, 0.6));
      const is = 220;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(ip, ip);
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 16;
      roundRect(ctx, -is / 2, -is / 2, is, is, is * 0.23);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      if (img.logo) {
        ctx.save();
        roundRect(ctx, -is / 2, -is / 2, is, is, is * 0.23);
        ctx.clip();
        ctx.drawImage(img.logo, -is / 2, -is / 2, is, is);
        ctx.restore();
      } else text(ctx, (v.brand.trim()[0] ?? '').toUpperCase(), 0, 6, { size: 130, weight: 900, color: onColor(accent) });
      ctx.restore();
      const tp = ease.outCubic(seg(t, endAt + 0.8, 0.5));
      text(ctx, v.brand, cx, cy + 190, { size: fitSize(ctx, v.brand, S.w, 80, 900), weight: 900, color: ink, alpha: tp });
      text(ctx, v.available, cx, cy + 260, { size: fitSize(ctx, v.available, S.w, 38, 600), weight: 600, color: ink, alpha: tp * 0.85 });
      ctaPill(ctx, v.cta, cx, cy + 380, S.w, accent, ease.outBack(seg(t, endAt + 1.1, 0.5)), { align: 'center' });
      text(ctx, v.contact, cx, cy + 485, { size: fitSize(ctx, v.contact, S.w - 60, 36, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 1.4, 0.5)) });
    }
  },
};
