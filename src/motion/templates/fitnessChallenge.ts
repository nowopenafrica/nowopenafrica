import { type MotionTemplate, SIZE, cover, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, safeArea } from './adKit.ts';

// Fitness challenge: the number of days counts up huge over a tinted photo,
// then a calendar of that many days fills in dot by dot, what's included
// ticks in, and the start date and fee land with the sign-up button.
// Square, vertical story and portrait.

export const fitnessChallenge: MotionTemplate = {
  id: 'fitness-challenge',
  name: 'Fitness Challenge',
  description: 'The number of days counts up huge over a tinted photo, then a calendar of that many days fills in dot by dot, what’s included ticks in, and the start date and fee land with the sign-up button. For gym challenges, boot camps, weight-loss and step programmes. Square, vertical story and portrait. Choose 10, 15 or 20 seconds.',
  deliverableId: 'social.instagram.feed.animated-campaign-post',
  alsoFits: [],
  specId: 'social-feed-1x1',
  width: 1080,
  height: 1080,
  sizes: [SIZE.square('social-feed-1x1'), SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 7,
  fields: [
    { key: 'photo', label: 'Photo (optional)', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Gym name', type: 'text', default: 'Ironhouse Gym', maxLength: 30 },
    { key: 'days', label: 'Number of days', type: 'text', default: '30', maxLength: 3, help: 'A whole number from 7 to 100.' },
    { key: 'label', label: 'Challenge name', type: 'text', default: 'Day Fat-Burn Challenge', maxLength: 30 },
    {
      key: 'perks',
      label: 'What’s included (one per line, up to 3)',
      type: 'longtext',
      default: 'Coached group sessions 5 days a week\nMeal guide from our nutritionist\nWeigh-in at the start and the end',
      maxLength: 180,
    },
    { key: 'start', label: 'Start date', type: 'text', default: 'Starts Monday 3 March', maxLength: 30 },
    { key: 'fee', label: 'Fee (optional)', type: 'text', default: '₦20,000', maxLength: 20 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Sign up now', maxLength: 24 },
    { key: 'contact', label: 'How to sign up', type: 'text', default: 'DM us or call 0803 000 0002', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFC93C' },
    { key: 'background', label: 'Background', type: 'color', default: '#1A1033' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const total = Math.max(7, Math.min(100, Math.round(Number(v.days.replace(/\D/g, '')) || 30)));
    const perks = lines(v.perks, 3);
    const endAt = d - 3;

    // Photo, tinted towards the background.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (img.photo) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      cover(ctx, img.photo, 0, 0, w, h, 1.1 - 0.08 * seg(t, 0, d));
      ctx.restore();
      ctx.fillStyle = rgba(bg, 0.55);
      ctx.fillRect(0, 0, w, h);
    }
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, rgba(accent, 0.12));
    g.addColorStop(1, rgba(bg, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    brandMark(ctx, img.logo, v.brand, S.x, S.y + 24, S.w * 0.6, vert ? 56 : 44, ink, 'left', ease.outCubic(seg(t, 0, 0.5)));

    // Count-up: huge at first, then moving to the top-left.
    const cp = ease.outCubic(seg(t, 0.3, 1.6));
    const shrink = ease.inOutCubic(seg(t, 2.2, 0.7));
    const num = String(Math.round(total * cp));
    const big = vert ? 520 : sq ? 400 : 440;
    const small = vert ? 200 : 150;
    const size = big + (small - big) * shrink;
    const nx = w / 2 + (S.x - w / 2) * shrink;
    const ny = (vert ? h * 0.42 : h * 0.45) + (S.y + (vert ? 190 : 150) - (vert ? h * 0.42 : h * 0.45)) * shrink;
    ctx.save();
    ctx.globalAlpha = Math.min(1, seg(t, 0.2, 0.3));
    text(ctx, num, nx, ny, { size, weight: 900, color: accent, align: shrink > 0.5 ? 'left' : 'center' });
    ctx.restore();
    ctx.font = font(size, 900);
    const numW = ctx.measureText(String(total)).width;
    const lx = shrink > 0.5 ? nx + numW + 24 : w / 2;
    const ly = shrink > 0.5 ? ny : ny + size * 0.55;
    const lp = ease.outCubic(seg(t, 1.2, 0.6));
    paragraph(ctx, v.label.toUpperCase(), lx, ly - (shrink > 0.5 ? (vert ? 66 : 50) : 0), shrink > 0.5 ? S.x + S.w - lx : S.w, vert ? 140 : 110, { max: vert ? 60 : 46, weight: 900, color: ink, align: shrink > 0.5 ? 'left' : 'center', alpha: lp, lineH: 1.02 });

    // Calendar of dots.
    const toEnd = ease.inOutCubic(seg(t, endAt, 0.5));
    const cal: Box = { x: S.x, y: S.y + (vert ? 330 : 250), w: sq ? S.w * 0.5 : S.w, h: vert ? 540 : sq ? 360 : 280 };
    const cols = sq || vert ? 6 : 10;
    const rowsN = Math.ceil(total / cols);
    const cell = Math.min(cal.w / cols, cal.h / rowsN);
    const fillP = seg(t, 3, (endAt - 3) * 0.6);
    const shown = ease.outCubic(seg(t, 2.6, 0.5)) * (1 - toEnd);
    if (shown > 0) {
      for (let i = 0; i < total; i++) {
        const x = cal.x + (i % cols) * cell + cell / 2;
        const y = cal.y + Math.floor(i / cols) * cell + cell / 2;
        const lit = i < Math.floor(fillP * total);
        ctx.globalAlpha = shown;
        ctx.beginPath();
        ctx.arc(x, y, cell * 0.36, 0, Math.PI * 2);
        ctx.fillStyle = lit ? accent : rgba(ink, 0.14);
        ctx.fill();
        if (lit && cell > 34) drawIcon(ctx, 'check', x, y, cell * 0.4, onColor(accent));
        ctx.globalAlpha = 1;
      }
    }

    // Perks.
    const P: Box = sq ? { x: cal.x + cal.w + 40, y: cal.y, w: S.x + S.w - cal.x - cal.w - 40, h: cal.h } : { x: S.x, y: cal.y + Math.min(cal.h, rowsN * cell) + 40, w: S.w, h: vert ? 220 : 230 };
    const ph = Math.min(vert ? 110 : 80, P.h / Math.max(1, perks.length));
    perks.forEach((pk, i) => {
      const p = ease.outCubic(seg(t, 3.2 + i * 0.4, 0.5)) * (1 - toEnd);
      if (p <= 0) return;
      const y = P.y + i * ph + ph / 2;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.translate((1 - p) * 40, 0);
      drawIcon(ctx, 'bolt', P.x + 20, y, 36, accent);
      paragraph(ctx, pk, P.x + 56, y - ph * 0.4, P.w - 56, ph * 0.85, { max: vert ? 38 : 28, weight: 600, color: ink, lineH: 1.12 });
      ctx.restore();
    });

    // Start date and fee strip.
    const sp = ease.outCubic(seg(t, 4.4 + perks.length * 0.2, 0.6)) * (1 - toEnd);
    const sy = S.y + S.h - (vert ? 40 : 60);
    if (sp > 0) {
      ctx.save();
      ctx.globalAlpha = sp;
      roundRect(ctx, S.x, sy - 50, S.w, 100, 50);
      ctx.fillStyle = rgba(ink, 0.1);
      ctx.fill();
      drawIcon(ctx, 'calendar', S.x + 56, sy, 40, accent);
      text(ctx, v.start, S.x + 96, sy, { size: fitSize(ctx, v.start, S.w * 0.55, vert ? 38 : 32, 800), weight: 800, color: ink, align: 'left' });
      if (v.fee) text(ctx, v.fee, S.x + S.w - 40, sy, { size: fitSize(ctx, v.fee, S.w * 0.3, vert ? 46 : 38, 900), weight: 900, color: accent, align: 'right' });
      ctx.restore();
    }

    // Close: button and how to sign up, under the number.
    const ep = ease.outBack(seg(t, endAt + 0.2, 0.6));
    if (ep > 0) {
      const cy = S.y + S.h * (vert ? 0.5 : 0.55);
      ctaPill(ctx, v.cta, w / 2, cy, S.w, accent, ep, { align: 'center', size: vert ? 54 : 44, height: vert ? 120 : 100 });
      paragraph(ctx, v.contact, w / 2, cy + (vert ? 100 : 80), S.w, 100, { max: vert ? 40 : 32, weight: 700, color: ink, align: 'center', alpha: ease.outCubic(seg(t, endAt + 0.5, 0.5)) });
      const when = [v.start, v.fee].filter(Boolean).join(' · ');
      text(ctx, when, w / 2, cy - (vert ? 130 : 110), { size: fitSize(ctx, when, S.w, vert ? 40 : 32, 800), weight: 800, color: mix(ink, accent, 0.5), alpha: ease.outCubic(seg(t, endAt + 0.4, 0.5)) });
    }
  },
};
