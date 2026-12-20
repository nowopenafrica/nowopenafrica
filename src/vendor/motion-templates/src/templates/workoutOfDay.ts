import { type MotionTemplate, SIZE, ease, fitSize, font, footage, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { parts, safeArea } from './adKit.ts';

// Workout of the day: your coach's footage beside the workout card. The
// title and format stamp in, then each exercise lights up in turn while a
// ring fills around its reps, with the safety note and the coach's name to
// close. Landscape, vertical and square.

export const workoutOfDay: MotionTemplate = {
  id: 'workout-of-the-day',
  name: 'Workout of the Day',
  description: 'Your coach’s footage beside the workout card: the title and format stamp in, then each exercise lights up in turn while a ring fills around its reps, closing with the safety note and the coach’s name. For gyms, personal trainers and fitness creators. Landscape, vertical and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'education.instructional-and-demonstration.step-by-step-tutorial',
  alsoFits: ['education.instructional-and-demonstration.how-to-animation'],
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
    ...clipFields('Footage of the workout'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Gym or coach name', type: 'text', default: 'Ironhouse Gym', maxLength: 30 },
    { key: 'title', label: 'Title', type: 'text', default: 'Workout of the day', maxLength: 30 },
    { key: 'format', label: 'Format', type: 'text', default: '3 rounds · 40s work / 20s rest', maxLength: 40 },
    {
      key: 'moves',
      label: 'Exercises (one per line, "exercise — reps or time", up to 6)',
      type: 'longtext',
      default: 'Squat jumps — 40s\nPush-ups — 40s\nWalking lunges — 40s\nPlank — 40s\nMountain climbers — 40s',
      maxLength: 300,
      help: 'Use the moves and times your coach has set.',
    },
    { key: 'safety', label: 'Safety note', type: 'text', default: 'Warm up first. Stop if you feel pain or dizziness.', maxLength: 70 },
    { key: 'coach', label: 'Coach', type: 'text', default: 'Coached by Tunde A.', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#3DDC97' },
    { key: 'background', label: 'Card colour', type: 'color', default: '#101418' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const moves = lines(v.moves, 6).map(parts);
    const n = Math.max(1, moves.length);
    const listAt = 2;
    const endAt = d - 3;
    const per = (endAt - listAt) / n;
    const cur = Math.min(n - 1, Math.max(-1, Math.floor((t - listAt) / per)));

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Footage: right half in landscape, top band in vertical, left in square.
    const F: Box = land ? { x: w * 0.52, y: 0, w: w * 0.48, h } : vert ? { x: 0, y: 0, w, h: 600 } : { x: 0, y: 0, w: 430, h };
    const fp = ease.inOutCubic(seg(t, 0, 0.8));
    ctx.save();
    ctx.beginPath();
    if (land) ctx.rect(F.x + F.w * (1 - fp), F.y, F.w * fp, F.h);
    else if (vert) ctx.rect(F.x, F.y, F.w, F.h * fp);
    else ctx.rect(F.x, F.y, F.w * fp, F.h);
    ctx.clip();
    footage(ctx, img.clip, F.x, F.y, F.w, F.h, t, accent, 1.06);
    ctx.restore();
    // Accent edge.
    ctx.fillStyle = accent;
    if (land) ctx.fillRect(F.x - 8, 0, 8, h * fp);
    else if (vert) ctx.fillRect(0, F.h - 8, w * fp, 8);
    else ctx.fillRect(F.w, 0, 8, h * fp);

    // Card column.
    const C: Box = land ? { x: S.x, y: S.y, w: w * 0.52 - S.x - 70, h: S.h } : vert ? { x: S.x, y: F.h + 50, w: S.w + 80, h: S.y + S.h - F.h - 50 } : { x: F.w + 60, y: S.y, w: S.x + S.w - F.w - 60, h: S.h };
    const toEnd = ease.inOutCubic(seg(t, endAt, 0.5));
    const hp = ease.outCubic(seg(t, 0.4, 0.6));
    brandMark(ctx, img.logo, v.brand, C.x, C.y + 20, C.w * 0.7, land ? 44 : 40, rgba(ink, 0.75), 'left', hp);
    const title = v.title.toUpperCase();
    const tsz = fitSize(ctx, title, C.w, land ? 92 : vert ? 84 : 62, 900);
    const stamp = ease.outBack(seg(t, 0.6, 0.5));
    ctx.save();
    ctx.translate(C.x, C.y + (land ? 110 : 96));
    ctx.scale(1.3 - 0.3 * Math.min(1, stamp), 1.3 - 0.3 * Math.min(1, stamp));
    text(ctx, title, 0, 0, { size: tsz, weight: 900, color: ink, align: 'left', alpha: Math.min(1, stamp) });
    ctx.restore();
    const fmtP = ease.outCubic(seg(t, 1.1, 0.5));
    if (fmtP > 0) {
      const fs = fitSize(ctx, v.format, C.w - 40, land ? 34 : 30, 800);
      ctx.font = font(fs, 800);
      const fw = Math.min(C.w, ctx.measureText(v.format).width + 44);
      ctx.save();
      ctx.globalAlpha = fmtP;
      roundRect(ctx, C.x, C.y + (land ? 170 : 150), fw, fs + 28, 10);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.format, C.x + 22, C.y + (land ? 170 : 150) + (fs + 28) / 2, { size: fs, weight: 800, color: onColor(accent), align: 'left' });
      ctx.restore();
    }

    // Exercise rows.
    const top = C.y + (land ? 250 : 230);
    const foot = land ? 110 : vert ? 60 : 110;
    const rowH = Math.min(land ? 104 : vert ? 130 : 88, (C.y + C.h - top - foot) / n);
    moves.forEach(([name = '', reps = ''], i) => {
      const p = ease.outCubic(seg(t, 1.3 + i * 0.12, 0.4)) * (1 - toEnd);
      if (p <= 0) return;
      const y = top + i * rowH;
      const active = i === cur;
      const done = i < cur;
      const lp = active ? seg(t - listAt - i * per, 0, per) : done ? 1 : 0;
      ctx.save();
      ctx.globalAlpha = p * (active ? 1 : done ? 0.45 : 0.75);
      if (active) {
        roundRect(ctx, C.x - 16, y, C.w + 32, rowH - 10, 16);
        ctx.fillStyle = rgba(accent, 0.14);
        ctx.fill();
      }
      const rr = (rowH - 10) * 0.34;
      const rx = C.x + rr + 4;
      const ry = y + (rowH - 10) / 2;
      ctx.lineWidth = 6;
      ctx.strokeStyle = rgba(ink, 0.15);
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.stroke();
      if (lp > 0) {
        ctx.strokeStyle = accent;
        ctx.beginPath();
        ctx.arc(rx, ry, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lp);
        ctx.stroke();
      }
      text(ctx, String(i + 1), rx, ry + 1, { size: rr * 0.95, weight: 900, color: active ? accent : ink });
      const nx = rx + rr + 30;
      const fs = Math.min(land ? 44 : vert ? 48 : 40, rowH * 0.42);
      text(ctx, reps, C.x + C.w, ry, { size: fitSize(ctx, reps, C.w * 0.3, fs, 900), weight: 900, color: active ? accent : ink, align: 'right' });
      ctx.font = font(fs, 900);
      const rw = ctx.measureText(reps).width;
      text(ctx, name, nx, ry, { size: fitSize(ctx, name, C.x + C.w - nx - rw - 30, fs, 800), weight: 800, color: ink, align: 'left' });
      ctx.restore();
    });

    // Footer: coach, then the safety note at the close.
    const fy = C.y + C.h - foot / 2;
    text(ctx, v.coach, C.x, fy, { size: fitSize(ctx, v.coach, C.w, land ? 30 : 28, 600), weight: 600, color: rgba(ink, 0.7), align: 'left', alpha: ease.outCubic(seg(t, 1.6, 0.5)) * (1 - toEnd) });
    const ep = ease.outCubic(seg(t, endAt + 0.2, 0.6));
    if (ep > 0) {
      const by = top + (n * rowH) / 2 - 140;
      ctx.save();
      ctx.globalAlpha = ep;
      roundRect(ctx, C.x - 16, by, C.w + 32, 200, 24);
      ctx.fillStyle = mix(bg, '#ffffff', 0.08);
      ctx.fill();
      ctx.fillStyle = '#F5B53D';
      roundRect(ctx, C.x - 16, by, 12, 200, 6);
      ctx.fill();
      ctx.restore();
      paragraph(ctx, v.safety, C.x + 20, by + 30, C.w - 30, 150, { max: land ? 44 : 38, weight: 700, color: ink, alpha: ep, lineH: 1.15 });
      text(ctx, v.coach, C.x, by + 250, { size: fitSize(ctx, v.coach, C.w, land ? 36 : 32, 800), weight: 800, color: accent, align: 'left', alpha: ease.outCubic(seg(t, endAt + 0.5, 0.5)) });
    }
  },
};
