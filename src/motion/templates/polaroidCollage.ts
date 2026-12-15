import { type MotionTemplate, SERIF, SIZE, ease, fitSize, footage, onColor, rgba, rng, roundRect, seg, text } from '../engine.ts';
import { type Box, lines, paragraph } from './videoKit.ts';

// Polaroid collage: up to six of your photos drop one by one onto a table as
// instant prints, each with tape and a handwritten caption, the camera slowly
// pushing in; the title is pinned on a card at the end. Portrait, vertical
// story and landscape.

const KEYS = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6'];
const TINTS = ['#E07A5F', '#3D405B', '#81B29A', '#F2CC8F', '#6D597A', '#2A9D8F'];

/** Where each print lands, as fractions of the frame, per layout. */
const SPOTS: Record<'tall' | 'wide', [number, number][]> = {
  tall: [
    [0.3, 0.24],
    [0.7, 0.3],
    [0.32, 0.5],
    [0.7, 0.56],
    [0.3, 0.76],
    [0.68, 0.8],
  ],
  wide: [
    [0.18, 0.32],
    [0.42, 0.28],
    [0.66, 0.33],
    [0.85, 0.42],
    [0.28, 0.7],
    [0.58, 0.72],
  ],
};

export const polaroidCollage: MotionTemplate = {
  id: 'polaroid-collage',
  name: 'Polaroid Photo Collage',
  description: 'Up to six of your photos drop one by one onto a table as instant prints, each with tape and a handwritten caption, then the title is pinned on a card. For birthdays, trips, events, class reunions and shop moments. Portrait, vertical story and landscape. Choose 10, 15 or 20 seconds.',
  deliverableId: 'photo.frames-layouts-and-reveals.polaroid-animation',
  alsoFits: ['photo.frames-layouts-and-reveals.photo-collage-animation', 'photo.slideshows-and-montages.event-photo-montage', 'photo.slideshows-and-montages.birthday-photo-slideshow', 'photo.slideshows-and-montages.travel-photo-montage'],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 9,
  fields: [
    ...KEYS.map((key, i) => ({ key, label: `Photo ${i + 1}`, type: 'image' as const })),
    { key: 'captions', label: 'Captions (one per line, in photo order)', type: 'longtext', default: 'Arrival day\nThe beach!\nGrandma’s jollof\nSunset walk\nThe whole family\nSee you next year', maxLength: 240 },
    { key: 'title', label: 'Title', type: 'text', default: 'Christmas in Calabar', maxLength: 40 },
    { key: 'subtitle', label: 'Line under the title', type: 'text', default: 'December 2026', maxLength: 40 },
    { key: 'table', label: 'Table colour', type: 'color', default: '#E9DCC9' },
    { key: 'tape', label: 'Tape colour', type: 'color', default: '#F4D35E' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { table, tape } = v;
    const ink = onColor(table);
    const wide = shape === 'landscape';
    const spots = SPOTS[wide ? 'wide' : 'tall'];
    const caps = lines(v.captions, 6);
    // Only the photos that were added, in order; all six stand-ins when none are.
    const filled = KEYS.filter((k) => img[k]);
    const use = filled.length ? filled : KEYS;
    const n = use.length;
    const order = n <= 3 ? [0, 3, 4] : n === 4 ? [0, 1, 4, 5] : [0, 1, 2, 3, 4, 5];
    const titleAt = d - 3.2;
    const dropEvery = (titleAt - 0.6) / n;
    const r = rng(7);

    // Table with a soft vignette and a slow push-in.
    ctx.fillStyle = table;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.fillStyle = rgba(ink, 0.03);
    for (let i = 0; i < 160; i++) {
      ctx.fillRect(r() * w, r() * h, 2 + r() * 60, 2);
    }
    ctx.restore();
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    const push = 1 + 0.06 * ease.inOutCubic(seg(t, 0, d));
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(push, push);
    ctx.translate(-w / 2, -h / 2);

    const pw = wide ? 420 : shape === 'vertical' ? 470 : 400;
    const photo = pw * 0.88;
    const ph = photo + pw * 0.06 + pw * 0.22;
    for (let i = 0; i < n; i++) {
      const at = 0.4 + i * dropEvery;
      const p = seg(t, at, 0.7);
      if (p <= 0) continue;
      const [fx, sy] = spots[order[i]];
      // Vertical keeps the prints clear of the story interface at the bottom.
      const fy = shape === 'vertical' ? 0.17 + (sy - 0.24) * 1.02 : sy;
      const rot = (r() - 0.5) * 0.3 + (i % 2 ? 0.06 : -0.06);
      const fall = 1 - ease.outCubic(p);
      const cx = w * fx;
      const cy = h * fy - fall * h * 0.25;
      const sc = 1 + fall * 0.35;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot + fall * 0.4);
      ctx.scale(sc, sc);
      ctx.globalAlpha = Math.min(1, p * 3);
      // Print with a shadow that tightens as it lands.
      ctx.shadowColor = 'rgba(0,0,0,0.3)';
      ctx.shadowBlur = 14 + fall * 40;
      ctx.shadowOffsetY = 6 + fall * 30;
      ctx.fillStyle = '#FBFAF7';
      ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
      ctx.shadowColor = 'transparent';
      const box: Box = { x: -photo / 2, y: -ph / 2 + pw * 0.06, w: photo, h: photo };
      // A freshly printed photo fades up from grey.
      footage(ctx, img[use[i]], box.x, box.y, box.w, box.h, t, TINTS[i]);
      const dev = 1 - seg(t, at + 0.3, 1.2);
      if (dev > 0) {
        ctx.fillStyle = rgba('#C9C6BE', dev * 0.85);
        ctx.fillRect(box.x, box.y, box.w, box.h);
      }
      const cap = caps[KEYS.indexOf(use[i])] ?? '';
      text(ctx, cap, 0, ph / 2 - pw * 0.11, { size: fitSize(ctx, cap, photo, pw * 0.085, 400, SERIF), weight: 400, family: SERIF, color: '#333333', alpha: ease.outCubic(seg(t, at + 0.6, 0.5)) });
      // Tape across the top edge.
      ctx.save();
      ctx.translate(0, -ph / 2);
      ctx.rotate((r() - 0.5) * 0.3);
      ctx.fillStyle = rgba(tape, 0.75);
      ctx.fillRect(-pw * 0.18, -pw * 0.05, pw * 0.36, pw * 0.1);
      ctx.restore();
      ctx.restore();
    }
    ctx.restore();

    // Title card pinned at the end.
    const tp = ease.outBack(seg(t, titleAt, 0.7));
    if (tp > 0) {
      ctx.fillStyle = rgba('#000000', 0.25 * Math.min(1, tp));
      ctx.fillRect(0, 0, w, h);
      const cw = wide ? 980 : shape === 'vertical' ? 860 : 860;
      const chh = wide ? 360 : 380;
      const cy = wide ? h / 2 : shape === 'vertical' ? h * 0.42 : h / 2;
      ctx.save();
      ctx.translate(w / 2, cy);
      ctx.rotate(-0.03);
      ctx.scale(tp, tp);
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      roundRect(ctx, -cw / 2, -chh / 2, cw, chh, 8);
      ctx.fillStyle = '#FBFAF7';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = rgba(tape, 0.8);
      ctx.fillRect(-cw / 2 - 30, -chh / 2 - 10, 160, 50);
      ctx.fillRect(cw / 2 - 130, -chh / 2 - 10, 160, 50);
      paragraph(ctx, v.title, 0, -chh / 2 + 70, cw - 100, 170, { max: 88, weight: 700, family: SERIF, color: '#222222', align: 'center', lineH: 1.05 });
      text(ctx, v.subtitle, 0, chh / 2 - 70, { size: fitSize(ctx, v.subtitle, cw - 100, 44, 600), weight: 600, color: '#666666', spacing: 2 });
      ctx.restore();
    }
  },
};
