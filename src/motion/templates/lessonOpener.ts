import { type MotionTemplate, SIZE, ease, fitSize, font, mix, rgba, rng, roundRect, seg } from '../engine.ts';
import { safeArea } from './adKit.ts';

// Lesson opener: a chalkboard in a wooden frame. A stick of chalk writes the
// subject and the lesson topic, underlines it, and doodles round the edge;
// the lesson number and the teacher are chalked in small. A short opener for
// recorded lessons. Landscape presentation, vertical reel and square.

const CHALK = '"Chalkboard SE", "Comic Sans MS", "Segoe Print", "Bradley Hand", cursive';

/** Text revealed left to right like it is being chalked; returns its width. */
function chalkText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, p: number, align: 'left' | 'center' = 'left') {
  ctx.font = font(size, 700, CHALK);
  const tw = ctx.measureText(s).width;
  if (p <= 0) return tw;
  const left = align === 'center' ? x - tw / 2 : x;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left - 10, y - size, (tw + 20) * p, size * 2);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha *= 0.92;
  ctx.fillText(s, left, y);
  // Grain: a second, offset pass a touch lighter.
  ctx.globalAlpha *= 0.35;
  ctx.fillText(s, left + 1.5, y - 1);
  ctx.restore();
  return tw;
}

/** The chalk stick at the writing point. */
function chalkStick(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6);
  roundRect(ctx, -s * 0.12, -s, s * 0.24, s, s * 0.06);
  ctx.fillStyle = '#F4F1E8';
  ctx.fill();
  ctx.restore();
}

