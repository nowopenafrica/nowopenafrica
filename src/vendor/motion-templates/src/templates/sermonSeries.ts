import { type MotionTemplate, SERIF, SIZE, ease, fitSize, font, footage, rgba, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, paragraph } from './videoKit.ts';
import { safeArea } from './adKit.ts';

// Sermon series opener: cinematic. Your footage (or a slow light field)
// darkened under thin framing lines; the series title lands letter by letter,
// a light leak sweeps across it, then the part number, this week's message
// title and the speaker. Landscape stage screen, vertical story and portrait.

export const sermonSeries: MotionTemplate = {
  id: 'sermon-series-opener',
  name: 'Sermon Series Opener',
  description: 'A cinematic opener: your footage darkened under thin framing lines, the series title landing letter by letter as a light sweep crosses it, then the part number, this week’s message title and the speaker. For the stage screen before the sermon and for posting the series. Landscape stage screen, vertical story and portrait. Choose 10, 15 or 20 seconds.',
  deliverableId: 'faith.church-and-ministry.sermon-series-opener',
  alsoFits: ['faith.church-and-ministry.church-conference-opener', 'faith.worship-and-live-presentation.worship-night-opener'],
  specId: 'stage-led-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('stage-led-16x9'), SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 10,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 6,
  fields: [
    ...clipFields('Background footage (optional)'),
    { key: 'logo', label: 'Church logo (optional)', type: 'image' },
    { key: 'church', label: 'Church', type: 'text', default: 'House on the Rock, Abuja', maxLength: 40 },
    { key: 'series', label: 'Series title', type: 'text', default: 'UNSHAKEN', maxLength: 18 },
    { key: 'part', label: 'Part', type: 'text', default: 'Part 3 of 6', maxLength: 20 },
    { key: 'message', label: 'This week’s message', type: 'text', default: 'Faith that holds in the storm', maxLength: 50 },
    { key: 'speaker', label: 'Speaker', type: 'text', default: 'Pastor Ada Okafor', maxLength: 40 },
    { key: 'scripture', label: 'Scripture reference (optional)', type: 'text', default: 'Hebrews 12:28', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#D4A373' },
    { key: 'background', label: 'Background', type: 'color', default: '#0E1116' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const titleAt = 0.8;
    const k = d / 10;

    // Footage, or a slow light field when there is none, darkened.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.15 - 0.12 * seg(t, 0, d));
    ctx.fillStyle = rgba(bg, 0.62);
    ctx.fillRect(0, 0, w, h);

    // Thin framing lines that draw in.
    const fp = ease.inOutCubic(seg(t, 0, 1.4));
    const m = land ? 60 : 50;
    ctx.save();
    ctx.strokeStyle = rgba(accent, 0.6);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(m, m);
    ctx.lineTo(m + (w - 2 * m) * fp, m);
    ctx.moveTo(w - m, h - m);
    ctx.lineTo(w - m - (w - 2 * m) * fp, h - m);
    ctx.stroke();
    ctx.restore();

    // Church name small at the top.
    const cp = ease.outCubic(seg(t, 0.3, 0.6));
    brandMark(ctx, img.logo, v.church, w / 2, S.y + 30, 500, 50, '#FFFFFF', 'center', cp * 0.85);

    // Series title, letter by letter with wide tracking.
    const cy = land ? h * 0.44 : S.y + S.h * (shape === 'vertical' ? 0.44 : 0.4);
    const title = v.series.toUpperCase();
    const chars = Array.from(title);
    const size = fitSize(ctx, title.split('').join(' '), S.w, land ? 190 : 150, 400, SERIF);
    ctx.font = font(size, 400, SERIF);
    const gap = size * 0.18;
    const widths = chars.map((c) => ctx.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
    let x = w / 2 - total / 2;
    const out = 1 - ease.inCubic(seg(t, d - 0.6, 0.6));
    chars.forEach((c, i) => {
      const p = ease.outCubic(seg(t, titleAt + i * 0.08 * k, 0.7 * k));
      ctx.save();
      ctx.globalAlpha = p * out;
      ctx.font = font(size, 400, SERIF);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(c, x, cy - (1 - p) * 40);
      ctx.restore();
      x += widths[i] + gap;
    });
    // Light sweep across the title.
    const lx = -w * 0.3 + w * 1.6 * ease.inOutCubic(seg(t, titleAt + 1.2 * k, 1.6 * k));
    const lg = ctx.createLinearGradient(lx - 200, 0, lx + 200, 0);
    lg.addColorStop(0, rgba(accent, 0));
    lg.addColorStop(0.5, rgba(accent, 0.35));
    lg.addColorStop(1, rgba(accent, 0));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = lg;
    ctx.fillRect(0, cy - size, w, size * 2);
    ctx.restore();

    // Part, a rule, then the message title, speaker and scripture.
    const pp = ease.outCubic(seg(t, titleAt + 1.8 * k, 0.7));
    text(ctx, v.part.toUpperCase(), w / 2, cy - size * 0.85, { size: fitSize(ctx, v.part.toUpperCase(), S.w, land ? 34 : 32, 600), weight: 600, color: accent, alpha: pp * out, spacing: 6 });
    const rp = ease.inOutCubic(seg(t, titleAt + 2.2 * k, 0.8));
    ctx.save();
    ctx.globalAlpha = out;
    ctx.fillStyle = accent;
    ctx.fillRect(w / 2 - 90 * rp, cy + size * 0.7, 180 * rp, 2);
    ctx.restore();
    const mp = ease.outCubic(seg(t, titleAt + 2.6 * k, 0.8));
    const box: Box = { x: S.x, y: cy + size * 0.7 + 40, w: S.w, h: land ? 130 : 220 };
    const ms = paragraph(ctx, v.message, w / 2, box.y, land ? 1300 : S.w, box.h, { max: land ? 64 : 72, weight: 400, family: SERIF, color: '#FFFFFF', align: 'center', alpha: mp * out, lineH: 1.1 });
    const sp = ease.outCubic(seg(t, titleAt + 3.2 * k, 0.8));
    const sy = box.y + ms.height + (land ? 50 : 60);
    text(ctx, v.speaker, w / 2, sy, { size: fitSize(ctx, v.speaker, S.w, land ? 40 : 42, 600), weight: 600, color: '#FFFFFF', alpha: sp * out * 0.9 });
    if (v.scripture) text(ctx, v.scripture, w / 2, sy + (land ? 56 : 62), { size: fitSize(ctx, v.scripture, S.w, land ? 32 : 34, 400, SERIF), weight: 400, family: SERIF, color: accent, alpha: sp * out });
  },
};
