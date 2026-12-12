import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, safeArea } from './adKit.ts';

// School admissions ad: an "Admissions open" ribbon over your campus footage,
// three reasons to choose the school ticked off on a notebook card, an open
// day calendar tile, then how to apply. Landscape 16:9 and square 1:1.

export const schoolAdmissions: MotionTemplate = {
  id: 'school-admissions-ad',
  name: 'School Admissions Ad',
  description: 'An "Admissions open" ribbon over your campus footage, three reasons to choose your school, an open day calendar tile, then how to apply. For nurseries, schools, colleges and training centres. Landscape and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'education.education.school-promotional-video',
  alsoFits: ['education.education.university-promotional-video', 'education.education.online-course-promotion'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7,
  fields: [
    ...clipFields('Your campus footage'),
    { key: 'logo', label: 'School crest or logo (optional)', type: 'image' },
    { key: 'brand', label: 'School name', type: 'text', default: 'Greenfield Academy', maxLength: 40 },
    { key: 'ribbon', label: 'Ribbon', type: 'text', default: 'Admissions open 2026/27', maxLength: 32 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Where curious minds grow', maxLength: 50 },
    { key: 'reasons', label: 'Reasons to choose you (one per line, up to 3)', type: 'longtext', default: 'Small classes, 20 pupils at most\nCoding, robotics and music for every child\nSafe school bus across Abuja', maxLength: 200 },
    { key: 'levels', label: 'Levels', type: 'text', default: 'Nursery · Primary · Secondary', maxLength: 50 },
    { key: 'openDay', label: 'Open day date (optional, e.g. 14 MAR)', type: 'text', default: '14 MAR', maxLength: 8 },
    { key: 'openDayLine', label: 'Open day line', type: 'text', default: 'Open day, 10am – 2pm', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Apply now', maxLength: 30 },
    { key: 'contact', label: 'Website or phone', type: 'text', default: 'greenfield.edu.ng · 0809 000 0000', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFB703' },
    { key: 'background', label: 'School colour', type: 'color', default: '#023E8A' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const sq = shape === 'square';
    const S = safeArea(shape, w, h);
    const ink = onColor(bg);
    const reasons = lines(v.reasons, 3);
    const endAt = d - 4.5;
    const rAt = 3.2;
    const rEach = Math.min(1.5, (endAt - rAt - 2.2) / Math.max(1, reasons.length));
    const dayAt = rAt + reasons.length * rEach + 0.2;
    const out = 1 - ease.inOutCubic(seg(t, endAt, 0.6));

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Footage: right side (landscape) or top (square), behind a soft edge.
    const clip = sq ? { x: 0, y: 0, w, h: 470 } : { x: 760, y: 0, w: w - 760, h };
    footage(ctx, img.clip, clip.x, clip.y, clip.w, clip.h, t, accent, 1.08 - 0.06 * seg(t, 0, d));
    const g = sq ? ctx.createLinearGradient(0, clip.h - 200, 0, clip.h) : ctx.createLinearGradient(clip.x, 0, clip.x + 260, 0);
    g.addColorStop(0, sq ? rgba(bg, 0) : bg);
    g.addColorStop(1, sq ? bg : rgba(bg, 0));
    ctx.fillStyle = g;
    if (sq) ctx.fillRect(0, clip.h - 200, w, 200);
    else ctx.fillRect(clip.x, 0, 260, h);

    // Ribbon across the corner of the footage.
    const rp = ease.outBack(seg(t, 0.4, 0.7)) * out;
    if (rp > 0) {
      ctx.save();
      ctx.translate(sq ? w - 30 : w - 40, sq ? 70 : 90);
      ctx.scale(rp, rp);
      const size = fitSize(ctx, v.ribbon.toUpperCase(), sq ? 620 : 760, 40, 900);
      ctx.font = font(size, 900);
      const rw = ctx.measureText(v.ribbon.toUpperCase()).width + 80;
      ctx.beginPath();
      ctx.moveTo(-rw, -44);
      ctx.lineTo(0, -44);
      ctx.lineTo(0, 44);
      ctx.lineTo(-rw, 44);
      ctx.lineTo(-rw + 30, 0);
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.ribbon.toUpperCase(), -rw / 2 + 12, 2, { size, weight: 900, color: onColor(accent), spacing: 2 });
      ctx.restore();
    }

    // School name, headline, levels.
    const X = S.x;
    const TW = sq ? S.w : 600;
    const top = sq ? 500 : 160;
    brandMark(ctx, img.logo, v.brand, X, top, sq ? 360 : 400, sq ? 70 : 90, ink, 'left', ease.outCubic(seg(t, 0.2, 0.5)) * out);
    const hp = ease.outCubic(seg(t, 0.7, 0.7)) * out;
    const head = paragraph(ctx, v.headline, X, top + (sq ? 60 : 80) + (1 - hp) * 20, TW, sq ? 140 : 220, { max: sq ? 60 : 76, weight: 900, color: ink, alpha: hp, lineH: 1.04 });
    text(ctx, v.levels, X, top + (sq ? 90 : 120) + head.height, { size: fitSize(ctx, v.levels, TW, 32, 700), weight: 700, color: accent, align: 'left', alpha: ease.outCubic(seg(t, 1.2, 0.5)) * out });

    // Reasons on a notebook-style card, each ticked off.
    const cardY = top + (sq ? 130 : 180) + head.height;
    const cardH = sq ? h - cardY - 60 : 380;
    const cp = ease.outCubic(seg(t, rAt - 0.4, 0.5)) * out;
    if (cp > 0 && reasons.length) {
      ctx.save();
      ctx.globalAlpha = cp;
      roundRect(ctx, X, cardY, TW, cardH, 20);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = rgba('#5B8DEF', 0.25);
      ctx.lineWidth = 2;
      const rowH = (cardH - 40) / reasons.length;
      for (let i = 1; i < reasons.length; i++) {
        ctx.beginPath();
        ctx.moveTo(X + 20, cardY + 20 + rowH * i);
        ctx.lineTo(X + TW - 20, cardY + 20 + rowH * i);
        ctx.stroke();
      }
      ctx.fillStyle = rgba('#E63946', 0.5);
      ctx.fillRect(X + 80, cardY + 10, 3, cardH - 20);
      ctx.restore();
      reasons.forEach((r, i) => {
        const p = ease.outCubic(seg(t, rAt + i * rEach, 0.5)) * out;
        if (p <= 0) return;
        const y = cardY + 20 + rowH * (i + 0.5);
        ctx.save();
        ctx.globalAlpha = p;
        drawIcon(ctx, 'check', X + 42, y, 36, '#1B9C59');
        ctx.restore();
        paragraph(ctx, r, X + 110, y - Math.min(30, rowH * 0.3), TW - 140, rowH - 10, { max: sq ? 30 : 32, weight: 600, color: '#1A1A1A', alpha: p, lineH: 1.15 });
      });
    }

    // Open day calendar tile.
    const dp = ease.outBack(seg(t, dayAt, 0.6)) * out;
    if (v.openDay && dp > 0) {
      const [day, mon] = v.openDay.trim().split(/\s+/);
      const tx = sq ? 80 : w - 400;
      const ty = sq ? 100 : 600;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(0.05);
      ctx.scale(dp, dp);
      roundRect(ctx, 0, 0, 220, 240, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.save();
      roundRect(ctx, 0, 0, 220, 70, 22);
      ctx.clip();
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 220, 70);
      ctx.restore();
      text(ctx, (mon ?? '').toUpperCase(), 110, 38, { size: 34, weight: 900, color: onColor(accent), spacing: 3 });
      text(ctx, day ?? '', 110, 150, { size: fitSize(ctx, day ?? '', 180, 100, 900), weight: 900, color: '#1A1A1A' });
      ctx.restore();
      text(ctx, v.openDayLine, tx + 110, ty + 290, { size: fitSize(ctx, v.openDayLine, sq ? 300 : 420, 34, 800), weight: 800, color: '#FFFFFF', alpha: Math.min(1, dp) });
    }

    // Apply card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      ctx.fillStyle = rgba(bg, ep);
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = sq ? 300 : 300;
      const bp = ease.outCubic(seg(t, endAt + 0.3, 0.6));
      brandMark(ctx, img.logo, v.brand, cx, cy, sq ? 800 : 900, 170, ink, 'center', bp);
      text(ctx, v.ribbon, cx, cy + 160, { size: fitSize(ctx, v.ribbon, sq ? 900 : 1300, 52, 800), weight: 800, color: accent, alpha: bp });
      ctaPill(ctx, v.cta, cx, cy + 300, sq ? 800 : 700, accent, ease.outBack(seg(t, endAt + 0.8, 0.6)), { align: 'center' });
      text(ctx, v.contact, cx, cy + 420, { size: fitSize(ctx, v.contact, sq ? 900 : 1300, 40, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 1.1, 0.5)) * 0.9 });
    }
  },
};