export const lessonOpener: MotionTemplate = {
  id: 'lesson-opener',
  name: 'Chalkboard Lesson Opener',
  description: 'A chalkboard in a wooden frame: a stick of chalk writes the subject and the lesson topic, underlines it and doodles round the edge, then chalks in the lesson number and the teacher. A short opener for recorded lessons and class videos. Landscape presentation, vertical reel and square. Choose 5, 8 or 10 seconds.',
  deliverableId: 'education.education.educational-lesson-opener',
  alsoFits: ['education.education.course-lesson-introduction', 'education.education.tutorial-video-opener'],
  specId: 'presentation-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('presentation-16x9'), SIZE.vertical('ig-reel'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 8,
  durations: [5, 8, 10],
  loop: false,
  posterTime: 5,
  fields: [
    { key: 'subject', label: 'Subject', type: 'text', default: 'Mathematics', maxLength: 30 },
    { key: 'topic', label: 'Lesson topic', type: 'text', default: 'Fractions made simple', maxLength: 50 },
    { key: 'lesson', label: 'Lesson number', type: 'text', default: 'Lesson 4', maxLength: 20 },
    { key: 'teacher', label: 'Teacher and class', type: 'text', default: 'Mrs. Bello · JSS 2', maxLength: 40 },
    { key: 'school', label: 'School (optional)', type: 'text', default: 'Greenfield College', maxLength: 40 },
    { key: 'accent', label: 'Coloured chalk', type: 'color', default: '#F7D046' },
    { key: 'board', label: 'Board colour', type: 'color', default: '#1F3B2D' },
  ],
  render({ ctx, w, h, t, d, shape, v }) {
    const { accent, board } = v;
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const S = safeArea(shape, w, h);
    const k = d / 8; // stretch the timing to the length chosen
    const chalk = '#F4F1E8';

    // Wooden frame and board.
    ctx.fillStyle = '#6B4423';
    ctx.fillRect(0, 0, w, h);
    const fr = land ? 46 : 40;
    const wood = ctx.createLinearGradient(0, 0, w, h);
    wood.addColorStop(0, '#8A5A32');
    wood.addColorStop(1, '#5A3A1E');
    ctx.fillStyle = wood;
    ctx.fillRect(0, 0, w, h);
    const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
    bg.addColorStop(0, mix(board, '#ffffff', 0.08));
    bg.addColorStop(1, mix(board, '#000000', 0.25));
    ctx.fillStyle = bg;
    ctx.fillRect(fr, fr, w - fr * 2, h - fr * 2);
    // Old chalk smudges.
    const r = rng(3);
    for (let i = 0; i < 9; i++) {
      const x = fr + r() * (w - fr * 2);
      const y = fr + r() * (h - fr * 2);
      const rad = 120 + r() * 220;
      const sg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      sg.addColorStop(0, rgba('#ffffff', 0.05));
      sg.addColorStop(1, rgba('#ffffff', 0));
      ctx.fillStyle = sg;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // Chalk ledge.
    ctx.fillStyle = '#4A2F17';
    ctx.fillRect(fr, h - fr - 18, w - fr * 2, 18);
    ctx.fillStyle = chalk;
    roundRect(ctx, w - fr - 260, h - fr - 30, 90, 14, 6);
    ctx.fill();
    ctx.fillStyle = accent;
    roundRect(ctx, w - fr - 150, h - fr - 30, 70, 14, 6);
    ctx.fill();

    const cx = w / 2;
    // Layout heights.
    const subY = land ? h * 0.3 : vert ? S.y + 260 : h * 0.3;
    const topicY = subY + (land ? 170 : vert ? 220 : 160);
    const subSize = fitSize(ctx, v.subject.toUpperCase(), (w - fr * 4) * 0.8, land ? 70 : vert ? 70 : 58, 700, CHALK);
    const topicSize = fitSize(ctx, v.topic, w - fr * 4 - 40, land ? 120 : vert ? 96 : 84, 700, CHALK);

    // Subject.
    const sp = seg(t, 0.4 * k, 0.9 * k);
    const sw = chalkText(ctx, v.subject.toUpperCase(), cx, subY, subSize, accent, sp, 'center');
    // Topic, possibly over two lines in tall sizes.
    ctx.font = font(topicSize, 700, CHALK);
    const words = v.topic.split(' ');
    let tLines = [v.topic];
    if (!land && words.length > 2) {
      const mid = Math.ceil(words.length / 2);
      tLines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
    }
    const tSize = tLines.length > 1 ? fitSize(ctx, tLines.reduce((a, b) => (a.length > b.length ? a : b)), w - fr * 4 - 40, vert ? 110 : 90, 700, CHALK) : topicSize;
    const tStart = 1.4 * k;
    const tDur = 1.6 * k;
    const pen: { at: [number, number] | null } = { at: null };
    tLines.forEach((ln, i) => {
      const p = seg(t, tStart + (tDur / tLines.length) * i, tDur / tLines.length);
      const y = topicY + i * tSize * 1.15;
      const tw = chalkText(ctx, ln, cx, y, tSize, chalk, p, 'center');
      if (p > 0 && p < 1) pen.at = [cx - tw / 2 + tw * p, y + tSize * 0.2];
    });
    const lastY = topicY + (tLines.length - 1) * tSize * 1.15;

    // Underline scribble.
    const up = ease.outCubic(seg(t, tStart + tDur, 0.5 * k));
    if (up > 0) {
      ctx.font = font(tSize, 700, CHALK);
      const uw = Math.max(...tLines.map((l) => ctx.measureText(l).width));
      const ux = cx - uw / 2;
      const uy = lastY + tSize * 0.7;
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      const n = 24;
      for (let i = 0; i <= n * up; i++) {
        const x = ux + (uw * i) / n;
        const y = uy + Math.sin(i * 1.7) * 3;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
      if (up < 1) pen.at = [ux + uw * up, uy];
    }

    // Doodles round the edges: a fraction, stars, an arrow, a circle.
    const dp = seg(t, 3.4 * k, 1.2 * k);
    if (dp > 0) {
      ctx.save();
      ctx.strokeStyle = rgba(chalk, 0.75);
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      const pad = fr + (land ? 90 : 70);
      // Star top-left.
      const star = (x: number, y: number, s: number, p: number) => {
        ctx.beginPath();
        for (let i = 0; i <= 5 * p; i++) {
          const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
          const px = x + Math.cos(a) * s;
          const py = y + Math.sin(a) * s;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      };
      star(pad, pad, 40, seg(dp, 0, 0.4));
      star(w - pad, land ? h * 0.72 : h - pad - 120, 32, seg(dp, 0.3, 0.4));
      // Circle top-right.
      ctx.beginPath();
      ctx.arc(w - pad - 20, pad + 10, 46, 0, Math.PI * 2 * seg(dp, 0.2, 0.5));
      ctx.stroke();
      // Arrow bottom-left curving up.
      const ap = seg(dp, 0.5, 0.5);
      if (ap > 0) {
        ctx.beginPath();
        const ax = pad;
        const ay = h - pad - (land ? 60 : 160);
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(ax + 60 * ap, ay - 110 * ap, ax + 150 * ap, ay - 120 * ap);
        ctx.stroke();
        if (ap > 0.9) {
          ctx.beginPath();
          ctx.moveTo(ax + 150 - 26, ay - 140);
          ctx.lineTo(ax + 150, ay - 120);
          ctx.lineTo(ax + 150 - 30, ay - 100);
          ctx.stroke();
        }
      }
      ctx.restore();
      // A small fraction in coloured chalk.
      const fp = seg(dp, 0.1, 0.5);
      const fx = land ? pad + 40 : w - pad - 10;
      const fy = land ? h * 0.62 : pad + 150;
      chalkText(ctx, '1', fx, fy - 40, 50, accent, fp, 'center');
      if (fp > 0.4) {
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(fx - 26, fy);
        ctx.lineTo(fx - 26 + 52 * seg(fp, 0.4, 0.3), fy);
        ctx.stroke();
        ctx.restore();
      }
      chalkText(ctx, '2', fx, fy + 42, 50, accent, seg(fp, 0.6, 0.4), 'center');
    }

    // Lesson number and teacher, chalked small at the foot.
    const lp = seg(t, 3.8 * k, 0.8 * k);
    const footY = land ? h - fr - 120 : vert ? S.y + S.h - 80 : h - fr - 130;
    const smallSize = land ? 44 : vert ? 46 : 38;
    const line1 = v.lesson + (v.school ? `  ·  ${v.school}` : '');
    chalkText(ctx, line1, cx, footY - (vert ? 70 : 56), fitSize(ctx, line1, w - fr * 4, smallSize, 700, CHALK), rgba(chalk, 0.85), lp, 'center');
    chalkText(ctx, v.teacher, cx, footY, fitSize(ctx, v.teacher, w - fr * 4, smallSize, 700, CHALK), accent, seg(t, 4.1 * k, 0.6 * k), 'center');

    // The chalk stick follows whatever is being written.
    if (!pen.at && sp > 0 && sp < 1) pen.at = [cx - sw / 2 + sw * sp, subY + subSize * 0.2];
    if (pen.at) chalkStick(ctx, pen.at[0] + 8, pen.at[1] + 8, land ? 70 : 64);

    // Dust puff when the topic finishes.
    const dust = seg(t, tStart + tDur, 0.8 * k);
    if (dust > 0 && dust < 1) {
      const rr = rng(11);
      ctx.save();
      for (let i = 0; i < 18; i++) {
        const a = rr() * Math.PI * 2;
        const dist = 30 + rr() * 90 * dust;
        ctx.fillStyle = rgba(chalk, 0.4 * (1 - dust));
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * dist * 3, lastY + Math.sin(a) * dist, 3 + rr() * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  },
};
