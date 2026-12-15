import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, font, onColor, rgba, rng, roundRect, seg, text } from '../engine.ts';
import { brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, mixHex, priceTag, safeArea } from './adKit.ts';

// Signature dish: the dish photo on a plate turning slowly under a warm
// spotlight on a dark table, steam curling up, then labels for what is in it
// arrive on leader lines, the name in a serif, the price on a tag and where
// to get it. Vertical reel, portrait and landscape screen.

export const signatureDish: MotionTemplate = {
  id: 'signature-dish-spotlight',
  name: 'Signature Dish Spotlight',
  description: 'Your dish photo on a plate turning slowly under a warm spotlight, steam curling up, then labels for what is in it arrive on leader lines, the dish name in a serif, the price on a tag and where to get it. For a restaurant’s signature dish, a new menu item or a packaged food product. Vertical reel, portrait and landscape screen. Choose 10, 15 or 20 seconds.',
  deliverableId: 'lifestyle.food-and-hospitality.food-product-commercial',
  alsoFits: [],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('menu-board')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: true,
  posterTime: 8,
  fields: [
    { key: 'dish', label: 'Dish photo (from above works best)', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Restaurant or brand', type: 'text', default: 'Bukka Republic', maxLength: 30 },
    { key: 'kicker', label: 'Kicker', type: 'text', default: 'Our signature', maxLength: 30 },
    { key: 'name', label: 'Dish name', type: 'text', default: 'Ofada Rice & Ayamase', maxLength: 40 },
    { key: 'notes', label: 'What’s in it (one per line, up to 4)', type: 'longtext', default: 'Local ofada rice\nGreen pepper sauce\nAssorted meat\nFried plantain', maxLength: 200 },
    { key: 'price', label: 'Price (optional)', type: 'text', default: '₦6,500', maxLength: 16 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Order for delivery', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E9A23B' },
    { key: 'background', label: 'Table colour', type: 'color', default: '#1A1410' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const notes = lines(v.notes, 4);
    const k = d / 15;
    const notesAt = 2.4 * k;
    const outAt = d - 0.8;
    const fadeOut = 1 - seg(t, outAt, 0.8);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Wood-like grain.
    const r = rng(9);
    ctx.save();
    ctx.globalAlpha = 0.07;
    for (let i = 0; i < 40; i++) {
      const y = r() * h;
      ctx.strokeStyle = i % 2 ? '#FFFFFF' : '#000000';
      ctx.lineWidth = 1 + r() * 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + 20 * Math.sin(i), w * 0.7, y - 20 * Math.cos(i), w, y + 10);
      ctx.stroke();
    }
    ctx.restore();

    // Plate position and size.
    const pr = land ? 330 : vert ? 300 : 230;
    const pcx = land ? 600 : w / 2;
    const pcy = land ? h / 2 + 20 : vert ? S.y + 150 + pr : S.y + 120 + pr;
    // Spotlight.
    const sp = ctx.createRadialGradient(pcx, pcy, pr * 0.3, pcx, pcy, pr * 2.2);
    sp.addColorStop(0, rgba(accent, 0.28 * ease.outCubic(seg(t, 0, 1.2))));
    sp.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = sp;
    ctx.fillRect(0, 0, w, h);

    // Plate: shadow, rim, then the dish turning slowly.
    const pin = ease.outCubic(seg(t, 0.2, 1));
    const scale = 0.85 + 0.15 * pin;
    ctx.save();
    ctx.translate(pcx, pcy);
    ctx.scale(scale, scale);
    ctx.globalAlpha = pin;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 60;
    ctx.shadowOffsetY = 30;
    ctx.beginPath();
    ctx.arc(0, 0, pr, 0, Math.PI * 2);
    ctx.fillStyle = '#F4F1EC';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    const rim = ctx.createRadialGradient(-pr * 0.3, -pr * 0.3, pr * 0.2, 0, 0, pr);
    rim.addColorStop(0, '#FFFFFF');
    rim.addColorStop(1, '#D9D4CC');
    ctx.fillStyle = rim;
    ctx.fill();
    ctx.rotate(t * 0.12);
    ctx.beginPath();
    ctx.arc(0, 0, pr * 0.8, 0, Math.PI * 2);
    ctx.clip();
    if (img.dish) cover(ctx, img.dish, -pr * 0.8, -pr * 0.8, pr * 1.6, pr * 1.6);
    else {
      // Stand-in: a mound of rice and a sauce, garnish dots.
      ctx.fillStyle = '#E8DCC4';
      ctx.fillRect(-pr, -pr, pr * 2, pr * 2);
      ctx.fillStyle = mixHex(accent, '#8B2E0F', 0.5);
      ctx.beginPath();
      ctx.ellipse(pr * 0.2, pr * 0.1, pr * 0.42, pr * 0.36, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4F7A28';
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.arc(Math.cos(i * 2.3) * pr * 0.45, Math.sin(i * 1.7) * pr * 0.45, pr * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Steam: soft wisps curling up from the plate.
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const ph = (t * 0.5 + i / 3) % 1;
      const x0 = pcx + (i - 1) * pr * 0.35;
      const y0 = pcy - pr * 0.3 - ph * pr * 0.9;
      ctx.strokeStyle = rgba('#FFFFFF', 0.22 * Math.sin(ph * Math.PI) * pin);
      ctx.lineWidth = 14;
      ctx.beginPath();
      for (let j = 0; j <= 20; j++) {
        const yy = y0 - j * 9;
        const xx = x0 + Math.sin(j * 0.45 + t * 2 + i) * 22;
        if (j === 0) ctx.moveTo(xx, yy);
        else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Labels: beside the plate in landscape, in a two-column grid under it
    // in tall sizes, each joined to a point on the dish by a leader line.
    const gridTop = pcy + pr + 70;
    const rowH = vert ? 84 : 70;
    notes.forEach((s, i) => {
      const at = notesAt + i * 0.45;
      const p = ease.outCubic(seg(t, at, 0.6)) * fadeOut;
      if (p <= 0) return;
      const fs = land ? 44 : vert ? 38 : 32;
      const colW = land ? 640 : S.w / 2 - 10;
      const size = fitSize(ctx, s, colW - 40, fs, 800);
      ctx.font = font(size, 800);
      const tw = Math.min(colW, ctx.measureText(s).width + 40);
      const bx = land ? pcx + pr + 120 : S.x + (i % 2) * (S.w / 2 + 10) + (colW - tw) / 2;
      const ly = land ? 250 + i * 100 : gridTop + Math.floor(i / 2) * rowH;
      // Anchor on the dish, pointing toward the label.
      const tx0 = land ? bx : bx + tw / 2;
      const ang = Math.atan2(ly - pcy, tx0 - pcx);
      const ax = pcx + Math.cos(ang) * pr * 0.55;
      const ay = pcy + Math.sin(ang) * pr * 0.55;
      const ex = land ? bx - 10 : bx + tw / 2;
      const ey = land ? ly : ly - size * 0.85;
      const lp = ease.outCubic(seg(t, at, 0.5));
      ctx.save();
      ctx.globalAlpha = p;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + (ex - ax) * lp, ay + (ey - ay) * lp);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ax, ay, 10, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();
      const tp = ease.outCubic(seg(t, at + 0.35, 0.4)) * fadeOut;
      ctx.save();
      ctx.globalAlpha = tp;
      roundRect(ctx, bx, ly - size * 0.85, tw, size * 1.7, size * 0.85);
      ctx.fillStyle = rgba('#000000', 0.6);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.6);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      text(ctx, s, bx + tw / 2, ly + 2, { size, weight: 800, color: '#FFFFFF', alpha: tp });
    });

    // Brand and kicker at the top (tall) or top right (landscape); name,
    // price and call to action.
    const np = ease.outCubic(seg(t, 1.0, 0.8)) * fadeOut;
    const tx = land ? pcx + pr + 120 : w / 2;
    const align: CanvasTextAlign = land ? 'left' : 'center';
    brandMark(ctx, img.logo, v.brand, tx, land ? S.y + 40 : S.y + 30, 400, land ? 70 : 60, ink, land ? 'left' : 'center', np);
    const nameY = land ? 690 : gridTop + Math.ceil(notes.length / 2) * rowH + 20;
    text(ctx, v.kicker.toUpperCase(), tx, land ? nameY - 30 : S.y + 95, { size: fitSize(ctx, v.kicker.toUpperCase(), land ? 640 : S.w, land ? 32 : 34, 700), weight: 700, color: accent, align, alpha: np, spacing: 6 });
    const nm = paragraph(ctx, v.name, tx, nameY, land ? 680 : S.w, land ? 170 : vert ? 200 : 140, { max: land ? 76 : vert ? 88 : 64, weight: 400, family: SERIF, color: ink, align, alpha: np, lineH: 1.05 });
    const pp = ease.outBack(seg(t, notesAt + notes.length * 0.45 + 0.4, 0.6)) * fadeOut;
    if (v.price) priceTag(ctx, v.price, pcx + pr * 0.45, pcy + pr * 0.82, land ? 56 : vert ? 56 : 44, accent, pp);
    const cy = nameY + nm.height + (land ? 70 : vert ? 70 : 55);
    ctaPill(ctx, v.cta, land ? tx : w / 2, cy, land ? 640 : S.w * 0.8, accent, ease.outBack(seg(t, notesAt + notes.length * 0.45 + 0.9, 0.6)) * fadeOut, { align: land ? 'left' : 'center', height: land ? 96 : vert ? 104 : 84, size: land ? 42 : vert ? 46 : 36 });
  },
};
