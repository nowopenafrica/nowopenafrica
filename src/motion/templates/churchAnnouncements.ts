import { type MotionTemplate, SERIF, SIZE, ease, fitSize, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { drawIcon, parts, safeArea } from './adKit.ts';

// Church announcements: this week's notices one at a time on a large card —
// title, detail and when — with an index of all of them that highlights the
// current one, over slow drifting light. For the screen before or after the
// service and for the church's social pages. Stage screen, story and feed.

export const churchAnnouncements: MotionTemplate = {
  id: 'church-announcements',
  name: 'Church Announcements',
  description: 'This week’s notices one at a time on a large card, each with its title, detail and when, beside an index of all of them that highlights the current one, over slow drifting light. For the screen before or after the service and the church’s social pages. Stage screen 16:9, story and portrait. Choose 15, 20, 30 or 60 seconds.',
  deliverableId: 'faith.church-and-ministry.church-announcement',
  alsoFits: [],
  specId: 'stage-led-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('stage-led-16x9'), SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30, 60],
  loop: false,
  posterTime: 4,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'church', label: 'Church name', type: 'text', default: 'Grace Assembly International', maxLength: 50 },
    { key: 'heading', label: 'Heading', type: 'text', default: 'Announcements', maxLength: 30 },
    {
      key: 'items',
      label: 'Announcements (one per line, "title — detail — when", up to 5)',
      type: 'longtext',
      default: 'Youth Camp registration — Forms at the welcome desk. ₦10,000 per camper. — Closes Sunday 16 March\nThanksgiving Service — Come with your family and friends. — Sunday 23 March, 8am\nChoir auditions — All voices welcome. — Saturdays, 4pm\nNew members class — Meet the pastors and learn about our church. — After service, Room 3',
      maxLength: 900,
    },
    { key: 'footer', label: 'Footer line', type: 'text', default: 'Welcome home. We are glad you are here.', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#D9A441' },
    { key: 'background', label: 'Background', type: 'color', default: '#1B1530' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const items = lines(v.items, 5).map(parts);
    const n = Math.max(1, items.length);
    const startAt = 1.6;
    const per = (d - startAt - 0.6) / n;
    const cur = Math.min(n - 1, Math.max(0, Math.floor((t - startAt) / per)));
    const local = t - startAt - cur * per;

    // Background with drifting soft lights.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, mix(bg, '#000000', 0.1));
    g.addColorStop(1, mix(bg, accent, 0.12));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 7; i++) {
      const x = w * ((0.1 + i * 0.137 + t * 0.008 * (1 + (i % 3))) % 1);
      const y = h * (0.15 + 0.7 * ((Math.sin(i * 2.1 + t * 0.15) + 1) / 2));
      const r = Math.min(w, h) * (0.06 + 0.03 * (i % 3));
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, rgba(accent, 0.18));
      rg.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Header.
    const hp = ease.outCubic(seg(t, 0.1, 0.8));
    brandMark(ctx, img.logo, v.church, land ? S.x : w / 2, S.y + 30, land ? S.w * 0.5 : S.w, land ? 50 : 56, rgba(ink, 0.85), land ? 'left' : 'center', hp);
    const head = v.heading;
    text(ctx, head, land ? S.x : w / 2, S.y + (land ? 120 : 140), { size: fitSize(ctx, head, land ? S.w * 0.5 : S.w, land ? 84 : 96, 400, SERIF), weight: 400, family: SERIF, color: accent, align: land ? 'left' : 'center', alpha: hp });

    // Index: a column on the left in landscape, dots in the tall sizes.
    const ip = ease.outCubic(seg(t, 0.6, 0.6));
    const I: Box = { x: S.x, y: S.y + 220, w: 560, h: S.h - 300 };
    if (land) {
      const rowH = Math.min(110, I.h / n);
      items.forEach(([title = ''], i) => {
        const p = ease.outCubic(seg(t, 0.6 + i * 0.12, 0.5));
        const on = i === cur && t >= startAt;
        const y = I.y + i * rowH + rowH / 2;
        ctx.save();
        ctx.globalAlpha = p * (on ? 1 : 0.55);
        text(ctx, String(i + 1).padStart(2, '0'), I.x, y, { size: 34, weight: 800, color: on ? accent : ink, align: 'left' });
        text(ctx, title, I.x + 70, y, { size: fitSize(ctx, title, I.w - 80, 36, on ? 800 : 500), weight: on ? 800 : 500, color: ink, align: 'left' });
        if (on) {
          const bar = ease.outCubic(seg(local, 0, 0.4));
          ctx.fillStyle = accent;
          ctx.fillRect(I.x - 30, y - 26, 8, 52 * bar);
        }
        ctx.restore();
      });
    } else if (t >= startAt) {
      const dy = S.y + (vert ? 260 : 220) + Math.min(S.h - 400, vert ? 760 : 600) + 150;
      items.forEach((_, i) => {
        ctx.beginPath();
        ctx.arc(w / 2 + (i - (n - 1) / 2) * 50, dy, i === cur ? 13 : 9, 0, Math.PI * 2);
        ctx.fillStyle = i === cur ? accent : rgba(ink, 0.3 * ip);
        ctx.fill();
      });
    }

    // The current announcement card.
    const C: Box = land ? { x: S.x + 640, y: S.y + 200, w: S.w - 640, h: S.h - 300 } : { x: S.x, y: S.y + (vert ? 260 : 220), w: S.w, h: Math.min(S.h - 400, vert ? 760 : 600) };
    if (t >= startAt - 0.2) {
      const inP = ease.outCubic(seg(local, 0, 0.6));
      const outP = cur < n - 1 ? ease.inCubic(seg(local, per - 0.45, 0.45)) : ease.inCubic(seg(t, d - 0.6, 0.5));
      const a = inP * (1 - outP);
      const [title = '', detail = '', when = ''] = items[cur] ?? [];
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate((1 - inP) * 60 - outP * 60, 0);
      roundRect(ctx, C.x, C.y, C.w, C.h, 30);
      ctx.fillStyle = rgba('#FFFFFF', 0.08);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.6);
      ctx.lineWidth = 2;
      ctx.stroke();
      const pad = land ? 60 : 50;
      text(ctx, `${cur + 1} / ${n}`, C.x + pad, C.y + pad + 10, { size: land ? 28 : 30, weight: 700, color: accent, align: 'left', spacing: 3 });
      const tp = paragraph(ctx, title, C.x + pad, C.y + pad + 60, C.w - pad * 2, C.h * 0.34, { max: land ? 76 : vert ? 84 : 66, weight: 400, family: SERIF, color: ink, lineH: 1.08 });
      const dp = ease.outCubic(seg(local, 0.3, 0.6));
      const dd = paragraph(ctx, detail, C.x + pad, C.y + pad + 90 + tp.height, C.w - pad * 2, C.h * 0.36, { max: land ? 44 : vert ? 46 : 36, weight: 500, color: rgba(ink, 0.85), alpha: dp, lineH: 1.25 });
      if (when) {
        const wp = ease.outCubic(seg(local, 0.6, 0.5));
        const wy = Math.min(C.y + C.h - pad - 20, C.y + pad + 140 + tp.height + dd.height);
        ctx.globalAlpha = a * wp;
        drawIcon(ctx, 'calendar', C.x + pad + 22, wy, 40, accent);
        text(ctx, when, C.x + pad + 66, wy, { size: fitSize(ctx, when, C.w - pad * 2 - 70, land ? 40 : 38, 800), weight: 800, color: accent, align: 'left' });
      }
      ctx.restore();
    }

    // Footer.
    const fy = land ? S.y + S.h - 20 : C.y + C.h + 70;
    text(ctx, v.footer, land ? S.x + 640 + (S.w - 640) / 2 : w / 2, fy, { size: fitSize(ctx, v.footer, land ? S.w - 640 : S.w, land ? 32 : 34, 500, SERIF), weight: 500, family: SERIF, color: rgba(ink, 0.75), alpha: ease.outCubic(seg(t, 1, 0.8)) });
  },
};
