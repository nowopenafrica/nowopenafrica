import { type MotionTemplate, type Shape, ease, fitSize, font, lerp, onColor, roundRect, seg, text } from '../engine.ts';
import { type Box, FOUR_SIZES, TILE_TINTS, clipTile, multiClipFields, paragraph, scrimTop } from './videoKit.ts';

// Two clips side by side (square, landscape) or stacked (vertical, portrait),
// each with its own label, a badge on the seam and a question that turns into
// a call to action at the end.
interface Layout {
  dir: 'h' | 'v'; // h: left/right, v: top/bottom
  titleY: number;
  titleW: number;
  head: number;
  /** Label anchor for each half: x, y and whether it hangs from the bottom of the half. */
  labels: [{ x: number; y: number }, { x: number; y: number }];
}

const LAYOUT: Record<Shape, (w: number, h: number) => Layout> = {
  // Vertical: title below the top ~250 px; the lower label sits high in its
  // half so it stays clear of the bottom ~420 px.
  vertical: (_w, h) => ({ dir: 'v', titleY: 260, titleW: 880, head: 72, labels: [{ x: 60, y: h / 2 - 80 }, { x: 60, y: h / 2 + 80 }] }),
  portrait: (_w, h) => ({ dir: 'v', titleY: 60, titleW: 940, head: 60, labels: [{ x: 50, y: h / 2 - 70 }, { x: 50, y: h - 80 }] }),
  square: (w, h) => ({ dir: 'h', titleY: 60, titleW: 940, head: 54, labels: [{ x: 40, y: h - 70 }, { x: w / 2 + 40, y: h - 70 }] }),
  landscape: (w, h) => ({ dir: 'h', titleY: 70, titleW: 1300, head: 64, labels: [{ x: 60, y: h - 80 }, { x: w / 2 + 60, y: h - 80 }] }),
};

export const splitScreen: MotionTemplate = {
  id: 'split-screen-video',
  name: 'Split-Screen Video',
  description: 'Two of your clips side by side or stacked, each labelled, with a badge on the seam and a question that becomes your call to action. For comparisons, duets and "this or that". Four layouts: 9:16, 4:5, 1:1 and 16:9.',
  deliverableId: 'photo.multi-clip-video-layouts.split-screen-video',
  alsoFits: ['social.instagram.reels.reels-promotional-template'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'social-landscape-16x9'),
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 3,
  fields: [
    ...multiClipFields(['Left / top clip', 'Right / bottom clip']),
    { key: 'label1', label: 'Left / top label', type: 'text', default: 'Office', maxLength: 24 },
    { key: 'label2', label: 'Right / bottom label', type: 'text', default: 'Weekend', maxLength: 24 },
    { key: 'badge', label: 'Badge on the seam', type: 'text', default: 'VS', maxLength: 4 },
    { key: 'title', label: 'Question or title', type: 'text', default: 'One outfit, two ways. Which one?', maxLength: 60 },
    { key: 'cta', label: 'Closing line', type: 'text', default: 'Shop the look · link in bio', maxLength: 40 },
    { key: 'accent1', label: 'Left / top colour', type: 'color', default: '#FF5A36' },
    { key: 'accent2', label: 'Right / bottom colour', type: 'color', default: '#2F6BFF' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const L = LAYOUT[shape](w, h);
    const { accent1: a1, accent2: a2 } = v;
    ctx.fillStyle = '#0B0B0F';
    ctx.fillRect(0, 0, w, h);

    // Halves slide in from opposite sides.
    const p = ease.outCubic(seg(t, 0, 0.8));
    const half: [Box, Box] =
      L.dir === 'h'
        ? [{ x: lerp(-w / 2, 0, p), y: 0, w: w / 2, h }, { x: lerp(w, w / 2, p), y: 0, w: w / 2, h }]
        : [{ x: 0, y: lerp(-h / 2, 0, p), w, h: h / 2 }, { x: 0, y: lerp(h, h / 2, p), w, h: h / 2 }];
    clipTile(ctx, img.clip1, half[0], t, TILE_TINTS[0], 0);
    clipTile(ctx, img.clip2, half[1], t + 9, TILE_TINTS[1], 0);
    scrimTop(ctx, w, h, shape === 'vertical' ? 0.3 : 0.24, 0.6);

    // Seam: a light line that grows from the middle, then the badge.
    const sp = ease.outCubic(seg(t, 0.6, 0.5));
    ctx.fillStyle = '#FFFFFF';
    if (L.dir === 'h') ctx.fillRect(w / 2 - 4, h / 2 - (h / 2) * sp, 8, h * sp);
    else ctx.fillRect(w / 2 - (w / 2) * sp, h / 2 - 4, w * sp, 8);
    const bp = ease.outBack(seg(t, 0.9, 0.5));
    if (bp > 0 && v.badge) {
      const r = shape === 'square' ? 64 : 76;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(bp, bp);
      ctx.rotate((1 - bp) * -0.6);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      text(ctx, v.badge, 0, 3, { size: fitSize(ctx, v.badge, r * 1.5, r * 0.8, 900), weight: 900, color: '#111111' });
      ctx.restore();
    }

    // Labels in each half's colour.
    [v.label1, v.label2].forEach((label, i) => {
      const lp = ease.outCubic(seg(t, 1.2 + i * 0.2, 0.5));
      if (lp <= 0 || !label) return;
      const col = i ? a2 : a1;
      const s = shape === 'square' ? 40 : 48;
      ctx.font = font(s, 900);
      const lw = Math.min(L.dir === 'h' ? w / 2 - 80 : w - 120, ctx.measureText(label.toUpperCase()).width + 56);
      const a = L.labels[i];
      ctx.save();
      ctx.globalAlpha = lp;
      ctx.translate((1 - lp) * (i ? 40 : -40), 0);
      roundRect(ctx, a.x, a.y - s * 0.95, lw, s * 1.9, 14);
      ctx.fillStyle = col;
      ctx.fill();
      text(ctx, label.toUpperCase(), a.x + 28, a.y + 2, { size: fitSize(ctx, label.toUpperCase(), lw - 56, s, 900), weight: 900, color: onColor(col), align: 'left', spacing: 1 });
      ctx.restore();
    });

    // Question at the top, swapped for the closing line at the end.
    const endAt = d - 3;
    const tIn = ease.outCubic(seg(t, 0.4, 0.6)) * (1 - seg(t, endAt - 0.3, 0.3));
    const cIn = ease.outCubic(seg(t, endAt, 0.5));
    paragraph(ctx, v.title, w / 2, L.titleY + (1 - tIn) * -20, L.titleW, L.head * 2.3, { max: L.head, weight: 900, color: '#FFFFFF', align: 'center', alpha: tIn, lineH: 1.06, stroke: 'rgba(0,0,0,0.35)' });
    if (cIn > 0) {
      const cs = fitSize(ctx, v.cta, L.titleW - 100, L.head * 0.8, 800);
      ctx.font = font(cs, 800);
      const pw = Math.min(L.titleW, ctx.measureText(v.cta).width + 90);
      ctx.save();
      ctx.globalAlpha = cIn;
      roundRect(ctx, (w - pw) / 2, L.titleY, pw, cs + 50, (cs + 50) / 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      text(ctx, v.cta, w / 2, L.titleY + (cs + 50) / 2 + 2, { size: cs, weight: 800, color: '#111111' });
      ctx.restore();
    }
  },
};
