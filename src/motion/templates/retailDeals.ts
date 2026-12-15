import { type MotionTemplate, SIZE, ease, fitSize, font, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { drawIcon, mixHex, parts, priceTag, productShot } from './adKit.ts';

// Weekly deals board for an in-store screen: a header with the store and the
// week's dates, six deal cards with photo, name and price (and the old price
// if you give one), and a spotlight that moves from card to card. It loops
// seamlessly. Landscape menu board and portrait in-store screen.

const KEYS = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6'];

export const retailDeals: MotionTemplate = {
  id: 'retail-deals-board',
  name: 'Supermarket Weekly Deals',
  description: 'A looping in-store screen: your store and the week’s dates, six deal cards with photo, name, price and old price, and a spotlight that moves from deal to deal. For supermarkets, pharmacies, phone shops and markets. Landscape menu board and portrait screen. Choose 12 or 15 seconds.',
  deliverableId: 'product.retail-and-in-store-displays.retail-price-promotion',
  alsoFits: ['product.retail-and-in-store-displays.digital-retail-screen-advertisement', 'product.retail-and-in-store-displays.digital-shelf-display', 'product.retail-and-in-store-displays.seasonal-retail-campaign'],
  specId: 'menu-board',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('menu-board'), SIZE.vertical('dooh-portrait')],
  fps: 30,
  duration: 15,
  durations: [12, 15],
  loop: true,
  posterTime: 1.5,
  fields: [
    ...KEYS.map((key, i) => ({ key, label: `Deal ${i + 1} photo`, type: 'image' as const })),
    {
      key: 'deals',
      label: 'Deals (one per line, "Name — price — old price", up to 6)',
      type: 'longtext',
      default: 'Golden Penny rice 5 kg — ₦9,800 — ₦11,500\nPeak milk 400 g — ₦3,200\nKings vegetable oil 3 L — ₦8,450 — ₦9,200\nIndomie carton — ₦11,900\nDangote sugar 1 kg — ₦1,650 — ₦1,900\nFresh tomatoes basket — ₦7,000',
      maxLength: 400,
      help: 'Old price is optional. Use your own shelf prices.',
    },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Store name', type: 'text', default: 'Ọjà Fresh Mart', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'This week’s deals', maxLength: 30 },
    { key: 'valid', label: 'Dates and terms', type: 'text', default: 'Valid 15 – 21 December · while stocks last', maxLength: 60 },
    { key: 'accent', label: 'Price colour', type: 'color', default: '#E63946' },
    { key: 'header', label: 'Header colour', type: 'color', default: '#1D7A46' },
    { key: 'background', label: 'Background', type: 'color', default: '#F1F5EF' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, header, background: bg } = v;
    const land = shape === 'landscape';
    const deals = lines(v.deals, 6).map(parts);
    const n = Math.max(1, deals.length);
    const slot = d / n;
    const cur = Math.floor(t / slot) % n;
    const lt = t - cur * slot;
    // Spotlight strength: rises at the start of a slot and falls before the next.
    const on = ease.outCubic(seg(lt, 0, 0.5)) * (1 - ease.inCubic(seg(lt, slot - 0.4, 0.4)));

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Header bar.
    const hh = land ? 170 : 300;
    ctx.fillStyle = header;
    ctx.fillRect(0, 0, w, hh);
    const hin = onColor(header);
    // Moving stripes in the header, period chosen so they loop with the video.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, hh);
    ctx.clip();
    ctx.fillStyle = rgba(hin, 0.06);
    const step = 80;
    const off = ((t / d) * step * Math.round(d * 0.6)) % step;
    for (let x = -hh + off; x < w + hh; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, hh);
      ctx.lineTo(x + 34, hh);
      ctx.lineTo(x + 34 + hh, 0);
      ctx.lineTo(x + hh, 0);
      ctx.fill();
    }
    ctx.restore();
    if (land) {
      brandMark(ctx, img.logo, v.brand, 70, hh / 2, 420, 90, hin, 'left', 1);
      text(ctx, v.headline, w / 2 + 120, hh / 2 - 22, { size: fitSize(ctx, v.headline, 760, 74, 900), weight: 900, color: hin });
      text(ctx, v.valid, w / 2 + 120, hh / 2 + 46, { size: fitSize(ctx, v.valid, 760, 30, 600), weight: 600, color: hin, alpha: 0.85 });
      ctx.save();
      ctx.globalAlpha = 0.9;
      drawIcon(ctx, 'cart', w - 120, hh / 2, 80, hin);
      ctx.restore();
    } else {
      brandMark(ctx, img.logo, v.brand, w / 2, 80, 600, 90, hin, 'center', 1);
      text(ctx, v.headline, w / 2, 175, { size: fitSize(ctx, v.headline, w - 140, 86, 900), weight: 900, color: hin });
      text(ctx, v.valid, w / 2, 248, { size: fitSize(ctx, v.valid, w - 140, 34, 600), weight: 600, color: hin, alpha: 0.85 });
    }

    // Deal cards: 3 × 2 in landscape, 2 × 3 portrait.
    const cols = land ? 3 : 2;
    const rows = Math.ceil(6 / cols);
    const pad = land ? 40 : 40;
    const gap = 28;
    const top = hh + pad;
    const gw = w - pad * 2;
    const gh = h - top - pad;
    const cw = (gw - gap * (cols - 1)) / cols;
    const ch = (gh - gap * (rows - 1)) / rows;
    for (let i = 0; i < Math.min(6, deals.length); i++) {
      const [name = '', price = '', was = ''] = deals[i];
      const b: Box = { x: pad + (i % cols) * (cw + gap), y: top + Math.floor(i / cols) * (ch + gap), w: cw, h: ch };
      const hot = i === cur ? on : 0;
      const sc = 1 + 0.04 * hot;
      ctx.save();
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.scale(sc, sc);
      ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
      ctx.shadowColor = 'rgba(0,0,0,0.15)';
      ctx.shadowBlur = 12 + hot * 30;
      ctx.shadowOffsetY = 4 + hot * 10;
      roundRect(ctx, b.x, b.y, b.w, b.h, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      if (hot > 0) {
        ctx.lineWidth = 8;
        ctx.strokeStyle = rgba(accent, hot);
        roundRect(ctx, b.x, b.y, b.w, b.h, 22);
        ctx.stroke();
      }
      // Photo on the left half, text on the right.
      const ph: Box = { x: b.x + 16, y: b.y + 16, w: b.w * 0.44, h: b.h - 32 };
      productShot(ctx, img[KEYS[i]], ph, mixHex(header, '#FFFFFF', 0.2), { shadow: false });
      const tx = b.x + b.w * 0.5;
      const tw = b.w * 0.46;
      paragraph(ctx, name, tx, b.y + b.h * 0.12, tw, b.h * 0.3, { max: land ? 36 : 42, weight: 800, color: '#1A1A1A', lineH: 1.08 });
      const ps = fitSize(ctx, price, tw, land ? 66 : 76, 900);
      text(ctx, price, tx, b.y + b.h * 0.56, { size: ps, weight: 900, color: accent, align: 'left' });
      if (was) {
        const ws = fitSize(ctx, was, tw, land ? 30 : 34, 600);
        text(ctx, was, tx, b.y + b.h * 0.8, { size: ws, weight: 600, color: '#777777', align: 'left' });
        ctx.font = font(ws, 600);
        const ww = ctx.measureText(was).width;
        ctx.strokeStyle = '#777777';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tx, b.y + b.h * 0.8);
        ctx.lineTo(tx + ww, b.y + b.h * 0.8);
        ctx.stroke();
      }
      ctx.restore();
      // A "DEAL" tag pops on the spotlit card.
      if (hot > 0 && was) priceTag(ctx, 'DEAL', b.x + 40, b.y + 44, 30, accent, ease.outBack(seg(lt, 0.2, 0.5)) * hot, 0.08);
    }
  },
};
