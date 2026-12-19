import { type MotionTemplate, SIZE, ease, fitSize, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, safeArea } from './adKit.ts';
import { parcel, truck } from './travelKit.ts';

// Delivery steps: how a delivery works, as a parcel travelling a track
// through numbered stations. Each station lights up with its step and
// detail as the parcel arrives, a "Delivered" stamp lands at the end, then
// a truck drives off and the promise and contact close it.

export const deliverySteps: MotionTemplate = {
  id: 'delivery-steps',
  name: 'Delivery Steps',
  description: 'How your delivery works, as a parcel travelling a track through numbered stations: each one lights up with its step as the parcel arrives, a “Delivered” stamp lands at the end, then a truck drives off with your promise and contact. For couriers, logistics companies, online shops and dispatch riders. Landscape, vertical reel and square. Choose 10, 15 or 20 seconds.',
  deliverableId: 'data.processes-timelines-and-maps.animated-process-diagram',
  alsoFits: ['education.explainer-videos.business-explainer-video'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 9,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'SwiftLine Logistics', maxLength: 40 },
    { key: 'title', label: 'Title', type: 'text', default: 'How your delivery works', maxLength: 40 },
    {
      key: 'steps',
      label: 'Steps (one per line, "step — detail", up to 5)',
      type: 'longtext',
      default: 'Book — Order online or on WhatsApp\nPick-up — We collect from your door\nSort — Packed and labelled at our hub\nOn the way — Track it with your waybill number\nDelivered — Signed for at the door',
      maxLength: 300,
      help: 'Describe your real process, step by step.',
    },
    { key: 'promise', label: 'Promise', type: 'text', default: 'Same-day delivery within Lagos', maxLength: 50, help: 'Only promise what you deliver every time.' },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a pick-up', maxLength: 26 },
    { key: 'contact', label: 'Phone or website', type: 'text', default: '0805 000 0000 · swiftline.example', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F2A900' },
    { key: 'background', label: 'Background', type: 'color', default: '#0F1A2B' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const S = safeArea(shape, w, h);
    const steps = lines(v.steps, 5).map((l) => {
      const m = /^(.*?)\s+(?:—|–|-|\|)\s+(.*)$/.exec(l);
      return m ? [m[1], m[2]] : [l, ''];
    });
    const n = Math.max(1, steps.length);
    const runAt = 1.4;
    const endAt = d - 3.4;
    const runEnd = endAt - 0.9;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Faint dotted grid.
    ctx.fillStyle = rgba(ink, 0.06);
    for (let x = 30; x < w; x += 60) for (let y = 30; y < h; y += 60) ctx.fillRect(x, y, 4, 4);

    // Header.
    const hp = ease.outCubic(seg(t, 0.1, 0.6));
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 30, S.w * 0.5, 56, accent, 'left', hp);
    text(ctx, v.title, S.x, S.y + 110, { size: fitSize(ctx, v.title, S.w, land ? 76 : 72, 900), weight: 900, color: ink, align: 'left', alpha: hp });

    // Station positions along the track.
    const T: Box = land ? { x: S.x + 80, y: S.y + 200, w: S.w - 160, h: S.h - 300 } : vert ? { x: S.x + 60, y: S.y + 210, w: S.w - 60, h: S.h - 300 } : { x: S.x + 60, y: S.y + 190, w: S.w - 120, h: S.h - 300 };
    const horiz = !vert;
    const pos = (i: number): [number, number] => {
      const f = n === 1 ? 0.5 : i / (n - 1);
      return horiz ? [T.x + T.w * f, T.y + T.h * (land ? 0.38 : 0.42)] : [T.x + 50, T.y + T.h * f * 0.92];
    };
    const [x0, y0] = pos(0);
    const [x1, y1] = pos(n - 1);

    // Track.
    const tp = ease.inOutCubic(seg(t, 0.6, 0.8));
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(ink, 0.15);
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + (x1 - x0) * tp, y0 + (y1 - y0) * tp);
    ctx.stroke();
    // Progress fill follows the parcel.
    const prog = Math.max(0, Math.min(1, (t - runAt) / (runEnd - runAt)));
    // Each leg: travel for the first 60%, then wait at the station.
    const legs = Math.max(1, n - 1);
    const u = prog * legs;
    const j = Math.min(legs - 1, Math.floor(u));
    const pf = prog >= 1 ? 1 : (j + ease.inOutCubic(Math.min(1, (u - j) / 0.6))) / legs;
    const px = x0 + (x1 - x0) * Math.max(0, pf);
    const py = y0 + (y1 - y0) * Math.max(0, pf);
    if (t > runAt) {
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(px, py);
      ctx.stroke();
    }
    ctx.restore();

    // Stations.
    steps.forEach(([name, detail], i) => {
      const [sx, sy] = pos(i);
      const appear = ease.outBack(seg(t, 0.7 + i * 0.1, 0.5));
      const lit = t > runAt ? Math.max(0, Math.min(1, (pf * legs - i) * 6 + 1)) : 0;
      const r = 44;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(Math.max(0, appear), Math.max(0, appear));
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = lit > 0 ? mix(bg, accent, lit) : mix(bg, ink, 0.12);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 5;
      ctx.stroke();
      if (i === n - 1 && lit > 0.5) drawIcon(ctx, 'check', 0, 0, 40, onColor(accent));
      else text(ctx, String(i + 1), 0, 2, { size: 40, weight: 900, color: lit > 0.5 ? onColor(accent) : ink });
      ctx.restore();
      // Labels: above/below alternately when horizontal, beside when vertical.
      const la = Math.max(0.35, lit) * Math.min(1, Math.max(0, appear));
      if (horiz) {
        const below = land || i % 2 === 0;
        const lw = Math.min(T.w / n + (land ? 0 : 60), 360);
        const ly = below ? sy + r + 30 : sy - r - 30 - (land ? 0 : 110);
        text(ctx, name, sx, ly + 20, { size: fitSize(ctx, name, lw, land ? 52 : 38, 800), weight: 800, color: lit > 0 ? accent : ink, alpha: la });
        paragraph(ctx, detail, sx, ly + 60, lw, 130, { max: land ? 36 : 28, weight: 500, color: ink, align: 'center', lineH: 1.15, alpha: la });
      } else {
        const lx = sx + r + 34;
        const lw = T.x + T.w - lx;
        text(ctx, name, lx, sy - 22, { size: fitSize(ctx, name, lw, 50, 800), weight: 800, color: lit > 0 ? accent : ink, align: 'left', alpha: la });
        paragraph(ctx, detail, lx, sy + 6, lw, 90, { max: 34, weight: 500, color: ink, lineH: 1.15, alpha: la });
      }
    });

    // The parcel riding the track.
    if (t > runAt - 0.3 && t < endAt + 0.2) {
      const bob = Math.sin(t * 12) * 4;
      const ap = ease.outBack(seg(t, runAt - 0.3, 0.4));
      const off = horiz ? [0, -86] : [-110, 0];
      parcel(ctx, px + off[0], py + off[1] + bob, 76 * Math.max(0, ap), '#C8935A', accent);
    }

    // Delivered stamp at the last station.
    const st = ease.outBack(seg(t, runEnd, 0.4));
    if (st > 0 && t < endAt + 0.3) {
      const [lx, ly] = pos(n - 1);
      ctx.save();
      ctx.translate(horiz ? lx - (land ? 120 : 140) : lx + 330, horiz ? ly - 150 : ly - 120);
      ctx.rotate(-0.16);
      ctx.scale(2.2 - 1.2 * Math.min(1, st), 2.2 - 1.2 * Math.min(1, st));
      ctx.globalAlpha = Math.min(1, st) * (1 - ease.inCubic(seg(t, endAt - 0.2, 0.4)));
      ctx.strokeStyle = '#3BD16F';
      ctx.lineWidth = 6;
      roundRect(ctx, -150, -42, 300, 84, 12);
      ctx.stroke();
      text(ctx, 'DELIVERED', 0, 2, { size: 46, weight: 900, color: '#3BD16F', spacing: 4 });
      ctx.restore();
    }

    // Close: a truck drives across, then the promise and contact.
    if (t >= endAt - 0.4) {
      const fade = ease.inOutCubic(seg(t, endAt - 0.4, 0.6));
      ctx.fillStyle = rgba(bg, 0.94 * fade);
      ctx.fillRect(0, S.y + 160, w, h - S.y - 160);
      const ts = land ? 360 : 300;
      const roadY = land ? h * 0.48 : vert ? S.y + S.h * 0.42 : h * 0.5;
      const tx = -ts + ease.inOutCubic(seg(t, endAt - 0.2, 1.4)) * (w + ts * 2) * 0.62;
      ctx.fillStyle = rgba(ink, 0.15);
      ctx.fillRect(0, roadY + 2, w * fade, 6);
      const box = truck(ctx, tx, roadY, ts, accent, mix(accent, '#000000', 0.25), t * 8);
      text(ctx, v.brand, box.x + box.w / 2, box.y + box.h / 2, { size: fitSize(ctx, v.brand, box.w - 20, box.h * 0.4, 900), weight: 900, color: onColor(accent) });
      const pp = ease.outCubic(seg(t, endAt + 0.4, 0.5));
      paragraph(ctx, v.promise, w / 2, roadY + 60, S.w, 180, { max: land ? 70 : 64, weight: 900, color: ink, align: 'center', lineH: 1.05, alpha: pp });
      const cy = roadY + (land ? 260 : 300);
      ctaPill(ctx, v.cta, w / 2, cy, S.w, accent, ease.outBack(seg(t, endAt + 0.8, 0.6)), { align: 'center' });
      text(ctx, v.contact, w / 2, cy + 100, { size: fitSize(ctx, v.contact, S.w, 36, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 1.1, 0.5)) });
    }
  },
};
