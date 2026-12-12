import { type MotionTemplate, SERIF, SIZE, contain, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, lines, paragraph } from './videoKit.ts';

// A cinematic product spot: your footage in widescreen bars, the product name
// in a large serif title, three features one after another, then a pack shot
// with the price and where to buy it. Landscape 16:9.

const BAR = 120; // letterbox bars, top and bottom
const END = 5;

export const productCommercial: MotionTemplate = {
  id: 'product-commercial-video',
  name: 'Product Commercial',
  description: 'Your footage in widescreen, the product name as a large title, three features one after another, then a pack shot with the price and where to buy. Landscape 16:9. Choose 15, 20 or 30 seconds.',
  deliverableId: 'product.product-advertising.product-launch-video',
  alsoFits: [
    'product.industry-specific-product-motion.consumer-goods-advertisement',
    'product.industry-specific-product-motion.food-and-beverage-product-commercial',
    'product.industry-specific-product-motion.beauty-product-commercial',
    'product.industry-specific-product-motion.electronics-product-commercial',
    'social.youtube.youtube-promotional-advertisement',
  ],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 2.2,
  fields: [
    ...clipFields('Your product footage'),
    { key: 'product', label: 'Product photo for the last shot (optional, cut-out PNG works best)', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand', type: 'text', default: 'Amani Coffee', maxLength: 30 },
    { key: 'name', label: 'Product name', type: 'text', default: 'Highland Reserve', maxLength: 40 },
    { key: 'tagline', label: 'Line under the name', type: 'text', default: 'Single-origin Arabica from the slopes of Mt. Elgon', maxLength: 70 },
    { key: 'features', label: 'Features (one per line, up to 3)', type: 'longtext', default: 'Hand-picked at peak ripeness\nSlow-roasted in small batches\nRich chocolate and citrus notes', maxLength: 200 },
    { key: 'price', label: 'Price (optional)', type: 'text', default: 'KSh 1,250', maxLength: 20 },
    { key: 'where', label: 'Where to buy', type: 'text', default: 'In supermarkets nationwide · amanicoffee.co.ke', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#D9A45B' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#1C120C' },
  ],
  render({ ctx, w, h, t, d, v, img }) {
    const { accent, background: bg } = v;
    const feats = lines(v.features, 3);
    const endAt = d - END;
    const featAt = Math.min(4, d * 0.22);
    const each = (endAt - featAt) / Math.max(1, feats.length);
    const endP = ease.inOutCubic(seg(t, endAt, 0.9));

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);

    // Footage: full bleed, slow push-in.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.04 + 0.1 * seg(t, 0, d));

    // Title: product name, centred, then it moves up and fades for the features.
    const tIn = ease.outCubic(seg(t, 0.4, 1));
    const tOut = 1 - ease.inOutCubic(seg(t, featAt - 0.6, 0.6));
    if (tIn * tOut > 0) {
      const a = tIn * tOut;
      const vg = ctx.createRadialGradient(w / 2, h / 2, 100, w / 2, h / 2, w * 0.6);
      vg.addColorStop(0, rgba('#000000', 0.45 * a));
      vg.addColorStop(1, rgba('#000000', 0.15 * a));
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
      text(ctx, v.brand.toUpperCase(), w / 2, 380, { size: fitSize(ctx, v.brand.toUpperCase(), 1200, 34, 700), weight: 700, color: accent, alpha: a, spacing: 12 });
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(w / 2, 520);
      const sc = 1.08 - 0.08 * tIn;
      ctx.scale(sc, sc);
      text(ctx, v.name, 0, 0, { size: fitSize(ctx, v.name, 1500, 150, 400, SERIF), weight: 400, family: SERIF, color: '#FFFFFF' });
      ctx.restore();
      text(ctx, v.tagline, w / 2, 650, { size: fitSize(ctx, v.tagline, 1300, 40, 500), weight: 500, color: '#FFFFFF', alpha: ease.outCubic(seg(t, 1.2, 0.8)) * tOut * 0.9 });
    }

    // Features: one at a time, lower left, with a counter.
    feats.forEach((f, i) => {
      const at = featAt + i * each;
      const p = ease.outCubic(seg(t, at, 0.6)) * (1 - ease.inOutCubic(seg(t, at + each - 0.5, 0.5)));
      if (p <= 0) return;
      const g = ctx.createLinearGradient(0, 0, 1100, 0);
      g.addColorStop(0, rgba('#000000', 0.6 * p));
      g.addColorStop(1, rgba('#000000', 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 560, 1100, h - 560 - BAR);
      text(ctx, `${String(i + 1).padStart(2, '0')} / ${String(feats.length).padStart(2, '0')}`, 140, 680, { size: 30, weight: 700, color: accent, align: 'left', alpha: p, spacing: 4 });
      ctx.fillStyle = rgba(accent, p);
      ctx.fillRect(140, 712, 90 * p, 4);
      paragraph(ctx, f, 140 + (1 - p) * -30, 740, 900, 180, { max: 70, weight: 400, family: SERIF, color: '#FFFFFF', alpha: p, lineH: 1.1 });
    });

    // Letterbox bars, which open up for the end shot.
    const bar = BAR * (1 - endP);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, bar);
    ctx.fillRect(0, h - bar, w, bar);

    // End: pack shot on the brand colour, price and where to buy.
    if (endP > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * endP, h);
      ctx.clip();
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const ink = onColor(bg);
      // Left half: the product photo, or the clip framed.
      const sp = ease.outCubic(seg(t, endAt + 0.4, 0.9));
      if (img.product) {
        const glow = ctx.createRadialGradient(520, 560, 40, 520, 560, 520);
        glow.addColorStop(0, rgba(accent, 0.35));
        glow.addColorStop(1, rgba(accent, 0));
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 1040, h);
        ctx.save();
        ctx.globalAlpha = sp;
        contain(ctx, img.product, 160, 150 + (1 - sp) * 40, 720, 780);
        ctx.restore();
      } else {
        ctx.save();
        roundRect(ctx, 120, 190, 820, 700, 28);
        ctx.clip();
        footage(ctx, img.clip, 120, 190, 820, 700, t, accent, 1.15 - 0.1 * sp);
        ctx.restore();
      }
      // Right half: brand, name, price, where.
      const x = 1060;
      const rp = ease.outCubic(seg(t, endAt + 0.7, 0.6));
      brandMark(ctx, img.logo, v.brand, x, 290, 360, 80, accent, 'left', rp);
      paragraph(ctx, v.name, x, 360 + (1 - rp) * 20, 760, 240, { max: 100, weight: 400, family: SERIF, color: ink, alpha: rp, lineH: 1.02 });
      let y = 640;
      if (v.price) {
        const pp = ease.outBack(seg(t, endAt + 1.1, 0.6));
        const ps = fitSize(ctx, v.price, 640, 64, 900);
        ctx.font = font(ps, 900);
        const pw = ctx.measureText(v.price).width + 70;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(pp, pp);
        roundRect(ctx, 0, -50, pw, 100, 12);
        ctx.fillStyle = accent;
        ctx.fill();
        text(ctx, v.price, 35, 3, { size: ps, weight: 900, color: onColor(accent), align: 'left' });
        ctx.restore();
        y += 110;
      }
      paragraph(ctx, v.where, x, y, 760, 110, { max: 36, weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 1.5, 0.6)) * 0.85, lineH: 1.2 });
      ctx.restore();
    }
  },
};
