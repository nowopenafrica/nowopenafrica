import { type MotionTemplate, SERIF, SIZE, ease, fitSize, footage, onColor, rgba, seg, text } from '../engine.ts';
import { type Box, clipFields, lines, paragraph, scrimBottom } from './videoKit.ts';
import { drawIcon, endCard, mixHex, safeArea } from './adKit.ts';

// Chef introduction: over the chef's own footage, a kitchen order ticket
// prints out with the chef's name, role and background, then their
// signature dishes are ticked off one by one. Ends on the restaurant card.
// Vertical reel, portrait and landscape.

/** A paper ticket with a torn zigzag bottom edge. */
function ticket(ctx: CanvasRenderingContext2D, b: Box, paper: string) {
  const z = 18;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x + b.w, b.y);
  ctx.lineTo(b.x + b.w, b.y + b.h);
  const teeth = Math.max(4, Math.round(b.w / (z * 2)));
  for (let i = teeth; i >= 0; i--) {
    const x = b.x + (b.w * i) / teeth;
    ctx.lineTo(x, b.y + b.h + (i % 2 ? z : 0));
  }
  ctx.lineTo(b.x, b.y);
  ctx.closePath();
  ctx.fillStyle = paper;
  ctx.fill();
}

export const chefIntro: MotionTemplate = {
  id: 'chef-introduction',
  name: 'Chef Introduction',
  description: 'Over the chef’s own footage, a kitchen order ticket prints out with their name, role and background, then their signature dishes are ticked off one by one; ends on your restaurant card. For head chefs, caterers and home cooks. Vertical reel, portrait and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.food-and-hospitality.chef-introduction',
  alsoFits: [],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 9,
  fields: [
    ...clipFields('Footage of the chef'),
    { key: 'logo', label: 'Restaurant logo (optional)', type: 'image' },
    { key: 'kicker', label: 'Ticket heading', type: 'text', default: 'Meet the chef', maxLength: 30 },
    { key: 'name', label: 'Chef’s name', type: 'text', default: 'Chef Abena Owusu', maxLength: 30 },
    { key: 'role', label: 'Role', type: 'text', default: 'Head Chef', maxLength: 30 },
    { key: 'story', label: 'Background (one line)', type: 'text', default: '15 years in kitchens from Kumasi to London', maxLength: 80, help: 'Facts the chef is happy to stand behind.' },
    { key: 'dishes', label: 'Signature dishes (one per line, up to 4)', type: 'longtext', default: 'Smoked jollof with grilled prawns\nKontomire stew & ampesi\nSuya-spiced lamb chops\nZobo panna cotta', maxLength: 240 },
    { key: 'restaurant', label: 'Restaurant', type: 'text', default: 'Ohemaa’s Table', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a table', maxLength: 30 },
    { key: 'contact', label: 'Contact', type: 'text', default: 'East Legon, Accra · @ohemaastable', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E4572E' },
    { key: 'background', label: 'End card colour', type: 'color', default: '#1D2B24' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const dishes = lines(v.dishes, 4);
    const printAt = 1.0;
    const dishAt = 4.2;
    const endAt = d - 3.6;
    const per = Math.min(1.4, (endAt - dishAt - 1) / Math.max(1, dishes.length));

    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.1 - 0.06 * seg(t, 0, d));
    if (land) {
      const g = ctx.createLinearGradient(w * 0.45, 0, w, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else scrimBottom(ctx, w, h, 0.35, 0.7);

    // The ticket prints out: it grows from its top edge.
    const rows = dishes.length;
    const tb: Box = land
      ? { x: 1180, y: 0, w: 640, h: 300 + rows * 80 + 220 }
      : { x: S.x + 20, y: 0, w: S.w - 40, h: (vert ? 330 : 280) + rows * (vert ? 84 : 66) + (vert ? 140 : 110) };
    tb.y = land ? 0 : S.y + S.h - tb.h;
    const pr = ease.outCubic(seg(t, printAt, 2.2));
    const shown = tb.h * pr;
    const out = ease.inOutCubic(seg(t, endAt - 0.6, 0.6));
    if (pr > 0) {
      ctx.save();
      ctx.translate(0, out * (land ? -h : h));
      ctx.translate(tb.x + tb.w / 2, 0);
      ctx.rotate(land ? 0.02 : -0.015);
      ctx.translate(-(tb.x + tb.w / 2), 0);
      // Grow from the top in landscape (printer at the top); in tall sizes
      // the ticket slides up into place.
      const b: Box = land ? { x: tb.x, y: tb.y, w: tb.w, h: shown } : { x: tb.x, y: tb.y + (tb.h - shown) + (1 - pr) * 200, w: tb.w, h: tb.h };
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 30;
      ticket(ctx, b, '#FBF8F1');
      ctx.shadowColor = 'transparent';
      ctx.save();
      ctx.beginPath();
      ctx.rect(b.x, b.y, b.w, b.h);
      ctx.clip();
      const ox = b.x + 50;
      const iw = b.w - 100;
      let y = b.y + (land ? 140 : 70);
      const mono = '"Courier New", Courier, monospace';
      text(ctx, `— ${v.kicker.toUpperCase()} —`, b.x + b.w / 2, y, { size: fitSize(ctx, `— ${v.kicker.toUpperCase()} —`, iw, vert ? 34 : 28, 700, mono), weight: 700, family: mono, color: '#555555' });
      y += vert ? 80 : 64;
      text(ctx, v.name, ox, y, { size: fitSize(ctx, v.name, iw, vert ? 78 : land ? 64 : 62, 900), weight: 900, color: '#1A1A1A', align: 'left' });
      y += vert ? 64 : 54;
      text(ctx, v.role.toUpperCase(), ox, y, { size: fitSize(ctx, v.role.toUpperCase(), iw, vert ? 34 : 30, 800), weight: 800, color: accent, align: 'left', spacing: 4 });
      y += vert ? 40 : 34;
      const st = paragraph(ctx, v.story, ox, y, iw, vert ? 100 : 80, { max: vert ? 40 : 32, weight: 400, family: SERIF, color: '#333333', lineH: 1.2 });
      y += st.height + 30;
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ox, y);
      ctx.lineTo(ox + iw, y);
      ctx.stroke();
      ctx.setLineDash([]);
      y += vert ? 50 : 42;
      text(ctx, 'SIGNATURE DISHES', ox, y, { size: vert ? 30 : 26, weight: 700, family: mono, color: '#555555', align: 'left' });
      y += vert ? 60 : 50;
      dishes.forEach((dish, i) => {
        const at = dishAt + i * per;
        const p = ease.outCubic(seg(t, at, 0.5));
        const tick = ease.outBack(seg(t, at + 0.2, 0.5));
        const ry = y + i * (land ? 80 : vert ? 84 : 66);
        ctx.save();
        ctx.strokeStyle = '#1A1A1A';
        ctx.lineWidth = 3;
        ctx.strokeRect(ox, ry - 18, 36, 36);
        ctx.restore();
        if (t > at + 0.2) {
          ctx.save();
          ctx.translate(ox + 18, ry);
          ctx.scale(tick, tick);
          drawIcon(ctx, 'check', 0, 0, 40, accent);
          ctx.restore();
        }
        text(ctx, dish, ox + 60, ry + 2, { size: fitSize(ctx, dish, iw - 60, vert ? 42 : land ? 38 : 34, 700), weight: 700, color: '#1A1A1A', align: 'left', alpha: 0.35 + 0.65 * p });
      });
      ctx.restore();
      ctx.restore();
      // Printer slot in landscape.
      if (land && out < 1) {
        ctx.fillStyle = mixHex(bg, '#000000', 0.3);
        ctx.fillRect(tb.x - 30, 0, tb.w + 60, 26);
      }
    }

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      ctx.save();
      ctx.fillStyle = rgba(bg, ep);
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      const box: Box = land ? { x: 460, y: 180, w: 1000, h: 720 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.restaurant, cta: v.cta, lines: [`${v.name}, ${v.role}`, v.contact], ink: onColor(bg), accent, big: land ? 1 : 1.1 });
    }
  },
};
