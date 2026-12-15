import { type MotionTemplate, SIZE, ease, fitSize, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { drawIcon, endCard, mixHex, parts, priceTag, productShot, safeArea } from './adKit.ts';

// Product comparison: two of your own products side by side (a standard and a
// pro model, two sizes, two bundles), a VS badge, then a row-by-row table
// that fills in: "yes" and "no" become ticks and dashes. Ends on which to buy.
// Portrait 4:5, vertical 9:16 and landscape 16:9.

const YES = /^(yes|y|✓|✔|included)$/i;
const NO = /^(no|n|-|—|✗|✘|not included)$/i;

export const productCompare: MotionTemplate = {
  id: 'product-compare-ad',
  name: 'Product Comparison',
  description: 'Two of your own products side by side with a VS badge, then a comparison table that fills in row by row ("yes" and "no" become ticks and dashes), each price on a tag, and how to buy. For model ranges, bundles and plans. Portrait, vertical and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'product.product-advertising.product-comparison',
  alsoFits: ['product.product-advertising.product-explainer'],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-reel'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 8,
  fields: [
    { key: 'productA', label: 'Product A photo', type: 'image' },
    { key: 'productB', label: 'Product B photo', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand', type: 'text', default: 'Solar Naija', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Which kit is right for your home?', maxLength: 50 },
    { key: 'nameA', label: 'Product A name', type: 'text', default: 'Home 1 kW', maxLength: 24 },
    { key: 'nameB', label: 'Product B name', type: 'text', default: 'Home 3 kW', maxLength: 24 },
    { key: 'priceA', label: 'Product A price', type: 'text', default: '₦650,000', maxLength: 20 },
    { key: 'priceB', label: 'Product B price', type: 'text', default: '₦1.4m', maxLength: 20 },
    {
      key: 'rows',
      label: 'Comparison rows (one per line, "Feature — A — B", up to 5)',
      type: 'longtext',
      default: 'Runs lights & fans — yes — yes\nRuns a fridge — no — yes\nBackup hours — 6 h — 12 h\nPanels — 2 — 6\nWarranty — 2 years — 5 years',
      maxLength: 300,
      help: 'Write "yes" or "no" for a tick or a dash. Use your own product facts.',
    },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a free site visit', maxLength: 30 },
    { key: 'contact', label: 'Phone or link', type: 'text', default: '0809 000 0000 · solarnaija.ng', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFB300' },
    { key: 'second', label: 'Second colour', type: 'color', default: '#00B894' },
    { key: 'background', label: 'Background', type: 'color', default: '#0F1B2D' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, second, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const rows = lines(v.rows, 5).map(parts);
    const n = Math.max(1, rows.length);
    const endAt = d - 3.5;
    const rowAt = 2.6;
    const rowSlot = Math.min(1.1, (endAt - rowAt - 1.5) / n);
    const priceAt = rowAt + n * rowSlot + 0.2;

    // Background split in two tints.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const sp = ease.inOutCubic(seg(t, 0, 0.9));
    ctx.fillStyle = rgba(accent, 0.1);
    ctx.fillRect(0, 0, (w / 2) * sp, h);
    ctx.fillStyle = rgba(second, 0.1);
    ctx.fillRect(w - (w / 2) * sp, 0, (w / 2) * sp, h);

    // Header.
    const hp = ease.outCubic(seg(t, 0.3, 0.6));
    const headY = land ? 80 : S.y;
    brandMark(ctx, img.logo, v.brand, land ? 100 : S.x, headY + 20, 280, 56, ink, 'left', hp);
    if (land) text(ctx, v.headline, w / 2, headY + 100, { size: fitSize(ctx, v.headline, 1300, 64, 900), weight: 900, color: ink, alpha: hp });
    else paragraph(ctx, v.headline, w / 2, headY + 60, S.w, 140, { max: 62, weight: 900, color: ink, align: 'center', alpha: hp, lineH: 1.04 });

    // Products: A from the left, B from the right.
    const pw = land ? 420 : shape === 'vertical' ? 360 : 330;
    const ph = land ? 420 : shape === 'vertical' ? 360 : 300;
    const py = land ? 250 : S.y + (shape === 'vertical' ? 220 : 200);
    const ax = land ? 110 : w / 2 - pw - 50;
    const bx = land ? w - 110 - pw : w / 2 + 50;
    const pA = ease.outCubic(seg(t, 0.5, 0.8));
    const pB = ease.outCubic(seg(t, 0.75, 0.8));
    const fl = Math.sin(t * 1.3) * 6;
    productShot(ctx, img.productA, { x: ax - (1 - pA) * 300, y: py + fl, w: pw, h: ph }, accent, { alpha: pA });
    productShot(ctx, img.productB, { x: bx + (1 - pB) * 300, y: py - fl, w: pw, h: ph }, second, { alpha: pB });
    const nameY = py + ph + 40;
    text(ctx, v.nameA, ax + pw / 2, nameY, { size: fitSize(ctx, v.nameA, pw, 48, 900), weight: 900, color: accent, alpha: pA });
    text(ctx, v.nameB, bx + pw / 2, nameY, { size: fitSize(ctx, v.nameB, pw, 48, 900), weight: 900, color: second, alpha: pB });

    // VS badge.
    const vp = ease.outBack(seg(t, 1.3, 0.5));
    if (vp > 0) {
      const vx = w / 2;
      const vy = land ? py + 35 : py + ph / 2;
      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate((1 - vp) * 0.6);
      ctx.scale(vp, vp);
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
      text(ctx, 'VS', 0, 3, { size: 46, weight: 900, color: bg });
      ctx.restore();
    }

    // Table: [A value] [feature] [B value], one row at a time.
    const tw = land ? 820 : S.w;
    const tx = land ? (w - tw) / 2 : S.x;
    const ty = land ? py + 110 : nameY + 60;
    const rh = land ? 104 : shape === 'vertical' ? 84 : 74;
    const cell = (s: string, x: number, y: number, color: string, alpha: number) => {
      if (YES.test(s)) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(x, y, 24, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        drawIcon(ctx, 'check', x, y + 1, 30, onColor(color));
        ctx.restore();
      } else if (NO.test(s)) {
        text(ctx, '—', x, y, { size: 44, weight: 700, color: rgba(ink, 0.45), alpha });
      } else text(ctx, s, x, y, { size: fitSize(ctx, s, tw * 0.26, land ? 40 : 36, 900), weight: 900, color, alpha });
    };
    rows.forEach(([feat, a = '', b = ''], i) => {
      const p = ease.outCubic(seg(t, rowAt + i * rowSlot, 0.45));
      if (p <= 0) return;
      const y = ty + i * rh + rh / 2;
      ctx.save();
      ctx.globalAlpha = p * (i % 2 ? 0.05 : 0.1);
      roundRect(ctx, tx, y - rh / 2 + 4, tw, rh - 8, 16);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.restore();
      text(ctx, feat, tx + tw / 2, y, { size: fitSize(ctx, feat, tw * 0.44, land ? 36 : 32, 600), weight: 600, color: ink, alpha: p * 0.9 });
      cell(a, tx + tw * 0.12 + (1 - p) * -30, y, accent, p);
      cell(b, tx + tw * 0.88 + (1 - p) * 30, y, second, p);
    });

    // Prices on tags under each name.
    const prp = ease.outBack(seg(t, priceAt, 0.5));
    const prp2 = ease.outBack(seg(t, priceAt + 0.2, 0.5));
    const tagY = land ? nameY + 70 : ty + n * rh + 60;
    priceTag(ctx, v.priceA, (land ? ax + pw / 2 : tx + tw * 0.12) - 60, tagY, 42, accent, prp, -0.05);
    priceTag(ctx, v.priceB, (land ? bx + pw / 2 : tx + tw * 0.88) - 90, tagY, 42, second, prp2, 0.05);

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      const dark = mixHex(bg, '#000000', 0.3);
      ctx.save();
      ctx.beginPath();
      ctx.rect(w / 2 - (w / 2) * ep, 0, w * ep, h);
      ctx.clip();
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.brand, cta: v.cta, lines: [`${v.nameA} ${v.priceA} · ${v.nameB} ${v.priceB}`, v.contact], ink: onColor(dark), accent, big: land ? 1 : 1.15 });
      ctx.restore();
    }
  },
};
