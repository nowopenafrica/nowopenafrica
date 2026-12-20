import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, mix, rgba, rng, seg, text } from '../engine.ts';
import { type Box, lines, paragraph } from './videoKit.ts';
import { safeArea } from './adKit.ts';

// Fashion photo montage as magazine covers: each photo becomes the cover of
// an issue, with the masthead behind the model's head, a cover line, the
// issue date and a barcode; pages turn from one cover to the next with a
// shadowed slide. Landscape shows the cover on a table with the cover line
// set large beside it. Landscape, vertical reel and square.

const KEYS = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6'];

function barcode(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, w, h);
  const r = rng(9);
  let cx = x + 8;
  ctx.fillStyle = '#111';
  while (cx < x + w - 10) {
    const bw = 1 + Math.floor(r() * 4);
    if (r() > 0.4) ctx.fillRect(cx, y + 6, bw, h - 22);
    cx += bw + 1;
  }
}

export const fashionMontage: MotionTemplate = {
  id: 'fashion-magazine-montage',
  name: 'Fashion Magazine Montage',
  description: 'Each of your photos becomes a magazine cover: your title as the masthead, a cover line, the issue and a barcode, with the pages sliding from one cover to the next. Landscape shows the cover on a table with the cover line set large beside it. Only the photos you add are used. For designers, models, photographers and boutiques. Landscape, vertical reel and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'photo.slideshows-and-montages.fashion-photo-montage',
  alsoFits: [],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 3,
  fields: [
    ...KEYS.map((key, i) => ({ key, label: `Photo ${i + 1}`, type: 'image' as const })),
    { key: 'masthead', label: 'Masthead (your name or brand)', type: 'text', default: 'ADIRE', maxLength: 14 },
    { key: 'issue', label: 'Issue line', type: 'text', default: 'The Indigo Issue · June 2027', maxLength: 40 },
    { key: 'lines', label: 'Cover lines (one per photo)', type: 'longtext', default: 'Blue is the new black\nHand-dyed in Abeokuta\nThe wrap, three ways\nResort, reimagined\nPrint on print\nSee you at the shop', maxLength: 400 },
    { key: 'credit', label: 'Credit', type: 'text', default: 'Photography: Kunle Ade · Styling: Bisi O.', maxLength: 60 },
    { key: 'accent', label: 'Masthead colour', type: 'color', default: '#C1121F' },
    { key: 'background', label: 'Table colour (landscape)', type: 'color', default: '#E9E4DC' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const land = shape === 'landscape';
    const sq = shape === 'square';
    const S = safeArea(shape, w, h);
    const photos = KEYS.map((k) => img[k]).filter(Boolean) as CanvasImageSource[];
    const n = photos.length || 4;
    const cl = lines(v.lines, 6);
    const per = d / n;
    const turn = Math.min(0.9, per * 0.3);

    ctx.fillStyle = land ? bg : '#111';
    ctx.fillRect(0, 0, w, h);

    // Where the cover sits.
    const C: Box = land ? { x: 260, y: 90, w: 680, h: 900 } : sq ? { x: w / 2 - 380, y: 40, w: 760, h: 1000 } : { x: 0, y: 0, w, h };

    const drawCover = (i: number, b: Box, local: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(b.x, b.y, b.w, b.h);
      ctx.clip();
      const z = 1.04 + 0.06 * Math.min(1, local / per);
      if (photos[i]) cover(ctx, photos[i], b.x, b.y, b.w, b.h, z);
      else {
        const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
        g.addColorStop(0, mix(accent, '#ffffff', 0.2 + 0.12 * (i % 3)));
        g.addColorStop(1, mix('#222222', accent, 0.25));
        ctx.fillStyle = g;
        ctx.fillRect(b.x, b.y, b.w, b.h);
      }
      // Masthead across the top.
      const ms = b.w * 0.26;
      const mTop = land || sq ? b.y + ms * 0.62 : b.y + 280 + ms * 0.2;
      text(ctx, v.masthead, b.x + b.w / 2, mTop, { size: fitSize(ctx, v.masthead, b.w * 0.92, ms, 400, SERIF), weight: 400, family: SERIF, color: accent, spacing: 4 });
      text(ctx, v.issue.toUpperCase(), b.x + b.w / 2, mTop + ms * 0.52, { size: fitSize(ctx, v.issue.toUpperCase(), b.w * 0.8, b.w * 0.028, 700), weight: 700, color: '#FFFFFF', spacing: 4 });
      // Cover line, lower left (not in landscape, where it sits beside).
      if (!land) {
        const cp = ease.outCubic(seg(local, turn, 0.6));
        const ly = sq ? b.y + b.h * 0.62 : b.y + b.h * 0.6;
        const grad = ctx.createLinearGradient(0, ly - 100, 0, b.y + b.h);
        grad.addColorStop(0, rgba('#000000', 0));
        grad.addColorStop(1, rgba('#000000', 0.55));
        ctx.fillStyle = grad;
        ctx.fillRect(b.x, ly - 100, b.w, b.y + b.h - ly + 100);
        const lx = b.x + (sq ? 50 : 80);
        ctx.fillStyle = accent;
        ctx.fillRect(lx, ly - 10, 80 * cp, 8);
        paragraph(ctx, cl[i] ?? '', lx, ly + 20, b.w * 0.62, b.h * 0.2, { max: sq ? 64 : 84, weight: 400, family: SERIF, color: '#FFFFFF', alpha: cp, lineH: 1.02 });
      }
      // Barcode bottom right.
      const bw = b.w * 0.16;
      const bx = b.x + b.w - bw - (land || sq ? 30 : 180);
      const by = land || sq ? b.y + b.h - bw * 0.55 - 30 : b.y + b.h - 500;
      barcode(ctx, bx, by, bw, bw * 0.55);
      ctx.restore();
    };

    const i = Math.min(n - 1, Math.floor(t / per));
    const local = t - i * per;
    // Previous cover under, current slides in from the right with a shadow.
    const sp = i === 0 ? ease.outCubic(seg(t, 0, 0.8)) : ease.inOutCubic(seg(local, 0, turn));
    if (land) {
      // Shadow on the table.
      ctx.fillStyle = rgba('#000000', 0.18);
      ctx.fillRect(C.x + 18, C.y + 22, C.w, C.h);
    }
    if (i > 0) drawCover(i - 1, C, per + local);
    const off = (1 - sp) * (land ? w - C.x : w);
    ctx.save();
    ctx.translate(off, i === 0 ? (1 - sp) * 40 - off : 0);
    if (sp < 1) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 40;
      ctx.fillStyle = '#000';
      ctx.fillRect(C.x, C.y, C.w, C.h);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = i === 0 ? sp : 1;
    drawCover(i, C, local);
    ctx.restore();

    if (land) {
      // Cover line set large beside the cover, page counter and credit.
      const cp = ease.outCubic(seg(local, turn, 0.7)) * (1 - ease.inCubic(seg(local, per - 0.4, 0.4)));
      const rx = C.x + C.w + 120;
      const rw = S.x + S.w - rx;
      text(ctx, `${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`, rx, 220, { size: 34, weight: 800, color: accent, align: 'left', spacing: 6 });
      paragraph(ctx, cl[i] ?? '', rx, 300 + (1 - cp) * 30, rw, 420, { max: 110, weight: 400, family: SERIF, color: '#1A1A1A', alpha: cp, lineH: 1.02 });
      text(ctx, v.credit, rx, h - 140, { size: fitSize(ctx, v.credit, rw, 28, 600), weight: 600, color: '#555', align: 'left', alpha: ease.outCubic(seg(t, 1, 0.6)) });
    } else {
      const ca = ease.outCubic(seg(t, d - 3, 0.6));
      text(ctx, v.credit, w / 2, sq ? h - 20 : S.y + S.h + 80, { size: fitSize(ctx, v.credit, S.w, 26, 600), weight: 600, color: '#FFFFFF', alpha: ca });
    }
  },
};
