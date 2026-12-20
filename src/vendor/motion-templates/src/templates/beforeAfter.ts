import { type MotionTemplate, type Shape, clamp, ease, fitSize, font, lerp, onColor, roundRect, seg, text } from '../engine.ts';
import { FOUR_SIZES, TILE_TINTS, clipTile, multiClipFields, paragraph, scrimTop } from './videoKit.ts';

// A slider wipes between a "before" clip and an "after" clip: it shows the
// before, sweeps across to the after, comes back to the middle and holds so
// both are visible, then settles on the after with a call to action. The wipe
// runs across in wide and square sizes and down in vertical.
interface Layout {
  axis: 'x' | 'y';
  titleY: number;
  titleW: number;
  head: number;
  ctaY: number;
  /** Label positions: before, after. */
  labels: [{ x: number; y: number; align: 'left' | 'right' }, { x: number; y: number; align: 'left' | 'right' }];
}

const LAYOUT: Record<Shape, (w: number, h: number) => Layout> = {
  vertical: () => ({ axis: 'y', titleY: 260, titleW: 900, head: 70, ctaY: 1290, labels: [{ x: 60, y: 470, align: 'left' }, { x: 60, y: 1420, align: 'left' }] }),
  portrait: (w, h) => ({ axis: 'x', titleY: 60, titleW: 940, head: 58, ctaY: h - 200, labels: [{ x: 50, y: h - 70, align: 'left' }, { x: w - 50, y: h - 70, align: 'right' }] }),
  square: (w, h) => ({ axis: 'x', titleY: 50, titleW: 940, head: 52, ctaY: h - 190, labels: [{ x: 40, y: h - 60, align: 'left' }, { x: w - 40, y: h - 60, align: 'right' }] }),
  landscape: (w, h) => ({ axis: 'x', titleY: 60, titleW: 1300, head: 62, ctaY: h - 200, labels: [{ x: 60, y: h - 70, align: 'left' }, { x: w - 60, y: h - 70, align: 'right' }] }),
};

/** Slider position 0..1 (share of the frame showing "before") at time t. */
function slider(t: number, d: number) {
  if (t < 1.5) return 1;
  if (t < 3.5) return 1 - ease.inOutCubic(seg(t, 1.5, 2));
  if (t < 5) return 0.5 * ease.inOutCubic(seg(t, 3.5, 1.5));
  const hold = d - 3.5;
  if (t < hold) return 0.5 + 0.06 * Math.sin((t - 5) * 1.3);
  return lerp(0.5 + 0.06 * Math.sin((hold - 5) * 1.3), 0, ease.inOutCubic(seg(t, hold, 1)));
}

export const beforeAfter: MotionTemplate = {
  id: 'before-after-video',
  name: 'Before & After Video',
  description: 'A slider wipes between your "before" and "after" clips, holds them side by side, then lands on the result with your call to action. For makeovers, renovations, cleaning, hair and beauty. Four layouts: 9:16, 4:5, 1:1 and 16:9.',
  deliverableId: 'photo.multi-clip-video-layouts.before-and-after-video',
  alsoFits: ['photo.frames-layouts-and-reveals.before-and-after-animation'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'social-landscape-16x9'),
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 6,
  fields: [
    ...multiClipFields(['Before clip', 'After clip'], 'Sound from clip 2'),
    { key: 'title', label: 'Title', type: 'text', default: 'Living room makeover in 3 days', maxLength: 60 },
    { key: 'beforeLabel', label: 'Before label', type: 'text', default: 'Before', maxLength: 16 },
    { key: 'afterLabel', label: 'After label', type: 'text', default: 'After', maxLength: 16 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Free quote · 0803 000 0000', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFC531' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const L = LAYOUT[shape](w, h);
    const { accent } = v;
    const s = slider(t, d);
    // After underneath, before on top up to the slider.
    clipTile(ctx, img.clip2, { x: 0, y: 0, w, h }, t + 9, TILE_TINTS[3], 0);
    ctx.save();
    ctx.beginPath();
    if (L.axis === 'x') ctx.rect(0, 0, w * s, h);
    else ctx.rect(0, 0, w, h * s);
    ctx.clip();
    clipTile(ctx, img.clip1, { x: 0, y: 0, w, h }, t, TILE_TINTS[0], 0);
    ctx.restore();
    scrimTop(ctx, w, h, shape === 'vertical' ? 0.26 : 0.22, 0.6);

    // Divider with a round handle.
    if (s > 0.002 && s < 0.998) {
      const pos = L.axis === 'x' ? w * s : h * s;
      ctx.fillStyle = '#FFFFFF';
      if (L.axis === 'x') ctx.fillRect(pos - 4, 0, 8, h);
      else ctx.fillRect(0, pos - 4, w, 8);
      const hx = L.axis === 'x' ? pos : w / 2;
      const hy = L.axis === 'x' ? h / 2 : pos;
      ctx.beginPath();
      ctx.arc(hx, hy, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111111';
      ctx.save();
      ctx.translate(hx, hy);
      if (L.axis === 'y') ctx.rotate(Math.PI / 2);
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 30, 0);
        ctx.lineTo(dir * 12, -14);
        ctx.lineTo(dir * 12, 14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Labels fade with how much of their side is showing.
    const shown = [s, 1 - s];
    [v.beforeLabel, v.afterLabel].forEach((label, i) => {
      const a = clamp(shown[i] * 5) * ease.outCubic(seg(t, 0.4 + i * 1.5, 0.5));
      if (a <= 0 || !label) return;
      const P = L.labels[i];
      const size = shape === 'square' ? 38 : 46;
      ctx.font = font(size, 900);
      const lw = ctx.measureText(label.toUpperCase()).width + 52;
      const x = P.align === 'left' ? P.x : P.x - lw;
      ctx.save();
      ctx.globalAlpha = a;
      roundRect(ctx, x, P.y - size, lw, size * 2, 12);
      ctx.fillStyle = i ? accent : '#FFFFFF';
      ctx.fill();
      text(ctx, label.toUpperCase(), x + 26, P.y + 2, { size, weight: 900, color: i ? onColor(accent) : '#111111', align: 'left', spacing: 2 });
      ctx.restore();
    });

    // Title, then the call to action once the after has landed.
    const tp = ease.outCubic(seg(t, 0.3, 0.6));
    paragraph(ctx, v.title, w / 2, L.titleY, L.titleW, L.head * 2.3, { max: L.head, weight: 900, color: '#FFFFFF', align: 'center', alpha: tp, lineH: 1.06, stroke: 'rgba(0,0,0,0.35)' });
    const cp = ease.outBack(seg(t, d - 2.4, 0.6));
    if (cp > 0) {
      const cs = fitSize(ctx, v.cta, L.titleW - 120, 46, 800);
      ctx.font = font(cs, 800);
      const pw = ctx.measureText(v.cta).width + 100;
      ctx.save();
      ctx.translate(w / 2, L.ctaY);
      ctx.scale(cp, cp);
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 30;
      roundRect(ctx, -pw / 2, -50, pw, 100, 50);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      text(ctx, v.cta, 0, 2, { size: cs, weight: 800, color: onColor(accent) });
      ctx.restore();
    }
  },
};
