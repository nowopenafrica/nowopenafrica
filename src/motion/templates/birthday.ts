import { type MotionTemplate, SERIF, cover, ease, fitSize, onColor, rgba, rng, seg, text, lerp } from '../engine.ts';

// Falling confetti, a framed photo and a big age number.
export const birthday: MotionTemplate = {
  id: 'birthday-celebration',
  name: 'Birthday Celebration',
  description: 'Confetti falls around a framed photo while the name and age pop in. For birthday shout-outs from family, friends, churches and teams.',
  deliverableId: 'social.animated-flyers-and-posters.animated-birthday-flyer',
  alsoFits: ['events.entertainment-and-celebrations.birthday-animation'],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  fps: 30,
  duration: 10,
  loop: false,
  posterTime: 6,
  fields: [
    { key: 'greeting', label: 'Greeting', type: 'text', default: 'Happy Birthday', maxLength: 30 },
    { key: 'name', label: 'Name', type: 'text', default: 'Adaeze', maxLength: 30 },
    { key: 'age', label: 'Age or milestone (optional)', type: 'text', default: '30', maxLength: 6 },
    { key: 'message', label: 'Message', type: 'text', default: 'More life, more grace, more joy!', maxLength: 70 },
    { key: 'from', label: 'From', type: 'text', default: 'With love from the family', maxLength: 50 },
    { key: 'photo', label: 'Photo (optional)', type: 'image' },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF4FA3' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#FFF4E6' },
  ],
  render({ ctx, w, h, t, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const colours = [accent, '#FFC531', '#3CC4FF', '#7BD36B'];
    const r = rng(11);
    for (let i = 0; i < 90; i++) {
      const x0 = r() * w;
      const speed = 120 + r() * 180;
      const delay = r() * 2;
      const y = ((t - delay) * speed) % (h + 60) - 30;
      if (t < delay) continue;
      ctx.save();
      ctx.translate(x0 + Math.sin(t * 2 + i) * 30, y);
      ctx.rotate(t * (2 + r() * 3) + i);
      ctx.fillStyle = colours[i % colours.length];
      ctx.fillRect(-7, -4, 14 + r() * 8, 8);
      ctx.restore();
    }

    const cx = w / 2;
    const gp = ease.outBack(seg(t, 0.3, 0.8));
    ctx.save();
    ctx.translate(cx, 150);
    ctx.scale(gp, gp);
    text(ctx, v.greeting, 0, 0, { size: fitSize(ctx, v.greeting, w * 0.84, 96, 700, SERIF), weight: 700, family: SERIF, color: accent });
    ctx.restore();

    // Photo frame (or a big age badge if there is no photo).
    const pp = ease.outBack(seg(t, 1.0, 0.9));
    const pr = 250;
    const py = 560;
    ctx.save();
    ctx.translate(cx, py);
    ctx.scale(pp, pp);
    ctx.rotate(Math.sin(t * 1.2) * 0.02);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, pr + 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, pr, 0, Math.PI * 2);
    ctx.clip();
    if (img.photo) cover(ctx, img.photo, -pr, -pr, pr * 2, pr * 2, lerp(1.15, 1, seg(t, 1, 6)));
    else {
      ctx.fillStyle = bg;
      ctx.fillRect(-pr, -pr, pr * 2, pr * 2);
      text(ctx, v.age || '🎉', 0, 10, { size: fitSize(ctx, v.age || '00', 380, 260, 900), weight: 900, color: accent });
    }
    ctx.restore();
    ctx.restore();

    // Age badge beside the photo.
    if (img.photo && v.age) {
      const ap = ease.outBack(seg(t, 2.0, 0.6));
      ctx.save();
      ctx.translate(cx + 230, py - 190);
      ctx.scale(ap, ap);
      ctx.rotate(0.15);
      ctx.fillStyle = '#FFC531';
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const rad = i % 2 ? 92 : 112;
        const a = (i / 24) * Math.PI * 2;
        ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      text(ctx, v.age, 0, 6, { size: fitSize(ctx, v.age, 150, 90, 900), weight: 900, color: '#111111' });
      ctx.restore();
    }

    const np = ease.outCubic(seg(t, 2.4, 0.7));
    text(ctx, v.name, cx, 935 + (1 - np) * 40, { size: fitSize(ctx, v.name, w * 0.84, 130, 900), weight: 900, color: ink, alpha: np });
    const mp = ease.outCubic(seg(t, 3.2, 0.7));
    text(ctx, v.message, cx, 1060, { size: fitSize(ctx, v.message, w * 0.84, 48, 600), weight: 600, color: ink, alpha: mp * 0.85 });
    const fp = ease.outCubic(seg(t, 3.8, 0.7));
    text(ctx, v.from, cx, 1180, { size: fitSize(ctx, v.from, w * 0.8, 36, 500, SERIF), weight: 500, family: SERIF, color: rgba(ink === '#FFFFFF' ? '#FFFFFF' : '#111111', 0.75), alpha: fp });
  },
};
