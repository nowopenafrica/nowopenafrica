import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, font, onColor, rgba, seg, text, wrap } from '../engine.ts';
import { brandMark } from './videoKit.ts';
import { safeArea } from './adKit.ts';

// Bible verse: the verse you type appears word by word in a serif, each word
// lifting softly into place under slow light rays, then the reference and
// translation slide in and the church name settles at the bottom. Optional
// background photo. Portrait, vertical story and landscape stage screen.

export const bibleVerse: MotionTemplate = {
  id: 'bible-verse',
  name: 'Bible Verse',
  description: 'The verse you type appears word by word in a serif, each word lifting softly into place under slow light rays, then the reference and translation slide in, with your church name at the bottom. Optional background photo. For daily verses, sermon slides and Sunday posts. Portrait, vertical story and landscape stage screen. Choose 10, 15 or 20 seconds.',
  deliverableId: 'faith.church-and-ministry.bible-verse-animation',
  alsoFits: ['faith.church-and-ministry.scripture-animation'],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story'), SIZE.landscape('stage-led-16x9')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 8,
  fields: [
    { key: 'photo', label: 'Background photo (optional)', type: 'image' },
    { key: 'logo', label: 'Church logo (optional)', type: 'image' },
    {
      key: 'verse',
      label: 'Verse',
      type: 'longtext',
      default: 'God is our refuge and strength, a very present help in trouble.',
      maxLength: 320,
      help: 'Copy the verse exactly from the translation you name below.',
    },
    { key: 'reference', label: 'Reference', type: 'text', default: 'Psalm 46:1', maxLength: 30 },
    { key: 'version', label: 'Translation', type: 'text', default: 'NKJV', maxLength: 20 },
    { key: 'church', label: 'Church', type: 'text', default: 'Christ Embassy Ikeja', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E9B44C' },
    { key: 'background', label: 'Background', type: 'color', default: '#1C2541' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const ink = img.photo ? '#FFFFFF' : onColor(bg);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (img.photo) {
      cover(ctx, img.photo, 0, 0, w, h, 1.08 - 0.08 * seg(t, 0, d));
      ctx.fillStyle = rgba('#000000', 0.55);
      ctx.fillRect(0, 0, w, h);
    }
    // Slow light rays from the top.
    ctx.save();
    ctx.translate(w * 0.5, -h * 0.1);
    ctx.rotate(Math.sin(t * 0.2) * 0.05);
    for (let i = -4; i <= 4; i++) {
      ctx.save();
      ctx.rotate(i * 0.16);
      const g = ctx.createLinearGradient(0, 0, 0, h * 1.1);
      g.addColorStop(0, rgba(accent, 0.12));
      g.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.lineTo(90, h * 1.1);
      ctx.lineTo(-90, h * 1.1);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Fit the verse: the biggest size whose wrapped lines fit the box.
    const boxW = land ? 1500 : S.w;
    const boxH = land ? 560 : shape === 'vertical' ? 760 : 700;
    let size = land ? 110 : 100;
    let lines: string[] = [];
    for (; size > 28; size -= 2) {
      ctx.font = font(size, 400, SERIF);
      lines = wrap(ctx, `“${v.verse.trim()}”`, boxW);
      if (lines.length * size * 1.3 <= boxH) break;
    }
    const lh = size * 1.3;
    const cy = land ? h * 0.45 : S.y + S.h * 0.45;
    const top = cy - (lines.length * lh) / 2 + lh / 2;

    // Words appear one by one across the first part of the video.
    const words = lines.reduce((a, l) => a + l.split(' ').length, 0);
    const span = Math.max(2, d * 0.5);
    const per = span / Math.max(1, words);
    let wi = 0;
    ctx.font = font(size, 400, SERIF);
    const space = ctx.measureText(' ').width;
    lines.forEach((l, li) => {
      const ws = l.split(' ');
      const lw = ctx.measureText(l).width;
      let x = w / 2 - lw / 2;
      ws.forEach((word) => {
        const p = ease.outCubic(seg(t, 0.6 + wi * per, 0.6));
        const ww = ctx.measureText(word).width;
        ctx.save();
        ctx.globalAlpha = p;
        ctx.font = font(size, 400, SERIF);
        ctx.fillStyle = ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(word, x, top + li * lh + (1 - p) * 14);
        ctx.restore();
        x += ww + space;
        wi++;
      });
    });

    // Reference and translation.
    const rp = ease.outCubic(seg(t, 0.6 + span + 0.2, 0.7));
    const ry = top + lines.length * lh + (land ? 30 : 40);
    ctx.save();
    ctx.globalAlpha = rp;
    ctx.fillStyle = accent;
    ctx.fillRect(w / 2 - 50, ry - 20, 100, 3);
    ctx.restore();
    const ref = v.version ? `${v.reference} (${v.version})` : v.reference;
    text(ctx, ref, w / 2 + (1 - rp) * 40, ry + 40, { size: fitSize(ctx, ref, boxW, land ? 50 : 48, 700), weight: 700, color: accent, alpha: rp, spacing: 2 });

    // Church at the bottom of the safe area.
    const cp = ease.outCubic(seg(t, 0.6 + span + 0.8, 0.7));
    brandMark(ctx, img.logo, v.church, w / 2, (land ? h - 110 : S.y + S.h - 40), 420, 60, ink, 'center', cp * 0.85);
  },
};
