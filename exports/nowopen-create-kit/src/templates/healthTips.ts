import { type MotionTemplate, SIZE, ease, fitSize, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { type IconName, drawIcon, safeArea } from './adKit.ts';

// Health tips countdown: a title card, then each tip on its own card with a
// big number, an icon and the tip, stacking like a deck as the next one
// slides in, and a closing card with the source of the advice and a "see a
// doctor" note. No footage needed. Vertical, portrait and square.

const ICONS: Record<string, IconName> = {
  Heart: 'heart', Water: 'drop', Food: 'leaf', Sun: 'sun', Energy: 'bolt', Protection: 'shield', Check: 'check', Time: 'clock',
};

export const healthTips: MotionTemplate = {
  id: 'health-tips-countdown',
  name: 'Health Tips Countdown',
  description: 'A title card, then each tip on its own numbered card with an icon, stacking like a deck as the next slides in, and a closing card with the source of the advice and a note to see a doctor. No footage needed. For clinics, pharmacies, gyms and health educators. Vertical, portrait and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'social.tiktok.tiktok-explainer',
  alsoFits: ['social.instagram.reels.reels-text-animation'],
  specId: 'tiktok-video',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('tiktok-video'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 6,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Your name', type: 'text', default: 'Riverside Family Clinic', maxLength: 40 },
    { key: 'title', label: 'Title', type: 'text', default: '5 habits for a healthy heart', maxLength: 50 },
    {
      key: 'tips',
      label: 'Tips (one per line, up to 5)',
      type: 'longtext',
      default: 'Walk briskly for 30 minutes most days\nCut down on salt and seasoning cubes\nEat fruit and vegetables at every meal\nCheck your blood pressure every year\nDon’t smoke, and limit alcohol',
      maxLength: 400,
      help: 'Use advice from your health authority, in plain words.',
    },
    { key: 'icon', label: 'Icon', type: 'select', default: 'Heart', options: Object.keys(ICONS) },
    { key: 'source', label: 'Source of the advice', type: 'text', default: 'Source: World Health Organization', maxLength: 60, help: 'Name where the advice comes from.' },
    { key: 'note', label: 'Closing note', type: 'text', default: 'This is general advice. See a doctor about your own health.', maxLength: 80 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E5484D' },
    { key: 'background', label: 'Background', type: 'color', default: '#FFF6F2' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const tips = lines(v.tips, 5);
    const n = Math.max(1, tips.length);
    const icon = ICONS[v.icon] ?? 'heart';
    const titleEnd = 2.4;
    const endAt = d - 3.2;
    const per = (endAt - titleEnd) / n;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Big soft circles in the corners.
    ctx.fillStyle = rgba(accent, 0.08);
    ctx.beginPath();
    ctx.arc(w * 0.95, h * 0.08, w * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w * 0.02, h * 0.95, w * 0.32, 0, Math.PI * 2);
    ctx.fill();

    // Header: brand always, title large at first then shrinking to the top.
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 20, S.w * 0.7, vert ? 54 : 44, rgba(ink, 0.8), 'left', ease.outCubic(seg(t, 0.1, 0.5)));
    const shrink = ease.inOutCubic(seg(t, titleEnd - 0.5, 0.7));
    const tIn = ease.outCubic(seg(t, 0.3, 0.7));
    const bigMax = vert ? 110 : sq ? 84 : 92;
    const smallMax = vert ? 52 : 40;
    const ty = S.y + 90 + (1 - shrink) * (S.h * (vert ? 0.22 : 0.18));
    const th = (1 - shrink) * (vert ? 520 : 380) + shrink * (vert ? 130 : 100);
    paragraph(ctx, v.title, S.x, ty + (1 - tIn) * 40, S.w, th, { max: bigMax + (smallMax - bigMax) * shrink, weight: 900, color: ink, alpha: tIn, lineH: 1.04 });
    if (shrink < 1) {
      const ip = ease.outBack(seg(t, 0.8, 0.6)) * (1 - shrink);
      if (ip > 0) {
        ctx.save();
        ctx.translate(S.x + S.w - 90, S.y + S.h - (vert ? 200 : 140));
        ctx.scale(ip, ip);
        ctx.beginPath();
        ctx.arc(0, 0, 90, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        drawIcon(ctx, icon, 0, 0, 90, onColor(accent));
        ctx.restore();
      }
    }

    // Tip cards.
    const C: Box = { x: S.x, y: S.y + (vert ? 300 : 220), w: S.w, h: S.h - (vert ? 340 : 250) };
    const cardH = Math.min(C.h - 60, vert ? 900 : sq ? 480 : 640);
    const cur = Math.min(n - 1, Math.max(-1, Math.floor((t - titleEnd) / per)));
    const toEnd = ease.inOutCubic(seg(t, endAt, 0.6));
    for (let i = 0; i <= cur; i++) {
      const local = t - titleEnd - i * per;
      const inP = ease.outCubic(seg(local, 0, 0.55));
      const depth = cur - i; // 0 = top card
      if (depth > 2) continue;
      // Cards under the top one step back as the top card slides in.
      const topIn = ease.outCubic(seg(t - titleEnd - cur * per, 0, 0.55));
      const back = depth === 0 ? 0 : depth - 1 + topIn;
      const s = 1 - back * 0.06;
      const yOff = -back * (vert ? 46 : 34);
      const x = C.x + C.w / 2 + (1 - inP) * w;
      const y = C.y + 40 + cardH / 2 + yOff;
      ctx.save();
      ctx.globalAlpha = (1 - toEnd) * (depth === 0 ? 1 : Math.max(0, 1 - back * 0.35));
      ctx.translate(x, y + toEnd * 80);
      ctx.rotate((1 - inP) * 0.12 + (i % 2 ? 0.012 : -0.012) * Math.min(1, back + inP));
      ctx.scale(s, s);
      ctx.shadowColor = 'rgba(0,0,0,0.12)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 14;
      roundRect(ctx, -C.w / 2, -cardH / 2, C.w, cardH, 40);
      ctx.fillStyle = back > 0 ? mix(bg, accent, 0.12) : '#FFFFFF';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      if (back < 0.5) {
        const num = String(i + 1);
        const nfs = vert ? 260 : sq ? 170 : 210;
        text(ctx, num, -C.w / 2 + 50, -cardH / 2 + nfs * 0.62, { size: nfs, weight: 900, color: accent, align: 'left' });
        ctx.beginPath();
        ctx.arc(C.w / 2 - 110, -cardH / 2 + 110, 60, 0, Math.PI * 2);
        ctx.fillStyle = rgba(accent, 0.12);
        ctx.fill();
        drawIcon(ctx, icon, C.w / 2 - 110, -cardH / 2 + 110, 64, accent);
        const tp = ease.outCubic(seg(local, 0.3, 0.5));
        paragraph(ctx, tips[i], -C.w / 2 + 50, -cardH / 2 + nfs * 1.2, C.w - 100, cardH - nfs * 1.2 - 50, { max: vert ? 76 : sq ? 54 : 62, weight: 800, color: '#141414', alpha: tp, lineH: 1.1 });
      }
      ctx.restore();
    }

    // Progress dots.
    const dp = t > titleEnd ? 1 - toEnd : 0;
    if (dp > 0) {
      const dy = C.y + 40 + cardH + (vert ? 70 : 44);
      for (let i = 0; i < n; i++) {
        const dx = C.x + C.w / 2 + (i - (n - 1) / 2) * 44;
        ctx.beginPath();
        ctx.arc(dx, dy, i === cur ? 12 : 8, 0, Math.PI * 2);
        ctx.fillStyle = i <= cur ? rgba(accent, dp) : rgba(ink, 0.2 * dp);
        ctx.fill();
      }
    }

    // Closing: source and the doctor note.
    const ep = ease.outCubic(seg(t, endAt + 0.3, 0.7));
    if (ep > 0) {
      const cy = S.y + S.h * 0.42;
      ctx.save();
      ctx.globalAlpha = ep;
      ctx.beginPath();
      ctx.arc(w / 2, cy - (vert ? 230 : 170), vert ? 90 : 70, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      drawIcon(ctx, icon, w / 2, cy - (vert ? 230 : 170), vert ? 90 : 70, onColor(accent));
      ctx.restore();
      const np = paragraph(ctx, v.note, w / 2, cy - 60 + (1 - ep) * 30, S.w, vert ? 300 : 220, { max: vert ? 64 : 48, weight: 800, color: ink, align: 'center', alpha: ep, lineH: 1.12 });
      text(ctx, v.source, w / 2, cy - 60 + np.height + (vert ? 70 : 50), { size: fitSize(ctx, v.source, S.w, vert ? 34 : 26, 600), weight: 600, color: rgba(ink, 0.7), alpha: ease.outCubic(seg(t, endAt + 0.7, 0.5)) });
    }
  },
};
