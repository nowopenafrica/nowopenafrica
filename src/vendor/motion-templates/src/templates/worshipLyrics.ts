import { type MotionTemplate, SIZE, ease, fitSize, footage, rgba, seg, text } from '../engine.ts';
import { clipFields, paragraph } from './videoKit.ts';

// Worship lyrics for the stage screen: your lyrics, split into slides at the
// blank lines, each slide's lines rising in one after another over a slow
// background, with the song title and licence line small at the bottom.
// Landscape stage screen only.

/** Slides from text: a blank line starts a new slide. */
const slidesOf = (s: string) =>
  s
    .split(/\n\s*\n/)
    .map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4))
    .filter((b) => b.length)
    .slice(0, 8);

export const worshipLyrics: MotionTemplate = {
  id: 'worship-lyrics',
  name: 'Worship Lyrics',
  description: 'Lyrics for the stage screen: split into slides at blank lines, each slide’s lines rising in one after another over your footage or a slow light background, with the song title and licence line small at the bottom. Landscape stage screen. Choose 30, 60 or 90 seconds.',
  deliverableId: 'faith.worship-and-live-presentation.worship-lyrics-animation',
  alsoFits: ['faith.worship-and-live-presentation.stage-led-background'],
  specId: 'stage-led-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('stage-led-16x9')],
  fps: 30,
  duration: 30,
  durations: [30, 60, 90],
  loop: false,
  posterTime: 3,
  fields: [
    ...clipFields('Background footage (optional)'),
    {
      key: 'lyrics',
      label: 'Lyrics (blank line between slides, up to 4 lines a slide, 8 slides)',
      type: 'longtext',
      default: 'Your words here, line one\nLine two of the first slide\n\nSecond slide, first line\nSecond slide, second line\n\nThird slide, first line\nThird slide, second line',
      maxLength: 1200,
      help: 'Only project lyrics your church is licensed to use (for example under a CCLI licence), and add the licence line below.',
    },
    { key: 'song', label: 'Song title and writer', type: 'text', default: 'Song title — Writer', maxLength: 60 },
    { key: 'licence', label: 'Licence line', type: 'text', default: 'CCLI licence no. 0000000', maxLength: 50 },
    { key: 'textSize', label: 'Text size', type: 'select', default: 'Large', options: ['Large', 'Extra large'], help: 'Extra large for big rooms and low projectors.' },
    { key: 'accent', label: 'Light colour', type: 'color', default: '#7B9EF0' },
    { key: 'background', label: 'Background', type: 'color', default: '#0A0F1E' },
  ],
  render({ ctx, w, h, t, d, v, img }) {
    const { accent, background: bg } = v;
    const slides = slidesOf(v.lyrics);
    const n = Math.max(1, slides.length);
    const slot = d / n;
    const si = Math.min(n - 1, Math.floor(t / slot));
    const lt = t - si * slot;

    // Slow background: footage or drifting light.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (img.clip) {
      footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.05);
      ctx.fillStyle = rgba(bg, 0.6);
      ctx.fillRect(0, 0, w, h);
    } else {
      for (let i = 0; i < 4; i++) {
        const cx = w * (0.5 + 0.35 * Math.sin(t * 0.07 + i * 1.7));
        const cy = h * (0.5 + 0.3 * Math.cos(t * 0.05 + i * 2.1));
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.5);
        g.addColorStop(0, rgba(accent, 0.18));
        g.addColorStop(1, rgba(accent, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // Current slide: lines rise in one after another, all fade out together.
    const lines = slides[si] ?? [];
    const big = v.textSize === 'Extra large';
    const maxSize = big ? 96 : 80;
    // One size for the whole slide, from the longest line.
    let size = maxSize;
    for (const l of lines) size = Math.min(size, fitSize(ctx, l, w - 240, maxSize, 700));
    const lh = size * 1.3;
    const top = h / 2 - (lines.length * lh) / 2 + lh / 2 - 30;
    const fadeOut = si < n - 1 ? 1 - ease.inCubic(seg(lt, slot - 0.5, 0.5)) : 1 - ease.inCubic(seg(t, d - 0.8, 0.8));
    lines.forEach((l, i) => {
      const p = ease.outCubic(seg(lt, 0.2 + i * 0.35, 0.7));
      text(ctx, l, w / 2, top + i * lh + (1 - p) * 24, { size, weight: 700, color: '#FFFFFF', alpha: p * fadeOut });
    });

    // Song credit and licence, small at the bottom.
    const credit = [v.song, v.licence].filter(Boolean).join('  ·  ');
    paragraph(ctx, credit, w / 2, h - 90, w - 400, 40, { max: 24, weight: 500, color: '#FFFFFF', align: 'center', alpha: 0.55 * ease.outCubic(seg(t, 0.5, 1)) });
  },
};
