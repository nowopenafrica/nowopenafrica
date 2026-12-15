import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, paragraph } from './videoKit.ts';
import { ctaPill, endCard, mixHex, safeArea } from './adKit.ts';

// Limited offer: your product clip in a framed window, the old price struck
// through, the new price slamming in with the saving on a burst, the closing
// date you type, then how to buy. Vertical story, square and portrait.

export const limitedOffer: MotionTemplate = {
  id: 'limited-offer-ad',
  name: 'Limited Offer',
  description: 'Your product clip in a framed window, the old price struck through and the new price slamming in with the saving on a burst, the closing date you type, then how to buy. Vertical story, square and portrait. Choose 10, 15 or 20 seconds.',
  deliverableId: 'product.e-commerce.limited-offer-animation',
  alsoFits: ['product.e-commerce.product-discount-animation', 'social.instagram.stories.product-promotion-story', 'product.e-commerce.shopping-campaign-animation'],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.square('social-feed-1x1'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 5,
  fields: [
    ...clipFields('Product clip'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand', type: 'text', default: 'Kente Kitchenware', maxLength: 30 },
    { key: 'kicker', label: 'Kicker', type: 'text', default: 'LIMITED OFFER', maxLength: 20 },
    { key: 'product', label: 'Product', type: 'text', default: '5-piece non-stick pot set', maxLength: 50 },
    { key: 'oldPrice', label: 'Old price', type: 'text', default: 'GH₵ 1,200', maxLength: 20 },
    { key: 'newPrice', label: 'Offer price', type: 'text', default: 'GH₵ 899', maxLength: 20 },
    { key: 'saving', label: 'Saving', type: 'text', default: 'Save 25%', maxLength: 14, help: 'Work it out from your own prices.' },
    { key: 'ends', label: 'When the offer ends', type: 'text', default: 'Offer ends Sunday 21 December', maxLength: 50 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Order before it ends', maxLength: 30 },
    { key: 'contact', label: 'Phone or link', type: 'text', default: '024 000 0000 · Osu, Accra', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFD60A' },
    { key: 'background', label: 'Background', type: 'color', default: '#D62828' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const endAt = d - 3.5;
    const priceAt = 1.8;

    // Background with diagonal stripes sliding.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.fillStyle = rgba(ink, 0.05);
    const off = (t * 60) % 120;
    for (let x = -h + off; x < w + h; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 50, 0);
      ctx.lineTo(x + 50 - h, h);
      ctx.lineTo(x - h, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Kicker ribbon and brand.
    const kp = ease.outCubic(seg(t, 0.1, 0.5));
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 26, 300, 56, ink, 'left', kp);
    const ks = fitSize(ctx, v.kicker, S.w * 0.5, 40, 900);
    ctx.font = font(ks, 900);
    const kw = Math.min(S.w * 0.55, ctx.measureText(v.kicker).width + 60);
    ctx.save();
    ctx.globalAlpha = kp;
    roundRect(ctx, S.x + S.w - kw * kp, S.y, kw, 56, 10);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.restore();
    text(ctx, v.kicker, S.x + S.w - kw * kp + kw / 2, S.y + 30, { size: ks, weight: 900, color: onColor(accent), alpha: kp, spacing: 2 });

    // Clip window.
    const win: Box = vert
      ? { x: S.x, y: S.y + 90, w: S.w + 80, h: 520 }
      : sq
        ? { x: S.x, y: S.y + 90, w: 500, h: S.h - 90 }
        : { x: S.x, y: S.y + 90, w: S.w, h: 520 };
    if (vert) win.x = (w - win.w) / 2;
    const wp = ease.outCubic(seg(t, 0.3, 0.7));
    ctx.save();
    ctx.globalAlpha = wp;
    ctx.translate(0, (1 - wp) * 60);
    roundRect(ctx, win.x - 10, win.y - 10, win.w + 20, win.h + 20, 36);
    ctx.fillStyle = accent;
    ctx.fill();
    roundRect(ctx, win.x, win.y, win.w, win.h, 28);
    ctx.clip();
    footage(ctx, img.clip, win.x, win.y, win.w, win.h, t, accent, 1.08 - 0.06 * seg(t, 0, d));
    ctx.restore();

    // Product name and prices.
    const tx = sq ? win.x + win.w + 40 : S.x;
    const tw = sq ? S.x + S.w - tx : S.w;
    let y = sq ? win.y + 10 : win.y + win.h + 50;
    const np = ease.outCubic(seg(t, 0.8, 0.5));
    const para = paragraph(ctx, v.product, tx, y, tw, sq ? 170 : 130, { max: sq ? 50 : 60, weight: 800, color: ink, alpha: np, lineH: 1.05 });
    y += para.height + (sq ? 40 : 50);

    // Old price, then a line strikes through it.
    const op = ease.outCubic(seg(t, priceAt, 0.4));
    const os = fitSize(ctx, v.oldPrice, tw * 0.8, sq ? 50 : 60, 700);
    text(ctx, v.oldPrice, tx, y, { size: os, weight: 700, color: ink, align: 'left', alpha: op * 0.75 });
    ctx.font = font(os, 700);
    const ow = ctx.measureText(v.oldPrice).width;
    const sp = ease.outCubic(seg(t, priceAt + 0.5, 0.35));
    if (sp > 0) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx - 8, y + os * 0.15);
      ctx.lineTo(tx - 8 + (ow + 16) * sp, y - os * 0.15 * (2 * sp - 1));
      ctx.stroke();
      ctx.restore();
    }
    y += os * 0.6 + (sq ? 60 : 70);

    // New price slams in.
    const pp = seg(t, priceAt + 0.9, 0.35);
    if (pp > 0) {
      const sc = 1 + 0.8 * (1 - ease.outBack(pp));
      const ns = fitSize(ctx, v.newPrice, tw * 0.95, sq ? 120 : 150, 900);
      ctx.save();
      ctx.translate(tx, y);
      ctx.scale(sc, sc);
      text(ctx, v.newPrice, 0, 0, { size: ns, weight: 900, color: accent, align: 'left', alpha: Math.min(1, pp * 2) });
      ctx.restore();
      // Saving on a burst at the end of the price.
      const bp = ease.outBack(seg(t, priceAt + 1.3, 0.45));
      if (bp > 0 && v.saving) {
        ctx.font = font(ns, 900);
        // Beside the price when there is room, otherwise on the clip window's corner.
        const room = tx + ctx.measureText(v.newPrice).width + 110 <= S.x + S.w - 100;
        const bx = room ? tx + ctx.measureText(v.newPrice).width + 110 : win.x + win.w - 70;
        const by = room ? y - ns * 0.3 : win.y + 70;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(t * 0.4);
        ctx.scale(bp, bp);
        ctx.beginPath();
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          const r = i % 2 ? 78 : 96;
          if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(-0.15);
        ctx.scale(bp, bp);
        paragraph(ctx, v.saving, 0, -36, 130, 76, { max: 34, weight: 900, color: '#111111', align: 'center', lineH: 1 });
        ctx.restore();
      }
    }
    y += sq ? 100 : 110;

    // Closing date with a running ring, and the button.
    const dp = ease.outCubic(seg(t, priceAt + 1.8, 0.5)) * (1 - seg(t, endAt - 0.3, 0.3));
    if (dp > 0 && v.ends) {
      ctx.save();
      ctx.globalAlpha = dp;
      ctx.strokeStyle = rgba(ink, 0.3);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(tx + 26, y, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.arc(tx + 26, y, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ((t * 0.5) % 1));
      ctx.stroke();
      ctx.restore();
      text(ctx, v.ends, tx + 66, y + 2, { size: fitSize(ctx, v.ends, tw - 70, sq ? 32 : 40, 700), weight: 700, color: ink, align: 'left', alpha: dp });
    }
    if (!sq) ctaPill(ctx, v.cta, w / 2, y + 110, S.w, accent, ease.outBack(seg(t, priceAt + 2.2, 0.5)) * (1 - seg(t, endAt - 0.3, 0.3)), { align: 'center' });

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      const dark = mixHex(bg, '#000000', 0.35);
      ctx.save();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, Math.hypot(w, h) * 0.6 * ep, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      endCard(ctx, { box: S, t, at: endAt, logo: img.logo, brand: v.brand, cta: v.cta, lines: [`${v.product} · ${v.newPrice}`, v.ends, v.contact], ink: onColor(dark), accent, big: 1.1 });
      ctx.restore();
    }
  },
};
