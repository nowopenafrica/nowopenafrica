import { type MotionTemplate, SERIF, SIZE, ease, fitSize, onColor, rgba, rng, roundRect, seg, text } from '../engine.ts';
import { TILE_TINTS, lines, paragraph } from './videoKit.ts';
import { mixHex, parts, personCircle, safeArea } from './adKit.ts';

// Birthday wishes wall: the birthday person's photo in a ring with balloons
// rising behind, the name and the age, then wishes from friends and family
// arrive one at a time as tilted notes that stack up, and it ends on a big
// "Happy birthday" with confetti. Vertical story, portrait and square.

const NOTE_TINTS = ['#FFE58F', '#FFC9DE', '#C8F0D8', '#CDE3FF', '#FFD8B5', '#E3D4FF'];

export const birthdayWishes: MotionTemplate = {
  id: 'birthday-wishes-wall',
  name: 'Birthday Wishes Wall',
  description: 'The birthday person’s photo in a ring with balloons rising behind, their name and age, then wishes from friends and family arrive one at a time as tilted notes, ending on a big “Happy birthday” with confetti. For shout-outs from families, friends, churches and teams. Vertical story, portrait and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'events.entertainment-and-celebrations.birthday-animation',
  alsoFits: [],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 8,
  fields: [
    { key: 'photo', label: 'Photo', type: 'image' },
    { key: 'name', label: 'Name', type: 'text', default: 'Funmilayo', maxLength: 24 },
    { key: 'age', label: 'Age or milestone (optional)', type: 'text', default: '40', maxLength: 10 },
    {
      key: 'wishes',
      label: 'Wishes (one per line, "message — from", up to 6)',
      type: 'longtext',
      default: 'Forty and fabulous! Enjoy your day — Tolu\nThank you for always being there — Mum & Dad\nMore life, more grace, more joy — Pastor Femi\nHappy birthday, boss lady! — The team at Glow Studio',
      maxLength: 600,
    },
    { key: 'closing', label: 'Closing line', type: 'text', default: 'Happy birthday!', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF5D8F' },
    { key: 'background', label: 'Background', type: 'color', default: '#2B1B4A' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const sq = shape === 'square';
    const vert = shape === 'vertical';
    const wishes = lines(v.wishes, 6).map(parts);
    const n = Math.max(1, wishes.length);
    const wishAt = 3;
    const endAt = d - 3.2;
    const per = (endAt - wishAt) / n;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Balloons rising in the background.
    const r = rng(40);
    for (let i = 0; i < 9; i++) {
      const bx = r() * w;
      const sp = 40 + r() * 50;
      const br = 50 + r() * 40;
      const by = h + br - ((t * sp + r() * (h + 400)) % (h + 400));
      const tint = TILE_TINTS[i % TILE_TINTS.length];
      const sway = Math.sin(t * 1.2 + i) * 14;
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = rgba('#FFFFFF', 0.5);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx + sway, by + br * 1.15);
      ctx.quadraticCurveTo(bx + sway + 20, by + br * 2, bx + sway, by + br * 2.8);
      ctx.stroke();
      const g = ctx.createRadialGradient(bx + sway - br * 0.35, by - br * 0.4, br * 0.1, bx + sway, by, br * 1.2);
      g.addColorStop(0, mixHex(tint, '#FFFFFF', 0.5));
      g.addColorStop(1, tint);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(bx + sway, by, br * 0.85, br, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Photo, name and age. Square keeps them on the left.
    const pr = sq ? 170 : vert ? 230 : 180;
    const pcx = sq ? S.x + 200 : w / 2;
    const pcy = sq ? S.y + 260 : S.y + pr + 30;
    const pp = ease.outBack(seg(t, 0.2, 0.8));
    if (t > 0.2) {
      ctx.save();
      ctx.translate(pcx, pcy);
      ctx.scale(pp, pp);
      ctx.translate(-pcx, -pcy);
      personCircle(ctx, img.photo, pcx, pcy, pr, accent, accent, 12);
      ctx.restore();
    }
    const ap = ease.outBack(seg(t, 1.0, 0.6));
    if (v.age && t > 1.0) {
      const bx = pcx + pr * 0.72;
      const by = pcy + pr * 0.72;
      const rr = sq ? 64 : 80;
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(ap, ap);
      ctx.rotate(0.15);
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      text(ctx, v.age, 0, 4, { size: fitSize(ctx, v.age, rr * 1.6, rr * 1.05, 900), weight: 900, color: accent });
      ctx.restore();
    }
    const nx = sq ? pcx : w / 2;
    const ny = pcy + pr + (sq ? 80 : 100);
    text(ctx, v.name, nx, ny, { size: fitSize(ctx, v.name, sq ? 380 : S.w, sq ? 64 : vert ? 100 : 80, 900), weight: 900, color: ink, alpha: ease.outCubic(seg(t, 0.9, 0.6)) });

    // Wishes: notes arrive one at a time and stack, the newest on top.
    const area = sq ? { x: S.x + 470, y: S.y + 60, w: S.w - 470, h: S.h - 200 } : { x: S.x, y: ny + 90, w: S.w, h: S.y + S.h - (ny + 90) };
    const noteW = area.w - 40;
    const noteH = sq ? 320 : vert ? 520 : 360;
    const endP = ease.inOutCubic(seg(t, endAt, 0.8));
    wishes.forEach(([msg = '', from = ''], i) => {
      const at = wishAt + i * per;
      if (t <= at) return;
      const p = ease.outBack(seg(t, at, 0.7));
      const tilt = ((i % 3) - 1) * 0.05 + (i % 2 ? 0.02 : -0.02);
      const off = (i % 2 ? 1 : -1) * 14;
      const cx = area.x + area.w / 2 + off;
      const cy = area.y + (sq ? noteH / 2 + 40 : area.h * 0.42) + (1 - p) * 500 + endP * (h + noteH);
      const tint = NOTE_TINTS[i % NOTE_TINTS.length];
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt * Math.min(1, p) + (1 - Math.min(1, p)) * 0.3);
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      roundRect(ctx, -noteW / 2, -noteH / 2, noteW, noteH, 10);
      ctx.fillStyle = tint;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // Tape.
      ctx.fillStyle = rgba('#FFFFFF', 0.55);
      ctx.fillRect(-70, -noteH / 2 - 18, 140, 40);
      paragraph(ctx, `“${msg}”`, 0, -noteH / 2 + 50, noteW - 80, noteH - 150, { max: sq ? 40 : vert ? 66 : 50, weight: 600, family: SERIF, color: '#2B2B2B', align: 'center', lineH: 1.2 });
      if (from) text(ctx, `— ${from}`, 0, noteH / 2 - 52, { size: fitSize(ctx, `— ${from}`, noteW - 80, sq ? 30 : vert ? 42 : 36, 800), weight: 800, color: mixHex(tint, '#000000', 0.6) });
      ctx.restore();
    });

    // Closing: big line with confetti.
    if (t > endAt) {
      const cp = ease.outBack(seg(t, endAt + 0.4, 0.8));
      const cy = sq ? S.y + S.h * 0.55 : area.y + area.h * 0.42;
      const cx = sq ? area.x + area.w / 2 : w / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(cp, cp);
      paragraph(ctx, v.closing, 0, -110, sq ? area.w : S.w, 240, { max: sq ? 90 : vert ? 130 : 110, weight: 900, color: '#FFFFFF', align: 'center', lineH: 1.0, stroke: accent });
      ctx.restore();
      const cr = rng(7);
      for (let i = 0; i < 90; i++) {
        const x0 = cr() * w;
        const fall = (t - endAt) * (300 + cr() * 400);
        const y = -40 + fall - cr() * 300;
        if (y < -20 || y > h) continue;
        ctx.save();
        ctx.translate(x0 + Math.sin(t * 3 + i) * 20, y);
        ctx.rotate(t * 4 + i);
        ctx.fillStyle = [accent, '#FFFFFF', ...TILE_TINTS][i % 6];
        ctx.fillRect(-8, -4, 16, 8);
        ctx.restore();
      }
    }
  },
};
