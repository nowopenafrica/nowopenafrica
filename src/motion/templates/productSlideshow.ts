import { type MotionTemplate, SIZE, contain, ease, fitSize, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, priceTag, productShot, safeArea } from './adKit.ts';

// Product image slideshow, shop style: your product photos on cards in a
// carousel that swipes from one to the next (the next card peeking at the
// edge), page dots, a strip of thumbnails with a frame gliding to the
// current one, a caption for each photo, a price tag and the order button.
// Square, portrait and vertical story.

const KEYS = ['product1', 'product2', 'product3', 'product4', 'product5'];

export const productSlideshow: MotionTemplate = {
  id: 'product-image-slideshow',
  name: 'Product Photo Carousel',
  description: 'Your product photos on cards in a carousel that swipes from one to the next with the next card peeking in, page dots, a strip of thumbnails with a frame gliding to the current one, a caption for each photo, a price tag and your order button. Only the photos you add are used. For online shops and sellers. Square, portrait and vertical story. Choose 10, 15 or 20 seconds.',
  deliverableId: 'product.e-commerce.product-image-slideshow',
  alsoFits: [],
  specId: 'social-feed-1x1',
  width: 1080,
  height: 1080,
  sizes: [SIZE.square('social-feed-1x1'), SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 2,
  fields: [
    ...KEYS.map((key, i) => ({ key, label: `Photo ${i + 1}`, type: 'image' as const })),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Shop name', type: 'text', default: 'Kente & Co.', maxLength: 30 },
    { key: 'name', label: 'Product name', type: 'text', default: 'Handwoven Kente Tote', maxLength: 40 },
    { key: 'captions', label: 'Captions (one per photo)', type: 'longtext', default: 'Handwoven in Bonwire\nRoomy enough for a laptop\nLeather handles, lined inside\nThree colourways', maxLength: 300 },
    { key: 'price', label: 'Price', type: 'text', default: '₵450', maxLength: 20, help: 'Use your current selling price.' },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Order now', maxLength: 30 },
    { key: 'contact', label: 'Where to order', type: 'text', default: 'DM us or visit kenteandco.shop', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF7A00' },
    { key: 'background', label: 'Background', type: 'color', default: '#F3F1EE' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const photos = KEYS.map((k) => img[k] ?? null).filter(Boolean) as CanvasImageSource[];
    const n = photos.length || 3;
    const caps = lines(v.captions, 5);
    const endAt = d - 2.6;
    const per = endAt / n;
    const swipe = 0.6;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Header.
    const hp = ease.outCubic(seg(t, 0, 0.6));
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 20, 360, 50, ink, 'left', hp);
    text(ctx, v.name, S.x, S.y + 90, { size: fitSize(ctx, v.name, S.w, vert ? 64 : sq ? 50 : 56, 900), weight: 900, color: ink, align: 'left', alpha: hp });

    // Carousel geometry.
    const cardW = sq ? 600 : vert ? 760 : 720;
    const cardH = sq ? 560 : vert ? 760 : 700;
    const cardY = S.y + (sq ? 150 : 160);
    const step = cardW + 40;
    const left = sq ? S.x : (w - cardW) / 2 - (vert ? 40 : 0);
    const i = Math.min(n - 1, Math.floor(t / per));
    const local = t - i * per;
    const mv = i > 0 ? ease.inOutCubic(seg(local, 0, swipe)) : 1;
    const pos = i - 1 + mv; // carousel position, in cards

    const card = (j: number, x: number) => {
      const b: Box = { x, y: cardY, w: cardW, h: cardH };
      if (b.x > w || b.x + b.w < 0) return;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.12)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      roundRect(ctx, b.x, b.y, b.w, b.h, 32);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();
      ctx.save();
      roundRect(ctx, b.x, b.y, b.w, b.h, 32);
      ctx.clip();
      const pad = 40;
      if (photos[j]) contain(ctx, photos[j], b.x + pad, b.y + pad, b.w - pad * 2, b.h - pad * 2);
      else productShot(ctx, null, { x: b.x + pad + 60, y: b.y + pad + 40, w: b.w - pad * 2 - 120, h: b.h - pad * 2 - 80 }, mix(accent, ['#333333', '#2F80ED', '#20A779'][j % 3], 0.4));
      ctx.restore();
    };
    const intro = ease.outCubic(seg(t, 0.2, 0.7));
    ctx.save();
    ctx.globalAlpha = intro;
    ctx.translate((1 - intro) * 200, 0);
    for (let j = 0; j < n; j++) card(j, left + (j - pos) * step);
    ctx.restore();

    // Price tag on the card corner.
    const pp = t > 1.2 ? ease.outBack(seg(t, 1.2, 0.5)) : 0;
    priceTag(ctx, v.price, left + cardW - 60, cardY + 70, sq ? 40 : 46, accent, pp);

    // Page dots.
    const dotsY = cardY + cardH + 40;
    for (let j = 0; j < n; j++) {
      const active = Math.abs(j - Math.max(0, pos)) < 0.5;
      ctx.fillStyle = active ? accent : rgba(ink, 0.2);
      roundRect(ctx, w / 2 - (n * 34) / 2 + j * 34 + (active ? -6 : 0), dotsY - 6, active ? 28 : 12, 12, 6);
      ctx.fill();
    }

    // Caption for the current photo.
    const cp = ease.outCubic(seg(local, i > 0 ? swipe : 0.6, 0.5)) * (1 - ease.inCubic(seg(local, per - 0.3, 0.3)) * (i < n - 1 ? 1 : 0));
    const capY = dotsY + (sq ? 40 : 60);
    paragraph(ctx, caps[i] ?? '', w / 2, capY, S.w, sq ? 60 : 110, { max: vert ? 48 : sq ? 36 : 42, weight: 700, color: ink, align: 'center', alpha: cp, lineH: 1.15 });

    // Thumbnail strip (not in square, where there is no room).
    if (!sq) {
      const ts = vert ? 120 : 96;
      const gap = 18;
      const total = n * ts + (n - 1) * gap;
      const tx0 = w / 2 - total / 2;
      const ty = capY + (vert ? 150 : 120);
      const sa = ease.outCubic(seg(t, 0.8, 0.6));
      for (let j = 0; j < n; j++) {
        const b: Box = { x: tx0 + j * (ts + gap), y: ty, w: ts, h: ts };
        ctx.save();
        ctx.globalAlpha = sa;
        roundRect(ctx, b.x, b.y, b.w, b.h, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.clip();
        if (photos[j]) contain(ctx, photos[j], b.x + 8, b.y + 8, b.w - 16, b.h - 16);
        else {
          ctx.fillStyle = rgba(accent, 0.25);
          ctx.fillRect(b.x + 20, b.y + 20, b.w - 40, b.h - 40);
        }
        ctx.restore();
      }
      const fx = tx0 + Math.max(0, pos) * (ts + gap);
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      roundRect(ctx, fx - 6, ty - 6, ts + 12, ts + 12, 20);
      ctx.stroke();
      ctx.restore();
    }

    // Order button and where to order.
    const ep = t > endAt ? ease.outBack(seg(t, endAt, 0.6)) : 0;
    const by = S.y + S.h - (vert ? 70 : sq ? 40 : 50);
    if (ep > 0) {
      ctx.fillStyle = rgba(bg, Math.min(1, ep));
      ctx.fillRect(0, capY - 20, w, h - capY + 20);
    }
    ctaPill(ctx, v.cta, w / 2, by - (vert ? 90 : 70), S.w, accent, ep, { align: 'center', height: vert ? 104 : 88, size: vert ? 46 : 38 });
    text(ctx, v.contact, w / 2, by + 10, { size: fitSize(ctx, v.contact, S.w, vert ? 34 : 28, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 0.4, 0.5)) });
  },
};
