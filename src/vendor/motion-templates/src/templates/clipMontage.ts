import { type MotionTemplate, type Shape, clamp, ease, fitSize, font, onColor, roundRect, seg, text } from '../engine.ts';
import { type Box, FOUR_SIZES, TILE_TINTS, clipTile, collageBoxes, multiClipFields, paragraph, scaleBox, scrimBottom } from './videoKit.ts';

// Four clips cut one after another, each with a chapter caption and a story
// progress bar, joined by a diagonal colour wipe. A title opens it; it ends on
// all four clips together in a grid with the title and a closing line. Each
// clip starts from its own beginning when its turn comes.
const CLIPS = 4;
const OUTRO = 3;
const segLen = (d: number) => (d - OUTRO) / CLIPS;

interface Layout {
  bar: { x: number; y: number; w: number };
  caption: { x: number; y: number; w: number; size: number };
  grid: Box;
  endTitle: Box & { align: CanvasTextAlign };
  endCta: { x: number; y: number; align: CanvasTextAlign };
  head: number;
}

const LAYOUT: Record<Shape, (w: number, h: number) => Layout> = {
  // Vertical: progress bar below the top ~250 px, caption above the bottom ~420 px.
  vertical: (w) => ({ bar: { x: 60, y: 250, w: w - 120 }, caption: { x: 60, y: 1290, w: 860, size: 84 }, grid: { x: 60, y: 560, w: 960, h: 800 }, endTitle: { x: 70, y: 300, w: 900, h: 220, align: 'left' }, endCta: { x: 70, y: 1430, align: 'left' }, head: 84 }),
  portrait: (w, h) => ({ bar: { x: 50, y: 40, w: w - 100 }, caption: { x: 50, y: h - 220, w: 900, size: 70 }, grid: { x: 50, y: 230, w: 980, h: 960 }, endTitle: { x: 54, y: 60, w: 970, h: 150, align: 'left' }, endCta: { x: 54, y: 1260, align: 'left' }, head: 66 }),
  square: (w, h) => ({ bar: { x: 40, y: 34, w: w - 80 }, caption: { x: 40, y: h - 200, w: 900, size: 62 }, grid: { x: 40, y: 170, w: 1000, h: 780 }, endTitle: { x: 44, y: 40, w: 990, h: 110, align: 'left' }, endCta: { x: 44, y: 1010, align: 'left' }, head: 58 }),
  landscape: (w, h) => ({ bar: { x: 60, y: 40, w: w - 120 }, caption: { x: 80, y: h - 230, w: 1200, size: 76 }, grid: { x: 620, y: 40, w: 1260, h: 1000 }, endTitle: { x: 80, y: 300, w: 480, h: 360, align: 'left' }, endCta: { x: 80, y: 760, align: 'left' }, head: 76 }),
};

