import { type MotionTemplate, SERIF, SIZE, ease, fitSize, footage, onColor, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { drawIcon, endCard, mixHex, safeArea } from './adKit.ts';

// Skincare and cosmetics: your product footage in a tall arch window on a
// soft colour, the product name set in a serif, ingredient bubbles that float
// up beside it, the size and price, then where to buy. Vertical, portrait and
// landscape.

const ICONS = ['leaf', 'drop', 'sun', 'shield'] as const;

/** An arch: a rectangle with a semicircular top. */
function arch(ctx: CanvasRenderingContext2D, b: Box) {
  const r = b.w / 2;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y + b.h);
  ctx.lineTo(b.x, b.y + r);
  ctx.arc(b.x + r, b.y + r, r, Math.PI, 0);
  ctx.lineTo(b.x + b.w, b.y + b.h);
  ctx.closePath();
}

export const skincareAd: MotionTemplate = {
  id: 'skincare-product-ad',
  name: 'Skincare & Cosmetics',
  description: 'Your product footage in a tall arch window on a soft colour, the product name in a serif, ingredient bubbles floating up beside it, the size and price, then where to buy. For skincare, haircare, perfume and makeup brands. Vertical, portrait and landscape. Choose 10, 15 or 20 seconds.',
  deliverableId: 'lifestyle.beauty.skincare-product-animation',
  alsoFits: ['lifestyle.beauty.cosmetic-product-reveal', 'product.industry-specific-product-motion.cosmetic-product-showcase'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 6.5,
  fields: [
    ...clipFields('Product footage'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand', type: 'text', default: 'Shea & Co.', maxLength: 30 },
    { key: 'name', label: 'Product name', type: 'text', default: 'Whipped Shea Body Butter', maxLength: 40 },
    { key: 'claim', label: 'Who it is for', type: 'text', default: 'For dry skin, made in Tamale', maxLength: 50, help: 'Describe your product in your own words. Avoid medical claims you cannot back up.' },
    { key: 'ingredients', label: 'Ingredients or features (one per line, up to 4)', type: 'longtext', default: 'Raw shea butter\nCoconut oil\nNo added fragrance\nVegan', maxLength: 160 },
    { key: 'size', label: 'Size and price', type: 'text', default: '250 ml · GH₵ 120', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Shop the range', maxLength: 30 },
    { key: 'contact', label: 'Link or stockists', type: 'text', default: 'sheaandco.com · in Melcom stores', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#B5835A' },
    { key: 'background', label: 'Soft colour', type: 'color', default: '#F3E6DA' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const ings = lines(v.ingredients, 4);
    const endAt = d - 3.5;
    const ingAt = 2.2;
    const ingSlot = Math.min(1.2, (endAt - ingAt - 1.5) / Math.max(1, ings.length));

    // Soft background with a gentle gradient.
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, mixHex(bg, '#FFFFFF', 0.35));
    g.addColorStop(1, bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Arch window.
    const ab: Box = land ? { x: 160, y: 100, w: 560, h: 880 } : vert ? { x: S.x, y: S.y + 40, w: 440, h: 700 } : { x: S.x + 10, y: S.y + 20, w: 440, h: 1100 };
    const ap = ease.outCubic(seg(t, 0.1, 1));
    ctx.save();
    ctx.globalAlpha = ap;
    // Offset outline behind the window.
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    arch(ctx, { x: ab.x + 24, y: ab.y + 24, w: ab.w, h: ab.h });
    ctx.stroke();
    arch(ctx, { x: ab.x, y: ab.y + (1 - ap) * 60, w: ab.w, h: ab.h });
    ctx.clip();
    footage(ctx, img.clip, ab.x, ab.y, ab.w, ab.h, t, accent, 1.15 - 0.12 * seg(t, 0, d));
    ctx.restore();

    // Brand, name and claim beside (landscape) or beside/below the arch.
    const tx = land ? 820 : vert ? S.x : ab.x + ab.w + 50;
    const tw = land ? 960 : vert ? S.w : S.x + S.w - tx;
    let ty = land ? 160 : vert ? ab.y + ab.h + 60 : ab.y + 30;
    const np = ease.outCubic(seg(t, 0.6, 0.7));
    brandMark(ctx, img.logo, v.brand, tx, ty, 300, 56, accent, 'left', np);
    ty += 60;
    const nm = paragraph(ctx, v.name, tx, ty + (1 - np) * 20, tw, land ? 260 : vert ? 220 : 300, { max: land ? 86 : vert ? 84 : 64, weight: 400, family: SERIF, color: ink, alpha: np, lineH: 1.05 });
    ty += nm.height + 20;
    const cp = ease.outCubic(seg(t, 1.1, 0.6));
    const cl = paragraph(ctx, v.claim, tx, ty, tw, 110, { max: land ? 40 : 36, weight: 500, color: ink, alpha: cp * 0.8 });
    ty += cl.height + (land ? 50 : 30);

    // Ingredient bubbles floating gently in a column (landscape and portrait)
    // or in a row over the arch (vertical).
    ings.forEach((ing, i) => {
      const p = ease.outBack(seg(t, ingAt + i * ingSlot, 0.6));
      if (p <= 0) return;
      const bob = Math.sin(t * 1.5 + i * 1.3) * 6;
      let bx: number;
      let by: number;
      if (vert) {
        bx = ab.x + ab.w + 40;
        by = ab.y + 160 + i * 140;
      } else {
        bx = tx + 40;
        by = ty + 40 + i * (land ? 80 : 78);
      }
      const r = vert ? 44 : 36;
      ctx.save();
      ctx.translate(bx, by + bob);
      ctx.scale(p, p);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      drawIcon(ctx, ICONS[i % ICONS.length], 0, 0, r * 1.05, onColor(accent));
      ctx.restore();
      const label = ing;
      const ls = fitSize(ctx, label, vert ? S.x + S.w - bx - r - 20 : tw - 100, vert ? 38 : 36, 700);
      text(ctx, label, bx + r + 18, by + bob + 2, { size: ls, weight: 700, color: ink, align: 'left', alpha: Math.min(1, p) });
    });

    // Size and price.
    const sp = ease.outCubic(seg(t, ingAt + ings.length * ingSlot, 0.5));
    const sy = land ? ty + 40 + ings.length * 80 + 30 : vert ? ty + 10 : ty + 40 + ings.length * 78 + 20;
    text(ctx, v.size, tx, sy, { size: fitSize(ctx, v.size, tw, land ? 48 : 44, 800), weight: 800, color: accent, align: 'left', alpha: sp });

    // End card on the accent.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      const dark = mixHex(accent, '#000000', 0.1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, h * ep);
      ctx.clip();
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.brand, cta: v.cta, lines: [`${v.name} · ${v.size}`, v.contact], ink: onColor(dark), accent: bg, big: land ? 1 : 1.15 });
      ctx.restore();
    }
  },
};
