import { type MotionTemplate, SIZE, ease, fitSize, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lerpBox, lines } from './videoKit.ts';
import { ctaPill, endCard, mixHex, parts, priceTag, productShot, safeArea } from './adKit.ts';

// Shop catalogue: four product cards pop into a grid, then each one in turn
// lifts out and fills the frame with its name and price, settles back, and
// the video ends on where to shop. Square, portrait and vertical story.

const KEYS = ['product1', 'product2', 'product3', 'product4'];

export const shopCatalogue: MotionTemplate = {
  id: 'shop-catalogue-ad',
  name: 'Shop Catalogue',
  description: 'Four product cards pop into a grid, then each lifts out in turn to fill the frame with its name and price, and the video ends on where to shop. For online stores, boutiques, gadget shops and new arrivals. Square, portrait and vertical story. Choose 15, 20 or 30 seconds.',
  deliverableId: 'product.e-commerce.product-listing-animation',
  alsoFits: ['product.e-commerce.new-arrival-announcement', 'product.e-commerce.online-store-promotion', 'product.e-commerce.e-commerce-product-video', 'social.instagram.stories.new-product-story'],
  specId: 'social-feed-1x1',
  width: 1080,
  height: 1080,
  sizes: [SIZE.square('social-feed-1x1'), SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 2.6,
  fields: [
    { key: 'product1', label: 'Product 1 photo', type: 'image' },
    { key: 'product2', label: 'Product 2 photo', type: 'image' },
    { key: 'product3', label: 'Product 3 photo', type: 'image' },
    { key: 'product4', label: 'Product 4 photo', type: 'image' },
    { key: 'items', label: 'Products (one per line, "Name — price", in photo order)', type: 'longtext', default: 'Leather slides — ₦15,000\nWoven tote — ₦22,500\nAnkara bucket hat — ₦8,000\nBeaded bracelet — ₦4,500', maxLength: 240 },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Shop name', type: 'text', default: 'Ìmọ́lẹ̀ Store', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'New this week', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Shop now', maxLength: 24 },
    { key: 'contact', label: 'Link or handle', type: 'text', default: 'imolestore.ng · delivery nationwide', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E85D75' },
    { key: 'card', label: 'Card colour', type: 'color', default: '#FFFFFF' },
    { key: 'background', label: 'Background', type: 'color', default: '#F3E9DC' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, card, background: bg } = v;
    const ink = onColor(bg);
    const cardInk = onColor(card);
    const S = safeArea(shape, w, h);
    const items = lines(v.items, 4).map(parts);
    const endAt = d - 3.5;
    const focusAt = 2.6;
    const slot = (endAt - focusAt) / 4;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Soft dotted pattern drifting.
    ctx.save();
    ctx.fillStyle = rgba(ink, 0.06);
    const off = (t * 12) % 40;
    for (let y = -40 + off; y < h; y += 40) for (let x = (Math.floor(y / 40) % 2) * 20; x < w; x += 40) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Header: brand and headline.
    const hp = ease.outCubic(seg(t, 0.1, 0.5));
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 26, 320, 56, ink, 'left', hp);
    const hs = fitSize(ctx, v.headline, S.w * 0.6, 54, 900);
    text(ctx, v.headline, S.x + S.w, S.y + 28, { size: hs, weight: 900, color: accent, align: 'right', alpha: hp });

    // Grid of four cards under the header.
    const top = S.y + 90;
    const gap = 26;
    const gh = Math.min(S.h - 90 - (shape === 'square' ? 0 : 140), S.w * (shape === 'vertical' ? 1.45 : 1.05));
    const cw = (S.w - gap) / 2;
    const ch = (gh - gap) / 2;
    const grid: Box[] = [0, 1, 2, 3].map((i) => ({ x: S.x + (i % 2) * (cw + gap), y: top + Math.floor(i / 2) * (ch + gap), w: cw, h: ch }));
    const big: Box = { x: S.x - 10, y: top - 10, w: S.w + 20, h: gh + 20 };

    // Which card is lifted, and how far.
    const fi = Math.floor((t - focusAt) / slot);
    const lt = t - focusAt - fi * slot;
    const focus = t >= focusAt && t < endAt && fi < 4 ? fi : -1;
    const lift = focus >= 0 ? ease.inOutCubic(seg(lt, 0, 0.55)) * (1 - ease.inOutCubic(seg(lt, slot - 0.55, 0.55))) : 0;

    const drawCard = (i: number, b: Box, pop: number, lifted: number) => {
      if (pop <= 0) return;
      const [name = '', price = ''] = items[i] ?? [];
      ctx.save();
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.scale(pop, pop);
      ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
      ctx.shadowColor = 'rgba(0,0,0,0.18)';
      ctx.shadowBlur = 20 + lifted * 40;
      ctx.shadowOffsetY = 8 + lifted * 16;
      roundRect(ctx, b.x, b.y, b.w, b.h, 28);
      ctx.fillStyle = card;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      const labelH = 70 + lifted * 90;
      productShot(ctx, img[KEYS[i]], { x: b.x + b.w * 0.1, y: b.y + b.h * 0.06, w: b.w * 0.8, h: b.h - labelH - b.h * 0.08 }, accent);
      const ns = fitSize(ctx, name, b.w - 60, 30 + lifted * 40, 800);
      text(ctx, name, b.x + 28, b.y + b.h - labelH * 0.5 - lifted * 20, { size: ns, weight: 800, color: cardInk, align: 'left' });
      if (lifted < 0.5) text(ctx, price, b.x + b.w - 28, b.y + b.h - labelH * 0.5, { size: fitSize(ctx, price, b.w * 0.4, 30, 900), weight: 900, color: accent, align: 'right', alpha: 1 - lifted * 2 });
      ctx.restore();
      if (lifted > 0.5) priceTag(ctx, price, b.x + b.w * 0.58, b.y + 70, 46, accent, ease.outBack((lifted - 0.5) * 2), 0.05);
    };

    [0, 1, 2, 3].forEach((i) => {
      if (i === focus) return;
      const pop = ease.outBack(seg(t, 0.5 + i * 0.25, 0.55));
      ctx.save();
      ctx.globalAlpha = 1 - lift * 0.6;
      drawCard(i, grid[i], pop, 0);
      ctx.restore();
    });
    if (focus >= 0) drawCard(focus, lerpBox(grid[focus], big, lift), 1, lift);

    // Shop button under the grid (portrait and vertical).
    if (shape !== 'square') {
      const bp = ease.outBack(seg(t, 1.8, 0.5)) * (1 - seg(t, endAt - 0.3, 0.3));
      ctaPill(ctx, v.cta, w / 2, top + gh + 80, S.w, accent, bp, { align: 'center' });
    }

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      const dark = mixHex(accent, '#000000', 0.15);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, h - h * ep, w, h * ep);
      ctx.clip();
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      endCard(ctx, { box: S, t, at: endAt, logo: img.logo, brand: v.brand, cta: v.cta, lines: [v.contact], ink: onColor(dark), accent: card, big: 1.1 });
      ctx.restore();
    }
  },
};
