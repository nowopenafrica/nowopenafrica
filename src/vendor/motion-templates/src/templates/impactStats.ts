import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, countUp, paragraph } from './videoKit.ts';

// Your numbers counting up over your footage: a heading, then up to four
// figures in a row, each with its label, then a closing line and your logo.
// The figures are what the customer types: nothing is calculated or invented.
// Landscape 16:9.

const STATS = [
  ['12', 'years in business'],
  ['3,500+', 'customers served'],
  ['48', 'towns we deliver to'],
  ['98%', 'orders on time'],
];

export const impactStats: MotionTemplate = {
  id: 'impact-stats-video',
  name: 'Impact in Numbers',
  description: 'Up to four of your figures count up over your clip with their labels, then a closing line and your logo. Good for anniversaries, annual results and milestones. Landscape 16:9 and square 1:1. Choose 15, 20 or 30 seconds.',
  deliverableId: 'corporate.business-development-and-sales.company-statistics-animation',
  alsoFits: [
    'corporate.corporate-communication.corporate-achievement-video',
    'corporate.corporate-communication.corporate-milestone-announcement',
    'social.linkedin.animated-business-promotion',
  ],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7.5,
  fields: [
    ...clipFields(),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Company name', type: 'text', default: 'Safari Fresh Foods', maxLength: 40 },
    { key: 'kicker', label: 'Small line above the heading', type: 'text', default: '2026 in review', maxLength: 30 },
    { key: 'heading', label: 'Heading', type: 'text', default: 'A year of growing together', maxLength: 60 },
    ...STATS.flatMap(([value, label], i) => [
      { key: `stat${i + 1}`, label: `Figure ${i + 1}${i ? ' (leave empty to drop it)' : ''}`, type: 'text' as const, default: value, maxLength: 12 },
      { key: `label${i + 1}`, label: `Figure ${i + 1} label`, type: 'text' as const, default: label, maxLength: 30 },
    ]),
    { key: 'closing', label: 'Closing line', type: 'text', default: 'Thank you for choosing us.', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFC233' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#0E2A47' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const sq = shape === 'square';
    const M = sq ? 70 : 100;
    const stats = [1, 2, 3, 4].map((i) => [v[`stat${i}`]?.trim(), v[`label${i}`]?.trim() ?? ''] as [string, string]).filter(([s]) => s);
    const n = Math.max(1, stats.length);
    const endAt = d - 4;
    const statsAt = 1.8;
    const each = Math.min(1.6, (endAt - statsAt - 2) / n);
    const out = 1 - ease.inOutCubic(seg(t, endAt, 0.7));

    // Footage under a brand-coloured grade.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.1 - 0.08 * seg(t, 0, d));
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgba(bg, 0.55));
    g.addColorStop(0.55, rgba(bg, 0.7));
    g.addColorStop(1, rgba(bg, 0.94));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Heading block.
    brandMark(ctx, img.logo, v.brand, M, M, 260, 60, '#FFFFFF', 'left', ease.outCubic(seg(t, 0.2, 0.5)) * out);
    const kp = ease.outCubic(seg(t, 0.4, 0.5)) * out;
    text(ctx, v.kicker.toUpperCase(), M, sq ? 200 : 250, { size: fitSize(ctx, v.kicker.toUpperCase(), w - 2 * M, 34, 800), weight: 800, color: accent, align: 'left', alpha: kp, spacing: 6 });
    const hp = ease.outCubic(seg(t, 0.6, 0.7)) * out;
    paragraph(ctx, v.heading, M, (sq ? 240 : 290) + (1 - hp) * 30, w - 2 * M - (sq ? 0 : 320), sq ? 170 : 200, { max: sq ? 72 : 92, weight: 900, color: '#FFFFFF', alpha: hp, lineH: 1.04 });

    // Figures: a row of cards, each counting up in turn.
    // Landscape: one row. Square: two columns, as many rows as needed.
    const gap = sq ? 24 : 30;
    const cols = sq ? Math.min(2, n) : n;
    const rowsN = Math.ceil(n / cols);
    const cw = (w - 2 * M - gap * (cols - 1)) / cols;
    const ch = sq ? (rowsN > 1 ? 280 : 330) : 330;
    stats.forEach(([value, label], i) => {
      const at = statsAt + i * each;
      const ip = ease.outCubic(seg(t, at, 0.5)) * out;
      if (ip <= 0) return;
      const x = M + (i % cols) * (cw + gap);
      const y = (sq ? (rowsN > 1 ? 450 : 560) + Math.floor(i / cols) * (ch + gap) : 600) + (1 - ip) * 40;
      ctx.save();
      ctx.globalAlpha = ip;
      roundRect(ctx, x, y, cw, ch, 24);
      ctx.fillStyle = rgba(bg, 0.78);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(x, y, cw * ease.outExpo(seg(t, at + 0.2, 1)), 8);
      ctx.restore();
      const shown = countUp(value, ease.outCubic(seg(t, at + 0.1, Math.max(0.8, each))));
      // Size to the final value so the number doesn't grow while it counts.
      const size = fitSize(ctx, value, cw - 70, sq ? 110 : n > 3 ? 120 : 140, 900);
      text(ctx, shown, x + 36, y + (sq ? 115 : 130), { size, weight: 900, color: '#FFFFFF', align: 'left', alpha: ip });
      paragraph(ctx, label, x + 36, y + (sq ? 185 : 210), cw - 72, sq ? ch - 200 : 100, { max: 36, weight: 600, color: '#FFFFFF', alpha: ip * 0.85, lineH: 1.15 });
    });

    // Closing: brand colour, closing line, logo.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      ctx.fillStyle = rgba(bg, ep * 0.92);
      ctx.fillRect(0, 0, w, h);
      const ink = onColor(bg);
      const lp = ease.outBack(seg(t, endAt + 0.4, 0.7));
      ctx.save();
      ctx.translate(w / 2, sq ? 400 : 420);
      ctx.scale(0.85 + 0.15 * lp, 0.85 + 0.15 * lp);
      brandMark(ctx, img.logo, v.brand, 0, 0, sq ? 760 : 720, 200, ink, 'center', Math.min(1, lp));
      ctx.restore();
      const cp = ease.outCubic(seg(t, endAt + 0.9, 0.6));
      ctx.fillStyle = accent;
      ctx.fillRect(w / 2 - 80 * cp, 600, 160 * cp, 8);
      text(ctx, v.closing, w / 2, 690 + (1 - cp) * 20, { size: fitSize(ctx, v.closing, w - 2 * M, 64, 800), weight: 800, color: ink, alpha: cp });
    }
  },
};
