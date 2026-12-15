import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { TILE_TINTS, brandMark, multiClipFields, paragraph } from './videoKit.ts';
import { ctaPill, safeArea } from './adKit.ts';

// Filmstrip collage: your four clips play inside the frames of tilted film
// strips that run across the screen in opposite directions, with the title
// on a band between them; at the end one frame grows to fill the screen
// under the closing line. Landscape, portrait and vertical story.

const CLIPS = ['clip1', 'clip2', 'clip3', 'clip4'];

export const filmstripCollage: MotionTemplate = {
  id: 'filmstrip-collage',
  name: 'Filmstrip Video Collage',
  description: 'Your four clips play inside the frames of tilted film strips that run across the screen in opposite directions, with your title on a band between them; at the end one clip grows to fill the screen under the closing line. For recaps, brand stories, trips and events. Landscape, portrait and vertical story. Choose 10, 15 or 20 seconds.',
  deliverableId: 'photo.frames-layouts-and-reveals.filmstrip-animation',
  alsoFits: ['photo.multi-clip-video-layouts.video-collage'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 4,
  fields: [
    ...multiClipFields(['Clip 1', 'Clip 2', 'Clip 3', 'Clip 4']),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Name', type: 'text', default: 'Lagos Design Week', maxLength: 30 },
    { key: 'title', label: 'Title', type: 'text', default: 'Five days of making', maxLength: 40 },
    { key: 'subtitle', label: 'Line under the title', type: 'text', default: 'Highlights from 2026', maxLength: 50 },
    { key: 'closing', label: 'Closing line', type: 'text', default: 'See you in 2027', maxLength: 40 },
    { key: 'cta', label: 'Button (optional)', type: 'text', default: 'Watch the full film', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF5A36' },
    { key: 'background', label: 'Background', type: 'color', default: '#111111' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const endAt = d - 3.5;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Strip geometry: height of a strip, its frames and where each strip sits.
    const sh = land ? 330 : vert ? 420 : 360;
    const fh = sh * 0.72;
    const fw = fh * 1.45;
    const pitch = fw + sh * 0.12;
    const centres = land ? [h * 0.2, h * 0.8] : vert ? [S.y + 170, S.y + S.h - 160] : [h * 0.2, h * 0.8];
    const bandY = (centres[0] + centres[1]) / 2;
    const tilt = -0.06;
    const enter = ease.outCubic(seg(t, 0, 1));
    const leave = ease.inCubic(seg(t, endAt - 0.2, 0.7));

    centres.forEach((cy, row) => {
      const dir = row % 2 ? 1 : -1;
      const speed = 70;
      const shift = dir * (t * speed + (1 - enter) * 600) + dir * leave * 1400;
      ctx.save();
      ctx.translate(w / 2, cy);
      ctx.rotate(tilt);
      const len = Math.hypot(w, h) + pitch * 2;
      // Film base and sprocket holes.
      ctx.fillStyle = '#0A0A0A';
      ctx.fillRect(-len / 2, -sh / 2, len, sh);
      ctx.fillStyle = rgba('#FFFFFF', 0.85);
      const hole = sh * 0.06;
      const holeStep = hole * 2.6;
      const ho = ((shift % holeStep) + holeStep) % holeStep;
      for (let x = -len / 2 + ho; x < len / 2; x += holeStep) {
        roundRect(ctx, x, -sh / 2 + sh * 0.035, hole * 1.3, hole, 3);
        ctx.fill();
        roundRect(ctx, x, sh / 2 - sh * 0.035 - hole, hole * 1.3, hole, 3);
        ctx.fill();
      }
      // Frames, cycling through the clips.
      const first = Math.floor((-len / 2 - shift) / pitch) - 1;
      for (let k = first; k * pitch + shift < len / 2 + pitch; k++) {
        const x = k * pitch + shift;
        const idx = (((k + row * 2) % 4) + 4) % 4;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x - fw / 2, -fh / 2, fw, fh);
        ctx.clip();
        footage(ctx, img[CLIPS[idx]], x - fw / 2, -fh / 2, fw, fh, t, TILE_TINTS[idx]);
        ctx.restore();
      }
      ctx.restore();
    });

    // Title band between the strips.
    const tp = ease.outCubic(seg(t, 0.6, 0.7)) * (1 - leave);
    if (tp > 0) {
      const bw = land ? 1300 : S.w + 40;
      const bh = land ? 250 : vert ? 300 : 280;
      ctx.save();
      ctx.translate(w / 2, bandY);
      ctx.rotate(tilt / 2);
      ctx.globalAlpha = tp;
      ctx.fillStyle = accent;
      ctx.fillRect((-bw / 2) * tp, -bh / 2, bw * tp, bh);
      const on = onColor(accent);
      brandMark(ctx, img.logo, v.brand, 0, -bh / 2 + 46, 400, 48, on, 'center', tp);
      paragraph(ctx, v.title, 0, -bh / 2 + 84, bw - 80, bh * 0.42, { max: land ? 84 : 72, weight: 900, color: on, align: 'center', lineH: 1.02 });
      text(ctx, v.subtitle, 0, bh / 2 - 40, { size: fitSize(ctx, v.subtitle, bw - 80, 36, 600), weight: 600, color: on, alpha: 0.85 });
      ctx.restore();
    }

    // Close: clip 1 grows from the centre to full screen with the closing line.
    const ep = ease.inOutCubic(seg(t, endAt, 0.8));
    if (ep > 0) {
      const fwE = fw + (w - fw) * ep;
      const fhE = fh + (h - fh) * ep;
      ctx.save();
      ctx.beginPath();
      ctx.rect(w / 2 - fwE / 2, h / 2 - fhE / 2, fwE, fhE);
      ctx.clip();
      footage(ctx, img.clip1, w / 2 - fwE / 2, h / 2 - fhE / 2, fwE, fhE, t, TILE_TINTS[0]);
      ctx.fillStyle = rgba('#000000', 0.45 * ep);
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      const cp = ease.outCubic(seg(t, endAt + 0.6, 0.6));
      const cy = land ? h / 2 - 40 : S.y + S.h * 0.4;
      paragraph(ctx, v.closing, w / 2, cy - 60, S.w, 200, { max: land ? 110 : 96, weight: 900, color: '#FFFFFF', align: 'center', alpha: cp, lineH: 1.02 });
      if (v.cta) ctaPill(ctx, v.cta, w / 2, cy + 200, S.w, accent, ease.outBack(seg(t, endAt + 1, 0.5)), { align: 'center' });
    }
  },
};
