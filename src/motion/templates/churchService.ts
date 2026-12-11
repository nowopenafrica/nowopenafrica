import { type MotionTemplate, SERIF, ease, fitSize, fitWrapped, onColor, rgba, rng, seg, text } from '../engine.ts';

// Light rays turning slowly behind a serif title, with rising embers.
export const churchService: MotionTemplate = {
  id: 'church-programme-flyer',
  name: 'Church Programme Flyer',
  description: 'Slow light rays and rising embers behind your programme title, theme scripture and service details. For crusades, vigils, Sunday services and conventions.',
  deliverableId: 'social.animated-flyers-and-posters.animated-church-flyer',
  alsoFits: [
    'faith.church-and-ministry.church-service-opener',
    'faith.church-and-ministry.sermon-title-animation',
  ],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  fps: 30,
  duration: 12,
  loop: false,
  posterTime: 7,
  fields: [
    { key: 'church', label: 'Church or ministry', type: 'text', default: 'Grace Assembly International', maxLength: 50 },
    { key: 'presents', label: 'Small line above the title', type: 'text', default: 'presents', maxLength: 30 },
    { key: 'title', label: 'Programme title', type: 'text', default: 'Night of Glory', maxLength: 40 },
    { key: 'theme', label: 'Theme or scripture', type: 'text', default: '“Arise, shine; for your light has come” — Isaiah 60:1', maxLength: 90 },
    { key: 'date', label: 'Date and time', type: 'text', default: 'Friday 27 June · 9pm till dawn', maxLength: 50 },
    { key: 'venue', label: 'Venue', type: 'text', default: 'Main Auditorium, Ikeja', maxLength: 50 },
    { key: 'minister', label: 'Minister(s)', type: 'text', default: 'Ministering: Pastor A. Okoro', maxLength: 60 },
    { key: 'accent', label: 'Light colour', type: 'color', default: '#F5C542' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#140A2E' },
  ],
  render({ ctx, w, h, t, v }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Light rays from above the title.
    const lp = ease.outCubic(seg(t, 0, 2.5));
    ctx.save();
    ctx.translate(w / 2, 300);
    ctx.rotate(t * 0.05);
    for (let i = 0; i < 18; i++) {
      ctx.rotate((Math.PI * 2) / 18);
      const g = ctx.createLinearGradient(0, 0, 0, 1100);
      g.addColorStop(0, rgba(accent, 0.22 * lp));
      g.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(-70, 1100);
      ctx.lineTo(70, 1100);
      ctx.lineTo(8, 0);
      ctx.fill();
    }
    ctx.restore();
    const glow = ctx.createRadialGradient(w / 2, 300, 10, w / 2, 300, 420);
    glow.addColorStop(0, rgba(accent, 0.5 * lp));
    glow.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Rising embers.
    const r = rng(7);
    for (let i = 0; i < 40; i++) {
      const x0 = r() * w;
      const speed = 30 + r() * 60;
      const y = h - ((t * speed + r() * h) % (h + 40));
      const x = x0 + Math.sin(t + i) * 12;
      ctx.fillStyle = rgba(accent, 0.25 + r() * 0.5);
      ctx.beginPath();
      ctx.arc(x, y, 2 + r() * 4, 0, Math.PI * 2);
      ctx.fill();
    }

    const cx = w / 2;
    const fade = (s: number) => ease.outCubic(seg(t, s, 1));
    text(ctx, v.church.toUpperCase(), cx, 130, { size: fitSize(ctx, v.church.toUpperCase(), w * 0.84, 36, 700), color: ink, alpha: fade(0.6) * 0.85, spacing: 4 });
    text(ctx, v.presents, cx, 230, { size: 40, weight: 400, family: SERIF, color: accent, alpha: fade(1.2) });

    // Title widens its letter spacing as it fades in.
    const tp = fade(1.8);
    const { size: ts, lines } = fitWrapped(ctx, v.title, w * 0.84, 330, 150, 700, SERIF, 1.05);
    lines.forEach((ln, i) => {
      const y = 330 + ts * 0.55 + i * ts * 1.05;
      text(ctx, ln, cx, y + (1 - tp) * 30, { size: ts, weight: 700, family: SERIF, color: ink, alpha: tp, spacing: (1 - tp) * 30 });
    });
    const after = 330 + lines.length * ts * 1.05 + 40;

    const dv = ease.inOutCubic(seg(t, 3.0, 1));
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 160 * dv, after, 320 * dv, 3);
    ctx.beginPath();
    ctx.arc(cx, after + 1.5, 8 * dv, 0, Math.PI * 2);
    ctx.fill();

    const th = fitWrapped(ctx, v.theme, w * 0.78, 130, 44, 400, SERIF, 1.25);
    th.lines.forEach((ln, i) =>
      text(ctx, ln, cx, after + 70 + i * th.size * 1.25, { size: th.size, weight: 400, family: SERIF, color: ink, alpha: fade(3.6) * 0.9 }),
    );

    text(ctx, v.date, cx, 1030, { size: fitSize(ctx, v.date, w * 0.84, 52, 800), weight: 800, color: accent, alpha: fade(4.6) });
    text(ctx, v.venue, cx, 1100, { size: fitSize(ctx, v.venue, w * 0.84, 40, 500), weight: 500, color: ink, alpha: fade(5.0) * 0.85 });
    text(ctx, v.minister, cx, 1220, { size: fitSize(ctx, v.minister, w * 0.84, 38, 600), weight: 600, color: ink, alpha: fade(5.6) * 0.9 });
  },
};
