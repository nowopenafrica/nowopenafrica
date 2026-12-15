import { type MotionTemplate, SIZE, ease, fitSize, mix, onColor, rgba, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { endCard, mixHex, priceTag, productShot, safeArea } from './adKit.ts';

// Product feature callouts: your product photo in a lit studio, numbered
// hotspots pulse on it one by one and each feature is labelled (leader lines
// to the side in landscape, a numbered list under the product in tall sizes),
// then the price and an end card. Vertical, portrait and landscape.

const ANCHORS = [
  [0.36, 0.22],
  [0.66, 0.4],
  [0.32, 0.62],
  [0.62, 0.8],
];

export const productCallouts: MotionTemplate = {
  id: 'product-feature-callouts',
  name: 'Product Feature Callouts',
  description: 'Your product photo in a lit studio with numbered hotspots that pulse on one by one, each feature labelled, then the price and how to buy. For electronics, appliances, cosmetics, drinks and any product with a few selling points. Vertical, portrait and landscape. Choose 10, 15 or 20 seconds.',
  deliverableId: 'product.product-advertising.product-benefits-animation',
  alsoFits: ['product.product-advertising.product-explainer', 'product.e-commerce.product-detail-showcase', 'product.industry-specific-product-motion.furniture-product-showcase'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 6,
  fields: [
    { key: 'product', label: 'Product photo', type: 'image', help: 'A photo on a plain or transparent background works best.' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand', type: 'text', default: 'Kola Home', maxLength: 30 },
    { key: 'name', label: 'Product name', type: 'text', default: 'Kola Blend 2 Pro', maxLength: 40 },
    { key: 'tagline', label: 'Tagline', type: 'text', default: 'Smoothies, pepper and beans in one jug', maxLength: 60 },
    { key: 'features', label: 'Features (one per line, up to 4)', type: 'longtext', default: '1.5 litre glass jug\n6 speeds and a pulse button\nGrinds dry pepper and crayfish\n2-year warranty', maxLength: 200 },
    { key: 'price', label: 'Price', type: 'text', default: '₦89,000', maxLength: 20 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Order now', maxLength: 30 },
    { key: 'contact', label: 'Where to buy', type: 'text', default: 'kolahome.ng · pay on delivery', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF6B35' },
    { key: 'background', label: 'Studio colour', type: 'color', default: '#14213D' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const feats = lines(v.features, 4);
    const n = Math.max(1, feats.length);
    const endAt = d - 3.5;
    const featAt = 1.8;
    const slot = (endAt - featAt - 1.6) / n;
    const priceAt = featAt + n * slot;

    // Studio: a lit backdrop with a floor glow and slow rings.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const prod: Box = land
      ? { x: 640, y: 200, w: 640, h: 700 }
      : shape === 'vertical'
        ? { x: 190, y: S.y + 190, w: 700, h: 760 }
        : { x: 240, y: S.y + 150, w: 600, h: 560 };
    const pcx = prod.x + prod.w / 2;
    const pcy = prod.y + prod.h / 2;
    const glow = ctx.createRadialGradient(pcx, pcy, 0, pcx, pcy, Math.max(w, h) * 0.6);
    glow.addColorStop(0, mix(bg, '#ffffff', 0.22));
    glow.addColorStop(1, bg);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.strokeStyle = rgba(ink === '#FFFFFF' ? '#FFFFFF' : '#000000', 0.07);
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(pcx, pcy, prod.w * (0.45 + i * 0.22) + Math.sin(t * 0.8 + i) * 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Product rises in and keeps a gentle float.
    const pp = ease.outBack(seg(t, 0.2, 0.9));
    const fl = Math.sin(t * 1.4) * 8;
    const ps = 0.8 + 0.2 * pp;
    const pb: Box = { x: pcx - (prod.w * ps) / 2, y: pcy - (prod.h * ps) / 2 + (1 - pp) * 120 + fl, w: prod.w * ps, h: prod.h * ps };
    productShot(ctx, img.product, pb, accent, { alpha: Math.min(1, pp) });

    // Brand, name and tagline.
    const tp = ease.outCubic(seg(t, 0.5, 0.6));
    if (land) {
      brandMark(ctx, img.logo, v.brand, 100, 110, 300, 64, ink, 'left', tp);
      text(ctx, v.name, w / 2, 120, { size: fitSize(ctx, v.name, 1100, 76, 900), weight: 900, color: ink, alpha: tp });
      text(ctx, v.tagline, w / 2, 190, { size: fitSize(ctx, v.tagline, 1100, 38, 600), weight: 600, color: ink, alpha: tp * 0.8 });
    } else {
      brandMark(ctx, img.logo, v.brand, S.x, S.y + 20, 280, 60, ink, 'left', tp);
      paragraph(ctx, v.name, S.x, S.y + 70, S.w, 140, { max: 76, weight: 900, color: ink, alpha: tp, lineH: 1.02 });
      paragraph(ctx, v.tagline, S.x, S.y + (shape === 'vertical' ? 160 : 150), S.w, 80, { max: 38, weight: 600, color: ink, alpha: tp * 0.8 });
    }

    // Features: hotspot on the product, then its label.
    feats.forEach((f, i) => {
      const at = featAt + i * slot;
      if (t <= at) return;
      const hp = ease.outBack(seg(t, at, 0.5));
      const live = t < at + slot && t < priceAt;
      const [ax, ay] = ANCHORS[i];
      const hx = pb.x + pb.w * ax;
      const hy = pb.y + pb.h * ay;
      // Pulse ring while it is the current feature.
      if (live) {
        const pr = (t - at) % 1.2;
        ctx.save();
        ctx.globalAlpha = 1 - pr / 1.2;
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(hx, hy, 26 + pr * 40, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(hx, hy);
      ctx.scale(hp, hp);
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();
      text(ctx, String(i + 1), hx, hy + 1, { size: 28, weight: 900, color: onColor(accent), alpha: Math.min(1, hp) });

      const lp = ease.outCubic(seg(t, at + 0.25, 0.5));
      if (land) {
        // Leader line out to the side, label at its end.
        const left = i % 2 === 0;
        const lx = left ? 560 : 1360;
        const ly = 330 + Math.floor(i / 2) * 300 + (left ? 0 : 120);
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        const ex = hx + (lx - hx) * lp;
        const ey = hy + (ly - hy) * lp;
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.restore();
        paragraph(ctx, f, left ? lx - 20 : lx + 20, ly - 30, 420, 120, { max: 44, weight: 800, color: ink, align: left ? 'right' : 'left', alpha: lp });
      } else {
        // Numbered list under the product.
        const top = prod.y + prod.h + (shape === 'vertical' ? 40 : 20);
        const rowH = shape === 'vertical' ? 82 : 64;
        const y = top + i * rowH;
        ctx.save();
        ctx.globalAlpha = lp;
        ctx.beginPath();
        ctx.arc(S.x + 26, y + 26, 22, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.restore();
        text(ctx, String(i + 1), S.x + 26, y + 27, { size: 24, weight: 900, color: onColor(accent), alpha: lp });
        text(ctx, f, S.x + 70 + (1 - lp) * 30, y + 27, { size: fitSize(ctx, f, S.w - 80, shape === 'vertical' ? 44 : 38, 700), weight: 700, color: ink, align: 'left', alpha: lp });
      }
    });

    // Price lands on the product.
    const prp = ease.outBack(seg(t, priceAt, 0.5));
    priceTag(ctx, v.price, pb.x + pb.w * 0.62, pb.y + pb.h * 0.08, land ? 60 : 64, accent, prp, -0.08);

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pcx, pcy, Math.hypot(w, h) * ep, 0, Math.PI * 2);
      ctx.clip();
      const dark = mixHex(bg, '#000000', 0.25);
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.brand, cta: v.cta, lines: [`${v.name} · ${v.price}`, v.contact], ink: onColor(dark), accent, big: land ? 1 : 1.15 });
      ctx.restore();
    }
  },
};
