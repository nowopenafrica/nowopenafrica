import { type MotionTemplate, SERIF, SIZE, ease, fitSize, font, footage, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, safeArea } from './adKit.ts';

// Salon, spa and beauty service ad: your footage softly framed, an elegant
// price list card with dotted leaders that writes itself in line by line, an
// offer ribbon, then booking details. Vertical 9:16, portrait 4:5, square 1:1.

const split = (s: string): [string, string] => {
  const m = /^(.*?)\s*(?:—|–| - )\s*(.+)$/.exec(s);
  return m ? [m[1], m[2]] : [s, ''];
};

export const salonAd: MotionTemplate = {
  id: 'salon-beauty-ad',
  name: 'Salon & Beauty Services Ad',
  description: 'Your salon footage with an elegant price list that writes itself in, an offer ribbon, then how to book. For hair, nails, barbers, spas and make-up artists. Vertical, portrait and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.beauty.salon-promotional-video',
  alsoFits: ['lifestyle.beauty.beauty-service-advertisement'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7,
  fields: [
    ...clipFields('Your salon footage'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Salon name', type: 'text', default: 'Nia Hair Studio', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Look good. Feel better.', maxLength: 40 },
    { key: 'listTitle', label: 'Price list heading', type: 'text', default: 'Price list', maxLength: 24 },
    { key: 'services', label: 'Services (one per line, "Service — price", up to 5)', type: 'longtext', default: 'Knotless braids — KSh 3,500\nSilk press — KSh 2,000\nGel manicure — KSh 1,200\nLash extensions — KSh 2,800', maxLength: 260 },
    { key: 'offer', label: 'Offer ribbon (optional)', type: 'text', default: '20% off every Tuesday', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book on WhatsApp', maxLength: 30 },
    { key: 'contact', label: 'Phone and address', type: 'text', default: '0712 000 000 · Kilimani, Nairobi', maxLength: 50 },
    { key: 'hours', label: 'Opening hours (optional)', type: 'text', default: 'Mon – Sat, 8am – 8pm', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#C9A26B' },
    { key: 'background', label: 'Card colour', type: 'color', default: '#FBF5EE' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: card } = v;
    const ink = onColor(card);
    const S = safeArea(shape, w, h);
    const list = lines(v.services, 5).map(split);
    const listAt = 2.2;
    const endAt = d - 4.5;
    const per = Math.min(0.9, (endAt - listAt - 2) / Math.max(1, list.length));
    const toEnd = ease.inOutCubic(seg(t, endAt, 0.7));

    // Footage full frame, with a warm wash.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.1 - 0.08 * seg(t, 0, d));
    ctx.fillStyle = rgba(mix(card, '#000000', 0.6), 0.25);
    ctx.fillRect(0, 0, w, h);

    // Headline in serif at the top of the safe area.
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 30, 300, 70, '#FFFFFF', 'left', ease.outCubic(seg(t, 0.2, 0.5)) * (1 - toEnd));
    const hp = ease.outCubic(seg(t, 0.5, 0.8)) * (1 - toEnd);
    paragraph(ctx, v.headline, S.x, S.y + 100 + (1 - hp) * 20, S.w, shape === 'square' ? 120 : 220, { max: shape === 'square' ? 64 : 92, weight: 400, family: SERIF, color: '#FFFFFF', alpha: hp, lineH: 1.05, stroke: rgba('#000000', 0.15) });

    // Price list card, rising from below.
    const cardH = Math.min(S.h * (shape === 'square' ? 0.58 : 0.55), 120 + list.length * 96 + 60);
    const cardY = S.y + S.h - cardH;
    const cp = ease.outCubic(seg(t, 1.6, 0.8)) * (1 - toEnd);
    if (cp > 0) {
      ctx.save();
      ctx.globalAlpha = cp;
      ctx.translate(0, (1 - cp) * 80);
      roundRect(ctx, S.x, cardY, S.w, cardH, 28);
      ctx.fillStyle = rgba(card, 0.95);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      roundRect(ctx, S.x + 16, cardY + 16, S.w - 32, cardH - 32, 18);
      ctx.stroke();
      text(ctx, v.listTitle.toUpperCase(), S.x + S.w / 2, cardY + 70, { size: 30, weight: 700, color: accent, spacing: 8 });
      const rowH = (cardH - 140) / Math.max(1, list.length);
      const pad = 60;
      list.forEach(([name, price], i) => {
        const p = ease.outCubic(seg(t, listAt + i * per, 0.5));
        if (p <= 0) return;
        const y = cardY + 120 + rowH * (i + 0.5);
        const size = Math.min(44, rowH * 0.5);
        const ns = fitSize(ctx, name, S.w * 0.55, size, 400, SERIF);
        text(ctx, name, S.x + pad, y, { size: ns, weight: 400, family: SERIF, color: ink, align: 'left', alpha: p });
        const ps = fitSize(ctx, price, S.w * 0.3, size, 700);
        text(ctx, price, S.x + S.w - pad, y, { size: ps, weight: 700, color: ink, align: 'right', alpha: p });
        // Dotted leader drawing across between name and price.
        ctx.font = font(ns, 400, SERIF);
        const x0 = S.x + pad + ctx.measureText(name).width + 20;
        ctx.font = font(ps, 700);
        const x1 = S.x + S.w - pad - ctx.measureText(price).width - 20;
        const lp = ease.outCubic(seg(t, listAt + i * per + 0.1, 0.6));
        ctx.fillStyle = rgba(ink, 0.45);
        for (let x = x0; x < x0 + (x1 - x0) * lp; x += 14) ctx.fillRect(x, y + size * 0.25, 4, 4);
      });
      ctx.restore();
    }

    // Offer ribbon across the card's top corner.
    const op = ease.outBack(seg(t, listAt + list.length * per + 0.4, 0.6)) * (1 - toEnd);
    if (v.offer && op > 0) {
      ctx.save();
      ctx.translate(S.x + S.w - 40, cardY - 10);
      ctx.rotate(-0.05);
      ctx.scale(op, op);
      const size = fitSize(ctx, v.offer, S.w * 0.7, 40, 900);
      ctx.font = font(size, 900);
      const ow = ctx.measureText(v.offer).width + 70;
      roundRect(ctx, -ow, -42, ow, 84, 42);
      ctx.fillStyle = accent;
      ctx.fill();
      drawIcon(ctx, 'star', -ow + 36, 0, 26, onColor(accent));
      text(ctx, v.offer, -ow / 2 + 14, 2, { size, weight: 900, color: onColor(accent) });
      ctx.restore();
    }

    // Booking card.
    if (toEnd > 0) {
      ctx.fillStyle = rgba(card, toEnd);
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const top = S.y + S.h * (shape === 'square' ? 0.12 : 0.18);
      const bp = ease.outCubic(seg(t, endAt + 0.3, 0.6));
      brandMark(ctx, img.logo, v.brand, cx, top + 80, Math.min(700, S.w), 150, ink, 'center', bp);
      ctx.fillStyle = accent;
      ctx.fillRect(cx - 60 * bp, top + 200, 120 * bp, 4);
      paragraph(ctx, v.headline, cx, top + 240, S.w, 140, { max: 60, weight: 400, family: SERIF, color: ink, align: 'center', alpha: bp });
      ctaPill(ctx, v.cta, cx, top + 440, S.w, accent, ease.outBack(seg(t, endAt + 0.8, 0.6)), { align: 'center' });
      const lp = ease.outCubic(seg(t, endAt + 1.1, 0.5));
      text(ctx, v.contact, cx, top + 560, { size: fitSize(ctx, v.contact, S.w, 38, 600), weight: 600, color: ink, alpha: lp * 0.9 });
      if (v.hours) text(ctx, v.hours, cx, top + 620, { size: fitSize(ctx, v.hours, S.w, 32, 500), weight: 500, color: ink, alpha: lp * 0.7 });
    }
  },
};
