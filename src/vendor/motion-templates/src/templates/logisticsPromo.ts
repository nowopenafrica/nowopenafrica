import { type MotionTemplate, SIZE, ease, fitSize, footage, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lerpBox, lines, paragraph } from './videoKit.ts';
import { drawIcon, endCard, safeArea } from './adKit.ts';
import { truck } from './travelKit.ts';

// Logistics company promo: your truck livery drives in and brakes, then the
// cargo box opens out into a window on your footage. The headline, services
// stuck on as shipping labels one by one, the cities you cover, and an end
// card. Portrait, square and story.

export const logisticsPromo: MotionTemplate = {
  id: 'logistics-company-promo',
  name: 'Logistics Company Promo',
  description: 'A truck in your colours drives in and brakes, then its cargo box opens out into a window on your footage; the headline, your services stuck on as shipping labels one by one, the cities you cover, and an end card. For haulage, courier, freight, warehousing and moving companies. Portrait, square and story. Choose 15, 20 or 30 seconds.',
  deliverableId: 'digital.digital-campaign-advertising.animated-digital-campaign',
  alsoFits: ['social.linkedin.animated-business-promotion'],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1'), SIZE.vertical('social-story-9x16')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 6.5,
  fields: [
    ...clipFields('Footage of your trucks, riders or warehouse'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Company name', type: 'text', default: 'SwiftLine Logistics', maxLength: 32 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Your goods, moved safely and on time', maxLength: 60 },
    { key: 'services', label: 'Services (one per line, up to 4)', type: 'longtext', default: 'Interstate haulage\nWarehousing\nLast-mile delivery\nClearing and forwarding', maxLength: 160, help: 'Only services you offer today.' },
    { key: 'coverage', label: 'Where you operate', type: 'text', default: 'Lagos · Abuja · Port Harcourt · Kano', maxLength: 60 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Get a quote', maxLength: 26 },
    { key: 'contact', label: 'Phone or website', type: 'text', default: '0805 000 0000 · swiftline.example', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F2A900' },
    { key: 'background', label: 'Background', type: 'color', default: '#0F1A2B' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const sq = shape === 'square';
    const vert = shape === 'vertical';
    const S = safeArea(shape, w, h);
    const svc = lines(v.services, 4);
    const driveEnd = 1.5;
    const openAt = 1.7;
    const endAt = d - 3.6;
    const labelsAt = 3.6;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Where the footage ends up.
    const F: Box = sq ? { x: 0, y: 0, w, h: 500 } : { x: 0, y: 0, w, h: vert ? 900 : 640 };
    // The truck: drives in, brakes with a small rock.
    const ts = w * 0.78;
    const roadY = h * 0.42 + ts * 0.26;
    const drive = ease.outCubic(seg(t, 0, driveEnd));
    const tx = -ts + drive * ((w - ts) / 2 + ts);
    const rock = Math.sin(seg(t, driveEnd - 0.2, 0.6) * Math.PI * 2) * (1 - seg(t, driveEnd - 0.2, 0.6)) * 0.02;
    const open = ease.inOutCubic(seg(t, openAt, 1.0));

    // Road.
    ctx.fillStyle = mix(bg, '#000000', 0.25);
    ctx.fillRect(0, roadY, w, (1 - open) * 18);
    for (let x = ((-t * 600) % 160) * (1 - drive) - 40; x < w; x += 160) {
      ctx.fillStyle = rgba(ink, 0.25 * (1 - open));
      ctx.fillRect(x, roadY + 40, 80, 8);
    }

    // Truck (its cab slides away as the box opens).
    const u = ts / 100;
    const box0: Box = { x: tx, y: roadY - 7 * u - 44 * u, w: 66 * u, h: 40 * u };
    if (open < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - open;
      ctx.translate(open * w * 0.5, 0);
      ctx.translate(tx + ts / 2, roadY);
      ctx.rotate(rock);
      ctx.translate(-(tx + ts / 2), -roadY);
      truck(ctx, tx, roadY, ts, accent, mix(accent, '#000000', 0.3), -drive * 30);
      ctx.restore();
    }
    // Cargo box → footage window.
    const B = lerpBox(box0, F, open);
    ctx.save();
    roundRect(ctx, B.x, B.y, B.w, B.h, 3 * u * (1 - open));
    ctx.clip();
    if (open > 0) footage(ctx, img.clip, F.x, F.y, F.w, F.h, t, accent, 1.06 - 0.06 * seg(t, openAt, d));
    ctx.fillStyle = rgba(accent, 1 - open);
    ctx.fillRect(B.x, B.y, B.w, B.h);
    // Livery on the box: brand, fading as it opens.
    if (open < 1) {
      ctx.globalAlpha = 1 - open;
      brandMark(ctx, img.logo, v.brand, B.x + B.w / 2, B.y + B.h / 2, B.w * 0.8, B.h * 0.5, onColor(accent), 'center');
    }
    ctx.restore();
    // Footage edge stripe.
    if (open > 0) {
      ctx.fillStyle = accent;
      ctx.fillRect(0, B.y + B.h - 10 * open, w, 10 * open);
    }

    // Panel: brand, headline, labels, coverage.
    const P: Box = { x: S.x, y: F.y + F.h + (sq ? 30 : 50), w: S.w, h: (vert ? S.y + S.h : h - (sq ? 60 : 80)) - (F.y + F.h + (sq ? 30 : 50)) };
    const hp = ease.outCubic(seg(t, openAt + 0.6, 0.6));
    const fade = 1 - ease.inCubic(seg(t, endAt - 0.4, 0.4));
    if (t < endAt + 0.1) {
      ctx.save();
      ctx.globalAlpha = fade;
      brandMark(ctx, img.logo, v.brand, P.x, P.y + 24, P.w * 0.5, 48, accent, 'left', hp);
      const hd = paragraph(ctx, v.headline, P.x, P.y + 64, P.w, sq ? 130 : 170, { max: sq ? 56 : 66, weight: 900, color: ink, lineH: 1.05, alpha: hp });
      // Labels in a 2 × 2 grid, each stuck on with a slight tilt.
      const gy = P.y + 64 + hd.height + (sq ? 24 : 40);
      const cols = 2;
      const lw = (P.w - 24) / cols;
      const lh = sq ? 74 : 96;
      svc.forEach((s, i) => {
        const p = ease.outBack(seg(t, labelsAt + i * 0.45, 0.5));
        if (p <= 0.001) return;
        const c = i % cols;
        const r = Math.floor(i / cols);
        const x = P.x + c * (lw + 24);
        const y = gy + r * (lh + 18);
        ctx.save();
        ctx.translate(x + lw / 2, y + lh / 2);
        ctx.rotate((i % 2 ? 0.025 : -0.02) * Math.min(1, p));
        ctx.scale(1.3 - 0.3 * Math.min(1, p), 1.3 - 0.3 * Math.min(1, p));
        ctx.globalAlpha *= Math.min(1, p);
        roundRect(ctx, -lw / 2, -lh / 2, lw, lh, 8);
        ctx.fillStyle = '#FBFAF7';
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.fillRect(-lw / 2, -lh / 2, 16, lh);
        for (let b = 0; b < 9; b++) {
          ctx.fillStyle = 'rgba(20,20,25,0.7)';
          ctx.fillRect(lw / 2 - 70 + b * 6, -lh / 2 + 14, b % 3 ? 2 : 4, lh - 28);
        }
        text(ctx, s, -lw / 2 + 34, 2, { size: fitSize(ctx, s, lw - 130, sq ? 30 : 36, 800), weight: 800, color: '#15171c', align: 'left' });
        ctx.restore();
      });
      // Coverage.
      const rows = Math.ceil(svc.length / cols);
      const cy = gy + rows * (lh + 18) + (sq ? 30 : 50);
      const cp = ease.outCubic(seg(t, labelsAt + svc.length * 0.45 + 0.3, 0.6));
      ctx.save();
      ctx.globalAlpha *= cp;
      drawIcon(ctx, 'pin', P.x + 20, cy, 40, accent);
      ctx.restore();
      text(ctx, v.coverage, P.x + 56, cy + 2, { size: fitSize(ctx, v.coverage, P.w - 60, sq ? 34 : 40, 700), weight: 700, color: ink, align: 'left', alpha: cp });
      ctx.restore();
    }

    // End card over a panel that rises from the bottom.
    if (t >= endAt - 0.1) {
      const rp = ease.inOutCubic(seg(t, endAt - 0.1, 0.6));
      const top = F.y + F.h;
      ctx.fillStyle = bg;
      ctx.fillRect(0, top + (h - top) * (1 - rp), w, (h - top) * rp);
      endCard(ctx, { box: { x: S.x, y: top + 10, w: S.w, h: (vert ? S.y + S.h : h) - top - 20 }, t, at: endAt + 0.2, logo: img.logo, brand: v.brand, cta: v.cta, lines: [v.contact], ink, accent, big: sq ? 0.7 : 0.9 });
    }
  },
};
