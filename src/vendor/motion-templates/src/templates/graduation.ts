import { type MotionTemplate, SERIF, SIZE, ease, fitSize, mix, rgba, rng, roundRect, seg, text } from '../engine.ts';
import { paragraph } from './videoKit.ts';
import { personCircle, safeArea } from './adKit.ts';

// Graduation celebration: mortarboards toss up across the screen, "Class of"
// stamps in, the graduate's photo lands in a ring with a cap on it, then the
// name, the degree and the school, a message on a diploma ribbon, and caps
// fly again for "Congratulations!". Vertical story, portrait and square.

/** A mortarboard centred at (x, y), s wide, turned by rot. */
function mortarboard(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number, color: string, tassel: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  // Skull cap.
  ctx.fillStyle = mix(color, '#000000', 0.25);
  ctx.beginPath();
  ctx.moveTo(-s * 0.28, 0);
  ctx.lineTo(-s * 0.28, s * 0.22);
  ctx.quadraticCurveTo(0, s * 0.34, s * 0.28, s * 0.22);
  ctx.lineTo(s * 0.28, 0);
  ctx.closePath();
  ctx.fill();
  // Board.
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.22);
  ctx.lineTo(s * 0.5, 0);
  ctx.lineTo(0, s * 0.18);
  ctx.lineTo(-s * 0.5, 0);
  ctx.closePath();
  ctx.fill();
  // Button and tassel.
  ctx.fillStyle = tassel;
  ctx.beginPath();
  ctx.arc(0, -s * 0.02, s * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = tassel;
  ctx.lineWidth = Math.max(2, s * 0.025);
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.02);
  ctx.quadraticCurveTo(s * 0.3, s * 0.02, s * 0.34, s * 0.3);
  ctx.stroke();
  ctx.fillRect(s * 0.31, s * 0.28, s * 0.06, s * 0.12);
  ctx.restore();
}

/** Caps thrown up from below at time `at`, falling back out of frame. */
function capToss(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, at: number, seed: number, n: number, color: string, tassel: string) {
  const tt = t - at;
  if (tt <= 0 || tt > 3.2) return;
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x0 = r() * w;
    const vx = (r() - 0.5) * w * 0.25;
    const vy = h * (1.1 + r() * 0.5);
    const delay = r() * 0.5;
    const spin = (r() - 0.5) * 8;
    const s = w * (0.1 + r() * 0.08);
    const k = tt - delay;
    if (k <= 0) continue;
    const y = h + s - vy * k + 0.5 * h * 1.1 * k * k;
    if (y > h + s * 2) continue;
    mortarboard(ctx, x0 + vx * k, y, s, spin * k, color, tassel);
  }
}

