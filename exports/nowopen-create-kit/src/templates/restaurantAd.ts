import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph, scrimBottom, scrimTop } from './videoKit.ts';
import { drawIcon, endCard, priceTag, safeArea } from './adKit.ts';

// Restaurant and food delivery ad: your food footage, the headline, then each
// dish with its price on a tag, opening hours and delivery, then order now.
// Vertical 9:16, portrait 4:5 and landscape 16:9.

const split = (s: string): [string, string] => {
  const m = /^(.*?)\s*(?:—|–| - )\s*(.+)$/.exec(s);
  return m ? [m[1], m[2]] : [s, ''];
};

export const restaurantAd: MotionTemplate = {
  id: 'restaurant-ad-video',
  name: 'Restaurant & Food Delivery Ad',
  description: 'Your food footage with the headline, then each dish with its price on a tag, your opening hours and delivery, ending on how to order. Vertical, portrait and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.food-and-hospitality.restaurant-promotional-video',
  alsoFits: ['lifestyle.food-and-hospitality.food-delivery-advertisement', 'lifestyle.food-and-hospitality.hospitality-campaign'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 4.2,
  fields: [
    ...clipFields('Your food footage'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Restaurant name', type: 'text', default: 'Mama Put Kitchen', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Lagos flavour, delivered hot', maxLength: 50 },
    { key: 'dishes', label: 'Dishes (one per line, "Dish — price", up to 3)', type: 'longtext', default: 'Smoky jollof & chicken — ₦4,500\nPounded yam & egusi — ₦5,200\nSuya platter — ₦3,800', maxLength: 200 },
    { key: 'hours', label: 'Opening hours', type: 'text', default: 'Open daily 11:00 – 23:00', maxLength: 40 },
    { key: 'delivery', label: 'Delivery line', type: 'text', default: 'Free delivery within 5 km', maxLength: 40 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Order on WhatsApp', maxLength: 30 },
    { key: 'contact', label: 'Phone or link', type: 'text', default: '0803 000 0000 · Lekki Phase 1', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFC107' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#B3261E' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const dishes = lines(v.dishes, 3).map(split);
    const n = Math.max(1, dishes.length);
    const endAt = d - 4.5;
    const dishAt = 2.4;
    const slot = (endAt - dishAt - 1.6) / n;
    const infoAt = dishAt + n * slot;

    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.12 - 0.1 * seg(t, 0, d));
    scrimTop(ctx, w, h, land ? 0.45 : 0.32, 0.7);
    scrimBottom(ctx, w, h, land ? 0.45 : 0.55, 0.85);

    // Brand and headline at the top of the safe area.
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 30, 280, 64, '#FFFFFF', 'left', ease.outCubic(seg(t, 0.2, 0.5)));
    const hp = ease.outCubic(seg(t, 0.5, 0.7));
    paragraph(ctx, v.headline, S.x, S.y + 100 + (1 - hp) * 30, land ? 1000 : S.w, land ? 240 : 300, { max: land ? 92 : 104, weight: 900, color: '#FFFFFF', alpha: hp, lineH: 1.02 });

    // Dishes: one at a time near the bottom, name with a price tag.
    const bottom = S.y + S.h;
    dishes.forEach(([name, price], i) => {
      const at = dishAt + i * slot;
      const p = ease.outCubic(seg(t, at, 0.5)) * (1 - ease.inOutCubic(seg(t, at + slot - 0.4, 0.4)));
      if (p <= 0) return;
      const y = bottom - (land ? 150 : 210);
      text(ctx, `0${i + 1}`, S.x, y - 70, { size: 34, weight: 900, color: accent, align: 'left', alpha: p, spacing: 3 });
      const size = fitSize(ctx, name, land ? 1000 : S.w, land ? 72 : 76, 900);
      text(ctx, name, S.x + (1 - p) * 40, y, { size, weight: 900, color: '#FFFFFF', align: 'left', alpha: p });
      priceTag(ctx, price, S.x + 30, y + 100, land ? 50 : 54, accent, ease.outBack(seg(t, at + 0.25, 0.5)) * p);
    });

    // Hours and delivery, with icons.
    const ip = ease.outCubic(seg(t, infoAt, 0.5)) * (1 - seg(t, endAt - 0.3, 0.3));
    if (ip > 0) {
      const rows: ['clock' | 'bike', string][] = [['clock', v.hours], ['bike', v.delivery]];
      rows.forEach(([icon, s], i) => {
        if (!s) return;
        const y = bottom - (land ? 160 : 230) + i * 92;
        const p = ease.outCubic(seg(t, infoAt + i * 0.2, 0.5)) * ip;
        ctx.save();
        ctx.globalAlpha = p;
        roundRect(ctx, S.x, y - 38, 76, 76, 20);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = p;
        drawIcon(ctx, icon, S.x + 38, y, 44, onColor(accent));
        ctx.restore();
        text(ctx, s, S.x + 100, y + 2, { size: fitSize(ctx, s, S.w - 110, 46, 800), weight: 800, color: '#FFFFFF', align: 'left', alpha: p });
      });
    }

    // End card on the brand colour, rising from the bottom.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      const top = h * (1 - ep);
      ctx.fillStyle = bg;
      ctx.fillRect(0, top, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, w, h);
      ctx.clip();
      // A plate motif behind the card.
      ctx.save();
      ctx.globalAlpha = 0.12;
      drawIcon(ctx, 'plate', w * 0.82, h * 0.2, Math.min(w, h) * 0.5, onColor(bg));
      ctx.restore();
      const box: Box = land ? { x: 460, y: 140, w: 1000, h: 800 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.brand, cta: v.cta, lines: [v.contact, v.hours], ink: onColor(bg), accent, big: land ? 1 : 1.2 });
      ctx.restore();
      // Keep a thin accent line where the card meets the footage.
      if (ep < 1) {
        ctx.fillStyle = accent;
        ctx.fillRect(0, top - 6, w, 12);
      }
    }
  },
};
