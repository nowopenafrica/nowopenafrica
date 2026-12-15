import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, rng, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, paragraph, scrimBottom } from './videoKit.ts';
import { ctaPill, drawIcon, safeArea } from './adKit.ts';

// Restaurant grand opening: a red ribbon stretches across the footage, a
// pair of scissors snips it, the two ends fall away with a burst of
// confetti, and "Grand opening" stamps in with the date. Then the address,
// opening hours and an opening-day offer badge, ending on the call to action.
// Vertical reel, portrait and landscape in-store screen.

export const grandOpening: MotionTemplate = {
  id: 'restaurant-grand-opening',
  name: 'Restaurant Grand Opening',
  description: 'A red ribbon stretches across your footage and gets snipped, the ends fall away with confetti, and “Grand opening” stamps in with the date; then the address, opening hours and an opening-day offer badge, ending on your call to action. For restaurants, cafés, bakeries and bars. Vertical reel, portrait and landscape. Choose 10, 15 or 20 seconds.',
  deliverableId: 'lifestyle.food-and-hospitality.restaurant-opening-announcement',
  alsoFits: [],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 8,
  fields: [
    ...clipFields('Restaurant footage'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'name', label: 'Restaurant name', type: 'text', default: 'Mama Put Kitchen', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Grand opening', maxLength: 24 },
    { key: 'date', label: 'Opening date', type: 'text', default: 'Friday 5 June · 12 noon', maxLength: 40 },
    { key: 'address', label: 'Address', type: 'text', default: '24 Admiralty Way, Lekki Phase 1', maxLength: 60 },
    { key: 'hours', label: 'Opening hours', type: 'text', default: 'Open daily 11am – 11pm', maxLength: 40 },
    { key: 'offer', label: 'Opening offer (optional)', type: 'text', default: 'Free drink with every meal on opening day', maxLength: 60, help: 'Only an offer you will really honour.' },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a table', maxLength: 30 },
    { key: 'contact', label: 'Contact', type: 'text', default: '0809 000 0000 · @mamaputkitchen', maxLength: 50 },
    { key: 'accent', label: 'Ribbon colour', type: 'color', default: '#D7263D' },
    { key: 'second', label: 'Second colour', type: 'color', default: '#F6C445' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, second } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const k = d / 15;
    const cutAt = 1.6;
    const infoAt = 4.5 * k;
    const endAt = d - 3.2;

    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.12 - 0.08 * seg(t, 0, d));
    ctx.fillStyle = rgba('#000000', 0.25 + 0.15 * seg(t, cutAt, 1));
    ctx.fillRect(0, 0, w, h);
    scrimBottom(ctx, w, h, 0.45, 0.8);

    // Name at the top.
    brandMark(ctx, img.logo, v.name, w / 2, S.y + 40, Math.min(S.w, 620), 80, '#FFFFFF', 'center', ease.outCubic(seg(t, 0.2, 0.6)));

    // Ribbon with a bow, then the cut.
    const ry = land ? h * 0.44 : h * 0.4;
    const rh = land ? 90 : 110;
    const grow = ease.inOutCubic(seg(t, 0, 0.9));
    const cut = seg(t, cutAt, 1.4);
    const fall = ease.inCubic(cut);
    if (fall < 1) {
      for (const side of [-1, 1]) {
        ctx.save();
        // Each half swings down from its outer end.
        const px = side < 0 ? 0 : w;
        ctx.translate(px, ry);
        ctx.rotate(side * -fall * 1.2);
        ctx.translate(-px, -ry + fall * h * 0.5);
        const x0 = side < 0 ? 0 : w / 2;
        const x1 = side < 0 ? (w / 2) * grow : w / 2 + (w / 2) * grow;
        const g = ctx.createLinearGradient(0, ry - rh / 2, 0, ry + rh / 2);
        g.addColorStop(0, accent);
        g.addColorStop(0.45, rgba('#FFFFFF', 0.0));
        g.addColorStop(0.5, rgba('#FFFFFF', 0.25));
        g.addColorStop(1, accent);
        ctx.fillStyle = accent;
        ctx.fillRect(Math.min(x0, x1), ry - rh / 2, Math.abs(x1 - x0) * (side < 0 ? 1 : 1), rh);
        ctx.fillStyle = g;
        ctx.fillRect(Math.min(x0, x1), ry - rh / 2, Math.abs(x1 - x0), rh);
        ctx.fillStyle = rgba(second, 0.9);
        ctx.fillRect(Math.min(x0, x1), ry - rh / 2 + 8, Math.abs(x1 - x0), 4);
        ctx.fillRect(Math.min(x0, x1), ry + rh / 2 - 12, Math.abs(x1 - x0), 4);
        ctx.restore();
      }
      // Bow in the middle until the cut.
      if (t < cutAt + 0.15 && grow > 0.9) {
        ctx.save();
        ctx.translate(w / 2, ry);
        ctx.fillStyle = accent;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(s * 160, -150, s * 200, 90, 0, 0);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fillStyle = second;
        ctx.fill();
        ctx.restore();
      }
      // Scissors closing on the ribbon.
      const sp = seg(t, cutAt - 0.7, 0.85);
      if (sp > 0 && sp < 1) {
        const open = 0.5 * (1 - ease.inCubic(seg(sp, 0.5, 0.5)));
        const sx = w / 2 + 40 + (1 - ease.outCubic(seg(sp, 0, 0.5))) * 400;
        ctx.save();
        ctx.translate(sx, ry);
        ctx.strokeStyle = '#FFFFFF';
        ctx.fillStyle = '#E6E6E6';
        ctx.lineWidth = 10;
        for (const s of [-1, 1]) {
          ctx.save();
          ctx.rotate(s * open);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-200, s * 8);
          ctx.lineTo(-200, s * -6);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(70, s * 30, 40, 26, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // Confetti burst at the cut.
    if (t > cutAt && t < cutAt + 3) {
      const ct = t - cutAt;
      const r = rng(5);
      for (let i = 0; i < 80; i++) {
        const a = r() * Math.PI * 2;
        const sp = 400 + r() * 900;
        const x = w / 2 + Math.cos(a) * sp * ct;
        const y = ry + Math.sin(a) * sp * ct + 600 * ct * ct;
        ctx.save();
        ctx.globalAlpha = 1 - seg(ct, 2, 1);
        ctx.translate(x, y);
        ctx.rotate(ct * 8 + i);
        ctx.fillStyle = i % 3 === 0 ? second : i % 3 === 1 ? accent : '#FFFFFF';
        ctx.fillRect(-9, -5, 18, 10);
        ctx.restore();
      }
    }

    // Headline stamps in, date under it.
    const hp = seg(t, cutAt + 0.3, 0.5);
    if (hp > 0) {
      const sc = 1.8 - 0.8 * ease.outCubic(hp);
      const hs = fitSize(ctx, v.headline.toUpperCase(), S.w, land ? 150 : vert ? 150 : 120, 900);
      const hy = ry - (land ? 20 : 10);
      ctx.save();
      ctx.translate(w / 2, hy);
      ctx.scale(sc, sc);
      ctx.rotate(-0.04);
      ctx.globalAlpha = Math.min(1, hp * 2);
      text(ctx, v.headline.toUpperCase(), 0, 0, { size: hs, weight: 900, color: '#FFFFFF' });
      ctx.restore();
      const dp = ease.outCubic(seg(t, cutAt + 0.8, 0.6));
      text(ctx, v.date, w / 2, hy + hs * 0.75 + 20, { size: fitSize(ctx, v.date, S.w, land ? 54 : 58, 800), weight: 800, color: second, alpha: dp });
    }

    // Address, hours and offer.
    const out = 1 - ease.inCubic(seg(t, endAt - 0.4, 0.4));
    const ip = (i: number) => ease.outCubic(seg(t, infoAt + i * 0.35, 0.6)) * out;
    const iy = land ? h * 0.7 : vert ? h * 0.6 : h * 0.64;
    const iw = land ? 1000 : S.w;
    const ix = land ? S.x + 60 : w / 2 - iw / 2;
    const rows: [Parameters<typeof drawIcon>[1], string][] = [['pin', v.address], ['clock', v.hours]];
    rows.forEach(([icon, s], i) => {
      const y = iy + i * (land ? 70 : 84);
      ctx.save();
      ctx.globalAlpha = ip(i);
      drawIcon(ctx, icon, ix + 30, y, land ? 40 : 46, second);
      ctx.restore();
      text(ctx, s, ix + 76, y + 2, { size: fitSize(ctx, s, iw - 90, land ? 42 : 44, 700), weight: 700, color: '#FFFFFF', align: 'left', alpha: ip(i) });
    });
    if (v.offer) {
      const op = ease.outBack(seg(t, infoAt + 0.9, 0.6)) * out;
      if (t > infoAt + 0.9) {
        const ob: Box = land ? { x: S.x + S.w - 400, y: 600, w: 340, h: 340 } : { x: w / 2 - S.w / 2, y: iy + 200, w: S.w, h: vert ? 190 : 150 };
        ctx.save();
        ctx.translate(ob.x + ob.w / 2, ob.y + ob.h / 2);
        ctx.scale(op, op);
        ctx.rotate(land ? 0.1 : -0.02);
        ctx.fillStyle = second;
        if (land) {
          ctx.beginPath();
          for (let i = 0; i < 32; i++) {
            const a = (i / 32) * Math.PI * 2 + t * 0.3;
            const rr = (i % 2 ? 0.86 : 1) * ob.w / 2;
            if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
            else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
          }
          ctx.closePath();
          ctx.fill();
          paragraph(ctx, v.offer, 0, -ob.h * 0.28, ob.w * 0.66, ob.h * 0.56, { max: 44, weight: 900, color: onColor(second), align: 'center', lineH: 1.05 });
        } else {
          roundRect(ctx, -ob.w / 2, -ob.h / 2, ob.w, ob.h, 24);
          ctx.fill();
          paragraph(ctx, v.offer, 0, -ob.h / 2 + 30, ob.w - 80, ob.h - 60, { max: vert ? 52 : 44, weight: 900, color: onColor(second), align: 'center', lineH: 1.08 });
        }
        ctx.restore();
      }
    }

    // Call to action.
    const cp = ease.outBack(seg(t, endAt, 0.6));
    const cy = land ? h * 0.72 : vert ? h * 0.66 : h * 0.7;
    ctaPill(ctx, v.cta, w / 2, cy, S.w * 0.8, accent, cp, { align: 'center', height: land ? 110 : 120, size: land ? 50 : 54 });
    text(ctx, v.contact, w / 2, cy + (land ? 110 : 130), { size: fitSize(ctx, v.contact, S.w, land ? 40 : 44, 700), weight: 700, color: '#FFFFFF', alpha: ease.outCubic(seg(t, endAt + 0.3, 0.5)) });
  },
};
