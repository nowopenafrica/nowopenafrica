import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, multiClipFields, paragraph } from './videoKit.ts';
import { ctaPill, priceTag, safeArea } from './adKit.ts';

// Fashion drop: three of your clips cut hard to the beat, huge outlined type
// ("NEW DROP") sliding behind the collection name, the price and sizes on
// tags, then how to order. Vertical 9:16 and portrait 4:5.

const END = 4;
const cuts = (d: number) => {
  const len = (d - END) / 3;
  return [0, len, 2 * len];
};

export const fashionDrop: MotionTemplate = {
  id: 'fashion-drop-ad',
  name: 'Fashion Drop',
  description: 'Three of your clips cut hard to the beat behind huge outlined type, the collection name, price and sizes on tags, then how to order. For clothing brands, boutiques and designers. Vertical and portrait. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.fashion.clothing-launch-announcement',
  alsoFits: ['lifestyle.fashion.fashion-campaign-video', 'lifestyle.fashion.fashion-product-showcase', 'product.industry-specific-product-motion.fashion-product-commercial'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 2.5,
  fields: [
    ...multiClipFields(['Clip 1', 'Clip 2', 'Clip 3']),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand', type: 'text', default: 'ADIRE LAB', maxLength: 24 },
    { key: 'big', label: 'Big word', type: 'text', default: 'NEW DROP', maxLength: 14 },
    { key: 'collection', label: 'Collection', type: 'text', default: 'The Indigo Collection', maxLength: 40 },
    { key: 'details', label: 'Detail line', type: 'text', default: 'Hand-dyed adire, cut in Lagos', maxLength: 50 },
    { key: 'price', label: 'Price', type: 'text', default: 'From ₦18,500', maxLength: 20 },
    { key: 'sizesLine', label: 'Sizes', type: 'text', default: 'Sizes S – XXL', maxLength: 20 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'DM to order', maxLength: 30 },
    { key: 'contact', label: 'Handle or link', type: 'text', default: '@adirelab · ships nationwide', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#3D5AFE' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#F4F1EA' },
  ],
  clipTime(key, t, d) {
    const c = cuts(d);
    return t - c[Number(key.replace('clip', '')) - 1];
  },
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const c = cuts(d);
    const endAt = d - END;
    const clips = [img.clip1, img.clip2, img.clip3];
    let cur = 0;
    while (cur < 2 && t >= c[cur + 1]) cur++;
    const lt = t - c[cur];
    const out = 1 - ease.inOutCubic(seg(t, endAt, 0.5));

    // Hard cuts with a quick punch-in on each.
    const punch = 1.18 - 0.12 * ease.outExpo(seg(lt, 0, 0.5));
    footage(ctx, clips[cur], 0, 0, w, h, t, accent, punch);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, w, h);
    // A white flash on each cut.
    const flash = cur > 0 ? 1 - seg(lt, 0, 0.18) : 0;
    if (flash > 0) {
      ctx.fillStyle = rgba('#FFFFFF', flash * 0.7);
      ctx.fillRect(0, 0, w, h);
    }

    // Huge outlined word, sliding sideways, repeated down the frame.
    const big = v.big.toUpperCase();
    const bs = fitSize(ctx, big, w * 1.3, shape === 'vertical' ? 260 : 220, 900);
    ctx.save();
    ctx.globalAlpha = out;
    ctx.font = font(bs, 900);
    ctx.lineWidth = 4;
    ctx.strokeStyle = rgba('#FFFFFF', 0.85);
    ctx.textBaseline = 'middle';
    const rows = shape === 'vertical' ? [0.3, 0.45, 0.6] : [0.3, 0.5];
    rows.forEach((ry, i) => {
      const dir = i % 2 ? 1 : -1;
      const x = w / 2 + dir * (t * 70 - 200);
      ctx.textAlign = 'center';
      if (i === 1) {
        ctx.fillStyle = rgba('#FFFFFF', 0.95);
        ctx.fillText(big, x, h * ry);
      } else ctx.strokeText(big, x, h * ry);
    });
    ctx.restore();

    // Brand at the top; collection and detail lower down.
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 30, 300, 70, '#FFFFFF', 'left', ease.outCubic(seg(t, 0.2, 0.4)) * out);
    const cy = S.y + S.h - (shape === 'vertical' ? 420 : 360);
    const cp = ease.outCubic(seg(t, 0.8, 0.5)) * out;
    ctx.save();
    ctx.globalAlpha = cp;
    const cs = fitSize(ctx, v.collection, S.w - 40, 76, 900);
    ctx.font = font(cs, 900);
    const cw = ctx.measureText(v.collection).width + 50;
    roundRect(ctx, S.x, cy - cs * 0.75, Math.min(S.w, cw), cs * 1.5, 6);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.restore();
    text(ctx, v.collection, S.x + 25, cy, { size: cs, weight: 900, color: onColor(accent), align: 'left', alpha: cp });
    paragraph(ctx, v.details, S.x, cy + cs + 20, S.w, 110, { max: 42, weight: 700, color: '#FFFFFF', alpha: ease.outCubic(seg(t, 1.3, 0.5)) * out, stroke: rgba('#000000', 0.25) });

    // Price and sizes on tags, landing on the second cut.
    const tagAt = Math.min(c[1], d * 0.35);
    priceTag(ctx, v.price, S.x + 40, cy + 220, 54, '#FFFFFF', ease.outBack(seg(t, tagAt, 0.5)) * out, -0.05);
    priceTag(ctx, v.sizesLine, S.x + 40, cy + 330, 40, accent, ease.outBack(seg(t, tagAt + 0.35, 0.5)) * out, 0.04);

    // Order card on the brand colour.
    const ep = ease.inOutCubic(seg(t, endAt, 0.5));
    if (ep > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, h * ep);
      ctx.clip();
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const ink = onColor(bg);
      const mx = w / 2;
      const my = S.y + S.h * 0.22;
      const bp = ease.outCubic(seg(t, endAt + 0.3, 0.5));
      brandMark(ctx, img.logo, v.brand, mx, my, S.w, 170, ink, 'center', bp);
      text(ctx, v.collection, mx, my + 150, { size: fitSize(ctx, v.collection, S.w, 60, 900), weight: 900, color: ink, alpha: bp });
      text(ctx, `${v.price} · ${v.sizesLine}`, mx, my + 230, { size: fitSize(ctx, `${v.price} · ${v.sizesLine}`, S.w, 40, 700), weight: 700, color: accent, alpha: bp });
      ctaPill(ctx, v.cta, mx, my + 370, S.w, accent, ease.outBack(seg(t, endAt + 0.6, 0.5)), { align: 'center' });
      text(ctx, v.contact, mx, my + 490, { size: fitSize(ctx, v.contact, S.w, 38, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 0.9, 0.4)) * 0.9 });
      ctx.restore();
    }
  },
};
