import { type MotionTemplate, SIZE, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, personCircle, safeArea } from './adKit.ts';

// Meet the doctor: a heartbeat line draws across the frame and becomes the
// ring around the doctor's photo, then the name, specialty, qualifications
// ticking in, clinic days, and the booking button. Vertical story, portrait
// and square.

/** Height of a heartbeat trace at u (0..1 across one beat), in -1..1. */
const ecg = (u: number) => {
  if (u < 0.36 || u > 0.64) return 0;
  const z = (u - 0.36) / 0.28;
  if (z < 0.15) return -z / 0.15 * 0.25;
  if (z < 0.35) return -0.25 + ((z - 0.15) / 0.2) * 1.25;
  if (z < 0.55) return 1 - ((z - 0.35) / 0.2) * 1.8;
  if (z < 0.75) return -0.8 + ((z - 0.55) / 0.2) * 0.8;
  return 0;
};

export const doctorProfile: MotionTemplate = {
  id: 'meet-the-doctor',
  name: 'Meet the Doctor',
  description: 'A heartbeat line draws across the frame and becomes the ring around your doctor’s photo, then their name, specialty and qualifications tick in, with clinic days and a booking button. For clinics and hospitals introducing doctors, dentists, nurses and therapists. Vertical story, portrait and square. Choose 10, 15 or 20 seconds.',
  deliverableId: 'social.instagram.stories.brand-introduction-story',
  alsoFits: [],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 6,
  fields: [
    { key: 'photo', label: 'Doctor’s photo', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'kicker', label: 'Small line at the top', type: 'text', default: 'Meet our specialist', maxLength: 30 },
    { key: 'name', label: 'Name', type: 'text', default: 'Dr. Amaka Eze', maxLength: 36 },
    { key: 'role', label: 'Specialty', type: 'text', default: 'Consultant Paediatrician', maxLength: 40 },
    {
      key: 'credentials',
      label: 'Qualifications and experience (one per line, up to 3)',
      type: 'longtext',
      default: 'MBBS, FWACP (Paediatrics)\n12 years caring for children\nSpeaks English, Igbo and Pidgin',
      maxLength: 160,
      help: 'Use the doctor’s real, registered qualifications.',
    },
    { key: 'days', label: 'Clinic days', type: 'text', default: 'Tuesdays and Thursdays, 9am – 2pm', maxLength: 50 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a consultation', maxLength: 30 },
    { key: 'brand', label: 'Clinic name', type: 'text', default: 'Riverside Family Clinic', maxLength: 40 },
    { key: 'contact', label: 'Phone or address', type: 'text', default: '0803 000 0001', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#2BB3A3' },
    { key: 'background', label: 'Background', type: 'color', default: '#0F2A35' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const creds = lines(v.credentials, 3);
    const endAt = d - 2.8;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Faint grid, like monitor paper.
    ctx.strokeStyle = rgba(accent, 0.07);
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 54) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 54) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Photo circle.
    const r = vert ? 270 : sq ? 210 : 220;
    const cx = sq ? S.x + r + 10 : w / 2;
    const cy = vert ? S.y + r + 40 : sq ? h / 2 - 40 : S.y + r + 20;

    // Heartbeat: draws left to right through the circle's centre line, then
    // folds into the ring.
    const dp = seg(t, 0, 1.3);
    const ring = ease.inOutCubic(seg(t, 1.1, 0.8));
    if (ring < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - ring;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      ctx.shadowColor = accent;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      const end = w * dp;
      for (let x = 0; x <= end; x += 3) {
        const u = ((x - cx) / (r * 1.6) + 0.5);
        const y = cy - (u >= 0 && u <= 1 ? ecg(u) : 0) * r * 0.7;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }
    const pp = ease.outBack(seg(t, 1.1, 0.8));
    if (pp > 0) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pp, pp);
      personCircle(ctx, img.photo, 0, 0, r, mix(accent, bg, 0.3), accent, 10);
      ctx.restore();
      // Ring sweep.
      ctx.save();
      ctx.strokeStyle = rgba(accent, 0.45);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ring);
      ctx.stroke();
      ctx.restore();
    }

    // Text block.
    const tx = sq ? cx + r + 60 : w / 2;
    const tw = sq ? S.x + S.w - tx : S.w;
    const al: 'left' | 'center' = sq ? 'left' : 'center';
    let y = sq ? S.y + 60 : cy + r + (vert ? 90 : 70);
    const toEnd = ease.inOutCubic(seg(t, endAt, 0.5));
    const kp = ease.outCubic(seg(t, 1.6, 0.6)) * (1 - toEnd);
    text(ctx, v.kicker.toUpperCase(), tx, y, { size: fitSize(ctx, v.kicker.toUpperCase(), tw, vert ? 32 : 26, 800), weight: 800, color: accent, align: al, alpha: kp, spacing: 4 });
    y += vert ? 80 : 60;
    const np = ease.outCubic(seg(t, 1.9, 0.6)) * (1 - toEnd);
    const nameP = paragraph(ctx, v.name, tx, y - (vert ? 36 : 28) + (1 - np) * 20, tw, vert ? 170 : sq ? 150 : 80, { max: vert ? 84 : sq ? 62 : 64, weight: 900, color: ink, align: al, alpha: np, lineH: 1.02 });
    y += nameP.height + (vert ? 10 : 4);
    const rp = ease.outCubic(seg(t, 2.2, 0.6)) * (1 - toEnd);
    text(ctx, v.role, tx, y + 10, { size: fitSize(ctx, v.role, tw, vert ? 44 : 34, 500), weight: 500, color: rgba(ink, 0.85), align: al, alpha: rp });
    y += vert ? 90 : 66;

    // Qualifications, each ticking in.
    const lh = vert ? 70 : sq ? 56 : 50;
    const fs = vert ? 34 : sq ? 27 : 26;
    creds.forEach((c, i) => {
      const p = ease.outCubic(seg(t, 2.8 + i * 0.45, 0.5)) * (1 - toEnd);
      if (p <= 0) return;
      ctx.font = font(fs, 600);
      const size = fitSize(ctx, c, tw - 70, fs, 600);
      ctx.font = font(size, 600);
      const cw = Math.min(tw - 70, ctx.measureText(c).width);
      const left = sq ? tx : tx - (cw + 56) / 2;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.beginPath();
      ctx.arc(left + 18, y + i * lh, 18, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      drawIcon(ctx, 'check', left + 18, y + i * lh, 20, onColor(accent));
      text(ctx, c, left + 56, y + i * lh, { size, weight: 600, color: ink, align: 'left' });
      ctx.restore();
    });
    y += creds.length * lh + (vert ? 40 : 20);

    // Clinic days.
    const dpp = ease.outCubic(seg(t, 2.9 + creds.length * 0.45, 0.5)) * (1 - toEnd);
    if (dpp > 0 && v.days) {
      const dfs = vert ? 34 : 26;
      const size = fitSize(ctx, v.days, tw - 120, dfs, 700);
      ctx.font = font(size, 700);
      const pw = Math.min(tw, ctx.measureText(v.days).width + 110);
      const left = sq ? tx : tx - pw / 2;
      const ph = vert ? 76 : 60;
      ctx.save();
      ctx.globalAlpha = dpp;
      roundRect(ctx, left, y - ph / 2, pw, ph, ph / 2);
      ctx.fillStyle = rgba(accent, 0.16);
      ctx.fill();
      drawIcon(ctx, 'calendar', left + 42, y, ph * 0.45, accent);
      text(ctx, v.days, left + 76, y, { size, weight: 700, color: ink, align: 'left' });
      ctx.restore();
    }

    // Closing: the booking button and clinic.
    const ep = ease.outBack(seg(t, endAt + 0.2, 0.6));
    const ey = sq ? h / 2 + 40 : vert ? cy + r + 220 : cy + r + 170;
    const ex = sq ? tx : w / 2;
    if (ep > 0) {
      brandMark(ctx, img.logo, v.brand, ex, ey - (vert ? 110 : 100), tw, vert ? 64 : 52, ink, al, Math.min(1, ep));
      ctaPill(ctx, v.cta, ex, ey + 30, tw, accent, ep, { align: al, size: vert ? 46 : 36, height: vert ? 110 : 86 });
      paragraph(ctx, v.contact, ex, ey + (vert ? 130 : 100), tw, 100, { max: vert ? 40 : 30, weight: 600, color: rgba(ink, 0.85), align: al, alpha: ease.outCubic(seg(t, endAt + 0.6, 0.5)) });
    }
  },
};
