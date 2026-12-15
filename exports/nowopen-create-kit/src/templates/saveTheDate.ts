import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, paragraph } from './videoKit.ts';
import { mixHex, safeArea } from './adKit.ts';

// Save the date: a calendar page for the month drops in, the days fill in,
// and a hand-drawn heart loops round the day. Then the couple's photo rises
// in an arch with the names, the city and "invitation to follow".
// Vertical story, portrait and square.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** An arch-topped box path. */
function arch(ctx: CanvasRenderingContext2D, b: Box) {
  const r = b.w / 2;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y + b.h);
  ctx.lineTo(b.x, b.y + r);
  ctx.arc(b.x + r, b.y + r, r, Math.PI, 0);
  ctx.lineTo(b.x + b.w, b.y + b.h);
  ctx.closePath();
}

/** A heart outline as a path around (cx, cy), drawn up to fraction p. */
function heartPoints(cx: number, cy: number, s: number) {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 80; i++) {
    const a = (i / 80) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(a), 3);
    const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
    pts.push([cx + (x * s) / 16, cy - (y * s) / 16]);
  }
  return pts;
}

export const saveTheDate: MotionTemplate = {
  id: 'save-the-date',
  name: 'Save the Date',
  description: 'A calendar page for your month drops in and fills with days, a hand-drawn heart loops round the big day, then your photo rises in an arch with your names, the city and “invitation to follow”. For weddings, engagements and other celebrations. Vertical story, portrait and square. Choose 10, 12 or 15 seconds.',
  deliverableId: 'events.entertainment-and-celebrations.celebration-announcement',
  alsoFits: [],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 12,
  durations: [10, 12, 15],
  loop: false,
  posterTime: 9,
  fields: [
    { key: 'photo', label: 'Couple photo (optional)', type: 'image' },
    { key: 'kicker', label: 'Heading', type: 'text', default: 'Save the date', maxLength: 30 },
    { key: 'names', label: 'Names', type: 'text', default: 'Zainab & Kwame', maxLength: 40 },
    { key: 'day', label: 'Day of the month', type: 'text', default: '18', maxLength: 2 },
    { key: 'month', label: 'Month', type: 'select', default: 'December', options: MONTHS },
    { key: 'year', label: 'Year', type: 'text', default: '2027', maxLength: 4 },
    { key: 'place', label: 'City or venue', type: 'text', default: 'Accra, Ghana', maxLength: 50 },
    { key: 'note', label: 'Small print', type: 'text', default: 'Formal invitation to follow', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#B5476B' },
    { key: 'background', label: 'Background', type: 'color', default: '#F7EFE8' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const sq = shape === 'square';
    const k = d / 12;
    const m = Math.max(0, MONTHS.indexOf(v.month));
    const year = parseInt(v.year, 10) || 2027;
    const daysIn = new Date(year, m + 1, 0).getDate();
    const first = new Date(year, m, 1).getDay();
    const day = Math.min(daysIn, Math.max(1, parseInt(v.day, 10) || 1));
    const swapAt = 5.2 * k;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Paper texture: faint diagonal lines.
    ctx.save();
    ctx.strokeStyle = rgba(ink, 0.035);
    ctx.lineWidth = 2;
    for (let x = -h; x < w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.stroke();
    }
    ctx.restore();

    // --- Part 1: the calendar page. In square it slides left to make room.
    const cw = sq ? 540 : S.w;
    const cellW = cw / 7;
    const cellH = sq ? 70 : cellW * 0.95;
    const rows = Math.ceil((first + daysIn) / 7);
    const calH = 140 + 70 + rows * cellH;
    const out = ease.inOutCubic(seg(t, swapAt, 0.9));
    const calX = sq ? lerpN(w / 2 - cw / 2, S.x, out) : S.x;
    const calY0 = sq ? h / 2 - calH / 2 : shape === 'vertical' ? S.y + 60 : S.y + 20;
    const calY = sq ? calY0 : lerpN(calY0, -calH - 40, out);
    const drop = ease.outBack(seg(t, 0.2, 0.8));
    if (t > 0.2 && calY > -calH) {
      ctx.save();
      ctx.translate(calX + cw / 2, calY - (1 - drop) * 200);
      ctx.rotate((1 - drop) * -0.08);
      ctx.translate(-(calX + cw / 2), -calY);
      ctx.shadowColor = 'rgba(0,0,0,0.12)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      roundRect(ctx, calX - 20, calY - 20, cw + 40, calH + 40, 26);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // Header band with the month and year.
      roundRect(ctx, calX - 20, calY - 20, cw + 40, 150, 26);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillRect(calX - 20, calY + 90, cw + 40, 40);
      text(ctx, `${MONTHS[m]} ${year}`.toUpperCase(), calX + cw / 2, calY + 56, { size: fitSize(ctx, `${MONTHS[m]} ${year}`.toUpperCase(), cw - 40, sq ? 48 : 60, 800), weight: 800, color: onColor(accent), spacing: 6 });
      const gy = calY + 140;
      DAYS.forEach((dn, i) => text(ctx, dn, calX + cellW * (i + 0.5), gy + 30, { size: sq ? 26 : 32, weight: 800, color: rgba('#000000', 0.45) }));
      for (let i = 1; i <= daysIn; i++) {
        const cell = first + i - 1;
        const cx = calX + cellW * ((cell % 7) + 0.5);
        const cy = gy + 70 + cellH * (Math.floor(cell / 7) + 0.5);
        const ap = ease.outCubic(seg(t, 0.9 + i * 0.035, 0.4));
        const isDay = i === day;
        text(ctx, String(i), cx, cy, { size: sq ? 30 : 38, weight: isDay ? 900 : 600, color: isDay ? accent : '#333333', alpha: ap });
        if (isDay) {
          // Hand-drawn heart loops round the day.
          const hp = ease.inOutCubic(seg(t, 2.6 * k, 1.3));
          const pts = heartPoints(cx, cy + 2, Math.min(cellW, cellH) * 0.5);
          const upto = Math.floor(pts.length * hp);
          if (upto > 1) {
            ctx.save();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 5;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let j = 1; j < upto; j++) ctx.lineTo(pts[j][0] + Math.sin(j * 1.7) * 1.5, pts[j][1]);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      ctx.restore();
    }

    // Heading above or beside the calendar during part 1.
    const h1 = ease.outCubic(seg(t, 1.6 * k, 0.8)) * (sq ? 1 : 1 - out);
    if (!sq) {
      text(ctx, v.kicker, w / 2, calY0 + calH + (shape === 'vertical' ? 150 : 100), { size: fitSize(ctx, v.kicker, S.w, shape === 'vertical' ? 120 : 96, 400, SERIF), weight: 400, family: SERIF, color: ink, alpha: h1 });
      text(ctx, `${day} ${MONTHS[m]} ${year}`.toUpperCase(), w / 2, calY0 + calH + (shape === 'vertical' ? 250 : 180), { size: fitSize(ctx, `${day} ${MONTHS[m]} ${year}`.toUpperCase(), S.w, 44, 700), weight: 700, color: accent, alpha: h1, spacing: 6 });
    }

    // --- Part 2: photo in an arch, names and details.
    const pp = ease.outCubic(seg(t, swapAt + 0.3, 1));
    if (pp > 0) {
      const ab: Box = sq
        ? { x: S.x + 630, y: S.y + 20, w: S.w - 630, h: 420 }
        : shape === 'vertical'
          ? { x: w / 2 - 300, y: S.y + 40, w: 600, h: 720 }
          : { x: w / 2 - 230, y: S.y + 10, w: 460, h: 540 };
      const rise = (1 - pp) * 120;
      ctx.save();
      ctx.globalAlpha = pp;
      ctx.translate(0, rise);
      ctx.lineWidth = 3;
      ctx.strokeStyle = accent;
      arch(ctx, { x: ab.x - 16, y: ab.y - 16, w: ab.w + 32, h: ab.h + 32 });
      ctx.stroke();
      arch(ctx, ab);
      ctx.clip();
      if (img.photo) cover(ctx, img.photo, ab.x, ab.y, ab.w, ab.h, 1.06 - 0.06 * seg(t, swapAt, d - swapAt));
      else {
        const g = ctx.createLinearGradient(0, ab.y, 0, ab.y + ab.h);
        g.addColorStop(0, mixHex(accent, '#FFFFFF', 0.55));
        g.addColorStop(1, accent);
        ctx.fillStyle = g;
        ctx.fillRect(ab.x, ab.y, ab.w, ab.h);
        text(ctx, '♥', ab.x + ab.w / 2, ab.y + ab.h * 0.55, { size: ab.w * 0.35, color: rgba('#FFFFFF', 0.6) });
      }
      ctx.restore();

      const tx = sq ? S.x + 630 + (S.w - 630) / 2 : w / 2;
      const tw = sq ? S.w - 630 : S.w;
      let y = sq ? ab.y + ab.h + 70 : ab.y + ab.h + (shape === 'vertical' ? 110 : 80);
      const np = ease.outCubic(seg(t, swapAt + 0.9, 0.8));
      if (!sq) {
        text(ctx, v.kicker.toUpperCase(), tx, y, { size: fitSize(ctx, v.kicker.toUpperCase(), tw, 36, 700), weight: 700, color: accent, alpha: np, spacing: 8 });
        y += shape === 'vertical' ? 100 : 80;
      }
      const nm = paragraph(ctx, v.names, tx, y - (sq ? 0 : 30), tw, sq ? 150 : 200, { max: sq ? 64 : shape === 'vertical' ? 110 : 90, weight: 400, family: SERIF, color: ink, align: 'center', alpha: np, lineH: 1.05 });
      y += nm.height + (sq ? 20 : 10);
      const dp = ease.outCubic(seg(t, swapAt + 1.3, 0.8));
      const dateStr = `${day} ${MONTHS[m]} ${year}`;
      text(ctx, sq ? dateStr.toUpperCase() : dateStr, tx, y + 20, { size: fitSize(ctx, sq ? dateStr.toUpperCase() : dateStr, sq ? tw - 50 : tw, sq ? 34 : 52, 700), weight: 700, color: sq ? accent : ink, alpha: dp, spacing: sq ? 4 : 0 });
      text(ctx, v.place, tx, y + (sq ? 70 : 90), { size: fitSize(ctx, v.place, tw, sq ? 30 : 40, 600), weight: 600, color: ink, alpha: dp * 0.8 });
      const fp = ease.outCubic(seg(t, swapAt + 1.8, 0.8));
      text(ctx, v.note, tx, y + (sq ? 120 : 160), { size: fitSize(ctx, v.note, tw, sq ? 26 : 34, 400, SERIF), weight: 400, family: SERIF, color: ink, alpha: fp * 0.7 });
    }
  },
};

const lerpN = (a: number, b: number, p: number) => a + (b - a) * p;
