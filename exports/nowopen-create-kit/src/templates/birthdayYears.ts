import { type MotionTemplate, SERIF, SIZE, ease, fitSize, onColor, rgba, seg, text } from '../engine.ts';
import { type Box, clipTile, lerpBox, lines, splitBox } from './videoKit.ts';
import { parts, safeArea } from './adKit.ts';

// Birthday through the years: a timeline runs along the bottom with a dot
// for each photo. Each photo is shown large as a print with its year and a
// caption, then drops down to sit as a small print on its dot as the next
// one arrives. At the end the prints gather into a grid behind the birthday
// line. Only the photos added are used. Landscape, vertical reel and square.

const KEYS = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6'];

export const birthdayYears: MotionTemplate = {
  id: 'birthday-through-the-years',
  name: 'Birthday Through the Years',
  description: 'Up to six photos from over the years along a timeline: each one shows large as a print with its year and a caption, then drops onto its dot on the timeline as the next arrives; at the end they gather into a grid behind your birthday line. Only the photos you add are used. Landscape, vertical reel and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'photo.slideshows-and-montages.birthday-photo-slideshow',
  alsoFits: [],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7,
  fields: [
    ...KEYS.map((key, i) => ({ key, label: `Photo ${i + 1} (oldest first)`, type: 'image' as const })),
    { key: 'labels', label: 'Year and caption for each photo (one per line, "year — caption")', type: 'longtext', default: '1987 — First birthday\n1994 — Primary school\n2005 — Graduation day\n2027 — Still shining', maxLength: 400 },
    { key: 'heading', label: 'Heading', type: 'text', default: 'Kemi through the years', maxLength: 40 },
    { key: 'closing', label: 'Closing line', type: 'text', default: 'Happy 40th, Kemi!', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF8A3D' },
    { key: 'background', label: 'Background', type: 'color', default: '#FFF6EC' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const photos = KEYS.map((k) => img[k]).filter(Boolean) as CanvasImageSource[];
    const n = photos.length || 4;
    const labels = lines(v.labels, 6).map(parts);
    const startAt = 1.4;
    const endAt = d - 3.8;
    const slot = (endAt - startAt) / n;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Soft dotted paper.
    ctx.fillStyle = rgba(ink, 0.05);
    for (let y = 20; y < h; y += 40) for (let x = (y / 40) % 2 ? 20 : 40; x < w; x += 40) ctx.fillRect(x, y, 3, 3);

    // Heading.
    const hp = ease.outCubic(seg(t, 0.2, 0.7)) * (1 - ease.inCubic(seg(t, endAt, 0.5)));
    text(ctx, v.heading, w / 2, S.y + 40, { size: fitSize(ctx, v.heading, S.w, land ? 64 : vert ? 76 : 58, 400, SERIF), weight: 400, family: SERIF, color: ink, alpha: hp });

    // Timeline along the bottom.
    const ly = land ? h - 150 : vert ? S.y + S.h - 60 : h - 120;
    const lx0 = S.x + 60;
    const lx1 = S.x + S.w - 60;
    const dotX = (i: number) => (n === 1 ? (lx0 + lx1) / 2 : lx0 + ((lx1 - lx0) * i) / (n - 1));
    const lineP = ease.inOutCubic(seg(t, 0.4, 1.2));
    const tOut = 1 - ease.inCubic(seg(t, endAt, 0.5));
    ctx.save();
    ctx.globalAlpha = tOut;
    ctx.strokeStyle = rgba(ink, 0.25);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(lx0, ly);
    ctx.lineTo(lx0 + (lx1 - lx0) * lineP, ly);
    ctx.stroke();
    ctx.restore();

    // Where the current print sits, and the small print above each dot.
    const big: Box = land ? { x: w / 2 - 280, y: S.y + 100, w: 560, h: 430 } : vert ? { x: S.x + 20, y: S.y + 150, w: S.w - 40, h: 740 } : { x: w / 2 - 280, y: S.y + 100, w: 560, h: 420 };
    const thW = Math.min(land ? 200 : 150, ((lx1 - lx0) / Math.max(1, n - 1)) * 0.8 || 200);
    const small = (i: number): Box => ({ x: dotX(i) - thW / 2, y: ly - 34 - thW * 0.8, w: thW, h: thW * 0.8 });
    const grid = (() => {
      const area: Box = { x: S.x, y: S.y + (land ? 20 : 40), w: S.w, h: S.h - (land ? 40 : 80) };
      const cols = land ? Math.min(n, 3) : 2;
      const rows = Math.ceil(n / cols);
      return splitBox(area, 'v', Array(rows).fill(1), 16).flatMap((row) => splitBox(row, 'h', Array(cols).fill(1), 16)).slice(0, n);
    })();
    const gather = ease.inOutCubic(seg(t, endAt + 0.2, 1));

    // Draw past prints first, then the current one on top.
    const order = [...Array(n).keys()].sort((a, b) => a - b);
    order.forEach((i) => {
      const at = startAt + i * slot;
      if (t <= at) return;
      const arrive = ease.outBack(seg(t, at, 0.7));
      const leave = ease.inOutCubic(seg(t, at + slot - 0.5, 0.7));
      const enter: Box = { x: big.x + w * 0.4, y: big.y, w: big.w, h: big.h };
      let b = lerpBox(enter, big, Math.min(1, arrive));
      b = lerpBox(b, small(i), leave);
      if (gather > 0) b = lerpBox(b, grid[i], gather);
      const isBig = leave < 0.5 && gather === 0;
      const frame = (isBig ? 22 : 8) * (1 - gather);
      const tilt = (1 - gather) * (isBig ? (i % 2 ? 0.03 : -0.03) : (i % 2 ? 0.06 : -0.06));
      ctx.save();
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.rotate(tilt);
      ctx.shadowColor = 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = isBig ? 30 : 12;
      ctx.fillStyle = '#FFFFFF';
      const cap = isBig ? 100 : 0;
      ctx.fillRect(-b.w / 2 - frame, -b.h / 2 - frame, b.w + frame * 2, b.h + frame * 2 + cap * (1 - leave * 2));
      ctx.shadowColor = 'transparent';
      ctx.restore();
      ctx.save();
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.rotate(tilt);
      ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
      clipTile(ctx, photos[i] ?? null, b, t + i * 9, accent, gather * 18, 1.02);
      const [year = '', caption = ''] = labels[i] ?? [];
      if (isBig) {
        const ca = 1 - seg(leave, 0, 0.4);
        const ty = b.y + b.h + 50;
        text(ctx, year, b.x + 24, ty, { size: 48, weight: 900, color: accent, align: 'left', alpha: ca });
        text(ctx, caption, b.x + b.w - 24, ty, { size: fitSize(ctx, caption, b.w - 220, 40, 400, SERIF), weight: 400, family: SERIF, color: '#333333', align: 'right', alpha: ca });
      }
      ctx.restore();
      // The year under its dot once it has landed.
      if (leave > 0.6 && gather < 1) text(ctx, year, dotX(i), ly + 44, { size: land ? 30 : 28, weight: 800, color: ink, alpha: tOut * seg(leave, 0.6, 0.4) });
    });

    // Dots, filled once reached.
    for (let i = 0; i < n; i++) {
      const reached = t > startAt + i * slot;
      ctx.save();
      ctx.globalAlpha = tOut * lineP;
      ctx.beginPath();
      ctx.arc(dotX(i), ly, reached ? 14 : 10, 0, Math.PI * 2);
      ctx.fillStyle = reached ? accent : bg;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = accent;
      ctx.stroke();
      ctx.restore();
    }

    // Closing line over the grid.
    if (gather > 0) {
      ctx.fillStyle = rgba('#000000', 0.35 * gather);
      ctx.fillRect(0, 0, w, h);
      const cp = ease.outBack(seg(t, endAt + 1.0, 0.8));
      if (t > endAt + 1.0) {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.scale(cp, cp);
        text(ctx, v.closing, 0, 0, { size: fitSize(ctx, v.closing, S.w, land ? 140 : vert ? 120 : 110, 900), weight: 900, color: '#FFFFFF' });
        ctx.restore();
      }
    }
  },
};
