import { type MotionTemplate, SIZE, cover, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, parts, safeArea } from './adKit.ts';

// Fashion sale on the rail: a clothes rail draws across, hangers slide in
// carrying your pieces and swing to a stop; a swing tag on each shows the
// old price struck through and the sale price; a round "up to" stamp thumps
// on, then the dates and where to shop. Vertical reel, portrait and square.

const KEYS = ['photo1', 'photo2', 'photo3'];

export const fashionSale: MotionTemplate = {
  id: 'fashion-sale-rail',
  name: 'Fashion Sale Rail',
  description: 'A clothes rail draws across, hangers slide in carrying your pieces and swing to a stop, a swing tag on each shows the old price struck through and the sale price, a round discount stamp thumps on, then the dates and where to shop. For boutiques, fashion brands and online stores. Vertical reel, portrait and square. Choose 10, 15 or 20 seconds.',
  deliverableId: 'lifestyle.fashion.fashion-sale-animation',
  alsoFits: [],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 6,
  fields: [
    ...KEYS.map((key, i) => ({ key, label: `Piece ${i + 1} photo`, type: 'image' as const })),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand', type: 'text', default: 'Ìmọ́lẹ̀ Boutique', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'End of season sale', maxLength: 40 },
    { key: 'discount', label: 'Stamp', type: 'text', default: 'Up to 40% off', maxLength: 20 },
    {
      key: 'items',
      label: 'Pieces (one per line, "name — was — now", in photo order)',
      type: 'longtext',
      default: 'Ankara two-piece — ₦40,000 — ₦25,000\nLinen kaftan — ₦32,000 — ₦22,000\nAso-oke clutch — ₦18,000 — ₦12,000',
      maxLength: 300,
      help: 'The “was” price must be what you really sold it for before the sale.',
    },
    { key: 'dates', label: 'Dates', type: 'text', default: 'Fri 20 – Sun 22 June', maxLength: 40 },
    { key: 'where', label: 'Where', type: 'text', default: 'In store in Ikoyi & online', maxLength: 50 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Shop the sale', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#D62839' },
    { key: 'background', label: 'Background', type: 'color', default: '#FFF4E6' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const items = lines(v.items, 3).map(parts);
    const n = Math.max(1, Math.min(3, Math.max(items.length, KEYS.filter((k) => img[k]).length || 3)));
    const endAt = d - 3.2;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Soft wall stripes.
    ctx.fillStyle = rgba(ink, 0.03);
    for (let x = 0; x < w; x += 80) ctx.fillRect(x, 0, 40, h);

    // Header.
    const hp = ease.outCubic(seg(t, 0, 0.7));
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 20, 400, 56, ink, 'left', hp);
    const hl = paragraph(ctx, v.headline, S.x, S.y + 70 + (1 - hp) * 20, S.w - (vert ? 330 : 270), sq ? 150 : 220, { max: vert ? 100 : sq ? 72 : 84, weight: 900, color: ink, alpha: hp, lineH: 1.0 });

    // Rail.
    const railY = S.y + 70 + hl.height + (vert ? 120 : sq ? 50 : 70);
    const rp = ease.inOutCubic(seg(t, 0.4, 0.8));
    ctx.fillStyle = mix(ink, bg, 0.35);
    roundRect(ctx, 0, railY - 7, w * rp, 14, 7);
    ctx.fill();

    // Hangers with garments and swing tags.
    const slot = (S.w + 40) / n;
    const gw = Math.min(slot - 50, vert ? 270 : sq ? 240 : 270);
    const gh = gw * (vert ? 1.45 : sq ? 1.15 : 1.3);
    for (let i = 0; i < n; i++) {
      const at = 1.0 + i * 0.45;
      if (t <= at) continue;
      const sp = ease.outCubic(seg(t, at, 0.8));
      const cx = S.x - 20 + slot * (i + 0.5) + (1 - sp) * w;
      const tt = t - at - 0.8;
      const swing = tt > 0 ? Math.sin(tt * 4) * Math.exp(-tt * 1.6) * 0.12 : (1 - sp) * 0.25;
      ctx.save();
      ctx.translate(cx, railY);
      ctx.rotate(swing);
      // Hook.
      ctx.strokeStyle = '#555';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, -2, 18, Math.PI, Math.PI * 2.2);
      ctx.moveTo(0, 16);
      ctx.lineTo(0, 40);
      ctx.stroke();
      // Hanger bar.
      ctx.strokeStyle = '#8B5E3C';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(-gw / 2, 90);
      ctx.lineTo(0, 40);
      ctx.lineTo(gw / 2, 90);
      ctx.stroke();
      // Garment (photo) under the bar.
      const b: Box = { x: -gw / 2, y: 88, w: gw, h: gh };
      ctx.save();
      roundRect(ctx, b.x, b.y, b.w, b.h, 18);
      ctx.clip();
      const ph = img[KEYS[i]];
      if (ph) cover(ctx, ph, b.x, b.y, b.w, b.h);
      else {
        const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
        g.addColorStop(0, mix(accent, '#ffffff', 0.35 + 0.12 * i));
        g.addColorStop(1, mix(accent, '#000000', 0.15));
        ctx.fillStyle = g;
        ctx.fillRect(b.x, b.y, b.w, b.h);
      }
      ctx.restore();
      // Swing tag on a string from the right shoulder.
      const [name = '', was = '', now = ''] = items[i] ?? [];
      const tagP = ease.outBack(seg(t, at + 0.9, 0.5));
      if (t > at + 0.9 && (name || now)) {
        const tw = vert ? 230 : sq ? 190 : 210;
        const th = vert ? 200 : sq ? 172 : 180;
        const tx = -tw / 2 + (i === n - 1 ? -gw * 0.15 : gw * 0.15);
        const ty = 88 + gh * 0.55;
        ctx.strokeStyle = rgba(ink, 0.5);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gw * 0.3, 100);
        ctx.lineTo(tx + tw / 2, ty);
        ctx.stroke();
        ctx.save();
        ctx.translate(tx + tw / 2, ty);
        ctx.rotate(0.08 + Math.sin(t * 2 + i) * 0.03);
        ctx.scale(tagP, tagP);
        ctx.beginPath();
        ctx.moveTo(-tw / 2 + 30, 0);
        ctx.lineTo(tw / 2 - 30, 0);
        ctx.lineTo(tw / 2, 30);
        ctx.lineTo(tw / 2, th);
        ctx.lineTo(-tw / 2, th);
        ctx.lineTo(-tw / 2, 30);
        ctx.closePath();
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = 'rgba(0,0,0,0.2)';
        ctx.shadowBlur = 16;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(0, 22, 7, 0, Math.PI * 2);
        ctx.fillStyle = rgba(ink, 0.3);
        ctx.fill();
        const fs = vert ? 26 : sq ? 21 : 23;
        text(ctx, name, 0, 58, { size: fitSize(ctx, name, tw - 24, fs, 700), weight: 700, color: '#222', alpha: 1 });
        if (was) {
          const ws = vert ? 30 : sq ? 24 : 26;
          text(ctx, was, 0, 58 + fs + 22, { size: ws, weight: 600, color: '#888' });
          ctx.font = font(ws, 600);
          const ww = ctx.measureText(was).width;
          const strike = ease.outCubic(seg(t, at + 1.4, 0.4));
          ctx.strokeStyle = accent;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(-ww / 2 - 6, 58 + fs + 22);
          ctx.lineTo(-ww / 2 - 6 + (ww + 12) * strike, 58 + fs + 22);
          ctx.stroke();
        }
        const nowP = ease.outBack(seg(t, at + 1.6, 0.4));
        ctx.save();
        ctx.translate(0, th - (vert ? 40 : 32));
        ctx.scale(Math.max(0, nowP), Math.max(0, nowP));
        text(ctx, now, 0, 0, { size: fitSize(ctx, now, tw - 24, vert ? 46 : sq ? 36 : 40, 900), weight: 900, color: accent });
        ctx.restore();
        ctx.restore();
      }
      ctx.restore();
    }

    // Stamp.
    const stAt = 1.0 + n * 0.45 + 1.4;
    if (t > stAt) {
      const sp = ease.outBack(seg(t, stAt, 0.45));
      const r = vert ? 150 : sq ? 115 : 125;
      const sx = S.x + S.w - r;
      const sy = sq ? S.y + r - 10 : S.y + 40 + r * 0.6;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-0.2);
      ctx.scale(1.8 - 0.8 * sp, 1.8 - 0.8 * sp);
      ctx.globalAlpha = Math.min(1, sp);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.setLineDash([8, 8]);
      ctx.strokeStyle = rgba(onColor(accent), 0.7);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r - 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      paragraph(ctx, v.discount.toUpperCase(), 0, -r * 0.42, r * 1.5, r * 0.9, { max: r * 0.42, weight: 900, color: onColor(accent), align: 'center', lineH: 1.0 });
      ctx.restore();
    }

    // Dates, where, CTA.
    const bottom = railY + 88 + gh + (vert ? 260 : sq ? 170 : 200);
    const dp = ease.outCubic(seg(t, endAt - 1.2, 0.6));
    const fy = Math.min(bottom, S.y + S.h - (vert ? 200 : 150));
    text(ctx, v.dates, w / 2, fy, { size: fitSize(ctx, v.dates, S.w, vert ? 56 : 44, 900), weight: 900, color: ink, alpha: dp });
    text(ctx, v.where, w / 2, fy + (vert ? 62 : 50), { size: fitSize(ctx, v.where, S.w, vert ? 34 : 28, 600), weight: 600, color: ink, alpha: dp * 0.75 });
    const cp = t > endAt ? ease.outBack(seg(t, endAt, 0.6)) : 0;
    ctaPill(ctx, v.cta, w / 2, fy + (vert ? 160 : 120), S.w, accent, cp, { align: 'center', height: vert ? 104 : 86, size: vert ? 46 : 38 });
  },
};
