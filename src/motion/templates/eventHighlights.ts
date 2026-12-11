import { type MotionTemplate, type Shape, ease, fitSize, footage, font, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { FOUR_SIZES, clipFields, scrimBottom } from './videoKit.ts';

// Recap edit: the clip punches in on every beat, a stacked kinetic title
// lands, an info strip slides in, and it closes on "see you next time".
const TITLE: Record<Shape, { x: number; y: number; w: number; size: number; align: CanvasTextAlign; strip: number }> = {
  vertical: { x: 540, y: 620, w: 940, size: 190, align: 'center', strip: 1450 },
  portrait: { x: 540, y: 380, w: 960, size: 170, align: 'center', strip: 1120 },
  square: { x: 540, y: 300, w: 960, size: 150, align: 'center', strip: 900 },
  landscape: { x: 110, y: 260, w: 1100, size: 170, align: 'left', strip: 900 },
};

export const eventHighlights: MotionTemplate = {
  id: 'event-highlights-video',
  name: 'Event Highlights',
  description: 'Your event footage cut to a beat, with a stacked kinetic title, a date-and-venue strip and a "see you next time" close. Four layouts: 9:16, 4:5, 1:1 and 16:9. 15, 20 or 30 seconds.',
  deliverableId: 'events.event-promotion.event-highlights',
  alsoFits: ['events.event-promotion.event-recap', 'social.instagram.reels.reels-event-recap', 'lifestyle.travel-and-tourism.travel-recap'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'social-landscape-16x9'),
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 4,
  fields: [
    ...clipFields('Event footage'),
    { key: 'title', label: 'Event title (each word on its own line)', type: 'text', default: 'AFRO FEST 2025', maxLength: 40 },
    { key: 'tagline', label: 'Line under the title', type: 'text', default: 'What a night, Lagos.', maxLength: 40 },
    { key: 'details', label: 'Date and venue strip', type: 'text', default: '14 June · Eko Atlantic', maxLength: 50 },
    { key: 'close', label: 'Closing line', type: 'text', default: 'See you next year', maxLength: 30 },
    { key: 'hashtag', label: 'Hashtag or link', type: 'text', default: '#AfroFest2025', maxLength: 30 },
    { key: 'bpm', label: 'Beat (cuts per minute)', type: 'select', default: '120', options: ['90', '100', '120', '128', 'Off'] },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF2E88' },
    { key: 'second', label: 'Second colour', type: 'color', default: '#00E0B8' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const T = TITLE[shape];
    const { accent, second } = v;
    const beat = v.bpm === 'Off' ? 0 : 60 / Number(v.bpm);
    const closeAt = d - 3.5;
    // Punch-in on every second beat; ease back out between.
    const phase = beat ? ((t % (beat * 2)) / (beat * 2)) : 1;
    const punch = beat && t < closeAt ? 1 + 0.06 * (1 - ease.outCubic(Math.min(1, phase * 3))) : 1.02;
    footage(ctx, img.clip, 0, 0, w, h, t, accent, punch);
    // Brief white flash on the first beats.
    if (beat && t < 2.5 && phase < 0.06) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, w, h);
    scrimBottom(ctx, w, h, 0.55, 0.7);

    const out = 1 - seg(t, closeAt - 0.4, 0.4);
    // Stacked title: alternate filled and outlined words.
    const words = v.title.split(/\s+/).filter(Boolean).slice(0, 4);
    const size = Math.min(...words.map((wd) => fitSize(ctx, wd, T.w, T.size, 900)));
    words.forEach((wd, i) => {
      const p = ease.outExpo(seg(t, 0.3 + i * 0.22, 0.6)) * out;
      if (p <= 0) return;
      const y = T.y + i * size * 0.92;
      const dx = (1 - p) * (i % 2 ? 300 : -300);
      ctx.save();
      ctx.globalAlpha = p;
      ctx.font = font(size, 900);
      ctx.textAlign = T.align;
      ctx.textBaseline = 'middle';
      if (i % 2) {
        ctx.strokeStyle = second;
        ctx.lineWidth = Math.max(4, size * 0.04);
        ctx.strokeText(wd, T.x + dx, y);
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(wd, T.x + dx, y);
      }
      ctx.restore();
    });
    const after = T.y + words.length * size * 0.92;
    const tp = ease.outCubic(seg(t, 1.3, 0.6)) * out;
    text(ctx, v.tagline, T.x, after + 10, { size: fitSize(ctx, v.tagline, T.w, 56, 700), weight: 700, color: '#FFFFFF', align: T.align, alpha: tp });

    // Info strip slides in from the side.
    const sp = ease.outCubic(seg(t, 2.0, 0.7)) * out;
    if (sp > 0) {
      const ss = fitSize(ctx, v.details, w - 260, shape === 'landscape' ? 48 : 46, 800);
      ctx.font = font(ss, 800);
      const sw = ctx.measureText(v.details).width + 80;
      const sx = T.align === 'center' ? (w - sw) / 2 : T.x;
      ctx.save();
      ctx.translate((1 - sp) * -w, 0);
      roundRect(ctx, sx, T.strip - 46, sw, 92, 12);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.details, sx + 40, T.strip + 2, { size: ss, weight: 800, color: onColor(accent), align: 'left' });
      ctx.restore();
    }

    // Close: darken, closing line and hashtag.
    const cp = ease.outCubic(seg(t, closeAt, 0.7));
    if (cp > 0) {
      ctx.fillStyle = rgba('#000000', 0.55 * cp);
      ctx.fillRect(0, 0, w, h);
      const cy = h / 2 - (shape === 'vertical' ? 60 : 30);
      text(ctx, v.close, w / 2, cy + (1 - cp) * 30, { size: fitSize(ctx, v.close, w * 0.84, shape === 'landscape' ? 120 : 100, 900), weight: 900, color: '#FFFFFF', alpha: cp });
      text(ctx, v.hashtag, w / 2, cy + (shape === 'landscape' ? 120 : 110), { size: fitSize(ctx, v.hashtag, w * 0.8, 54, 800), weight: 800, color: second, alpha: ease.outCubic(seg(t, closeAt + 0.5, 0.5)) });
    }
  },
};
