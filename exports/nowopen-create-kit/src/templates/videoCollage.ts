import { type MotionTemplate, type Shape, ease, fitSize, font, onColor, roundRect, seg, text } from '../engine.ts';
import { type Box, FOUR_SIZES, TILE_TINTS, clipTile, collageBoxes, multiClipFields, paragraph, scaleBox } from './videoKit.ts';

// Two to four of the customer's clips playing together in a grid. The tiles
// arrive one by one, then each takes a turn in the spotlight; a call to action
// lands at the end. The grid is arranged for the size: 2×2, one large and two
// small, or a pair side by side or stacked.
interface Layout {
  grid: Box;
  /** Title block; null means a badge centred on the grid (square). */
  title: (Box & { align: CanvasTextAlign }) | null;
  head: number;
}

const LAYOUT: Record<Shape, Layout> = {
  // Vertical keeps text below the top ~250 px and the grid above the bottom ~420 px.
  vertical: { grid: { x: 60, y: 560, w: 960, h: 920 }, title: { x: 70, y: 250, w: 880, h: 290, align: 'left' }, head: 88 },
  portrait: { grid: { x: 50, y: 250, w: 980, h: 1050 }, title: { x: 54, y: 46, w: 970, h: 190, align: 'left' }, head: 70 },
  square: { grid: { x: 40, y: 40, w: 1000, h: 1000 }, title: null, head: 60 },
  landscape: { grid: { x: 600, y: 40, w: 1280, h: 1000 }, title: { x: 80, y: 260, w: 470, h: 560, align: 'left' }, head: 84 },
};

export const videoCollage: MotionTemplate = {
  id: 'video-collage',
  name: 'Video Collage',
  description: 'Two to four of your clips playing together in a grid. Each takes a turn in the spotlight, with your title and a call to action. Four layouts: 9:16, 4:5, 1:1 and 16:9. 15, 20 or 30 seconds.',
  deliverableId: 'photo.multi-clip-video-layouts.video-collage',
  alsoFits: ['lifestyle.travel-and-tourism.travel-recap', 'events.event-promotion.event-recap', 'lifestyle.fashion.lookbook-animation'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'social-landscape-16x9'),
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 3.4,
  fields: [
    { key: 'tiles', label: 'How many clips', type: 'select', default: '4 clips', options: ['4 clips', '3 clips', '2 clips'] },
    ...multiClipFields(['Clip 1', 'Clip 2', 'Clip 3', 'Clip 4']),
    { key: 'kicker', label: 'Small line above the title', type: 'text', default: 'Travel diary', maxLength: 30 },
    { key: 'title', label: 'Title', type: 'text', default: 'Our weekend in Zanzibar', maxLength: 50 },
    { key: 'cta', label: 'Closing line', type: 'text', default: 'Plan yours · @safiri.africa', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFB800' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#101418' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const L = LAYOUT[shape];
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const n = Math.max(2, Math.min(4, parseInt(v.tiles, 10) || 4));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Tiles arrive one by one, then take turns in the spotlight.
    const boxes = collageBoxes(L.grid, n, 14);
    const s0 = 2.6;
    const endAt = d - 3;
    const period = (endAt - s0) / n;
    const local = t - s0;
    const active = t >= s0 && t < endAt ? Math.floor(local / period) % n : -1;
    const within = active >= 0 ? local - Math.floor(local / period) * period : 0;
    const amt = active >= 0 ? Math.min(seg(within, 0, 0.45), 1 - seg(within, period - 0.45, 0.45)) : 0;
    boxes.forEach((b, i) => {
      const p = ease.outBack(seg(t, 0.2 + i * 0.18, 0.6));
      if (p <= 0) return;
      const on = i === active ? amt : 0;
      const box = scaleBox(b, Math.min(1, 0.6 + 0.4 * p));
      ctx.save();
      ctx.globalAlpha = Math.min(1, p);
      clipTile(ctx, img[`clip${i + 1}`], box, t + i * 7, TILE_TINTS[i], 22, 1.02 + 0.08 * on);
      if (active >= 0 && i !== active) {
        ctx.fillStyle = `rgba(0,0,0,${0.32 * amt})`;
        roundRect(ctx, box.x, box.y, box.w, box.h, 22);
        ctx.fill();
      }
      if (on > 0) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 10 * on;
        roundRect(ctx, box.x + 5, box.y + 5, box.w - 10, box.h - 10, 18);
        ctx.stroke();
      }
      ctx.restore();
    });

    const tp = ease.outCubic(seg(t, 0.5, 0.6));
    if (L.title) {
      const T = L.title;
      text(ctx, v.kicker.toUpperCase(), T.x, T.y + 22, { size: 34, weight: 800, color: accent, align: 'left', alpha: tp, spacing: 4 });
      const head = paragraph(ctx, v.title, T.x, T.y + 64 + (1 - tp) * 20, T.w, T.h - 64 - (shape === 'landscape' ? 150 : 0), { max: L.head, weight: 900, color: ink, alpha: tp, lineH: 1.04 });
      if (shape === 'landscape') {
        // The closing line sits under the title in the side panel.
        const cp = ease.outCubic(seg(t, endAt, 0.6));
        const y = T.y + 64 + head.height + 50;
        ctx.fillStyle = accent;
        ctx.fillRect(T.x, y, 90 * cp, 8);
        paragraph(ctx, v.cta, T.x, y + 34, T.w, 120, { max: 42, weight: 700, color: ink, alpha: cp });
      }
    } else {
      // Square: a badge in the middle of the grid, which grows to hold the closing line.
      const cp = ease.outCubic(seg(t, endAt, 0.6));
      const bw = 720;
      const probe = paragraph(ctx, v.title, -9999, -9999, bw - 80, 150, { max: L.head, weight: 900, color: ink, alpha: 0, lineH: 1.04 });
      const bh = 60 + 40 + probe.height + 40 + 70 * cp;
      const bx = (w - bw) / 2;
      const by = (h - bh) / 2;
      const sp = ease.outBack(seg(t, 0.5, 0.6));
      if (sp > 0) {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.scale(sp, sp);
        ctx.translate(-w / 2, -h / 2);
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 40;
        roundRect(ctx, bx, by, bw, bh, 28);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        text(ctx, v.kicker.toUpperCase(), w / 2, by + 56, { size: 30, weight: 800, color: accent, spacing: 4 });
        paragraph(ctx, v.title, w / 2, by + 96, bw - 80, 150, { max: L.head, weight: 900, color: ink, align: 'center', lineH: 1.04 });
        if (cp > 0) text(ctx, v.cta, w / 2, by + bh - 52, { size: fitSize(ctx, v.cta, bw - 80, 36, 700), weight: 700, color: accent, alpha: cp });
        ctx.restore();
      }
    }

    // Closing pill over the grid (vertical and portrait).
    if (shape === 'vertical' || shape === 'portrait') {
      const cp = ease.outBack(seg(t, endAt, 0.6));
      if (cp > 0) {
        const cs = fitSize(ctx, v.cta, L.grid.w - 160, 44, 800);
        ctx.font = font(cs, 800);
        const pw = ctx.measureText(v.cta).width + 90;
        ctx.save();
        ctx.translate(w / 2, L.grid.y + L.grid.h / 2);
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
    }
  },
};
