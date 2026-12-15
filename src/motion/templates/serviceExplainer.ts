import { type MotionTemplate, SERIF, SIZE, ease, fitSize, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { type IconName, drawIcon, endCard, parts, safeArea } from './adKit.ts';

// Service explainer in four scenes. The problem, set in a red-tinted panel
// with a shaking icon; a wipe turns it green for your promise; the steps of
// how it works as numbered cards joined by a dashed line with a dot running
// along it; what is included with ticks and the starting price; then the end
// card with where you work. Landscape, square and vertical reel.

const PROBLEM_ICONS: Record<string, IconName> = { Power: 'bolt', Water: 'drop', Car: 'car', Home: 'gear', Phone: 'phone', Delivery: 'bike', Cleaning: 'leaf', Security: 'shield' };

export const serviceExplainer: MotionTemplate = {
  id: 'service-explainer',
  name: 'Service Explainer',
  description: 'Four scenes: the customer’s problem in a red-tinted panel with a shaking icon; a wipe turns it green for your promise; how it works as numbered cards joined by a dashed line with a dot running along; what is included with ticks and the starting price; then your end card with the areas you cover. For repairers, cleaners, installers, logistics and any service business. Landscape, square and vertical reel. Choose 20, 30 or 45 seconds.',
  deliverableId: 'education.explainer-videos.service-explainer',
  alsoFits: ['education.explainer-videos.30-second-explainer'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.square('social-feed-1x1'), SIZE.vertical('ig-reel')],
  fps: 30,
  duration: 30,
  durations: [20, 30, 45],
  loop: false,
  posterTime: 15,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'PowerFix', maxLength: 30 },
    { key: 'icon', label: 'Problem icon', type: 'select', default: 'Power', options: Object.keys(PROBLEM_ICONS) },
    { key: 'problem', label: 'The problem', type: 'text', default: 'Generator broke down again?', maxLength: 60 },
    { key: 'promise', label: 'Your promise', type: 'text', default: 'We fix it, usually the same day.', maxLength: 60, help: 'Only promise what you can deliver every time.' },
    { key: 'steps', label: 'How it works (one per line, "step — detail", up to 4)', type: 'longtext', default: 'Call or WhatsApp us — Tell us the make and the fault\nWe come to you — A certified technician arrives\nFixed on the spot — Parts quoted before we start\nPay when it works — Cash, transfer or card', maxLength: 400 },
    { key: 'included', label: 'What’s included (one per line, up to 4)', type: 'longtext', default: 'Full diagnosis\nGenuine parts\n30-day repair warranty\nFree follow-up check', maxLength: 200 },
    { key: 'price', label: 'Starting price', type: 'text', default: 'Call-out from ₦10,000', maxLength: 40, help: 'Use the price you actually charge.' },
    { key: 'areas', label: 'Areas you cover', type: 'text', default: 'Ikeja · Yaba · Surulere · Lekki', maxLength: 60 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Call 0809 000 0000', maxLength: 30 },
    { key: 'accent', label: 'Accent (solution colour)', type: 'color', default: '#00A86B' },
    { key: 'background', label: 'Background', type: 'color', default: '#0F1720' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const red = '#E5484D';
    const steps = lines(v.steps, 4).map(parts);
    const inc = lines(v.included, 4);
    // Scene times, stretched to the length chosen.
    const k = d / 30;
    const T2 = 4 * k;
    const T3 = 8 * k;
    const T4 = 19 * k;
    const T5 = d - 4;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 20, 320, 50, ink, 'left', ease.outCubic(seg(t, 0.2, 0.5)) * (1 - seg(t, T5, 0.4)));

    // Scene 1-2: problem panel turning into the promise.
    if (t < T3 + 0.6) {
      const out = ease.inCubic(seg(t, T3 - 0.4, 0.6));
      const P: Box = land ? { x: S.x, y: S.y + 100, w: S.w, h: S.h - 140 } : { x: S.x, y: S.y + 100, w: S.w, h: S.h - 140 };
      const wipe = ease.inOutCubic(seg(t, T2, 0.8));
      ctx.save();
      ctx.globalAlpha = 1 - out;
      roundRect(ctx, P.x, P.y, P.w, P.h, 40);
      ctx.fillStyle = mix(bg, red, 0.18);
      ctx.fill();
      ctx.save();
      roundRect(ctx, P.x, P.y, P.w, P.h, 40);
      ctx.clip();
      ctx.fillStyle = mix(bg, accent, 0.2);
      ctx.fillRect(P.x, P.y, P.w * wipe, P.h);
      ctx.restore();
      ctx.restore();
      const icon = PROBLEM_ICONS[v.icon] ?? 'bolt';
      const is = land ? 220 : vert ? 260 : 200;
      const icx = land ? P.x + 300 : P.x + P.w / 2;
      const icy = land ? P.y + P.h / 2 : P.y + (vert ? 300 : 210);
      const shake = t < T2 ? Math.sin(t * 30) * 8 * seg(t, 0.6, 0.3) * (1 - seg(t, T2 - 0.4, 0.4)) : 0;
      const ip = ease.outBack(seg(t, 0.3, 0.6));
      ctx.save();
      ctx.globalAlpha = (1 - out) * Math.min(1, ip);
      ctx.beginPath();
      ctx.arc(icx + shake, icy, is * 0.75 * ip, 0, Math.PI * 2);
      ctx.fillStyle = wipe > 0.5 ? accent : red;
      ctx.fill();
      drawIcon(ctx, wipe > 0.5 ? 'check' : icon, icx + shake, icy, is * 0.7 * Math.min(1, ip), '#FFFFFF');
      ctx.restore();
      const tx = land ? P.x + 560 : P.x + 60;
      const tw = land ? P.w - 620 : P.w - 120;
      const ty = land ? P.y + P.h / 2 - 120 : icy + is + (vert ? 60 : 20);
      const pa = ease.outCubic(seg(t, 0.6, 0.6)) * (1 - ease.inCubic(seg(t, T2 - 0.2, 0.4)));
      paragraph(ctx, v.problem, tx, ty, tw, land ? 260 : vert ? 380 : 240, { max: land ? 96 : vert ? 96 : 72, weight: 900, color: ink, alpha: pa * (1 - out), lineH: 1.05 });
      const sa = ease.outCubic(seg(t, T2 + 0.5, 0.6)) * (1 - out);
      paragraph(ctx, v.promise, tx, ty, tw, land ? 260 : vert ? 380 : 240, { max: land ? 96 : vert ? 96 : 72, weight: 400, family: SERIF, color: ink, alpha: sa, lineH: 1.05 });
    }

    // Scene 3: how it works.
    if (t > T3 - 0.2 && t < T4 + 0.6) {
      const out = ease.inCubic(seg(t, T4 - 0.4, 0.6));
      const hp = ease.outCubic(seg(t, T3, 0.5)) * (1 - out);
      text(ctx, 'HOW IT WORKS', S.x, S.y + 120, { size: land ? 40 : 36, weight: 800, color: accent, align: 'left', alpha: hp, spacing: 6 });
      const n = Math.max(1, steps.length);
      const area: Box = { x: S.x, y: S.y + 190, w: S.w, h: S.h - 210 };
      const gap = 28;
      const boxes: Box[] = steps.map((_, i) =>
        land
          ? { x: area.x + i * ((area.w + gap) / n), y: area.y + 60, w: (area.w + gap) / n - gap, h: area.h - 120 }
          : { x: area.x + 60, y: area.y + i * ((area.h + gap) / n), w: area.w - 60, h: (area.h + gap) / n - gap },
      );
      const stepDur = (T4 - T3 - 1) / n;
      // Dashed connector and running dot.
      ctx.save();
      ctx.globalAlpha = 1 - out;
      ctx.setLineDash([14, 12]);
      ctx.strokeStyle = rgba(ink, 0.3);
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (land) {
        ctx.moveTo(boxes[0]?.x ?? 0, area.y + 30);
        ctx.lineTo((boxes[n - 1]?.x ?? 0) + (boxes[n - 1]?.w ?? 0), area.y + 30);
      } else {
        ctx.moveTo(area.x + 20, boxes[0]?.y ?? 0);
        ctx.lineTo(area.x + 20, (boxes[n - 1]?.y ?? 0) + (boxes[n - 1]?.h ?? 0));
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const run = Math.min(1, Math.max(0, (t - T3 - 0.4) / (T4 - T3 - 1)));
      ctx.fillStyle = accent;
      ctx.beginPath();
      if (land) ctx.arc((boxes[0]?.x ?? 0) + ((boxes[n - 1]?.x ?? 0) + (boxes[n - 1]?.w ?? 0) - (boxes[0]?.x ?? 0)) * run, area.y + 30, 14, 0, Math.PI * 2);
      else ctx.arc(area.x + 20, (boxes[0]?.y ?? 0) + ((boxes[n - 1]?.y ?? 0) + (boxes[n - 1]?.h ?? 0) - (boxes[0]?.y ?? 0)) * run, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      steps.forEach(([title = '', detail = ''], i) => {
        const at = T3 + 0.4 + i * stepDur;
        if (t <= at) return;
        const p = ease.outBack(seg(t, at, 0.6));
        const b = boxes[i];
        const active = t < at + stepDur || i === n - 1;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p) * (1 - out);
        ctx.translate(b.x + b.w / 2, b.y + b.h / 2 + (1 - Math.min(1, p)) * 60);
        roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 28);
        ctx.fillStyle = active ? mix(bg, accent, 0.22) : mix(bg, '#ffffff', 0.06);
        ctx.fill();
        ctx.restore();
        const a = Math.min(1, p) * (1 - out);
        const nfs = land ? 90 : vert ? 70 : 54;
        text(ctx, String(i + 1), b.x + 36, b.y + (land ? 80 : b.h / 2), { size: nfs, weight: 900, color: accent, align: 'left', alpha: a });
        const tx = land ? b.x + 36 : b.x + 36 + nfs * 0.9;
        const tw = land ? b.w - 72 : b.w - (tx - b.x) - 30;
        const ty = land ? b.y + 170 : b.y + b.h / 2 - (vert ? 50 : 36);
        const tt = paragraph(ctx, title, tx, ty, tw, land ? 140 : vert ? 60 : 44, { max: land ? 54 : vert ? 44 : 34, weight: 800, color: ink, alpha: a, lineH: 1.1 });
        paragraph(ctx, detail, tx, ty + tt.height + 10, tw, land ? 160 : vert ? 80 : 56, { max: land ? 36 : vert ? 32 : 24, weight: 500, color: ink, alpha: a * 0.75, lineH: 1.2 });
      });
    }

    // Scene 4: included and price.
    if (t > T4 - 0.2 && t < T5 + 0.6) {
      const out = ease.inCubic(seg(t, T5 - 0.3, 0.5));
      const hp = ease.outCubic(seg(t, T4, 0.5)) * (1 - out);
      text(ctx, 'WHAT YOU GET', S.x, S.y + 120, { size: land ? 40 : 36, weight: 800, color: accent, align: 'left', alpha: hp, spacing: 6 });
      const rowH = land ? 100 : vert ? 120 : 84;
      inc.forEach((s, i) => {
        const at = T4 + 0.3 + i * 0.35;
        if (t <= at) return;
        const p = ease.outBack(seg(t, at, 0.5));
        const y = S.y + 230 + i * rowH;
        ctx.save();
        ctx.globalAlpha = 1 - out;
        ctx.translate(S.x + 30, y);
        ctx.scale(p, p);
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        drawIcon(ctx, 'check', 0, 0, 34, '#FFFFFF');
        ctx.restore();
        text(ctx, s, S.x + 90, y, { size: fitSize(ctx, s, land ? 900 : S.w - 100, land ? 52 : vert ? 52 : 40, 700), weight: 700, color: ink, align: 'left', alpha: Math.min(1, p) * (1 - out) });
      });
      const pp = ease.outBack(seg(t, T4 + 0.5 + inc.length * 0.35, 0.6));
      if (pp > 0) {
        const pb: Box = land ? { x: S.x + S.w - 620, y: S.y + 220, w: 620, h: 360 } : { x: S.x, y: S.y + 260 + inc.length * rowH, w: S.w, h: vert ? 260 : 190 };
        ctx.save();
        ctx.globalAlpha = Math.min(1, pp) * (1 - out);
        ctx.translate(pb.x + pb.w / 2, pb.y + pb.h / 2);
        ctx.scale(pp, pp);
        roundRect(ctx, -pb.w / 2, -pb.h / 2, pb.w, pb.h, 36);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.restore();
        paragraph(ctx, v.price, pb.x + pb.w / 2, pb.y + pb.h * 0.22, pb.w - 80, pb.h * 0.6, { max: land ? 72 : vert ? 70 : 54, weight: 900, color: onColor(accent), align: 'center', alpha: Math.min(1, pp) * (1 - out), lineH: 1.05 });
      }
    }

    // End card.
    const ep = ease.inOutCubic(seg(t, T5, 0.6));
    if (ep > 0) {
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: T5, logo: img.logo, brand: v.brand, cta: v.cta, lines: [v.promise, v.areas], ink, accent, big: land ? 1 : 1.1 });
    }
  },
};
