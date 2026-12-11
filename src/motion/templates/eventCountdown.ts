import { type MotionTemplate, ease, fitSize, onColor, rgba, roundRect, seg, text, lerp } from '../engine.ts';

// Digits roll down to "N days to go" inside spinning rings, then the event
// details stack in underneath.
export const eventCountdown: MotionTemplate = {
  id: 'event-countdown-story',
  name: 'Event Countdown Story',
  description: 'Numbers roll down to "7 days to go" inside spinning rings, then the event name, date and venue stack in. For concerts, launches, conferences and owambe.',
  deliverableId: 'social.instagram.stories.countdown-story',
  alsoFits: [
    'events.event-promotion.event-countdown',
    'social.instagram.stories.event-announcement-story',
    'social.instagram.stories.event-reminder-story',
  ],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  fps: 30,
  duration: 9,
  loop: false,
  posterTime: 6,
  fields: [
    { key: 'days', label: 'Number', type: 'text', default: '7', maxLength: 3, help: 'Digits only, e.g. 3' },
    { key: 'unit', label: 'Words under the number', type: 'text', default: 'DAYS TO GO', maxLength: 20 },
    { key: 'event', label: 'Event name', type: 'text', default: 'Accra Food Festival', maxLength: 40 },
    { key: 'date', label: 'Date and time', type: 'text', default: 'Saturday 21 June · 12pm till late', maxLength: 50 },
    { key: 'venue', label: 'Venue', type: 'text', default: 'Independence Square, Accra', maxLength: 50 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Tickets: link in bio', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#22D3A6' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#0B1B2B' },
  ],
  render({ ctx, w, h, t, v }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Dotted grid backdrop.
    ctx.fillStyle = rgba(ink, 0.07);
    for (let y = 40; y < h; y += 60) for (let x = 30; x < w; x += 60) ctx.fillRect(x, y, 4, 4);

    const cx = w / 2;
    const cy = 700;
    // Rings.
    const rp = ease.outCubic(seg(t, 0, 1.2));
    for (let i = 0; i < 3; i++) {
      const r = 300 + i * 46;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * (i % 2 ? -0.6 : 0.4) + i);
      ctx.strokeStyle = rgba(accent, 0.9 - i * 0.28);
      ctx.lineWidth = 14 - i * 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2 * rp * (0.75 - i * 0.12));
      ctx.stroke();
      ctx.restore();
    }

    // Rolling number: counts down from target + 5 to the target.
    const target = parseInt(v.days, 10);
    const ok = Number.isFinite(target);
    const roll = ease.outCubic(seg(t, 0.4, 2.4));
    const start = ok ? target + 5 : 0;
    const exact = ok ? lerp(start, target, roll) : 0;
    const cur = ok ? Math.ceil(exact - 1e-6) : 0;
    const frac = ok ? cur - exact : 0; // 0..1 how far the next digit has slid in
    const size = fitSize(ctx, ok ? String(start) : v.days, 460, 340, 900);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 280, 0, Math.PI * 2);
    ctx.clip();
    if (ok) {
      text(ctx, String(cur), cx, cy + frac * size, { size, weight: 900, color: ink, alpha: seg(t, 0.3, 0.3) });
      if (frac > 0.001) text(ctx, String(cur - 1), cx, cy - (1 - frac) * size, { size, weight: 900, color: ink });
    } else {
      text(ctx, v.days, cx, cy, { size, weight: 900, color: ink, alpha: seg(t, 0.3, 0.3) });
    }
    ctx.restore();

    // Landing flash.
    const flash = seg(t, 2.8, 0.5);
    if (flash > 0 && flash < 1) {
      ctx.strokeStyle = rgba(accent, 1 - flash);
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, 300 + flash * 200, 0, Math.PI * 2);
      ctx.stroke();
    }

    const up = (start: number, y: number) => ({ p: ease.outCubic(seg(t, start, 0.6)), y });
    const u = up(2.9, 1100);
    text(ctx, v.unit, cx, u.y + (1 - u.p) * 40, { size: fitSize(ctx, v.unit, w * 0.84, 96, 900), weight: 900, color: accent, alpha: u.p, spacing: 6 });

    const e = up(3.5, 1250);
    text(ctx, v.event, cx, e.y + (1 - e.p) * 40, { size: fitSize(ctx, v.event, w * 0.86, 76, 800), weight: 800, color: ink, alpha: e.p });
    const d = up(3.9, 1350);
    text(ctx, v.date, cx, d.y + (1 - d.p) * 40, { size: fitSize(ctx, v.date, w * 0.84, 46, 600), weight: 600, color: ink, alpha: d.p * 0.9 });
    const vn = up(4.2, 1420);
    text(ctx, v.venue, cx, vn.y + (1 - vn.p) * 40, { size: fitSize(ctx, v.venue, w * 0.84, 42, 500), weight: 500, color: ink, alpha: vn.p * 0.75 });

    const cp = ease.outBack(seg(t, 4.8, 0.6));
    if (cp > 0) {
      const cs = fitSize(ctx, v.cta, 600, 46, 800);
      ctx.save();
      ctx.translate(cx, 1560);
      ctx.scale(cp, cp);
      roundRect(ctx, -330, -52, 660, 104, 52);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.stroke();
      text(ctx, v.cta, 0, 2, { size: cs, weight: 800, color: accent });
      ctx.restore();
    }
  },
};
