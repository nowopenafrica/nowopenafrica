import { type MotionTemplate, SERIF, SIZE, ease, fitSize, footage, onColor, rgba, rng, seg, text } from '../engine.ts';
import { type Box, paragraph } from './videoKit.ts';
import { safeArea } from './adKit.ts';

// Anniversary: the number of years counts up in gold inside a ring of
// laurel, then "then" and "now" prints drop side by side with their years,
// then the message and who it is from, with drifting gold sparkles.
// Vertical story, portrait and landscape.

/** A laurel branch of leaves along an arc, grown to fraction p. */
function laurel(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, side: 1 | -1, p: number, color: string) {
  const leaves = 11;
  for (let i = 0; i < leaves; i++) {
    const lp = seg(p * leaves, i, 1);
    if (lp <= 0) continue;
    const a = Math.PI / 2 + side * (0.35 + (i / leaves) * 2.2);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + (side > 0 ? Math.PI / 2 + 0.5 : -Math.PI / 2 - 0.5));
    ctx.scale(lp, lp);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.08, r * 0.05, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }
}

export const anniversary: MotionTemplate = {
  id: 'anniversary-celebration',
  name: 'Anniversary Celebration',
  description: 'The number of years counts up in gold inside a growing laurel ring, then “then” and “now” photos drop in side by side with their years, then your message and who it is from, with gold sparkles drifting. For wedding anniversaries, and church or business anniversaries too. Vertical story, portrait and landscape. Choose 10, 15 or 20 seconds.',
  deliverableId: 'events.entertainment-and-celebrations.anniversary-animation',
  alsoFits: ['faith.church-and-ministry.church-anniversary-animation'],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 9,
  fields: [
    { key: 'photoThen', label: '“Then” photo (optional)', type: 'image' },
    { key: 'photoNow', label: '“Now” photo (optional)', type: 'image' },
    { key: 'years', label: 'Number of years', type: 'text', default: '25', maxLength: 3 },
    { key: 'kicker', label: 'Line under the number', type: 'text', default: 'Years of love', maxLength: 30 },
    { key: 'names', label: 'Names', type: 'text', default: 'Mr & Mrs Oyelaran', maxLength: 40 },
    { key: 'thenLabel', label: '“Then” label', type: 'text', default: '2002', maxLength: 20 },
    { key: 'nowLabel', label: '“Now” label', type: 'text', default: '2027', maxLength: 20 },
    { key: 'message', label: 'Message', type: 'text', default: 'Happy silver anniversary! Thank you for showing us what love looks like.', maxLength: 120 },
    { key: 'from', label: 'From', type: 'text', default: 'With love, your children', maxLength: 40 },
    { key: 'accent', label: 'Gold colour', type: 'color', default: '#D4A843' },
    { key: 'background', label: 'Background', type: 'color', default: '#1E1A2E' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const k = d / 15;
    const photosAt = 4.2 * k;
    const msgAt = d - 4.5;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w / 2, h * 0.35, 0, w / 2, h * 0.35, Math.max(w, h) * 0.7);
    glow.addColorStop(0, rgba(accent, 0.18));
    glow.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Gold sparkles drifting down.
    const r = rng(25);
    for (let i = 0; i < 50; i++) {
      const x = r() * w;
      const sp = 20 + r() * 40;
      const y = ((r() * h + t * sp) % (h + 20)) - 10;
      const tw = 0.5 + 0.5 * Math.sin(t * 3 + i);
      const s = 2 + r() * 4;
      ctx.fillStyle = rgba(accent, 0.25 + 0.5 * tw);
      ctx.beginPath();
      ctx.moveTo(x, y - s * 2);
      ctx.lineTo(x + s * 0.5, y);
      ctx.lineTo(x, y + s * 2);
      ctx.lineTo(x - s * 0.5, y);
      ctx.fill();
    }

    // Number in the laurel. Landscape keeps it on the left throughout; tall
    // sizes shrink it to the top when the photos arrive.
    const shrink = land ? 0 : ease.inOutCubic(seg(t, photosAt - 0.4, 0.9));
    const ringR0 = land ? 300 : 330;
    const ringR = ringR0 * (1 - 0.45 * shrink);
    const ncx = land ? S.x + 360 : w / 2;
    const ncy = land ? h / 2 - 20 : (shape === 'vertical' ? h * 0.36 : h * 0.4) * (1 - shrink) + (S.y + ringR0 * 0.55 + 10) * shrink;
    const lp = ease.outCubic(seg(t, 0.3, 2.2));
    laurel(ctx, ncx, ncy, ringR, 1, lp, accent);
    laurel(ctx, ncx, ncy, ringR, -1, lp, accent);
    const target = parseInt(v.years, 10);
    const cp = ease.outCubic(seg(t, 0.6, 2.0 * k));
    const num = Number.isFinite(target) ? String(Math.round(target * cp)) : v.years;
    const numSize = ringR * 0.95;
    const g = ctx.createLinearGradient(0, ncy - numSize / 2, 0, ncy + numSize / 2);
    g.addColorStop(0, '#FFF3C4');
    g.addColorStop(0.5, accent);
    g.addColorStop(1, '#8A6420');
    ctx.save();
    ctx.globalAlpha = ease.outCubic(seg(t, 0.4, 0.6));
    ctx.font = `400 ${Math.round(numSize)}px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = g;
    ctx.fillText(num, ncx, ncy - numSize * 0.05);
    ctx.restore();
    const kp = ease.outCubic(seg(t, 2.2 * k, 0.8));
    text(ctx, v.kicker.toUpperCase(), ncx, ncy + ringR * 0.62, { size: fitSize(ctx, v.kicker.toUpperCase(), ringR * 1.3, 40 * (1 - 0.4 * shrink), 700), weight: 700, color: ink, alpha: kp, spacing: 6 });

    // Names under the ring (before the photos in tall sizes; always in landscape).
    const nameA = land ? ease.outCubic(seg(t, 2.8 * k, 0.8)) : ease.outCubic(seg(t, 2.8 * k, 0.8)) * (1 - shrink);
    text(ctx, v.names, ncx, ncy + ringR + 90, { size: fitSize(ctx, v.names, land ? 700 : S.w, land ? 64 : 80, 400, SERIF), weight: 400, family: SERIF, color: ink, alpha: nameA });

    // Then and now prints.
    const area: Box = land ? { x: 860, y: 150, w: 920, h: 540 } : { x: S.x, y: S.y + ringR0 * 1.25 + 60, w: S.w, h: shape === 'vertical' ? 600 : 420 };
    const pw = (area.w - 60) / 2;
    const ph = Math.min(area.h - 80, pw * 1.18);
    [[img.photoThen, v.thenLabel, -0.06], [img.photoNow, v.nowLabel, 0.05]].forEach(([photo, label, tilt], i) => {
      const at = photosAt + i * 0.5;
      if (t <= at) return;
      const p = ease.outBack(seg(t, at, 0.8));
      const x = area.x + i * (pw + 60);
      const y = area.y;
      ctx.save();
      ctx.translate(x + pw / 2, y + ph / 2 - (1 - p) * 300);
      ctx.rotate((tilt as number) * p + (1 - p) * 0.3);
      ctx.globalAlpha = Math.min(1, p);
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 30;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-pw / 2 - 16, -ph / 2 - 16, pw + 32, ph + 90);
      ctx.shadowColor = 'transparent';
      footage(ctx, (photo as CanvasImageSource) ?? null, -pw / 2, -ph / 2, pw, ph, t + i * 5, accent);
      text(ctx, label as string, 0, ph / 2 + 38, { size: fitSize(ctx, label as string, pw - 20, 44, 400, SERIF), weight: 400, family: SERIF, color: '#333333' });
      ctx.restore();
    });

    // Message and who it is from.
    const mp = ease.outCubic(seg(t, msgAt, 0.9));
    const my = land ? area.y + area.h + 70 : area.y + ph + 140;
    const mw = land ? area.w : S.w;
    const mx = land ? area.x + area.w / 2 : w / 2;
    if (!land) text(ctx, v.names, mx, my, { size: fitSize(ctx, v.names, mw, shape === 'vertical' ? 76 : 60, 400, SERIF), weight: 400, family: SERIF, color: ink, alpha: ease.outCubic(seg(t, photosAt + 1, 0.8)) });
    const para = paragraph(ctx, v.message, mx, land ? my - 30 : my + 60, mw, land ? 120 : shape === 'vertical' ? 150 : 100, { max: land ? 40 : shape === 'vertical' ? 42 : 34, weight: 500, color: ink, align: 'center', alpha: mp, lineH: 1.25 });
    text(ctx, v.from, mx, (land ? my - 30 : my + 60) + para.height + 40, { size: fitSize(ctx, v.from, mw, land ? 36 : 40, 400, SERIF), weight: 400, family: SERIF, color: accent, alpha: ease.outCubic(seg(t, msgAt + 0.6, 0.8)) });
  },
};
