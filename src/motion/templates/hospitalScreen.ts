import { type MotionTemplate, SIZE, ease, fitSize, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { safeArea } from './adKit.ts';
import { medCross } from './clinicServices.ts';

// Hospital information screen: a calm looping display for waiting rooms and
// corridors. A header with the hospital name, then three panels in turn —
// departments and where to find them, a health tip, visiting hours — with a
// soft pulse line along the bottom. Loops seamlessly; no sound. Landscape and
// portrait screens.

const TAU = Math.PI * 2;

export const hospitalScreen: MotionTemplate = {
  id: 'hospital-info-screen',
  name: 'Hospital Information Screen',
  description: 'A calm looping display for waiting rooms and corridors: the hospital name, then three panels in turn — departments and where to find them, a health tip and visiting hours — over a soft pulse line. Loops seamlessly with no sound. Landscape and portrait screens. Choose 10 or 15 seconds.',
  deliverableId: 'outdoor.airport-and-public-infrastructure-displays.hospital-digital-information-display',
  alsoFits: [],
  specId: 'dooh-landscape',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('dooh-landscape'), SIZE.vertical('dooh-portrait')],
  fps: 30,
  duration: 15,
  durations: [10, 15],
  loop: true,
  posterTime: 2.5,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Hospital name', type: 'text', default: 'St. Mary’s General Hospital', maxLength: 40 },
    { key: 'welcome', label: 'Welcome line', type: 'text', default: 'Welcome. Please take a number at reception.', maxLength: 60 },
    { key: 'title1', label: 'Panel 1 heading', type: 'text', default: 'Find your department', maxLength: 30 },
    {
      key: 'panel1',
      label: 'Panel 1 (one per line, "department — where", up to 5)',
      type: 'longtext',
      default: 'Outpatients — Ground floor, Block A\nLaboratory — Ground floor, Block B\nMaternity — First floor, Block A\nPharmacy — Next to the main entrance\nRadiology — First floor, Block C',
      maxLength: 300,
      help: 'Use the signs your building has today.',
    },
    { key: 'title2', label: 'Panel 2 heading', type: 'text', default: 'Health tip', maxLength: 30 },
    { key: 'panel2', label: 'Panel 2 message', type: 'longtext', default: 'Wash your hands with soap for 20 seconds before you eat and after using the toilet.', maxLength: 140, help: 'Use advice from your health authority.' },
    { key: 'title3', label: 'Panel 3 heading', type: 'text', default: 'Visiting hours', maxLength: 30 },
    { key: 'panel3', label: 'Panel 3 (one per line, "label — time", up to 4)', type: 'longtext', default: 'Weekdays — 4pm – 7pm\nWeekends — 12pm – 7pm\nMaternity — Partners any time', maxLength: 200 },
    { key: 'footer', label: 'Footer line', type: 'text', default: 'Emergency? Go straight to the A&E entrance on Hospital Road.', maxLength: 70 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#1F7AE0' },
    { key: 'background', label: 'Background', type: 'color', default: '#0E2238' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const S = land ? safeArea(shape, w, h) : { x: 80, y: 120, w: w - 160, h: h - 240 };
    const ph = (t / d) * TAU;

    // Background: two slow glows that come back to where they started.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2; i++) {
      const cx = w * (0.5 + 0.35 * Math.cos(ph + i * Math.PI));
      const cy = h * (0.45 + 0.25 * Math.sin(ph + i * Math.PI));
      const r = Math.max(w, h) * 0.6;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, rgba(accent, 0.18));
      g.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Header: badge, name and welcome line, always on screen.
    const hh = land ? 150 : 260;
    ctx.beginPath();
    ctx.arc(S.x + 50, S.y + 50, 50, 0, TAU);
    ctx.fillStyle = accent;
    ctx.fill();
    medCross(ctx, S.x + 50, S.y + 50, 52, onColor(accent));
    brandMark(ctx, img.logo, v.brand, S.x + 130, S.y + 34, S.w - 130, land ? 56 : 60, ink, 'left', 1);
    text(ctx, v.welcome, S.x + 130, S.y + (land ? 92 : 100), { size: fitSize(ctx, v.welcome, S.w - 130, land ? 32 : 34, 500), weight: 500, color: rgba(ink, 0.75), align: 'left' });
    ctx.fillStyle = rgba(ink, 0.15);
    ctx.fillRect(S.x, S.y + hh - 20, S.w, 2);

    // Panels in turn. Each fades in and out, so the loop point is a clean gap.
    const P: Box = { x: S.x, y: S.y + hh + 20, w: S.w, h: S.h - hh - (land ? 130 : 200) };
    const per = d / 3;
    const k = Math.min(2, Math.floor(t / per));
    const lt = t - k * per;
    const pin = ease.outCubic(seg(lt, 0.15, 0.6));
    const pout = 1 - ease.inCubic(seg(lt, per - 0.6, 0.5));
    const pa = Math.min(pin, pout);
    const titles = [v.title1, v.title2, v.title3];

    // Progress tabs.
    const tabW = (P.w - 40) / 3;
    titles.forEach((tt, i) => {
      const x = P.x + i * (tabW + 20);
      ctx.fillStyle = rgba(ink, 0.15);
      roundRect(ctx, x, P.y, tabW, 10, 5);
      ctx.fill();
      const fill = i < k ? 1 : i === k ? seg(lt, 0, per) : 0;
      if (fill > 0) {
        ctx.fillStyle = i === k ? accent : rgba(accent, 0.6);
        roundRect(ctx, x, P.y, tabW * fill, 10, 5);
        ctx.fill();
      }
      text(ctx, tt, x, P.y + (land ? 48 : 52), { size: fitSize(ctx, tt, tabW, land ? 28 : 30, 700), weight: 700, color: i === k ? ink : rgba(ink, 0.45), align: 'left' });
    });

    const C: Box = { x: P.x, y: P.y + (land ? 110 : 120), w: P.w, h: P.h - (land ? 110 : 120) };
    ctx.save();
    ctx.globalAlpha = pa;
    ctx.translate(0, (1 - pin) * 30);
    text(ctx, titles[k], C.x, C.y + (land ? 40 : 50), { size: fitSize(ctx, titles[k], C.w, land ? 72 : 84, 800), weight: 800, color: accent, align: 'left' });
    const top = C.y + (land ? 120 : 150);
    const avail = C.y + C.h - top;
    if (k === 1) {
      paragraph(ctx, v.panel2, C.x, top + 10, C.w, avail - 20, { max: land ? 76 : 100, weight: 700, color: ink, lineH: 1.18 });
    } else {
      // Split on the first dash only, so ranges such as "4pm – 7pm" stay whole.
      const rows = lines(k === 0 ? v.panel1 : v.panel3, k === 0 ? 5 : 4).map((l) => {
        const m = /^(.*?)\s+(?:—|–|-|\|)\s+(.*)$/.exec(l);
        return m ? [m[1], m[2]] : [l, ''];
      });
      const rowH = Math.min(land ? 130 : 230, avail / Math.max(1, rows.length));
      rows.forEach(([a = '', b = ''], i) => {
        const rp = ease.outCubic(seg(lt, 0.45 + i * 0.18, 0.5));
        const y = top + i * rowH + rowH / 2;
        ctx.save();
        ctx.globalAlpha *= rp;
        ctx.translate((1 - rp) * 40, 0);
        roundRect(ctx, C.x, y - rowH / 2 + 8, C.w, rowH - 16, 18);
        ctx.fillStyle = rgba(ink, 0.07);
        ctx.fill();
        ctx.fillStyle = accent;
        roundRect(ctx, C.x, y - rowH / 2 + 8, 10, rowH - 16, 5);
        ctx.fill();
        if (land) {
          const fs = Math.min(44, rowH * 0.42);
          text(ctx, a, C.x + 44, y, { size: fitSize(ctx, a, C.w * 0.42, fs, 800), weight: 800, color: ink, align: 'left' });
          text(ctx, b, C.x + C.w - 36, y, { size: fitSize(ctx, b, C.w * 0.5, fs * 0.9, 500), weight: 500, color: rgba(ink, 0.85), align: 'right' });
        } else {
          const fs = Math.min(60, rowH * 0.28);
          text(ctx, a, C.x + 44, y - fs * 0.62, { size: fitSize(ctx, a, C.w - 80, fs, 800), weight: 800, color: ink, align: 'left' });
          text(ctx, b, C.x + 44, y + fs * 0.68, { size: fitSize(ctx, b, C.w - 80, fs * 0.82, 500), weight: 500, color: rgba(ink, 0.8), align: 'left' });
        }
        ctx.restore();
      });
    }
    ctx.restore();

    // Footer: a pulse line that travels once per loop, then the footer text.
    const fy = S.y + S.h - (land ? 70 : 110);
    ctx.save();
    ctx.strokeStyle = rgba(accent, 0.8);
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const beat = (x: number) => {
      const u = ((x - S.x) / S.w - t / d + 1) % 1; // travels left to right, period d
      const q = (u * 4) % 1;
      if (q < 0.42 || q > 0.62) return 0;
      const z = (q - 0.42) / 0.2;
      return z < 0.25 ? -z * 4 * 20 : z < 0.5 ? -20 + (z - 0.25) * 4 * 70 : z < 0.75 ? 50 - (z - 0.5) * 4 * 70 : -20 + (z - 0.75) * 4 * 20;
    };
    for (let x = S.x; x <= S.x + S.w; x += 4) {
      const y = fy - 40 - beat(x) * 0.6;
      if (x === S.x) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
    paragraph(ctx, v.footer, S.x, fy - 4, S.w, land ? 60 : 110, { max: land ? 34 : 38, weight: 600, color: mix(ink, accent, 0.25), lineH: 1.15 });
  },
};