export const clipMontage: MotionTemplate = {
  id: 'clip-montage',
  name: 'Multi-Clip Montage',
  description: 'Four of your clips cut one after another with chapter captions and a story-style progress bar, ending on all four together with your title. For trips, events, a day in the life and recaps. Four layouts: 9:16, 4:5, 1:1 and 16:9. 15 to 45 seconds.',
  deliverableId: 'photo.multi-clip-video-layouts.multi-clip-video-montage',
  alsoFits: ['lifestyle.travel-and-tourism.travel-recap', 'events.event-promotion.event-recap', 'photo.slideshows-and-montages.memories-video', 'social.instagram.reels.reels-event-recap'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'social-landscape-16x9'),
  fps: 30,
  duration: 20,
  durations: [15, 20, 30, 45],
  loop: false,
  posterTime: 5,
  fields: [
    ...multiClipFields(['Clip 1', 'Clip 2', 'Clip 3', 'Clip 4']),
    { key: 'title', label: 'Title', type: 'text', default: 'Zanzibar in 4 days', maxLength: 40 },
    { key: 'caption1', label: 'Caption for clip 1', type: 'text', default: 'Stone Town', maxLength: 40 },
    { key: 'caption2', label: 'Caption for clip 2', type: 'text', default: 'Nungwi beach', maxLength: 40 },
    { key: 'caption3', label: 'Caption for clip 3', type: 'text', default: 'Spice farm tour', maxLength: 40 },
    { key: 'caption4', label: 'Caption for clip 4', type: 'text', default: 'Sunset on a dhow', maxLength: 40 },
    { key: 'cta', label: 'Closing line', type: 'text', default: 'Plan yours · @safiri.africa', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFB800' },
    { key: 'background', label: 'End card colour', type: 'color', default: '#101418' },
  ],
  clipTime(key, t, d) {
    const i = Number(key.replace('clip', '')) - 1;
    return t - i * segLen(d);
  },
  render({ ctx, w, h, t, d, shape, v, img }) {
    const L = LAYOUT[shape](w, h);
    const { accent, background: bg } = v;
    const len = segLen(d);
    const endAt = d - OUTRO;
    const idx = Math.min(CLIPS - 1, Math.floor(t / len));
    const clipAt = (i: number) => img[`clip${i + 1}`];

    if (t < endAt) {
      // Current clip, with the next one wiping in on a colour slab.
      clipTile(ctx, clipAt(idx), { x: 0, y: 0, w, h }, t + idx * 7, TILE_TINTS[idx], 0, 1.04 - 0.04 * seg(t, idx * len, len));
      const local = t - idx * len;
      const wipe = idx < CLIPS - 1 ? seg(local, len - 0.45, 0.45) : 0;
      if (wipe > 0) {
        const slant = w * 0.35;
        const edge = -slant + (w + 2 * slant) * ease.inOutCubic(wipe);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(edge - 60, 0);
        ctx.lineTo(edge + slant - 60, h);
        ctx.lineTo(edge + slant + 40, h);
        ctx.lineTo(edge + 40, 0);
        ctx.closePath();
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-1, 0);
        ctx.lineTo(edge - 60, 0);
        ctx.lineTo(edge + slant - 60, h);
        ctx.lineTo(-1, h);
        ctx.closePath();
        ctx.clip();
        clipTile(ctx, clipAt(idx + 1), { x: 0, y: 0, w, h }, t + (idx + 1) * 7, TILE_TINTS[idx + 1], 0, 1.04);
        ctx.restore();
      }
      scrimBottom(ctx, w, h, 0.5, 0.7);

      // Story progress bar.
      const B = L.bar;
      const gap = 10;
      const sw = (B.w - gap * (CLIPS - 1)) / CLIPS;
      for (let i = 0; i < CLIPS; i++) {
        const x = B.x + i * (sw + gap);
        roundRect(ctx, x, B.y, sw, 8, 4);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fill();
        const f = clamp((t - i * len) / len);
        if (f > 0) {
          roundRect(ctx, x, B.y, sw * f, 8, 4);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
        }
      }

      // Opening title over the first clip.
      const ti = ease.outCubic(seg(t, 0.2, 0.6)) * (1 - seg(t, 2.0, 0.4));
      if (ti > 0) {
        ctx.fillStyle = `rgba(0,0,0,${0.35 * ti})`;
        ctx.fillRect(0, 0, w, h);
        const ts = fitSize(ctx, v.title, w * 0.84, shape === 'landscape' ? 130 : 110, 900);
        text(ctx, v.title, w / 2, h / 2 + (1 - ti) * 30, { size: ts, weight: 900, color: '#FFFFFF', alpha: ti });
        ctx.fillStyle = accent;
        ctx.fillRect(w / 2 - 70 * ti, h / 2 + ts * 0.75, 140 * ti, 10);
      }

      // Chapter caption for the current clip.
      const capStart = idx === 0 ? 2.3 : idx * len + 0.25;
      const cp = ease.outCubic(seg(t, capStart, 0.5)) * (1 - seg(local, len - 0.5, 0.3));
      if (cp > 0) {
        const C = L.caption;
        const count = `${String(idx + 1).padStart(2, '0')} / ${String(CLIPS).padStart(2, '0')}`;
        ctx.save();
        ctx.globalAlpha = cp;
        ctx.translate((1 - cp) * -40, 0);
        ctx.font = font(30, 800);
        const cw = ctx.measureText(count).width + 30;
        roundRect(ctx, C.x, C.y - 30, cw, 52, 10);
        ctx.fillStyle = accent;
        ctx.fill();
        text(ctx, count, C.x + 15, C.y - 3, { size: 30, weight: 800, color: onColor(accent), align: 'left', spacing: 2 });
        paragraph(ctx, v[`caption${idx + 1}`] ?? '', C.x, C.y + 40, C.w, C.size * 2.3, { max: C.size, weight: 900, color: '#FFFFFF', lineH: 1.05 });
        ctx.restore();
      }
      return;
    }

    // Outro: all four clips together.
    const op = seg(t, endAt, 0.7);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const boxes = collageBoxes(L.grid, CLIPS, 14);
    boxes.forEach((b, i) => {
      const p = ease.outBack(seg(t, endAt + i * 0.1, 0.5));
      if (p <= 0) return;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p);
      clipTile(ctx, clipAt(i), scaleBox(b, Math.min(1, 0.7 + 0.3 * p)), t + i * 7, TILE_TINTS[i], 20);
      ctx.restore();
    });
    const T = L.endTitle;
    const ink = onColor(bg);
    paragraph(ctx, v.title, T.x, T.y + (1 - op) * 20, T.w, T.h, { max: L.head, weight: 900, color: ink, alpha: ease.outCubic(op), lineH: 1.04 });
    const cp = ease.outCubic(seg(t, endAt + 0.5, 0.5));
    const E = L.endCta;
    ctx.fillStyle = accent;
    ctx.fillRect(E.x, E.y - 30, 80 * cp, 8);
    text(ctx, v.cta, E.x, E.y + 14, { size: fitSize(ctx, v.cta, shape === 'landscape' ? 480 : w - 140, 42, 700), weight: 700, color: ink, align: 'left', alpha: cp });
  },
};