export const graduation: MotionTemplate = {
  id: 'graduation-celebration',
  name: 'Graduation Celebration',
  description: 'Mortarboards toss up across the screen, “Class of” stamps in, the graduate’s photo lands in a ring with a cap on it, then their name, the degree or class and the school, a message on a ribbon, and caps fly again for “Congratulations!”. For universities, schools, families and friends. Vertical story, portrait and square. Choose 10, 15 or 20 seconds.',
  deliverableId: 'events.entertainment-and-celebrations.graduation-animation',
  alsoFits: [],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 7,
  fields: [
    { key: 'photo', label: 'Graduate’s photo', type: 'image' },
    { key: 'classOf', label: 'Class of', type: 'text', default: 'Class of 2027', maxLength: 30 },
    { key: 'name', label: 'Graduate’s name', type: 'text', default: 'Adaeze Okafor', maxLength: 40 },
    { key: 'achievement', label: 'Degree, class or award', type: 'text', default: 'B.Sc. Computer Science, First Class', maxLength: 60 },
    { key: 'school', label: 'School', type: 'text', default: 'University of Lagos', maxLength: 50 },
    { key: 'message', label: 'Message', type: 'text', default: 'We are so proud of you!', maxLength: 70 },
    { key: 'from', label: 'From', type: 'text', default: 'Love, Mum, Dad & the family', maxLength: 50 },
    { key: 'closing', label: 'Closing line', type: 'text', default: 'Congratulations!', maxLength: 30 },
    { key: 'accent', label: 'Accent (gold)', type: 'color', default: '#D4A017' },
    { key: 'background', label: 'Background', type: 'color', default: '#0F1B3D' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const sq = shape === 'square';
    const vert = shape === 'vertical';
    const capColor = '#151515';
    const endAt = d - 3.2;

    // Background: deep colour with soft rays from the top.
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, mix(bg, '#ffffff', 0.12));
    g.addColorStop(1, mix(bg, '#000000', 0.35));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, -h * 0.1);
    ctx.rotate(t * 0.04);
    for (let i = 0; i < 14; i++) {
      ctx.rotate((Math.PI * 2) / 14);
      ctx.fillStyle = rgba(accent, 0.05);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-h * 0.12, h * 1.4);
      ctx.lineTo(h * 0.12, h * 1.4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    capToss(ctx, w, h, t, 0, 7, sq ? 7 : 9, capColor, accent);

    // "Class of" stamp.
    const kp = t > 0.9 ? ease.outBack(seg(t, 0.9, 0.6)) : 0;
    const kY = sq ? S.y + 50 : S.y + 50;
    if (kp > 0) {
      ctx.save();
      ctx.translate(w / 2, kY);
      ctx.scale(1.6 - 0.6 * kp, 1.6 - 0.6 * kp);
      ctx.globalAlpha = Math.min(1, kp);
      text(ctx, v.classOf.toUpperCase(), 0, 0, { size: fitSize(ctx, v.classOf.toUpperCase(), S.w, vert ? 60 : 48, 800), weight: 800, color: accent, spacing: 8 });
      ctx.restore();
    }

    // Photo in a ring with a cap on it.
    const r = vert ? 250 : sq ? 180 : 190;
    const cx = sq ? S.x + r + 20 : w / 2;
    const cy = sq ? h / 2 + 10 : vert ? S.y + 200 + r : S.y + 130 + r;
    const pp = t > 1.6 ? ease.outBack(seg(t, 1.6, 0.8)) : 0;
    if (pp > 0) {
      const rr = r * Math.min(1, pp);
      personCircle(ctx, img.photo, cx, cy, rr, accent, accent, 0);
      // Ring draws round.
      const rp = ease.outCubic(seg(t, 1.9, 1));
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, rr + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rp);
      ctx.stroke();
      ctx.restore();
      const cp = t > 2.4 ? ease.outBack(seg(t, 2.4, 0.6)) : 0;
      if (cp > 0) mortarboard(ctx, cx - r * 0.62, cy - r * 0.78 - (1 - cp) * 200, r * 0.95, -0.35, capColor, accent);
    }

    // Name, achievement, school.
    const tx = sq ? S.x + r * 2 + 80 : w / 2;
    const tw = sq ? S.x + S.w - tx : S.w;
    const al: CanvasTextAlign = sq ? 'left' : 'center';
    let y = sq ? S.y + 260 : cy + r + (vert ? 90 : 70);
    const np = ease.outCubic(seg(t, 2.8, 0.7));
    const nm = paragraph(ctx, v.name, tx, y + (1 - np) * 30, tw, vert ? 200 : 150, { max: vert ? 96 : 72, weight: 400, family: SERIF, color: '#FFFFFF', align: al, alpha: np, lineH: 1.05 });
    y += nm.height + 16;
    const ap = ease.outCubic(seg(t, 3.3, 0.6));
    const ach = paragraph(ctx, v.achievement, tx, y, tw, 110, { max: vert ? 44 : 34, weight: 700, color: accent, align: al, alpha: ap, lineH: 1.2 });
    y += ach.height + 10;
    paragraph(ctx, v.school, tx, y, tw, 60, { max: vert ? 36 : 28, weight: 500, color: '#FFFFFF', align: al, alpha: ap * 0.8 });
    y += (vert ? 36 : 28) + 50;

    // Message on a ribbon, swapping to "Congratulations!" at the end.
    const mp = ease.outCubic(seg(t, 4.2, 0.8));
    const out = ease.inOutCubic(seg(t, endAt, 0.6));
    if (mp > 0) {
      const rw = Math.min(tw, vert ? 860 : 760) * mp;
      const rh = vert ? 190 : 150;
      const rx = sq ? tx : w / 2 - rw / 2;
      ctx.save();
      ctx.globalAlpha = 1 - out;
      ctx.fillStyle = mix(accent, '#000000', 0.35);
      // Ribbon tails.
      [rx - 30, rx + rw + 30].forEach((ex, i) => {
        ctx.beginPath();
        ctx.moveTo(i ? rx + rw - 10 : rx + 10, y + 20);
        ctx.lineTo(ex, y + 20);
        ctx.lineTo(ex + (i ? -22 : 22), y + 20 + rh / 2);
        ctx.lineTo(ex, y + 20 + rh);
        ctx.lineTo(i ? rx + rw - 10 : rx + 10, y + 20 + rh);
        ctx.fill();
      });
      roundRect(ctx, rx, y, rw, rh, 12);
      ctx.fillStyle = '#FBF6EA';
      ctx.fill();
      ctx.restore();
      const ta = ease.outCubic(seg(t, 4.8, 0.6)) * (1 - out);
      const mcx = rx + rw / 2;
      paragraph(ctx, `“${v.message}”`, mcx, y + 22, rw - 60, rh * 0.55, { max: vert ? 44 : 34, weight: 400, family: SERIF, color: '#2A2A2A', align: 'center', alpha: ta, lineH: 1.1 });
      text(ctx, v.from, mcx, y + rh - (vert ? 40 : 30), { size: fitSize(ctx, v.from, rw - 60, vert ? 30 : 24, 700), weight: 700, color: mix(accent, '#000000', 0.3), alpha: ta });
    }

    // Finale.
    capToss(ctx, w, h, t, endAt - 0.2, 21, sq ? 8 : 11, capColor, accent);
    if (out > 0) {
      const fp = ease.outBack(seg(t, endAt + 0.2, 0.7));
      const fx = sq ? tx + tw / 2 : w / 2;
      ctx.save();
      ctx.translate(fx, y + (vert ? 110 : 80));
      ctx.scale(Math.max(0, fp), Math.max(0, fp));
      text(ctx, v.closing, 0, 0, { size: fitSize(ctx, v.closing, tw, vert ? 110 : 80, 400, SERIF), weight: 400, family: SERIF, color: accent });
      ctx.restore();
    }
  },
};
