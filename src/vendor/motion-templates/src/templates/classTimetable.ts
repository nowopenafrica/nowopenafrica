import { type MotionTemplate, SIZE, ease, fitSize, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, parts, safeArea } from './adKit.ts';

// Class timetable: a split-flap board flips from day to day while that day's
// classes slide in as rows with a time block, the class and the coach. A day
// strip along the bottom marks where you are in the week, and it ends on the
// booking line. Portrait, vertical (WhatsApp Status) and square.

/** Group "Day — time — class — coach" lines by day, keeping order. */
function byDay(src: string) {
  const out: { day: string; rows: [string, string, string][] }[] = [];
  lines(src, 24).forEach((l) => {
    const [day = '', time = '', cls = '', coach = ''] = parts(l);
    let g = out.find((x) => x.day === day);
    if (!g) {
      if (out.length >= 7) return;
      g = { day, rows: [] };
      out.push(g);
    }
    if (g.rows.length < 4) g.rows.push([time, cls, coach]);
  });
  return out;
}

export const classTimetable: MotionTemplate = {
  id: 'gym-class-timetable',
  name: 'Class Timetable',
  description: 'A split-flap board flips from day to day while that day’s classes slide in with a time block, the class and the coach, a day strip shows where you are in the week, and it ends on how to book. For gyms, yoga and dance studios, swimming and sports clubs. Portrait, vertical and square. Choose 10, 15 or 20 seconds.',
  deliverableId: 'social.instagram.feed.animated-announcement',
  alsoFits: ['social.whatsapp-and-messaging-platforms.animated-whatsapp-status'],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('whatsapp-status'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 4,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Gym or studio name', type: 'text', default: 'Ironhouse Gym', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'This week’s classes', maxLength: 30 },
    {
      key: 'classes',
      label: 'Classes (one per line, "day — time — class — coach"; up to 7 days of 4)',
      type: 'longtext',
      default: 'Mon — 6:00am — HIIT Blast — Coach Tunde\nMon — 6:00pm — Spin — Coach Ada\nWed — 6:30am — Strength 101 — Coach Tunde\nWed — 7:00pm — Afro Dance — Coach Zee\nFri — 6:00am — Boot Camp — Coach Ada\nFri — 5:30pm — Boxing — Coach Musa\nSat — 8:00am — Yoga Flow — Coach Lola',
      maxLength: 900,
    },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book your spot', maxLength: 30 },
    { key: 'contact', label: 'How to book', type: 'text', default: 'WhatsApp 0803 000 0002', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF6B2C' },
    { key: 'background', label: 'Background', type: 'color', default: '#151518' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const days = byDay(v.classes);
    const n = Math.max(1, days.length);
    const listAt = 1.4;
    const endAt = d - 2.6;
    const per = (endAt - listAt) / n;
    const cur = Math.min(n - 1, Math.max(0, Math.floor((t - listAt) / per)));
    const local = t - listAt - cur * per;
    const toEnd = ease.inOutCubic(seg(t, endAt, 0.5));

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Diagonal accent band in the corner.
    ctx.save();
    ctx.translate(w, 0);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = rgba(accent, 0.12);
    ctx.fillRect(-200, -60, 400, 300);
    ctx.restore();

    const hp = ease.outCubic(seg(t, 0.1, 0.6));
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 26, S.w * 0.6, vert ? 56 : 44, rgba(ink, 0.8), 'left', hp);
    text(ctx, v.headline.toUpperCase(), S.x, S.y + (vert ? 110 : 90), { size: fitSize(ctx, v.headline.toUpperCase(), S.w, vert ? 70 : 56, 900), weight: 900, color: ink, align: 'left', alpha: hp });

    // Split-flap day board.
    const fb: Box = { x: S.x, y: S.y + (vert ? 180 : 140), w: sq ? 300 : S.w, h: sq ? 220 : vert ? 260 : 200 };
    const bp = ease.outCubic(seg(t, 0.5, 0.6)) * (1 - toEnd);
    if (bp > 0) {
      const curDay = (days[cur]?.day ?? '').toUpperCase();
      const prevDay = (days[Math.max(0, cur - 1)]?.day ?? '').toUpperCase();
      const flip = cur > 0 ? seg(local, 0, 0.5) : 1;
      const dayFs = (s: string) => fitSize(ctx, s, fb.w - 60, fb.h * 0.62, 900);
      ctx.save();
      ctx.globalAlpha = bp;
      const half = fb.h / 2;
      const card = (yy: number, hh: number) => {
        roundRect(ctx, fb.x, yy, fb.w, hh, 18);
        ctx.fillStyle = mix(bg, '#ffffff', 0.08);
        ctx.fill();
      };
      const word = (s: string, clipY: number, clipH: number) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(fb.x, clipY, fb.w, clipH);
        ctx.clip();
        text(ctx, s, fb.x + fb.w / 2, fb.y + half, { size: dayFs(s), weight: 900, color: accent });
        ctx.restore();
      };
      // Static halves: top shows the new day, bottom the old until the flap lands.
      card(fb.y, half - 3);
      word(curDay, fb.y, half - 3);
      card(fb.y + half + 3, half - 3);
      word(flip < 1 ? prevDay : curDay, fb.y + half + 3, half - 3);
      // The flap: the old day's top half folds down onto the hinge, then the
      // new day's bottom half unfolds from it.
      if (flip < 1) {
        const first = flip < 0.5;
        const sy = first ? Math.cos(flip * Math.PI) : -Math.cos(flip * Math.PI);
        ctx.save();
        ctx.translate(0, fb.y + half);
        ctx.scale(1, Math.max(0.001, sy));
        ctx.translate(0, -(fb.y + half));
        if (first) {
          card(fb.y, half - 3);
          word(prevDay, fb.y, half - 3);
        } else {
          card(fb.y + half + 3, half - 3);
          word(curDay, fb.y + half + 3, half - 3);
        }
        ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - sy)})`;
        ctx.fillRect(fb.x, first ? fb.y : fb.y + half, fb.w, half);
        ctx.restore();
      }
      ctx.fillStyle = bg;
      ctx.fillRect(fb.x - 4, fb.y + half - 3, fb.w + 8, 6);
      ctx.restore();
    }

    // Class rows for the current day.
    const L: Box = sq ? { x: fb.x + fb.w + 40, y: fb.y, w: S.x + S.w - fb.x - fb.w - 40, h: S.h - (fb.y - S.y) - 120 } : { x: S.x, y: fb.y + fb.h + 40, w: S.w, h: S.y + S.h - fb.y - fb.h - (vert ? 220 : 160) };
    const rows = days[cur]?.rows ?? [];
    const rowH = Math.min(vert ? 240 : sq ? 170 : 190, L.h / 4);
    const leave = cur < n - 1 ? 1 - ease.inCubic(seg(local, per - 0.3, 0.3)) : 1 - toEnd;
    rows.forEach(([time, cls, coach], i) => {
      const p = ease.outCubic(seg(local, 0.35 + i * 0.15, 0.45)) * leave;
      if (p <= 0 || t < listAt) return;
      const y = L.y + i * rowH;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.translate((1 - p) * 80, 0);
      const tw = sq ? 160 : vert ? 260 : 230;
      roundRect(ctx, L.x, y, tw, rowH - 18, 16);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, time, L.x + tw / 2, y + (rowH - 18) / 2, { size: fitSize(ctx, time, tw - 24, vert ? 48 : 40, 900), weight: 900, color: onColor(accent) });
      const cx = L.x + tw + 28;
      const cw = L.w - tw - 28;
      text(ctx, cls, cx, y + (rowH - 18) * 0.36, { size: fitSize(ctx, cls, cw, vert ? 62 : sq ? 42 : 54, 800), weight: 800, color: ink, align: 'left' });
      text(ctx, coach, cx, y + (rowH - 18) * 0.76, { size: fitSize(ctx, coach, cw, vert ? 38 : 32, 500), weight: 500, color: rgba(ink, 0.65), align: 'left' });
      ctx.restore();
    });

    // Day strip.
    const sy = S.y + S.h - (vert ? 140 : 70);
    const sp = ease.outCubic(seg(t, 0.8, 0.6)) * (1 - toEnd);
    if (sp > 0) {
      const sw = Math.min(150, S.w / n);
      days.forEach((g, i) => {
        const x = S.x + i * sw;
        const on = i === cur && t >= listAt;
        ctx.fillStyle = on ? accent : rgba(ink, i < cur ? 0.35 : 0.15);
        ctx.globalAlpha = sp;
        roundRect(ctx, x + 4, sy + 30, sw - 8, 8, 4);
        ctx.fill();
        text(ctx, g.day.slice(0, 3).toUpperCase(), x + sw / 2, sy, { size: vert ? 28 : 24, weight: 800, color: on ? accent : rgba(ink, 0.6) });
        ctx.globalAlpha = 1;
      });
    }

    // Close.
    const ep = ease.outBack(seg(t, endAt + 0.2, 0.6));
    if (ep > 0) {
      const cy = sq ? S.y + S.h * 0.5 : fb.y + fb.h + L.h * 0.35;
      ctaPill(ctx, v.cta, w / 2, cy, S.w, accent, ep, { align: 'center', size: vert ? 50 : 40, height: vert ? 116 : 96 });
      paragraph(ctx, v.contact, w / 2, cy + (vert ? 100 : 80), S.w, 120, { max: vert ? 42 : 34, weight: 700, color: ink, align: 'center', alpha: ease.outCubic(seg(t, endAt + 0.6, 0.5)) });
    }
  },
};
