import { type MotionTemplate, SIZE, ease, fitSize, footage, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, mixHex, safeArea } from './adKit.ts';

// Clinic services promo: your footage under a curved edge with a medical
// cross badge, the clinic name and promise, then a grid of service chips that
// tick in one by one, opening hours and the emergency line, ending on a
// booking card. Portrait, vertical story and square.

/** A rounded medical cross centred at (x, y), s pixels across. */
export function medCross(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  const a = s * 0.34;
  ctx.fillStyle = color;
  roundRect(ctx, x - a / 2, y - s / 2, a, s, a * 0.25);
  ctx.fill();
  roundRect(ctx, x - s / 2, y - a / 2, s, a, a * 0.25);
  ctx.fill();
}

export const clinicServices: MotionTemplate = {
  id: 'clinic-services-promo',
  name: 'Clinic Services Promo',
  description: 'Your clinic footage under a curved edge with a medical cross badge, the clinic name and promise, then a grid of services that tick in one by one, opening hours and the emergency line, ending on a booking card. For clinics, hospitals, labs, dental and eye centres and pharmacies. Portrait, vertical story and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'social.instagram.feed.animated-promotional-post',
  alsoFits: ['social.facebook.animated-facebook-feed-post'],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 8,
  fields: [
    ...clipFields('Footage of your clinic'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Clinic name', type: 'text', default: 'Riverside Family Clinic', maxLength: 40 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Care for every member of your family', maxLength: 60 },
    {
      key: 'services',
      label: 'Services (one per line, up to 6)',
      type: 'longtext',
      default: 'General consultation\nChildren’s health\nAntenatal care\nLaboratory tests\nDental care\nPharmacy',
      maxLength: 240,
      help: 'List only services your clinic offers today.',
    },
    { key: 'hours', label: 'Opening hours', type: 'text', default: 'Mon – Sat, 8am – 8pm', maxLength: 40 },
    { key: 'emergency', label: 'Emergency line (optional)', type: 'text', default: 'Emergencies: 0803 000 0000', maxLength: 40, help: 'Only if you answer this line around the clock.' },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book an appointment', maxLength: 30 },
    { key: 'contact', label: 'Phone and address', type: 'text', default: '0803 000 0001 · 12 Allen Avenue, Ikeja', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#0E9F8E' },
    { key: 'background', label: 'Background', type: 'color', default: '#F3F8FA' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const sq = shape === 'square';
    const vert = shape === 'vertical';
    const S = safeArea(shape, w, h);
    const list = lines(v.services, 6);
    const endAt = d - 3.6;
    const listAt = 2.2;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Footage under a curved edge (bottom edge in tall sizes, right edge in square).
    const fb: Box = sq ? { x: 0, y: 0, w: 450, h } : { x: 0, y: 0, w, h: vert ? 640 : 540 };
    const fp = ease.outCubic(seg(t, 0, 0.9));
    const bulge = 70;
    ctx.save();
    ctx.beginPath();
    if (sq) {
      const edge = fb.w * (0.6 + 0.4 * fp);
      ctx.moveTo(0, 0);
      ctx.lineTo(edge - bulge, 0);
      ctx.quadraticCurveTo(edge + bulge, h / 2, edge - bulge, h);
      ctx.lineTo(0, h);
    } else {
      const edge = fb.h * (0.6 + 0.4 * fp);
      ctx.moveTo(0, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, edge - bulge);
      ctx.quadraticCurveTo(w / 2, edge + bulge, 0, edge - bulge);
    }
    ctx.closePath();
    ctx.clip();
    footage(ctx, img.clip, fb.x, fb.y, fb.w + (sq ? bulge : 0), fb.h + (sq ? 0 : bulge), t, accent, 1.08 - 0.06 * seg(t, 0, d));
    ctx.fillStyle = rgba(accent, 0.12);
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // Cross badge where the curve is deepest.
    const bp = ease.outBack(seg(t, 0.5, 0.6));
    const bx = sq ? fb.w + bulge * 0.1 : w / 2;
    const by = sq ? h / 2 - 330 : fb.h + bulge * 0.05;
    if (bp > 0) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(bp, bp);
      ctx.beginPath();
      ctx.arc(0, 0, 64, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.shadowColor = 'rgba(0,0,0,0.18)';
      ctx.shadowBlur = 24;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 8;
      ctx.strokeStyle = bg;
      ctx.stroke();
      medCross(ctx, 0, 0, 62, onColor(accent));
      ctx.restore();
    }

    // Text column.
    const T: Box = sq ? { x: fb.w + 110, y: S.y + 40, w: S.x + S.w - fb.w - 110, h: S.h - 40 } : { x: S.x, y: fb.h + 110, w: S.w, h: S.y + S.h - fb.h - 110 };
    const toEnd = ease.inOutCubic(seg(t, endAt, 0.6));
    const hp = ease.outCubic(seg(t, 0.7, 0.7)) * (1 - toEnd);
    const al: 'left' | 'center' = sq ? 'left' : 'center';
    const ax = sq ? T.x : w / 2;
    brandMark(ctx, img.logo, v.brand, ax, T.y + 20, T.w, vert ? 60 : 48, accent, al, hp);
    const head = paragraph(ctx, v.headline, ax, T.y + (vert ? 70 : 58) + (1 - hp) * 20, T.w, vert ? 170 : sq ? 160 : 120, { max: vert ? 68 : sq ? 50 : 54, weight: 800, color: ink, align: al, alpha: hp, lineH: 1.08 });

    // Service chips: two columns in tall sizes, one in square.
    const cols = sq ? 1 : 2;
    const gy = T.y + (vert ? 70 : 58) + head.height + (vert ? 60 : 36);
    const rowsN = Math.ceil(Math.max(1, list.length) / cols);
    const gap = vert ? 22 : 16;
    const footH = vert ? 150 : sq ? 120 : 100;
    const chipH = Math.min(vert ? 104 : 80, (T.y + T.h - footH - gy - gap * (rowsN - 1)) / rowsN);
    const chipW = (T.w - gap * (cols - 1)) / cols;
    list.forEach((s, i) => {
      const p = ease.outBack(seg(t, listAt + i * 0.35, 0.5)) * (1 - toEnd);
      if (p <= 0) return;
      const cx = T.x + (i % cols) * (chipW + gap);
      const cy = gy + Math.floor(i / cols) * (chipH + gap);
      ctx.save();
      ctx.globalAlpha = Math.min(1, p);
      ctx.translate(cx + chipW / 2, cy + chipH / 2);
      ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
      roundRect(ctx, -chipW / 2, -chipH / 2, chipW, chipH, chipH / 2);
      ctx.fillStyle = mix(bg, accent, 0.1);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-chipW / 2 + chipH / 2, 0, chipH * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      drawIcon(ctx, 'check', -chipW / 2 + chipH / 2, 0, chipH * 0.34, onColor(accent));
      const fs = fitSize(ctx, s, chipW - chipH - 30, vert ? 36 : 28, 700);
      text(ctx, s, -chipW / 2 + chipH + 4, 2, { size: fs, weight: 700, color: ink, align: 'left' });
      ctx.restore();
    });

    // Hours and the emergency line.
    const fpp = ease.outCubic(seg(t, listAt + list.length * 0.35 + 0.3, 0.6)) * (1 - toEnd);
    const fy = T.y + T.h - footH + 30;
    if (fpp > 0) {
      ctx.save();
      ctx.globalAlpha = fpp;
      const iconS = vert ? 44 : 34;
      const fs = vert ? 34 : 26;
      const rowX = sq ? T.x : S.x;
      const rowW = sq ? T.w : S.w;
      drawIcon(ctx, 'clock', rowX + iconS / 2, fy, iconS, accent);
      text(ctx, v.hours, rowX + iconS + 16, fy, { size: fitSize(ctx, v.hours, (sq ? rowW : rowW / 2) - iconS - 30, fs, 700), weight: 700, color: ink, align: 'left' });
      if (v.emergency) {
        const ex = sq ? rowX : rowX + rowW / 2 + 10;
        const ey = sq ? fy + iconS + 20 : fy;
        drawIcon(ctx, 'phone', ex + iconS / 2, ey, iconS, '#D64545');
        text(ctx, v.emergency, ex + iconS + 16, ey, { size: fitSize(ctx, v.emergency, (sq ? rowW : rowW / 2) - iconS - 30, fs, 800), weight: 800, color: '#D64545', align: 'left' });
      }
      ctx.restore();
    }

    // Booking card rises over the text column.
    const ep = ease.outCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      const card: Box = sq ? { x: fb.w + 70, y: S.y + 60, w: S.x + S.w - fb.w - 50, h: S.h - 120 } : { x: S.x, y: fb.h + 90, w: S.w, h: S.y + S.h - fb.h - 90 };
      ctx.save();
      ctx.globalAlpha = ep;
      ctx.translate(0, (1 - ep) * 80);
      roundRect(ctx, card.x, card.y, card.w, card.h, 36);
      ctx.fillStyle = accent;
      ctx.fill();
      const on = onColor(accent);
      const cx = card.x + card.w / 2;
      medCross(ctx, cx, card.y + card.h * 0.2, vert ? 90 : 64, rgba(on, 0.9));
      brandMark(ctx, img.logo, v.brand, cx, card.y + card.h * 0.38, card.w - 80, vert ? 70 : 54, on, 'center', 1);
      const cp = ease.outBack(seg(t, endAt + 0.5, 0.6));
      ctaPill(ctx, v.cta, cx, card.y + card.h * 0.58, card.w - 80, mixHex(bg, '#ffffff', 0.4), cp, { align: 'center', size: vert ? 46 : 36, height: vert ? 110 : 84 });
      const tp = ease.outCubic(seg(t, endAt + 0.9, 0.5));
      paragraph(ctx, v.contact, cx, card.y + card.h * 0.72, card.w - 80, card.h * 0.24, { max: vert ? 40 : 30, weight: 600, color: on, align: 'center', alpha: tp, lineH: 1.2 });
      ctx.restore();
    }
  },
};
