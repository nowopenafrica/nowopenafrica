import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, paragraph } from './videoKit.ts';
import { type IconName, ctaPill, drawIcon, priceTag, safeArea } from './adKit.ts';

// Car dealer ad: your footage of the car, speed lines sweep in the make and
// model, a dashboard-style spec strip (year, mileage, gearbox, fuel), the
// price and the monthly payment you offer, then the showroom details.
// Landscape 16:9 and vertical 9:16.

export const carDealerAd: MotionTemplate = {
  id: 'car-dealer-ad',
  name: 'Car Dealer Ad',
  description: 'Your footage of the car with the make and model swept in, a spec strip (year, mileage, gearbox, fuel), the price and your monthly payment offer, then your showroom details. Landscape and vertical. Choose 15, 20 or 30 seconds.',
  deliverableId: 'product.industry-specific-product-motion.automobile-product-advertisement',
  alsoFits: ['product.product-advertising.product-launch-video'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 5,
  fields: [
    ...clipFields('Your footage of the car'),
    { key: 'logo', label: 'Dealer logo (optional)', type: 'image' },
    { key: 'brand', label: 'Dealer name', type: 'text', default: 'Accra Auto Hub', maxLength: 30 },
    { key: 'make', label: 'Make', type: 'text', default: 'Toyota', maxLength: 20 },
    { key: 'model', label: 'Model', type: 'text', default: 'RAV4 Hybrid XLE', maxLength: 30 },
    { key: 'year', label: 'Year', type: 'text', default: '2021', maxLength: 6 },
    { key: 'mileage', label: 'Mileage', type: 'text', default: '38,000 km', maxLength: 14 },
    { key: 'gearbox', label: 'Gearbox', type: 'text', default: 'Automatic', maxLength: 14 },
    { key: 'fuel', label: 'Fuel', type: 'text', default: 'Hybrid', maxLength: 14 },
    { key: 'price', label: 'Price', type: 'text', default: 'GH₵ 385,000', maxLength: 20 },
    { key: 'finance', label: 'Payment offer (optional, as you offer it)', type: 'text', default: 'Or from GH₵ 9,800 a month', maxLength: 40 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a test drive', maxLength: 30 },
    { key: 'contact', label: 'Phone and address', type: 'text', default: '024 000 0000 · Spintex Road, Accra', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E63946' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#0D0D0F' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const land = shape === 'landscape';
    const S = safeArea(shape, w, h);
    const endAt = d - 4.5;
    const out = 1 - ease.inOutCubic(seg(t, endAt, 0.6));
    const ink = onColor(bg);

    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.08 - 0.06 * seg(t, 0, d));
    // Dark band where the type sits.
    const g = land ? ctx.createLinearGradient(0, 0, w * 0.7, 0) : ctx.createLinearGradient(0, h, 0, h * 0.35);
    g.addColorStop(0, rgba(bg, 0.85));
    g.addColorStop(1, rgba(bg, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Speed lines that sweep across, carrying the model name in.
    const sweep = ease.inOutCubic(seg(t, 0.4, 0.9));
    if (sweep > 0 && sweep < 1) {
      ctx.save();
      for (let i = 0; i < 9; i++) {
        const y = (land ? h * 0.32 : h * 0.5) + (i - 4) * 26;
        const len = 300 + (i * 97) % 400;
        const x = -len + sweep * (w + len * 2) - (i % 3) * 120;
        ctx.fillStyle = rgba(i % 2 ? accent : '#FFFFFF', 0.6);
        ctx.fillRect(x, y, len, i % 2 ? 4 : 2);
      }
      ctx.restore();
    }

    const X = S.x;
    const top = land ? 250 : S.y + S.h - 760;
    brandMark(ctx, img.logo, v.brand, X, land ? S.y + 20 : S.y + 30, 280, 64, '#FFFFFF', 'left', ease.outCubic(seg(t, 0.2, 0.5)) * out);
    const mp = ease.outExpo(seg(t, 0.8, 0.8)) * out;
    text(ctx, v.make.toUpperCase(), X - (1 - mp) * 200, top, { size: fitSize(ctx, v.make.toUpperCase(), land ? 1000 : S.w, 44, 800), weight: 800, color: accent, align: 'left', alpha: mp, spacing: 10 });
    const model = paragraph(ctx, v.model, X - (1 - mp) * 300, top + 40, land ? 1100 : S.w, land ? 230 : 240, { max: land ? 120 : 110, weight: 900, color: '#FFFFFF', alpha: mp, lineH: 0.98 });

    // Spec strip like a dashboard: four readouts.
    const specs: [IconName, string][] = [['calendar', v.year], ['car', v.mileage], ['gear', v.gearbox], ['fuel', v.fuel]];
    const stripY = top + 80 + model.height;
    const cols = land ? 4 : 2;
    const cw = (land ? 1100 : S.w) / cols;
    specs.forEach(([icon, val], i) => {
      if (!val) return;
      const p = ease.outCubic(seg(t, 2.0 + i * 0.2, 0.5)) * out;
      if (p <= 0) return;
      const x = X + (i % cols) * cw;
      const y = stripY + Math.floor(i / cols) * 110;
      ctx.save();
      ctx.globalAlpha = p;
      roundRect(ctx, x, y, cw - 20, 90, 14);
      ctx.fillStyle = rgba('#FFFFFF', 0.1);
      ctx.fill();
      ctx.strokeStyle = rgba('#FFFFFF', 0.25);
      ctx.lineWidth = 2;
      ctx.stroke();
      drawIcon(ctx, icon, x + 45, y + 45, 40, accent);
      ctx.restore();
      text(ctx, val, x + 85, y + 47, { size: fitSize(ctx, val, cw - 120, 36, 800), weight: 800, color: '#FFFFFF', align: 'left', alpha: p });
    });

    // Price and the dealer's own payment offer.
    const priceY = stripY + (land ? 190 : 300);
    priceTag(ctx, v.price, X + 40, priceY, land ? 62 : 64, accent, ease.outBack(seg(t, 3.2, 0.6)) * out);
    if (v.finance) text(ctx, v.finance, X, priceY + 100, { size: fitSize(ctx, v.finance, land ? 1000 : S.w, 40, 700), weight: 700, color: '#FFFFFF', align: 'left', alpha: ease.outCubic(seg(t, 3.8, 0.5)) * out });

    // Showroom card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      ctx.save();
      // Diagonal wipe in the brand colour.
      ctx.beginPath();
      const e = -w * 0.3 + ep * w * 1.6;
      ctx.moveTo(e, 0);
      ctx.lineTo(e - w * 0.3, h);
      ctx.lineTo(-w, h);
      ctx.lineTo(-w, 0);
      ctx.closePath();
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.restore();
      const cx = w / 2;
      const cy = land ? 330 : h * 0.33;
      const bp = ease.outCubic(seg(t, endAt + 0.4, 0.6));
      brandMark(ctx, img.logo, v.brand, cx, cy, land ? 700 : S.w, 170, ink, 'center', bp);
      text(ctx, `${v.make} ${v.model}`, cx, cy + 150, { size: fitSize(ctx, `${v.make} ${v.model}`, land ? 1400 : S.w, 54, 800), weight: 800, color: ink, alpha: bp });
      ctaPill(ctx, v.cta, cx, cy + 290, land ? 800 : S.w, accent, ease.outBack(seg(t, endAt + 0.9, 0.6)), { align: 'center' });
      text(ctx, v.contact, cx, cy + 410, { size: fitSize(ctx, v.contact, land ? 1400 : S.w, 40, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 1.2, 0.5)) * 0.9 });
    }
  },
};
