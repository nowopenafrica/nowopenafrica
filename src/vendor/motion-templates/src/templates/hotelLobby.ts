import { type MotionTemplate, SERIF, SIZE, ease, fitSize, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { bell } from './travelKit.ts';

// Hotel lobby screen: a calm looping display for the lobby, lifts and
// restaurant. A gold frame, the hotel name, and three panels in turn — a
// welcome, what is on today, and good-to-know details (breakfast, Wi-Fi,
// check-out) — with a reception bell that rings as each panel opens. Loops
// seamlessly with no sound.

const TAU = Math.PI * 2;

/** "time — event — place": the last two parts are event and place; the rest is the time. */
function eventRow(l: string): [string, string, string] {
  const p = l.split(/\s+(?:—|–|-|\|)\s+/).map((x) => x.trim());
  if (p.length >= 3) return [p.slice(0, p.length - 2).join(' – '), p[p.length - 2], p[p.length - 1]];
  if (p.length === 2) return [p[0], p[1], ''];
  return ['', l, ''];
}

export const hotelLobby: MotionTemplate = {
  id: 'hotel-lobby-screen',
  name: 'Hotel Lobby Screen',
  description: 'A calm looping display for the lobby, lifts and restaurant: a gold frame and the hotel name, then a welcome, what is on today and good-to-know details such as breakfast hours, Wi-Fi and check-out, with a reception bell that rings as each panel opens. Loops seamlessly with no sound. Landscape screen and portrait screen. Choose 10 or 15 seconds.',
  deliverableId: 'digital.digital-screens-and-presentation-advertising.animated-promotional-screen',
  alsoFits: [],
  specId: 'info-screen',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('info-screen'), SIZE.vertical('dooh-portrait')],
  fps: 30,
  duration: 15,
  durations: [10, 15],
  loop: true,
  posterTime: 1.6,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Hotel name', type: 'text', default: 'The Palm Court Hotel', maxLength: 40 },
    { key: 'welcome', label: 'Welcome heading', type: 'text', default: 'Welcome', maxLength: 24 },
    { key: 'welcomeLine', label: 'Welcome message', type: 'text', default: 'We are delighted to host the delegates of the Lagos Energy Summit this week.', maxLength: 110 },
    { key: 'title2', label: 'Panel 2 heading', type: 'text', default: 'Today at the hotel', maxLength: 30 },
    {
      key: 'events',
      label: 'Today (one per line, "time — event — place", up to 4)',
      type: 'longtext',
      default: '9:00am — Summit opening session — Grand Ballroom\n1:00pm — Networking lunch — Garden Terrace\n7:00pm — Live jazz — Rooftop Bar',
      maxLength: 260,
      help: 'Change this each day, or leave it general.',
    },
    { key: 'title3', label: 'Panel 3 heading', type: 'text', default: 'Good to know', maxLength: 30 },
    {
      key: 'info',
      label: 'Good to know (one per line, "label — detail", up to 4)',
      type: 'longtext',
      default: 'Breakfast — 6:30am – 10:30am, Palm Restaurant\nWi-Fi — PalmCourt-Guest (password at reception)\nPool and gym — 6am – 9pm, Level 2\nCheck-out — 12 noon',
      maxLength: 260,
      help: 'Do not show a Wi-Fi password on a screen the public can see unless you are happy to share it.',
    },
    { key: 'footer', label: 'Footer line', type: 'text', default: 'Dial 0 from your room for reception, any time.', maxLength: 70 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#C9A227' },
    { key: 'background', label: 'Background', type: 'color', default: '#101B26' },
  ],
  render({ ctx, w, h, t, d, shape, img, v }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const ph = (t / d) * TAU;
    const m = land ? 60 : 64;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // A soft glow circling once per loop.
    const gx = w * (0.5 + 0.3 * Math.cos(ph));
    const gy = h * (0.5 + 0.25 * Math.sin(ph));
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(w, h) * 0.7);
    g.addColorStop(0, rgba(accent, 0.13));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Gold double frame with a light that travels round it once per loop.
    ctx.strokeStyle = rgba(accent, 0.55);
    ctx.lineWidth = 3;
    ctx.strokeRect(m, m, w - 2 * m, h - 2 * m);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(m + 14, m + 14, w - 2 * m - 28, h - 2 * m - 28);
    const per4 = 2 * (w + h - 4 * m);
    const at = ((t / d) * per4) % per4;
    const pt = (s: number): [number, number] => {
      const W = w - 2 * m;
      const H = h - 2 * m;
      const q = ((s % per4) + per4) % per4;
      if (q < W) return [m + q, m];
      if (q < W + H) return [w - m, m + q - W];
      if (q < 2 * W + H) return [w - m - (q - W - H), h - m];
      return [m, h - m - (q - 2 * W - H)];
    };
    for (let i = 0; i < 24; i++) {
      const [x, y] = pt(at - i * 10);
      ctx.fillStyle = rgba(accent, 0.9 * (1 - i / 24));
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }

    // Header: name centred at the top, with a rule.
    const I: Box = { x: m + 70, y: m + 60, w: w - 2 * m - 140, h: h - 2 * m - 120 };
    brandMark(ctx, img.logo, v.brand, w / 2, I.y + 40, I.w * 0.7, land ? 80 : 90, ink, 'center');
    ctx.fillStyle = accent;
    ctx.fillRect(w / 2 - 60, I.y + 100, 120, 3);

    // Panels.
    const per = d / 3;
    const k = Math.min(2, Math.floor(t / per));
    const lt = t - k * per;
    const pin = ease.outCubic(seg(lt, 0.1, 0.6));
    const pout = 1 - ease.inCubic(seg(lt, per - 0.55, 0.5));
    const pa = Math.min(pin, pout);
    const C: Box = { x: I.x, y: I.y + (land ? 150 : 190), w: I.w, h: I.h - (land ? 150 : 190) - (land ? 90 : 130) };

    // Bell rings as each panel opens.
    const ring = Math.max(0, Math.sin(seg(lt, 0, 0.5) * Math.PI));
    const bs = land ? 110 : 140;
    const bx = land ? C.x + bs / 2 : w / 2;
    const by = land ? C.y + 70 : C.y + 60;
    bell(ctx, bx, by, bs, accent, ring);
    if (ring > 0) {
      ctx.strokeStyle = rgba(accent, 0.7 * ring);
      ctx.lineWidth = 4;
      for (const s of [-1, 1]) {
        for (let j = 0; j < 2; j++) {
          ctx.beginPath();
          ctx.arc(bx, by - bs * 0.2, bs * (0.6 + j * 0.2), s < 0 ? Math.PI * 1.1 : -Math.PI * 0.35, s < 0 ? Math.PI * 1.35 : -Math.PI * 0.1);
          ctx.stroke();
        }
      }
    }

    ctx.save();
    ctx.globalAlpha = pa;
    ctx.translate(0, (1 - pin) * 24);
    const tx = land ? C.x + bs + 50 : C.x;
    const tw = land ? C.w - bs - 50 : C.w;
    const ty = land ? C.y + 70 : C.y + 210;
    const align = land ? 'left' : 'center';
    const ax = land ? tx : w / 2;
    if (k === 0) {
      text(ctx, v.welcome, ax, ty, { size: fitSize(ctx, v.welcome, tw, land ? 130 : 150, 400, SERIF), weight: 400, family: SERIF, color: accent, align });
      paragraph(ctx, v.welcomeLine, ax, ty + (land ? 110 : 130), tw, C.h - (land ? 200 : 360), { max: land ? 64 : 76, weight: 500, color: ink, align, lineH: 1.25 });
    } else {
      const title = k === 1 ? v.title2 : v.title3;
      text(ctx, title, ax, ty, { size: fitSize(ctx, title, tw, land ? 96 : 110, 400, SERIF), weight: 400, family: SERIF, color: accent, align });
      const rows = k === 1 ? lines(v.events, 4).map(eventRow) : lines(v.info, 4).map((l): [string, string, string] => {
        const mm = /^(.*?)\s+(?:—|–|-|\|)\s+(.*)$/.exec(l);
        return mm ? [mm[1], mm[2], ''] : [l, '', ''];
      });
      const top = ty + (land ? 90 : 110);
      const avail = C.y + C.h - top;
      const rh = Math.min(land ? 150 : 210, avail / Math.max(1, rows.length));
      rows.forEach(([a, b, c], i) => {
        const rp = ease.outCubic(seg(lt, 0.4 + i * 0.16, 0.5));
        const y = top + i * rh;
        ctx.save();
        ctx.globalAlpha *= rp;
        ctx.translate((1 - rp) * 30, 0);
        ctx.fillStyle = rgba(accent, 0.3);
        ctx.fillRect(tx, y + rh - 2, tw, 2);
        if (land) {
          const fs = Math.min(46, rh * 0.36);
          text(ctx, a, tx, y + rh / 2, { size: fitSize(ctx, a, tw * 0.26, fs, 700), weight: 700, color: accent, align: 'left' });
          text(ctx, b, tx + tw * 0.3, y + rh / 2, { size: fitSize(ctx, b, c ? tw * 0.42 : tw * 0.68, fs, 600), weight: 600, color: ink, align: 'left' });
          if (c) text(ctx, c, tx + tw, y + rh / 2, { size: fitSize(ctx, c, tw * 0.26, fs * 0.85, 500), weight: 500, color: rgba(ink, 0.75), align: 'right' });
        } else {
          const fs = Math.min(54, rh * 0.26);
          text(ctx, a, tx, y + rh * 0.3, { size: fitSize(ctx, a, tw, fs * 0.85, 700), weight: 700, color: accent, align: 'left' });
          text(ctx, b, tx, y + rh * 0.58, { size: fitSize(ctx, b, tw, fs, 600), weight: 600, color: ink, align: 'left' });
          if (c) text(ctx, c, tx, y + rh * 0.82, { size: fitSize(ctx, c, tw, fs * 0.75, 500), weight: 500, color: rgba(ink, 0.7), align: 'left' });
        }
        ctx.restore();
      });
    }
    ctx.restore();

    // Panel dots and footer.
    const fy = I.y + I.h - (land ? 20 : 40);
    for (let i = 0; i < 3; i++) {
      roundRect(ctx, w / 2 - 66 + i * 48, fy - 60, i === k ? 36 : 16, 8, 4);
      ctx.fillStyle = i === k ? accent : rgba(ink, 0.3);
      ctx.fill();
    }
    text(ctx, v.footer, w / 2, fy, { size: fitSize(ctx, v.footer, I.w, land ? 32 : 36, 500), weight: 500, color: rgba(ink, 0.8) });
  },
};
