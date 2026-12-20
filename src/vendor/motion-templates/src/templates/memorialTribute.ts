import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, onColor, rgba, rng, seg, text } from '../engine.ts';
import { type Box, lines, paragraph } from './videoKit.ts';
import { parts, safeArea } from './adKit.ts';

// Memorial tribute: a calm, slow announcement. The photo fades up in an oval
// frame with a thin gold line drawing round it, soft light drifts upward,
// then the name, the years, a tribute line and the funeral arrangements one
// by one, and the family's name. No fast movement anywhere.
// Portrait, vertical story and landscape.

/** An oval path centred on b. */
function oval(ctx: CanvasRenderingContext2D, b: Box) {
  ctx.beginPath();
  ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
}

export const memorialTribute: MotionTemplate = {
  id: 'memorial-tribute',
  name: 'Memorial Tribute',
  description: 'A calm, slow announcement: the photo fades up in an oval frame as a thin gold line draws round it, soft light drifts upward, then the name, the years, a tribute line, the funeral arrangements and the family’s name, one by one. For funeral announcements, celebrations of life and memorial services. Portrait, vertical story and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'events.entertainment-and-celebrations.memorial-and-funeral-announcement-animation',
  alsoFits: ['photo.slideshows-and-montages.funeral-and-memorial-tribute-slideshow'],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 14,
  fields: [
    { key: 'photo', label: 'Photo', type: 'image' },
    { key: 'kicker', label: 'Heading', type: 'text', default: 'Celebration of Life', maxLength: 40 },
    { key: 'name', label: 'Full name', type: 'text', default: 'Chief Emmanuel Adebayo Okonkwo', maxLength: 50 },
    { key: 'years', label: 'Years', type: 'text', default: '1941 – 2026', maxLength: 30 },
    { key: 'tribute', label: 'Tribute line', type: 'text', default: 'A life of love, faith and service', maxLength: 70 },
    {
      key: 'arrangements',
      label: 'Arrangements (one per line, "Event — date and place", up to 3)',
      type: 'longtext',
      default: 'Service of songs — Thursday 8 January, 5pm, St Paul’s Cathedral, Awka\nFuneral service — Friday 9 January, 10am, same venue\nReception — family compound, Nnewi',
      maxLength: 320,
    },
    { key: 'family', label: 'From', type: 'text', default: 'With love, the Okonkwo family', maxLength: 60 },
    { key: 'accent', label: 'Line colour', type: 'color', default: '#C9A227' },
    { key: 'background', label: 'Background', type: 'color', default: '#1B1F2A' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const port = shape === 'portrait';
    const arr = lines(v.arrangements, 3).map(parts);
    const r = rng(3);
    // Timing scales with the chosen length, so longer versions are slower, not emptier.
    const k = d / 20;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const vg = ctx.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, Math.max(w, h) * 0.8);
    vg.addColorStop(0, rgba(ink, 0.06));
    vg.addColorStop(1, rgba(ink, 0));
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    // Soft light rising slowly.
    for (let i = 0; i < 40; i++) {
      const x = r() * w;
      const sp = 12 + r() * 18;
      const y = h - (((t * sp) + r() * h) % (h + 40));
      const a = 0.08 + r() * 0.12;
      const rad = 2 + r() * 4;
      ctx.beginPath();
      ctx.arc(x + Math.sin(t * 0.3 + i) * 10, y, rad, 0, Math.PI * 2);
      ctx.fillStyle = rgba(accent, a * ease.outCubic(seg(t, 0, 3)));
      ctx.fill();
    }

    // Photo in an oval with a line drawing round it.
    const ob: Box = land ? { x: 180, y: 150, w: 520, h: 680 } : shape === 'vertical' ? { x: w / 2 - 180, y: S.y + 10, w: 360, h: 440 } : { x: w / 2 - 170, y: S.y + 30, w: 340, h: 420 };
    const pp = ease.inOutCubic(seg(t, 0.4 * k, 2.2 * k));
    ctx.save();
    oval(ctx, ob);
    ctx.clip();
    ctx.globalAlpha = pp;
    if (img.photo) {
      cover(ctx, img.photo, ob.x, ob.y, ob.w, ob.h, 1.06 - 0.06 * seg(t, 0, d));
    } else {
      ctx.fillStyle = rgba(ink, 0.1);
      ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
      ctx.fillStyle = rgba(ink, 0.25);
      ctx.beginPath();
      ctx.arc(ob.x + ob.w / 2, ob.y + ob.h * 0.4, ob.w * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(ob.x + ob.w / 2, ob.y + ob.h * 0.95, ob.w * 0.38, ob.h * 0.3, 0, Math.PI, 0);
      ctx.fill();
    }
    ctx.restore();
    const lp = ease.inOutCubic(seg(t, 0.8 * k, 2.6 * k));
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(ob.x + ob.w / 2, ob.y + ob.h / 2, ob.w / 2 + 14, ob.h / 2 + 14, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lp);
    ctx.stroke();
    ctx.restore();

    // Text, one element at a time.
    const tx = land ? 1290 : w / 2;
    const tw = land ? 900 : S.w;
    let y = land ? 150 : ob.y + ob.h + (shape === 'vertical' ? 60 : 44);
    const show = (at: number) => ease.inOutCubic(seg(t, at * k, 1.4 * k));
    text(ctx, v.kicker.toUpperCase(), tx, y, { size: fitSize(ctx, v.kicker.toUpperCase(), tw, land ? 34 : 30, 600), weight: 600, color: accent, alpha: show(2.6), spacing: 5 });
    y += land ? 50 : 40;
    const nm = paragraph(ctx, v.name, tx, y, tw, land ? 220 : shape === 'vertical' ? 200 : 140, { max: land ? 76 : shape === 'vertical' ? 74 : 60, weight: 400, family: SERIF, color: ink, align: 'center', alpha: show(3.4), lineH: 1.08 });
    y += nm.height + (land ? 40 : 34);
    text(ctx, v.years, tx, y, { size: fitSize(ctx, v.years, tw, land ? 46 : 40, 400, SERIF), weight: 400, family: SERIF, color: accent, alpha: show(4.4) });
    y += land ? 64 : 54;
    const tr = paragraph(ctx, `“${v.tribute}”`, tx, y, tw, 110, { max: land ? 38 : port ? 34 : 40, weight: 400, family: SERIF, color: ink, align: 'center', alpha: show(5.4) * 0.85, lineH: 1.15 });
    y += tr.height + (land ? 50 : 36);
    // A short divider.
    const dp = show(6.6);
    ctx.save();
    ctx.globalAlpha = dp;
    ctx.fillStyle = accent;
    ctx.fillRect(tx - 60 * dp, y, 120 * dp, 2);
    ctx.restore();
    y += land ? 44 : 34;
    arr.forEach(([what = '', when = ''], i) => {
      const a = show(7.4 + i * 1.6);
      text(ctx, what, tx, y, { size: fitSize(ctx, what, tw, land ? 36 : port ? 32 : 38, 700), weight: 700, color: ink, alpha: a });
      const wp = paragraph(ctx, when, tx, y + (land ? 28 : port ? 26 : 30), tw, port ? 60 : 80, { max: land ? 30 : port ? 27 : 32, weight: 400, color: ink, align: 'center', alpha: a * 0.8, lineH: 1.15 });
      y += (land ? 28 : port ? 26 : 30) + wp.height + (land ? 30 : port ? 16 : 22);
    });
    text(ctx, v.family, tx, Math.min(y + 30, (land ? 1000 : S.y + S.h) - 10), { size: fitSize(ctx, v.family, tw, land ? 34 : 30, 400, SERIF), weight: 400, family: SERIF, color: accent, alpha: show(7.4 + arr.length * 1.6 + 0.6) });
  },
};
