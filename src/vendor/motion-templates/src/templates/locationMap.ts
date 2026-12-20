import { type MotionTemplate, SIZE, ease, fitSize, font, onColor, rng, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines } from './videoKit.ts';
import { drawIcon, mixHex, parts, personCircle, safeArea } from './adKit.ts';

// Property location map: an illustrative street map (drawn, not real map
// data, and labelled so) with the property's pin dropping in the middle, then
// each nearby place gets a numbered pin and a route line drawn from the
// property, matched to a list with the travel times you type.
// Vertical, portrait and landscape.

export const locationMap: MotionTemplate = {
  id: 'property-location-map',
  name: 'Property Location Map',
  description: 'An illustrative street map, labelled as not to scale, with the property’s pin dropping in, then numbered pins and route lines to nearby places, matched to a list with the travel times you type. For listings, estates and new developments. Vertical, portrait and landscape. Choose 10, 15 or 20 seconds.',
  deliverableId: 'property.property-marketing.property-location-map',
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
    { key: 'photo', label: 'Property photo (optional)', type: 'image', help: 'Shown in the property pin.' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Agency or estate', type: 'text', default: 'Greenfield Estates', maxLength: 36 },
    { key: 'property', label: 'Property', type: 'text', default: 'Greenfield Gardens', maxLength: 40 },
    { key: 'area', label: 'Area', type: 'text', default: 'Lekki–Epe Expressway, Lagos', maxLength: 50 },
    {
      key: 'places',
      label: 'Nearby places (one per line, "Place — time", up to 5)',
      type: 'longtext',
      default: 'Novare Lekki Mall — 5 min\nPan-Atlantic University — 8 min\nLekki Free Trade Zone — 20 min\nAbraham Adesanya roundabout — 10 min\nLagos Business School — 9 min',
      maxLength: 300,
      help: 'Use real travel times you have checked; traffic varies.',
    },
    { key: 'accent', label: 'Pin colour', type: 'color', default: '#E63946' },
    { key: 'background', label: 'Map colour', type: 'color', default: '#EEF1EA' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const places = lines(v.places, 5).map(parts);
    const n = Math.max(1, places.length);
    const pinAt = 1.2;
    const placeAt = 2.6;
    const slot = (d - 1 - placeAt) / n;

    // The map area and the list area.
    const map: Box = land ? { x: 0, y: 0, w: 1180, h } : { x: 0, y: 0, w, h: shape === 'vertical' ? 1000 : 760 };
    const cx = map.x + map.w / 2;
    const cy = land ? h / 2 : shape === 'vertical' ? S.y + 380 : 400;

    // Illustrative map: blocks, roads, a river, parks. Seeded so it is the
    // same every frame; the camera slowly pushes in.
    const r = rng(21);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(map.x, map.y, map.w, map.h);
    ctx.clip();
    const z = 1 + 0.08 * ease.inOutCubic(seg(t, 0, d));
    ctx.translate(cx, cy);
    ctx.scale(z, z);
    ctx.translate(-cx, -cy);
    const road = mixHex(bg, '#FFFFFF', 0.8);
    const block = mixHex(bg, ink === '#FFFFFF' ? '#FFFFFF' : '#000000', 0.06);
    const park = mixHex(bg, '#4CAF50', 0.25);
    const water = mixHex(bg, '#4A90D9', 0.35);
    const mw = Math.max(map.w, map.h) * 1.3;
    const ox = cx - mw / 2;
    const oy = cy - mw / 2;
    const cell = 140;
    for (let gx = 0; gx < mw; gx += cell) {
      for (let gy = 0; gy < mw; gy += cell) {
        const k = r();
        ctx.fillStyle = k < 0.12 ? park : block;
        roundRect(ctx, ox + gx + 14, oy + gy + 14, cell - 28, cell - 28, 10);
        ctx.fill();
      }
    }
    // A river across one corner.
    ctx.strokeStyle = water;
    ctx.lineWidth = 70;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ox, oy + mw * 0.82);
    ctx.bezierCurveTo(ox + mw * 0.3, oy + mw * 0.7, ox + mw * 0.6, oy + mw * 0.95, ox + mw, oy + mw * 0.78);
    ctx.stroke();
    // Two main roads through the middle.
    ctx.strokeStyle = road;
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(ox, cy + 40);
    ctx.bezierCurveTo(cx - 200, cy - 20, cx + 200, cy + 100, ox + mw, cy + 10);
    ctx.moveTo(cx - 60, oy);
    ctx.lineTo(cx + 40, oy + mw);
    ctx.stroke();
    ctx.restore();

    // Places: fixed spots round the property, numbered pins and routes.
    const R = land ? 330 : shape === 'vertical' ? 400 : 290;
    const spots = places.map((_, i) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2 + 0.4;
      const rr = R * (0.7 + 0.3 * ((i * 37) % 10) / 10);
      return { x: cx + Math.cos(a) * rr * (land ? 1.2 : 1), y: cy + Math.sin(a) * rr * (land ? 0.95 : 0.85) };
    });
    places.forEach((_, i) => {
      const at = placeAt + i * slot;
      if (t <= at) return;
      const lp = ease.inOutCubic(seg(t, at, 0.8));
      const { x, y } = spots[i];
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = -t * 30;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      const mx = (cx + x) / 2 + (y - cy) * 0.2;
      const my = (cy + y) / 2 - (x - cx) * 0.2;
      // Quadratic route drawn up to lp.
      const steps = 24;
      for (let s = 1; s <= Math.round(steps * lp); s++) {
        const u = s / steps;
        const px = (1 - u) * (1 - u) * cx + 2 * (1 - u) * u * mx + u * u * x;
        const py = (1 - u) * (1 - u) * cy + 2 * (1 - u) * u * my + u * u * y;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
      const pp = ease.outBack(seg(t, at + 0.6, 0.5));
      if (pp > 0) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(pp, pp);
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 6;
        ctx.strokeStyle = accent;
        ctx.stroke();
        ctx.restore();
        text(ctx, String(i + 1), x, y + 2, { size: 30, weight: 900, color: accent, alpha: Math.min(1, pp) });
      }
    });

    // The property pin drops in and pulses.
    const dp = ease.outBack(seg(t, pinAt, 0.9));
    if (t > pinAt) {
      const py = cy - 120 * (1 - dp) - 70;
      const pulse = (t * 0.8) % 1;
      ctx.save();
      ctx.globalAlpha = 1 - pulse;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 30 + pulse * 70, (30 + pulse * 70) * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - 34, py + 40);
      ctx.lineTo(cx + 34, py + 40);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, py, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (img.photo) personCircle(ctx, img.photo, cx, py, 52, accent, '#FFFFFF', 0);
      else {
        ctx.save();
        drawIcon(ctx, 'star', cx, py, 54, '#FFFFFF');
        ctx.restore();
      }
    }

    // Title and list (beside the map in landscape, under it in tall sizes).
    const lx = land ? 1240 : S.x;
    const lw = land ? w - 1240 - 80 : S.w;
    let ly = land ? 110 : map.h + 50;
    const hp = ease.outCubic(seg(t, 0.3, 0.6));
    if (!land) {
      // A panel behind the list so it reads.
      ctx.fillStyle = mixHex(bg, '#FFFFFF', 0.6);
      ctx.fillRect(0, map.h, w, h - map.h);
      ctx.fillStyle = accent;
      ctx.fillRect(0, map.h, w, 6);
    }
    brandMark(ctx, img.logo, v.brand, lx, land ? ly : S.y + 30, 320, 50, ink, 'left', hp);
    if (land) ly += 70;
    text(ctx, v.property, lx, ly + 10, { size: fitSize(ctx, v.property, lw, land ? 60 : shape === 'vertical' ? 68 : 56, 900), weight: 900, color: ink, align: 'left', alpha: hp });
    text(ctx, v.area, lx, ly + (shape === 'vertical' ? 74 : 64), { size: fitSize(ctx, v.area, lw, shape === 'vertical' ? 38 : 32, 600), weight: 600, color: ink, align: 'left', alpha: hp * 0.75 });
    ly += land ? 140 : shape === 'vertical' ? 140 : 120;
    const rowH = land ? 120 : shape === 'vertical' ? 76 : 64;
    places.forEach(([name = '', time = ''], i) => {
      const at = placeAt + i * slot + 0.6;
      const p = ease.outCubic(seg(t, at, 0.5));
      if (p <= 0) return;
      const y = ly + i * rowH;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.beginPath();
      ctx.arc(lx + 22, y, land ? 22 : 24, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();
      text(ctx, String(i + 1), lx + 22, y + 1, { size: 24, weight: 900, color: onColor(accent), alpha: p });
      const ts = land ? 36 : shape === 'vertical' ? 42 : 32;
      ctx.font = font(ts, 800);
      const tw = ctx.measureText(time).width;
      ctx.save();
      ctx.globalAlpha = p;
      drawIcon(ctx, 'clock', lx + lw - tw - 26, y, ts * 0.8, ink);
      ctx.restore();
      text(ctx, time, lx + lw, y + 2, { size: ts, weight: 800, color: ink, align: 'right', alpha: p });
      text(ctx, name, lx + 60 + (1 - p) * 20, y + 2, { size: fitSize(ctx, name, lw - 60 - 200, ts, 700), weight: 700, color: ink, align: 'left', alpha: p });
    });

    // Honesty note on the map.
    text(ctx, 'Illustrative map, not to scale', map.x + (land ? 40 : S.x), map.h - 30, { size: 22, weight: 600, color: ink, align: 'left', alpha: 0.6 });
  },
};
