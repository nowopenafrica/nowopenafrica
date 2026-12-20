import { type MotionTemplate, SIZE, ease, fitSize, font, mix, onColor, rgba, seg, text } from '../engine.ts';
import { type Box, brandMark, countUp, lines, paragraph } from './videoKit.ts';
import { ctaPill, mixHex, safeArea } from './adKit.ts';

// Logistics in numbers: shipping containers are lowered on crane cables and
// stack up, each with one of your figures counting up on its side. The
// period the figures cover sits under the title; ends on a button. Figures
// must be real, for the period named.

const SHADES = (c: string) => [c, mixHex(c, '#1E5AA8', 0.6), mixHex(c, '#2E8B57', 0.6), mixHex(c, '#B03A2E', 0.55)];

/** A corrugated shipping container side, with doors on the right end. */
function container(ctx: CanvasRenderingContext2D, b: Box, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  // Corrugation.
  for (let x = b.x + 14; x < b.x + b.w - 14; x += 22) {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, b.y + 10, 8, b.h - 20);
  }
  // Frame and corner castings.
  ctx.strokeStyle = mix(color, '#000000', 0.35);
  ctx.lineWidth = 8;
  ctx.strokeRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8);
  ctx.fillStyle = mix(color, '#000000', 0.45);
  for (const [cx, cy] of [[b.x, b.y], [b.x + b.w - 22, b.y], [b.x, b.y + b.h - 18], [b.x + b.w - 22, b.y + b.h - 18]]) ctx.fillRect(cx, cy, 22, 18);
}

