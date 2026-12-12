import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, lines, paragraph } from './videoKit.ts';

// A job advert on your own footage: "We're hiring", the role, where and what
// kind of job, up to three reasons to join, then how to apply and by when.
// Your clip on the left, the details on a brand panel. Landscape 16:9.

const SPLIT = 960;

export const hiringVideo: MotionTemplate = {
  id: 'hiring-video',
  name: 'We’re Hiring',
  description: 'A job advert on your own footage: the role, location and job type, up to three reasons to join, then how to apply and the closing date. Landscape 16:9 and square 1:1 for LinkedIn and Facebook. Choose 15, 20 or 30 seconds.',
  deliverableId: 'corporate.corporate-communication.recruitment-campaign-animation',
  alsoFits: ['social.linkedin.animated-recruitment-post'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 6.5,
  fields: [
    ...clipFields('Your video clip (your team or workplace)'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Company name', type: 'text', default: 'Tamu Logistics', maxLength: 40 },
    { key: 'kicker', label: 'Opening words', type: 'text', default: 'We’re hiring', maxLength: 24 },
    { key: 'role', label: 'Job title', type: 'text', default: 'Senior Operations Manager', maxLength: 50 },
    { key: 'place', label: 'Location', type: 'text', default: 'Lagos, Nigeria', maxLength: 30 },
    { key: 'kind', label: 'Job type', type: 'text', default: 'Full-time', maxLength: 24 },
    { key: 'perks', label: 'Reasons to join (one per line, up to 3)', type: 'longtext', default: 'Lead a team of 40 across 3 depots\nHealth cover for you and your family\nClear path to regional leadership', maxLength: 200 },
    { key: 'apply', label: 'How to apply', type: 'text', default: 'Apply at tamulogistics.com/careers', maxLength: 60 },
    { key: 'deadline', label: 'Closing date (optional)', type: 'text', default: 'Applications close 31 January', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF5A4E' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#FFFFFF' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const sq = shape === 'square';
    // Square: clip across the top, details below, everything shifted down by OY.
    const OY = sq ? 270 : 0;
    const PERK = sq ? 80 : 104;
    const ink = onColor(bg);
    const soft = rgba(ink, 0.7);
    const perks = lines(v.perks, 3);
    const applyAt = d - 4.5;
    const perksAt = 3.2;
    const each = Math.min(1.2, (applyAt - perksAt - 1) / Math.max(1, perks.length));
    const swap = ease.inOutCubic(seg(t, applyAt, 0.6));

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Clip on the left, opening from the centre at the start.
    const open = ease.outExpo(seg(t, 0, 1));
    if (sq) {
      const ch = 400 * open;
      footage(ctx, img.clip, 0, 0, w, ch, t, accent, 1.08 - 0.06 * seg(t, 0, d));
      ctx.fillStyle = accent;
      ctx.fillRect(0, ch - 10, w, 10);
    } else {
      const cw = SPLIT * open;
      footage(ctx, img.clip, 0, 0, cw, h, t, accent, 1.08 - 0.06 * seg(t, 0, d));
      ctx.fillStyle = accent;
      ctx.fillRect(cw - 10, 0, 10, h);
    }

    // Brand mark on the clip.
    const bp = ease.outCubic(seg(t, 0.6, 0.5));
    if (bp > 0) {
      ctx.save();
      ctx.globalAlpha = bp;
      roundRect(ctx, 60, 60, 360, 110, 20);
      ctx.fillStyle = rgba('#FFFFFF', 0.92);
      ctx.fill();
      ctx.restore();
      brandMark(ctx, img.logo, v.brand, 240, 115, 300, 70, '#111111', 'center', bp);
    }

    const X = sq ? 80 : SPLIT + 110;
    const TW = w - X - (sq ? 80 : 110);

    // "We're hiring" stamp, then the role and chips.
    const kp = ease.outBack(seg(t, 0.8, 0.6)) * (1 - swap);
    if (kp > 0) {
      const ks = 44;
      ctx.font = font(ks, 900);
      const label = v.kicker.toUpperCase();
      const kw = ctx.measureText(label).width + 60;
      ctx.save();
      ctx.translate(X, 200 + OY);
      ctx.rotate(-0.04);
      ctx.scale(kp, kp);
      roundRect(ctx, 0, -40, kw, 80, 12);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, label, 30, 2, { size: ks, weight: 900, color: onColor(accent), align: 'left', spacing: 2 });
      ctx.restore();
    }
    const rp = ease.outCubic(seg(t, 1.3, 0.7)) * (1 - swap);
    const role = paragraph(ctx, v.role, X, 280 + OY + (1 - rp) * 30, TW, sq ? 150 : 230, { max: sq ? 66 : 86, weight: 900, color: ink, alpha: rp, lineH: 1.04 });
    let cx = X;
    [v.place, v.kind].filter(Boolean).forEach((c, i) => {
      const p = ease.outCubic(seg(t, 1.9 + i * 0.2, 0.5)) * (1 - swap);
      if (p <= 0) return;
      ctx.font = font(30, 700);
      const cwid = ctx.measureText(c).width + 50;
      ctx.save();
      ctx.globalAlpha = p;
      roundRect(ctx, cx, 300 + OY + role.height, cwid, 56, 28);
      ctx.strokeStyle = rgba(ink, 0.35);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      text(ctx, c, cx + 25, 330 + OY + role.height, { size: 30, weight: 700, color: ink, align: 'left', alpha: p });
      cx += cwid + 16;
    });

    // Reasons to join, each with a tick.
    const py = (sq ? 400 : 420) + OY + role.height;
    perks.forEach((pk, i) => {
      const p = ease.outCubic(seg(t, perksAt + i * each, 0.5)) * (1 - swap);
      if (p <= 0) return;
      const y = py + i * PERK;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.beginPath();
      ctx.arc(X + 26, y + 28, 26, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.strokeStyle = onColor(accent);
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(X + 14, y + 29);
      ctx.lineTo(X + 23, y + 38);
      ctx.lineTo(X + 39, y + 19);
      ctx.stroke();
      ctx.restore();
      paragraph(ctx, pk, X + 80 + (1 - p) * 20, y + 4, TW - 80, PERK - 8, { max: sq ? 32 : 38, weight: 600, color: soft, alpha: p, lineH: 1.15 });
    });

    // How to apply: replaces the details.
    if (swap > 0) {
      const ap = ease.outCubic(seg(t, applyAt + 0.3, 0.6));
      text(ctx, v.role, X, 300 + OY * 0.75, { size: fitSize(ctx, v.role, TW, 48, 800), weight: 800, color: soft, align: 'left', alpha: ap });
      paragraph(ctx, v.apply, X, 360 + OY * 0.75 + (1 - ap) * 20, TW, sq ? 200 : 280, { max: 80, weight: 900, color: ink, alpha: ap, lineH: 1.05 });
      const dp = ease.outCubic(seg(t, applyAt + 0.9, 0.5));
      ctx.fillStyle = rgba(accent, dp);
      ctx.fillRect(X, sq ? 800 : 700, 140 * dp, 8);
      if (v.deadline) text(ctx, v.deadline, X, sq ? 870 : 770, { size: fitSize(ctx, v.deadline, TW, 40, 700), weight: 700, color: accent, align: 'left', alpha: dp });
    }
  },
};
