import { type MotionTemplate, contain, ease, fitSize, font, lerp, onColor, rgba, roundRect, seg, text } from '../engine.ts';

// Moving stripes, a ticker band and a discount that counts up.
export const flashSale: MotionTemplate = {
  id: 'flash-sale-story',
  name: 'Flash Sale Story',
  description: 'A discount that counts up over moving stripes and a scrolling ticker. For weekend sales, promo codes and price drops.',
  deliverableId: 'social.instagram.stories.sale-and-discount-story',
  alsoFits: [
    'social.animated-flyers-and-posters.animated-sale-poster',
    'social.whatsapp-and-messaging-platforms.animated-discount-announcement',
    'social.whatsapp-and-messaging-platforms.animated-promotional-status',
  ],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  fps: 30,
  duration: 8,
  loop: false,
  posterTime: 5,
  fields: [
    { key: 'brand', label: 'Brand or shop name', type: 'text', default: 'KICKS ABUJA', maxLength: 30 },
    { key: 'ticker', label: 'Ticker words', type: 'text', default: 'FLASH SALE', maxLength: 20 },
    { key: 'discount', label: 'Discount', type: 'text', default: '50%', maxLength: 6, help: 'A number with % counts up, e.g. 30%. Other text simply pops in.' },
    { key: 'label', label: 'Under the discount', type: 'text', default: 'OFF ALL SNEAKERS', maxLength: 30 },
    { key: 'dates', label: 'When', type: 'text', default: 'This weekend only · Fri–Sun', maxLength: 40 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'DM to order', maxLength: 30 },
    { key: 'product', label: 'Product photo (optional, cut-out PNG works best)', type: 'image' },
    { key: 'accent', label: 'Main colour', type: 'color', default: '#FF3D57' },
    { key: 'second', label: 'Second colour', type: 'color', default: '#FFE14D' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#0E0E12' },
  ],
  render({ ctx, w, h, t, v, img }) {
    const { accent, second, background: bg } = v;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Diagonal stripes sliding across.
    ctx.save();
    ctx.globalAlpha = 0.16 * ease.outCubic(seg(t, 0, 0.8));
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 5);
    const off = (t * 120) % 160;
    for (let x = -h * 1.2; x < h * 1.2; x += 160) {
      ctx.fillStyle = accent;
      ctx.fillRect(x + off, -h, 70, h * 2);
    }
    ctx.restore();

    // Ticker band.
    const bandIn = ease.outExpo(seg(t, 0.2, 0.8));
    ctx.save();
    ctx.translate(lerp(-w, 0, bandIn), 0);
    ctx.translate(w / 2, 420);
    ctx.rotate(-0.07);
    ctx.fillStyle = second;
    ctx.fillRect(-w, -70, w * 2, 140);
    ctx.font = font(84, 900);
    const unit = `${v.ticker}  •  `;
    const uw = ctx.measureText(unit).width || 1;
    const scroll = (t * 260) % uw;
    ctx.fillStyle = onColor(second);
    ctx.textBaseline = 'middle';
    for (let x = -w - scroll; x < w; x += uw) ctx.fillText(unit, x, 4);
    ctx.restore();

    // Product image, popping in behind the number.
    if (img.product) {
      const pp = ease.outBack(seg(t, 1.6, 0.8));
      ctx.save();
      ctx.globalAlpha = seg(t, 1.6, 0.3);
      ctx.translate(w / 2, 1205);
      ctx.rotate(lerp(-0.3, -0.06, pp) + Math.sin(t * 1.5) * 0.02);
      ctx.scale(pp, pp);
      contain(ctx, img.product, -350, -195, 700, 390);
      ctx.restore();
    }

    // Discount: count up when it is a number.
    const m = v.discount.match(/^(\D*)(\d+)(\D*)$/);
    const dp = seg(t, 0.9, 1.3);
    let shown = v.discount;
    if (m) shown = `${m[1]}${Math.round(Number(m[2]) * ease.outCubic(dp))}${m[3]}`;
    const size = fitSize(ctx, v.discount.replace(/\d/g, '8'), w * 0.84, 380, 900);
    const pop = m ? 1 + 0.08 * Math.sin(seg(t, 2.2, 0.4) * Math.PI) : ease.outBack(dp);
    ctx.save();
    ctx.translate(w / 2, img.product ? 720 : 820);
    ctx.scale(pop, pop);
    ctx.globalAlpha = seg(t, 0.9, 0.25);
    // Offset shadow in the second colour for a printed-sticker feel.
    text(ctx, shown, 14, 14, { size, weight: 900, color: second });
    text(ctx, shown, 0, 0, { size, weight: 900, color: accent });
    ctx.restore();

    const lp = ease.outCubic(seg(t, 2.2, 0.6));
    text(ctx, v.label, w / 2, (img.product ? 940 : 1060) + (1 - lp) * 40, { size: fitSize(ctx, v.label, w * 0.84, 80, 900), weight: 900, color: onColor(bg), alpha: lp });

    const dpp = ease.outCubic(seg(t, 3.0, 0.6));
    text(ctx, v.dates, w / 2, img.product ? 1460 : 1200, { size: fitSize(ctx, v.dates, w * 0.84, 52, 600), weight: 600, color: onColor(bg), alpha: dpp * 0.9 });

    // Call to action.
    const cp = ease.outBack(seg(t, 3.6, 0.6));
    if (cp > 0) {
      const cs = fitSize(ctx, v.cta, 560, 54, 900);
      ctx.save();
      ctx.translate(w / 2, img.product ? 1570 : 1360);
      const wob = 1 + 0.04 * Math.sin((t - 3.6) * 6);
      ctx.scale(cp * wob, cp * wob);
      roundRect(ctx, -320, -62, 640, 124, 24);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.cta, 0, 2, { size: cs, weight: 900, color: onColor(accent) });
      ctx.restore();
    }

    text(ctx, v.brand, w / 2, 250, { size: fitSize(ctx, v.brand, w * 0.7, 48, 800), weight: 800, color: rgba(onColor(bg) === '#FFFFFF' ? '#FFFFFF' : '#111111', 0.85), alpha: seg(t, 0.3, 0.5), spacing: 8 });
  },
};