export const logisticsStats: MotionTemplate = {
  id: 'logistics-in-numbers',
  name: 'Logistics in Numbers',
  description: 'Shipping containers are lowered on crane cables and stack up, each with one of your figures counting up on its side (deliveries, on-time rate, cities, fleet), the period they cover under the title, ending on a button. For logistics, haulage, courier and freight companies. Square, landscape and portrait. Choose 10, 15 or 20 seconds.',
  deliverableId: 'social.linkedin.animated-business-statistics',
  alsoFits: ['data.animated-data-and-statistics.animated-counters'],
  specId: 'social-feed-1x1',
  width: 1080,
  height: 1080,
  sizes: [SIZE.square('social-feed-1x1'), SIZE.landscape('social-landscape-16x9'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 9,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Company name', type: 'text', default: 'SwiftLine Logistics', maxLength: 40 },
    { key: 'title', label: 'Title', type: 'text', default: 'Our year in numbers', maxLength: 40 },
    { key: 'period', label: 'Period the figures cover', type: 'text', default: 'January – December 2025', maxLength: 40, help: 'Always say which period the figures are for.' },
    {
      key: 'stats',
      label: 'Figures (one per line, "figure — what it counts", up to 4)',
      type: 'longtext',
      default: '48,500 — deliveries completed\n96% — delivered on the promised day\n22 — cities served\n35 — trucks and vans in our fleet',
      maxLength: 240,
      help: 'Use real figures from your records for the period above.',
    },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Ship with us', maxLength: 26 },
    { key: 'contact', label: 'Phone or website', type: 'text', default: 'swiftline.example', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E0782F' },
    { key: 'background', label: 'Background', type: 'color', default: '#DCE6EE' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const S = safeArea(shape, w, h);
    const stats = lines(v.stats, 4).map((l) => {
      const m = /^(.*?)\s+(?:—|–|-|\|)\s+(.*)$/.exec(l);
      return m ? [m[1], m[2]] : [l, ''];
    });
    const n = Math.max(1, stats.length);
    const dropAt = 1.2;
    const endAt = d - 2.6;
    const gap = Math.min(1.4, (endAt - 1.6 - dropAt) / n);
    const shades = SHADES(accent);

    // Sky to quay.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, mixHex(bg, '#ffffff', 0.4));
    g.addColorStop(1, bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const quay = mixHex(bg, '#000000', 0.25);
    ctx.fillStyle = quay;
    const groundY = h - (land ? 90 : 110);
    ctx.fillRect(0, groundY, w, h - groundY);

    // Header.
    const hp = ease.outCubic(seg(t, 0.1, 0.6));
    const H: Box = land ? { x: S.x, y: S.y, w: 640, h: S.h } : { x: S.x, y: S.y, w: S.w, h: 220 };
    brandMark(ctx, img.logo, v.brand, H.x, H.y + 30, H.w * 0.7, 54, accent, 'left', hp);
    const tt = paragraph(ctx, v.title, H.x, H.y + 70, H.w, land ? 260 : 130, { max: land ? 92 : 68, weight: 900, color: ink, lineH: 1.02, alpha: hp });
    text(ctx, v.period, H.x, H.y + 70 + tt.height + 34, { size: fitSize(ctx, v.period, H.w, 34, 600), weight: 600, color: mix(ink, bg, 0.3), align: 'left', alpha: ease.outCubic(seg(t, 0.5, 0.5)) });

    // Stack area: containers two per row from the ground up.
    const A: Box = land ? { x: 760, y: S.y - 30, w: w - 760 - 80, h: groundY - (S.y - 30) } : { x: S.x, y: S.y + 220, w: S.w, h: groundY - (S.y + 220) };
    const cols = 2;
    const rows = Math.ceil(n / cols);
    const cg = 14;
    const cw = (A.w - cg) / cols;
    const ch = Math.min(land ? 260 : 320, (A.h - 40) / rows - cg);
    stats.forEach(([fig, label], i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const b: Box = { x: A.x + c * (cw + cg), y: groundY - (r + 1) * (ch + cg) + cg, w: cw, h: ch };
      const at = dropAt + i * gap;
      const p = seg(t, at, 0.9);
      if (p <= 0) return;
      const land2 = ease.outCubic(p);
      const swing = Math.sin(p * Math.PI * 3) * (1 - p) * 0.05;
      const startY = land ? -ch - 40 : A.y - ch * 0.2;
      const y = startY + (b.y - startY) * land2;
      // Cable and spreader until it lands, then the cable lifts away.
      const lift = ease.inCubic(seg(t, at + 0.9, 0.5));
      if (lift < 1) {
        const top = land ? -20 : A.y - 20;
        const sy = y - 24 - lift * 300;
        ctx.strokeStyle = 'rgba(30,30,35,0.8)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(b.x + b.w / 2, top);
        ctx.lineTo(b.x + b.w / 2, sy);
        ctx.moveTo(b.x + b.w / 2, sy);
        ctx.lineTo(b.x + 20, sy + 24);
        ctx.moveTo(b.x + b.w / 2, sy);
        ctx.lineTo(b.x + b.w - 20, sy + 24);
        ctx.stroke();
        ctx.fillStyle = '#E8C547';
        ctx.fillRect(b.x + 10, sy + 18, b.w - 20, 10);
      }
      ctx.save();
      ctx.globalAlpha = Math.min(1, p * 4);
      ctx.translate(b.x + b.w / 2, y + ch / 2);
      ctx.rotate(swing);
      ctx.translate(-(b.x + b.w / 2), -(y + ch / 2));
      container(ctx, { x: b.x, y, w: b.w, h: ch }, shades[i % shades.length]);
      // Figure plate.
      const cp = seg(t, at + 0.6, 1.2);
      const cInk = '#ffffff';
      const fs = fitSize(ctx, fig, b.w - 60, Math.min(ch * 0.42, land ? 104 : 96), 900);
      text(ctx, countUp(fig, ease.outCubic(cp)), b.x + 34, y + ch * 0.4, { size: fs, weight: 900, color: cInk, align: 'left' });
      paragraph(ctx, label, b.x + 34, y + ch * 0.62, b.w - 64, ch * 0.34, { max: Math.min(34, ch * 0.15), weight: 700, color: rgba(cInk, 0.92), lineH: 1.1, alpha: ease.outCubic(seg(t, at + 0.9, 0.5)) });
      ctx.restore();
    });

    // Button and contact on the quay.
    const bp = ease.outBack(seg(t, endAt, 0.6));
    if (land) {
      ctaPill(ctx, v.cta, H.x, S.y + S.h - 150, H.w, accent, bp, { size: 44, height: 100 });
      text(ctx, v.contact, H.x, S.y + S.h - 60, { size: fitSize(ctx, v.contact, H.w, 34, 700), weight: 700, color: ink, align: 'left', alpha: ease.outCubic(seg(t, endAt + 0.3, 0.5)) });
    } else {
      const qy = groundY + (h - groundY) / 2;
      const gInk = onColor(quay);
      text(ctx, v.contact, S.x, qy, { size: fitSize(ctx, v.contact, S.w * 0.5, 32, 700), weight: 700, color: gInk, align: 'left', alpha: ease.outCubic(seg(t, endAt + 0.3, 0.5)) });
      ctx.font = font(38, 800);
      const cw2 = Math.min(S.w * 0.45, ctx.measureText(v.cta).width + 100);
      ctaPill(ctx, v.cta, S.x + S.w - cw2, qy, S.w * 0.45, accent, bp, { size: 38, height: 84 });
    }
  },
};
