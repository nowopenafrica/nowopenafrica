import { type MotionTemplate, SIZE, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines } from './videoKit.ts';

// Departure board: a split-flap timetable for a bus, coach or ferry
// terminal. Time, destination, bay and days in flap panels that ripple over
// once in each loop, a notice scrolling along the bottom. It shows the
// timetable the operator types, not live running status. Loops seamlessly
// with no sound.

const TAU = Math.PI * 2;

/** One flap panel with its text; `flip` 0..1 folds the top half down once. */
function flap(ctx: CanvasRenderingContext2D, b: Box, s: string, size: number, color: string, panel: string, flip: number, align: 'left' | 'center' = 'left') {
  const r = Math.min(10, b.h * 0.12);
  roundRect(ctx, b.x, b.y, b.w, b.h, r);
  ctx.fillStyle = panel;
  ctx.fill();
  const tx = align === 'center' ? b.x + b.w / 2 : b.x + 18;
  const fs = fitSize(ctx, s, b.w - 30, size, 800);
  text(ctx, s, tx, b.y + b.h / 2 + 2, { size: fs, weight: 800, color, align });
  // The fold: the top half squashes towards the hinge and back.
  if (flip > 0 && flip < 1) {
    const k = Math.abs(Math.cos(flip * Math.PI));
    const top = flip < 0.5;
    const hh = b.h / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(b.x, top ? b.y : b.y + hh, b.w, hh);
    ctx.clip();
    ctx.fillStyle = panel;
    ctx.fillRect(b.x, top ? b.y : b.y + hh, b.w, hh);
    ctx.translate(0, b.y + hh);
    ctx.scale(1, k);
    ctx.translate(0, -(b.y + hh));
    text(ctx, s, tx, b.y + hh + 2, { size: fs, weight: 800, color, align });
    ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - k)})`;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.restore();
  }
  // Hinge line.
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(b.x, b.y + b.h / 2 - 1.5, b.w, 3);
}

export const departureBoard: MotionTemplate = {
  id: 'departure-board',
  name: 'Departure Board',
  description: 'A split-flap timetable for a bus, coach or ferry terminal: time, destination, bay and days in flap panels that ripple over once each loop, with a notice scrolling along the bottom. Shows the timetable you type, not live status. Loops seamlessly with no sound. Landscape screen and portrait screen. Choose 10 or 15 seconds.',
  deliverableId: 'outdoor.airport-and-public-infrastructure-displays.public-transport-information-screen',
  alsoFits: [],
  specId: 'dooh-landscape',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('dooh-landscape'), SIZE.vertical('dooh-portrait')],
  fps: 30,
  duration: 15,
  durations: [10, 15],
  loop: true,
  posterTime: 1,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Operator or terminal name', type: 'text', default: 'Royal Coach Lines', maxLength: 36 },
    { key: 'title', label: 'Board title', type: 'text', default: 'Departures', maxLength: 20 },
    {
      key: 'rows',
      label: 'Timetable (one per line, "time — destination — bay — days" with long dashes, up to 6)',
      type: 'longtext',
      default: '06:30 — Abuja — Bay 3 — Daily\n07:00 — Port Harcourt — Bay 5 — Daily\n08:15 — Ibadan — Bay 1 — Mon – Sat\n09:00 — Enugu — Bay 4 — Daily\n11:30 — Benin City — Bay 2 — Fri – Sun\n14:00 — Accra — Bay 6 — Tue, Thu, Sat',
      maxLength: 420,
      help: 'This is your timetable, not live running status. Update it when times change.',
    },
    { key: 'notice', label: 'Scrolling notice', type: 'text', default: 'Please arrive 30 minutes before departure · Keep your ticket for inspection · Luggage over 20 kg is charged', maxLength: 160 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F5C518' },
    { key: 'background', label: 'Background', type: 'color', default: '#0B0D12' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const m = land ? 60 : 56;
    const rows = lines(v.rows, 6).map((l) => {
      const p = l.split(/\s+(?:—|\|)\s+/).map((x) => x.trim());
      return [p[0] ?? '', p[1] ?? '', p[2] ?? '', p.slice(3).join(' · ')];
    });
    const panel = mix(bg, '#ffffff', 0.08);
    const flapInk = '#F4F1E8';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Header: brand and title. No clock: the board shows a timetable, not live times.
    const hh = land ? 150 : 220;
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, 10);
    brandMark(ctx, img.logo, v.brand, m, m + 40, w * 0.45, land ? 70 : 74, ink, 'left');
    text(ctx, v.title.toUpperCase(), land ? w - m : m, land ? m + 44 : m + 140, { size: fitSize(ctx, v.title.toUpperCase(), land ? w * 0.4 : w - 2 * m, land ? 84 : 96, 900), weight: 900, color: accent, align: land ? 'right' : 'left', spacing: 6 });

    // Column headings.
    const top = hh + (land ? 20 : 30);
    const colsL = [0, 0.15, 0.66, 0.79];
    const W = w - 2 * m;
    const head = ['TIME', 'DESTINATION', 'BAY', 'DAYS'];
    if (land) head.forEach((hd, i) => text(ctx, hd, m + W * colsL[i] + 6, top + 20, { size: 26, weight: 800, color: rgba(ink, 0.55), align: 'left', spacing: 3 }));
    else text(ctx, 'TIME  ·  DESTINATION  ·  BAY  ·  DAYS', m, top + 20, { size: 26, weight: 800, color: rgba(ink, 0.55), align: 'left', spacing: 2 });

    // Rows. A ripple of flips runs down the board once per loop, between
    // 15% and 65% of it, so the loop point is still.
    const tickerH = land ? 96 : 130;
    const bodyTop = top + 50;
    const bodyH = h - tickerH - 30 - bodyTop;
    const n = Math.max(1, rows.length);
    const rh = Math.min(land ? 120 : 230, bodyH / n);
    const flipAt = (i: number, c: number) => d * 0.15 + (i * 4 + c) * Math.min(0.12, (d * 0.5) / (n * 4 + 4));
    rows.forEach(([time, dest, bay, days], i) => {
      const y = bodyTop + i * rh;
      const fl = (c: number) => seg(t, flipAt(i, c), 0.35);
      // Alternate row tint.
      if (i % 2 === 0) {
        ctx.fillStyle = rgba(ink, 0.03);
        ctx.fillRect(m - 16, y - 4, W + 32, rh - 4);
      }
      if (land) {
        const ph = rh - 22;
        const py = y + 6;
        flap(ctx, { x: m + W * colsL[0], y: py, w: W * 0.14, h: ph }, time, ph * 0.56, accent, panel, fl(0), 'center');
        flap(ctx, { x: m + W * colsL[1], y: py, w: W * 0.5, h: ph }, dest.toUpperCase(), ph * 0.56, flapInk, panel, fl(1));
        flap(ctx, { x: m + W * colsL[2], y: py, w: W * 0.12, h: ph }, bay.toUpperCase(), ph * 0.5, flapInk, panel, fl(2), 'center');
        flap(ctx, { x: m + W * colsL[3], y: py, w: W * 0.21, h: ph }, days.toUpperCase(), ph * 0.42, flapInk, panel, fl(3));
      } else {
        const ph = (rh - 30) * 0.56;
        const ph2 = (rh - 30) - ph - 10;
        const py = y + 8;
        flap(ctx, { x: m, y: py, w: W * 0.28, h: ph }, time, ph * 0.6, accent, panel, fl(0), 'center');
        flap(ctx, { x: m + W * 0.3, y: py, w: W * 0.7, h: ph }, dest.toUpperCase(), ph * 0.56, flapInk, panel, fl(1));
        flap(ctx, { x: m + W * 0.3, y: py + ph + 10, w: W * 0.26, h: ph2 }, bay.toUpperCase(), ph2 * 0.56, flapInk, panel, fl(2), 'center');
        flap(ctx, { x: m + W * 0.58, y: py + ph + 10, w: W * 0.42, h: ph2 }, days.toUpperCase(), ph2 * 0.5, flapInk, panel, fl(3));
      }
    });

    // Ticker: scrolls exactly one copy of the notice per loop.
    const ty = h - tickerH;
    ctx.fillStyle = accent;
    ctx.fillRect(0, ty, w, tickerH);
    const aink = onColor(accent);
    const fs = land ? 44 : 50;
    ctx.font = font(fs, 800);
    const msg = `${v.notice}   •   `;
    const mw = Math.max(1, ctx.measureText(msg).width);
    const copies = Math.ceil(w / mw) + 1;
    const span = mw * Math.max(1, Math.round((w * 0.6) / mw));
    const off = -((t / d) * span) % mw;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, ty, w, tickerH);
    ctx.clip();
    for (let k = 0; k <= copies; k++) text(ctx, msg, off + k * mw, ty + tickerH / 2 + 2, { size: fs, weight: 800, color: aink, align: 'left' });
    ctx.restore();
    // A small pulse marker at the ticker's left edge.
    const pulse = 0.5 + 0.5 * Math.cos((t / d) * TAU * 3);
    ctx.beginPath();
    ctx.arc(m * 0.5, ty + tickerH / 2, 8 + 4 * pulse, 0, TAU);
    ctx.fillStyle = rgba(aink, 0.6);
    ctx.fill();
  },
};
