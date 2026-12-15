import { type MotionTemplate, SERIF, SIZE, ease, fitSize, footage, mix, rgba, seg, text } from '../engine.ts';
import { clipFields, lines, paragraph, scrimBottom } from './videoKit.ts';
import { mixHex, safeArea } from './adKit.ts';

// Makeup tutorial opener: four painted swatch strokes sweep across your
// footage in shades of your accent, uncovering the look's name; the episode
// tag and your handle sit on top, and the products used pop in beside round
// swatches like a palette. Vertical reel, portrait and square.

/** A thick painted stroke with a tapered, bristly end, drawn to progress p. */
function swatchStroke(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, thick: number, color: string, p: number, tilt: number) {
  if (p <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const L = len * p;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -thick * 0.4);
  ctx.quadraticCurveTo(L * 0.5, -thick * 0.55, L, -thick * 0.45);
  // Bristly end.
  for (let i = 0; i <= 6; i++) ctx.lineTo(L + (i % 2 ? 14 : 0), -thick * 0.45 + (thick * 0.9 * i) / 6);
  ctx.quadraticCurveTo(L * 0.5, thick * 0.55, 0, thick * 0.4);
  ctx.quadraticCurveTo(-thick * 0.3, 0, 0, -thick * 0.4);
  ctx.fill();
  // Sheen.
  ctx.fillStyle = rgba('#ffffff', 0.18);
  ctx.fillRect(10, -thick * 0.28, Math.max(0, L - 30), thick * 0.1);
  ctx.restore();
}

export const makeupOpener: MotionTemplate = {
  id: 'makeup-tutorial-opener',
  name: 'Makeup Tutorial Opener',
  description: 'Four painted swatch strokes sweep across your footage in shades of your colour, uncovering the look’s name; the episode tag and your handle sit on top, and the products used pop in beside round swatches like a palette. For makeup artists, beauty creators and salons. Vertical reel, portrait and square. Choose 5, 8 or 10 seconds.',
  deliverableId: 'lifestyle.beauty.makeup-tutorial-opener',
  alsoFits: [],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 8,
  durations: [5, 8, 10],
  loop: false,
  posterTime: 4,
  fields: [
    ...clipFields('Your look (face or process footage)'),
    { key: 'look', label: 'Look name', type: 'text', default: 'Soft glam for owambe', maxLength: 40 },
    { key: 'episode', label: 'Episode tag', type: 'text', default: 'Tutorial · Ep. 12', maxLength: 30 },
    { key: 'products', label: 'Products used (one per line, up to 4)', type: 'longtext', default: 'Matte foundation\nBronze eyeshadow\nWispy lashes\nNude gloss', maxLength: 200 },
    { key: 'handle', label: 'Your handle', type: 'text', default: '@tolu.beats', maxLength: 30 },
    { key: 'accent', label: 'Swatch colour', type: 'color', default: '#C9706B' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent } = v;
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const k = d / 8;
    const shades = [mixHex(accent, '#ffffff', 0.45), accent, mixHex(accent, '#000000', 0.25), mixHex(accent, '#3B1F14', 0.55)];
    const prods = lines(v.products, 4);

    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.12 - 0.08 * seg(t, 0, d));
    scrimBottom(ctx, w, h, 0.45, 0.65);

    // Strokes sweep in, hold, then pull back to the left edge.
    const sweepOut = ease.inOutCubic(seg(t, 2.6 * k, 0.7));
    const band = vert ? 150 : sq ? 120 : 130;
    const top = vert ? h * 0.3 : h * 0.24;
    shades.forEach((c, i) => {
      const p = ease.outCubic(seg(t, 0.15 + i * 0.16, 0.6));
      const len = (w + 200) * (1 - sweepOut * 0.72);
      swatchStroke(ctx, -40, top + i * band * 0.92, len, band, c, p, -0.04 + i * 0.012);
    });

    // Look name across the strokes, then settled.
    const lp = ease.outCubic(seg(t, 0.8, 0.6));
    const tx = S.x;
    const ty = top + band * 1.2;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 18;
    paragraph(ctx, v.look, tx + (1 - lp) * 40, ty - band * 0.8, S.w, band * 2.2, { max: vert ? 120 : sq ? 96 : 104, weight: 400, family: SERIF, color: '#FFFFFF', alpha: lp, lineH: 1.0 });
    ctx.restore();

    // Episode tag and handle.
    const ep = ease.outCubic(seg(t, 1.2, 0.5));
    text(ctx, v.episode.toUpperCase(), tx, top - band * 0.9, { size: fitSize(ctx, v.episode.toUpperCase(), S.w, vert ? 36 : 30, 800), weight: 800, color: '#FFFFFF', align: 'left', alpha: ep, spacing: 6 });

    // Products with round swatches, after the strokes pull back.
    const listTop = vert ? S.y + S.h - 4 * 110 - 60 : sq ? S.y + S.h - 4 * 80 - 60 : S.y + S.h - 4 * 92 - 60;
    const rowH = vert ? 110 : sq ? 80 : 92;
    prods.forEach((pname, i) => {
      const at = 2.9 * k + i * 0.22;
      if (t <= at) return;
      const p = ease.outBack(seg(t, at, 0.5));
      const y = listTop + i * rowH;
      const r = rowH * 0.32;
      ctx.save();
      ctx.translate(S.x + r, y);
      ctx.scale(p, p);
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r);
      g.addColorStop(0, mix(shades[i % 4], '#ffffff', 0.35));
      g.addColorStop(1, shades[i % 4]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba('#ffffff', 0.8);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      text(ctx, pname, S.x + r * 2 + 26, y, { size: fitSize(ctx, pname, S.w - r * 2 - 30, vert ? 44 : 34, 700), weight: 700, color: '#FFFFFF', align: 'left', alpha: Math.min(1, p) });
    });

    // Handle at the very end.
    const hp = ease.outCubic(seg(t, d - 1.8, 0.5));
    text(ctx, v.handle, S.x + S.w, top - band * 0.9, { size: fitSize(ctx, v.handle, S.w * 0.45, vert ? 36 : 30, 800), weight: 800, color: shades[0], align: 'right', alpha: hp });
  },
};
