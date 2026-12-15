import { type MotionTemplate, SIZE, ease, fitSize, mix, onColor, rgba, rng, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, paragraph } from './videoKit.ts';
import { ctaPill, priceTag, productShot, safeArea } from './adKit.ts';

// Product reveal: a teaser line types on in the dark, a closed box sits in a
// spotlight and rattles, the lid pops off with beams of light, and the
// product rises out of the box into a glow. Then its name with a light
// sweep, the tagline, an optional price tag, the launch date and the button.
// Portrait, vertical reel and landscape.

export const productReveal: MotionTemplate = {
  id: 'product-reveal',
  name: 'Product Reveal (Box Opening)',
  description: 'A teaser line types on in the dark, a closed box sits in a spotlight and rattles, the lid pops off with beams of light and your product rises out of the box into a glow; then its name with a light sweep, the tagline, an optional price tag, the launch date and your button. For launches and new arrivals. Portrait, vertical reel and landscape. Choose 8, 10 or 15 seconds.',
  deliverableId: 'product.product-advertising.product-reveal',
  alsoFits: ['product.product-advertising.product-announcement'],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-reel'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 10,
  durations: [8, 10, 15],
  loop: false,
  posterTime: 6.5,
  fields: [
    { key: 'product', label: 'Product photo (cut-out PNG works best)', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand', type: 'text', default: 'AquaPure', maxLength: 30 },
    { key: 'teaser', label: 'Teaser line', type: 'text', default: 'Something new is coming…', maxLength: 40 },
    { key: 'name', label: 'Product name', type: 'text', default: 'AquaPure Smart Bottle', maxLength: 40 },
    { key: 'tagline', label: 'Tagline', type: 'text', default: 'Reminds you to drink. Keeps it cold for 24 hours.', maxLength: 80 },
    { key: 'price', label: 'Price (optional)', type: 'text', default: '₦18,500', maxLength: 20, help: 'Leave empty if the price is not set yet.' },
    { key: 'date', label: 'Availability', type: 'text', default: 'Available from 1 July', maxLength: 40 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Pre-order now', maxLength: 30 },
    { key: 'accent', label: 'Light colour', type: 'color', default: '#00B4D8' },
    { key: 'background', label: 'Background', type: 'color', default: '#05070D' },
    { key: 'box', label: 'Box colour', type: 'color', default: '#1D2B3A' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg, box } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const k = d / 10;
    const openAt = 2.6 * k;
    const infoAt = openAt + 1.4;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Stage: where the box sits.
    const cx = land ? S.x + 420 : w / 2;
    const floor = land ? h * 0.78 : vert ? S.y + S.h * 0.72 : S.y + S.h * 0.68;
    const bw = land ? 420 : vert ? 440 : 380;
    const bh = bw * 0.62;

    // Spotlight cone.
    const sp = ease.outCubic(seg(t, 0.8 * k, 0.8));
    if (sp > 0) {
      const cone = ctx.createLinearGradient(0, 0, 0, floor);
      cone.addColorStop(0, rgba('#ffffff', 0));
      cone.addColorStop(1, rgba('#ffffff', 0.09 * sp));
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(cx - 60, 0);
      ctx.lineTo(cx + 60, 0);
      ctx.lineTo(cx + bw * 0.9, floor + 30);
      ctx.lineTo(cx - bw * 0.9, floor + 30);
      ctx.closePath();
      ctx.fill();
      const pool = ctx.createRadialGradient(cx, floor, 0, cx, floor, bw);
      pool.addColorStop(0, rgba('#ffffff', 0.14 * sp));
      pool.addColorStop(1, rgba('#ffffff', 0));
      ctx.save();
      ctx.translate(cx, floor);
      ctx.scale(1, 0.2);
      ctx.translate(-cx, -floor);
      ctx.fillStyle = pool;
      ctx.fillRect(cx - bw, floor - bw, bw * 2, bw * 2);
      ctx.restore();
    }

    // Teaser types on, then fades as the box opens.
    const typed = Math.floor(v.teaser.length * seg(t, 0.2, 1.4 * k));
    const ta = 1 - ease.inCubic(seg(t, openAt - 0.2, 0.5));
    const tY = land ? S.y + 80 : S.y + (vert ? 60 : 40);
    text(ctx, v.teaser.slice(0, typed) + (typed < v.teaser.length && Math.floor(t * 3) % 2 ? '|' : ''), land ? w / 2 : w / 2, tY, { size: fitSize(ctx, v.teaser, S.w, land ? 56 : 52, 600), weight: 600, color: ink, alpha: ta * 0.9 });

    // Glow and beams after the lid pops.
    const op = seg(t, openAt, 0.5);
    if (op > 0) {
      const glow = ctx.createRadialGradient(cx, floor - bh, 0, cx, floor - bh, bw * 1.6);
      glow.addColorStop(0, rgba(accent, 0.55 * Math.min(1, op * 2)));
      glow.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(cx - bw * 2, floor - bh - bw * 2, bw * 4, bw * 4);
      const r = rng(4);
      ctx.save();
      ctx.translate(cx, floor - bh);
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (r() - 0.5) * 1.6;
        const len = (h * 0.6 + r() * h * 0.3) * ease.outCubic(op);
        const spread = 0.04 + r() * 0.05;
        ctx.fillStyle = rgba(mix(accent, '#ffffff', 0.5), 0.12 * (1 - seg(t, openAt + 1.5, 1.5) * 0.6));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - spread) * len, Math.sin(a - spread) * len);
        ctx.lineTo(Math.cos(a + spread) * len, Math.sin(a + spread) * len);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Product rising out of the box (behind the box front).
    const rise = ease.outBack(seg(t, openAt + 0.25, 1.0));
    const ps = land ? 520 : vert ? 460 : 360;
    if (t > openAt + 0.25) {
      const pb: Box = { x: cx - ps / 2, y: floor - bh * 0.6 - ps * Math.min(1.05, rise) - (rise >= 1 ? Math.sin((t - openAt) * 1.5) * 8 : 0), w: ps, h: ps };
      productShot(ctx, img.product, pb, accent, { shadow: false });
    }

    // The box: back rim, front, lid.
    const pre = t < openAt ? (t > 1.4 * k ? Math.sin(t * 40) * 4 * seg(t, 1.4 * k, 0.6) : 0) : 0;
    const bp = ease.outBack(seg(t, 0.6 * k, 0.6));
    if (bp > 0) {
      ctx.save();
      ctx.translate(cx + pre, floor);
      ctx.scale(Math.min(1, bp), Math.min(1, bp));
      const bx = -bw / 2;
      // Front face.
      const fg = ctx.createLinearGradient(bx, -bh, bx + bw, 0);
      fg.addColorStop(0, mix(box, '#ffffff', 0.15));
      fg.addColorStop(1, mix(box, '#000000', 0.3));
      ctx.fillStyle = fg;
      ctx.fillRect(bx, -bh * 0.6, bw, bh * 0.6);
      // Ribbon.
      ctx.fillStyle = accent;
      ctx.fillRect(-bw * 0.06, -bh * 0.6, bw * 0.12, bh * 0.6);
      // Top rim.
      ctx.fillStyle = mix(box, '#000000', 0.45);
      ctx.fillRect(bx, -bh * 0.66, bw, bh * 0.08);
      ctx.restore();
      // Lid: sits on top, then flies up and off to the side.
      const lp = ease.outCubic(seg(t, openAt, 0.8));
      if (lp < 1) {
        ctx.save();
        ctx.globalAlpha = 1 - seg(t, openAt + 0.4, 0.4);
        ctx.translate(cx + pre + lp * bw * 0.9, floor - bh * 0.66 - lp * bh * 1.6);
        ctx.rotate(lp * 0.9);
        ctx.scale(Math.min(1, bp), Math.min(1, bp));
        roundRect(ctx, -bw * 0.54, -bh * 0.18, bw * 1.08, bh * 0.2, 8);
        ctx.fillStyle = mix(box, '#ffffff', 0.1);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.fillRect(-bw * 0.06, -bh * 0.18, bw * 0.12, bh * 0.2);
        // Bow.
        ctx.beginPath();
        ctx.ellipse(-bw * 0.1, -bh * 0.2, bw * 0.1, bh * 0.08, -0.4, 0, Math.PI * 2);
        ctx.ellipse(bw * 0.1, -bh * 0.2, bw * 0.1, bh * 0.08, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Name with a light sweep, tagline, price, date, CTA.
    const ip = ease.outCubic(seg(t, infoAt, 0.7));
    if (ip > 0) {
      const ix = land ? S.x + 900 : w / 2;
      const iw = land ? S.x + S.w - ix : S.w;
      const al: 'left' | 'center' = land ? 'left' : 'center';
      let y = land ? S.y + 230 : vert ? S.y + 40 : S.y + 10;
      brandMark(ctx, img.logo, v.brand.toUpperCase(), ix, y, 360, 46, accent, al, ip);
      y += land ? 70 : 60;
      const ns = fitSize(ctx, v.name, iw, land ? 92 : vert ? 84 : 70, 900);
      text(ctx, v.name, ix, y + (1 - ip) * 20, { size: ns, weight: 900, color: ink, align: al, alpha: ip });
      // Sweep: a bright band clipped to the name's line.
      const sw = seg(t, infoAt + 0.5, 0.9);
      if (sw > 0 && sw < 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const band = ctx.createLinearGradient(0, 0, w, 0);
        const c = (land ? ix : ix - iw / 2) / w + sw * (iw / w);
        band.addColorStop(Math.max(0, c - 0.05), rgba('#ffffff', 0));
        band.addColorStop(Math.min(1, Math.max(0, c)), rgba('#ffffff', 0.5));
        band.addColorStop(Math.min(1, c + 0.05), rgba('#ffffff', 0));
        ctx.fillStyle = band;
        ctx.textAlign = al;
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(ns)}px "Inter", "Helvetica Neue", Arial, sans-serif`;
        ctx.fillText(v.name, ix, y);
        ctx.restore();
      }
      y += ns * 0.7;
      const tl = paragraph(ctx, v.tagline, ix, y, iw, land ? 130 : 110, { max: land ? 40 : vert ? 40 : 34, weight: 500, color: ink, align: al, alpha: ease.outCubic(seg(t, infoAt + 0.4, 0.6)) * 0.85, lineH: 1.2 });
      if (land) {
        y += tl.height + 70;
        if (v.price) priceTag(ctx, v.price, ix + 30, y, 48, accent, ease.outBack(seg(t, infoAt + 0.9, 0.5)));
        y += v.price ? 110 : 20;
        text(ctx, v.date, ix, y, { size: fitSize(ctx, v.date, iw, 40, 700), weight: 700, color: accent, align: 'left', alpha: ease.outCubic(seg(t, infoAt + 1.1, 0.5)) });
        ctaPill(ctx, v.cta, ix, y + 120, iw, accent, t > infoAt + 1.4 ? ease.outBack(seg(t, infoAt + 1.4, 0.6)) : 0, { align: 'left' });
      } else {
        if (v.price) priceTag(ctx, v.price, cx + bw * 0.3, floor - bh * 0.35, vert ? 50 : 42, accent, ease.outBack(seg(t, infoAt + 0.9, 0.5)));
        const by = floor + (vert ? 120 : 90);
        text(ctx, v.date, w / 2, by, { size: fitSize(ctx, v.date, S.w, vert ? 44 : 36, 700), weight: 700, color: accent, alpha: ease.outCubic(seg(t, infoAt + 1.1, 0.5)) });
        ctaPill(ctx, v.cta, w / 2, by + (vert ? 130 : 110), S.w, accent, t > infoAt + 1.4 ? ease.outBack(seg(t, infoAt + 1.4, 0.6)) : 0, { align: 'center', height: vert ? 104 : 92, size: vert ? 46 : 40 });
      }
    }
  },
};
