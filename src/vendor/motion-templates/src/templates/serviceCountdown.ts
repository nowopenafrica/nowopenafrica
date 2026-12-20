import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, lines } from './videoKit.ts';
import { clock } from './adKit.ts';

// Service countdown for the stage screen: a large clock that counts down the
// length of the video itself (start it so it ends when the service begins),
// a ring that empties with it, a welcome line, and your announcements
// rotating in a band at the bottom. Landscape stage screen.

export const serviceCountdown: MotionTemplate = {
  id: 'service-countdown',
  name: 'Service Countdown',
  description: 'For the stage screen before the service: a large clock counting down the length of the video (start it so it ends when the service begins), a ring that empties with it, a welcome line and your announcements rotating at the bottom. Landscape stage screen. Choose 1, 5 or 10 minutes.',
  deliverableId: 'faith.church-and-ministry.sunday-service-countdown',
  alsoFits: ['events.stage-and-led-screen-content.stage-countdown', 'events.conference-and-exhibition.conference-countdown', 'faith.worship-and-live-presentation.prayer-countdown'],
  specId: 'stage-led-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('stage-led-16x9')],
  fps: 30,
  duration: 300,
  durations: [60, 300, 600],
  loop: false,
  posterTime: 20,
  fields: [
    ...clipFields('Background footage (optional)'),
    { key: 'logo', label: 'Church logo (optional)', type: 'image' },
    { key: 'church', label: 'Church', type: 'text', default: 'Living Faith Church, Kubwa', maxLength: 40 },
    { key: 'heading', label: 'Heading', type: 'text', default: 'Service begins in', maxLength: 30 },
    { key: 'welcome', label: 'Welcome line', type: 'text', default: 'Welcome home. Please find a seat and switch your phone to silent.', maxLength: 90 },
    {
      key: 'announcements',
      label: 'Announcements (one per line, up to 6)',
      type: 'longtext',
      default: 'Youth fellowship — Friday 6pm in the main hall\nNew here? Visit the welcome desk after service\nThanksgiving service — first Sunday of the month\nGive online: livingfaithkubwa.org/give',
      maxLength: 500,
    },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F4A261' },
    { key: 'background', label: 'Background', type: 'color', default: '#14213D' },
  ],
  render({ ctx, w, h, t, d, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const notes = lines(v.announcements, 6);
    const left = d - t;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (img.clip) {
      footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.05);
      ctx.fillStyle = rgba(bg, 0.65);
      ctx.fillRect(0, 0, w, h);
    } else {
      // Slow drifting shapes.
      for (let i = 0; i < 3; i++) {
        const cx = w * (0.5 + 0.4 * Math.sin(t * 0.05 + i * 2));
        const cy = h * (0.45 + 0.3 * Math.cos(t * 0.04 + i * 1.3));
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.45);
        g.addColorStop(0, rgba(accent, 0.14));
        g.addColorStop(1, rgba(accent, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }

    const ip = ease.outCubic(seg(t, 0, 1));
    brandMark(ctx, img.logo, v.church, w / 2, 110, 600, 70, ink, 'center', ip);

    // Ring that empties as time runs out, with the clock inside.
    const cx = w / 2;
    const cy = 470;
    const r = 250;
    ctx.save();
    ctx.globalAlpha = ip;
    ctx.lineWidth = 14;
    ctx.strokeStyle = rgba(ink, 0.12);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.0001, left / d));
    ctx.stroke();
    ctx.restore();
    text(ctx, v.heading.toUpperCase(), cx, cy - 110, { size: fitSize(ctx, v.heading.toUpperCase(), r * 1.5, 34, 700), weight: 700, color: accent, alpha: ip, spacing: 4 });
    // The last ten seconds pulse.
    const pulse = left < 10 ? 1 + 0.06 * Math.pow(1 - (left % 1), 3) : 1;
    ctx.save();
    ctx.translate(cx, cy + 20);
    ctx.scale(pulse, pulse);
    text(ctx, clock(left), 0, 0, { size: 170, weight: 800, color: ink, alpha: ip });
    ctx.restore();

    text(ctx, v.welcome, cx, 800, { size: fitSize(ctx, v.welcome, 1500, 40, 500), weight: 500, color: ink, alpha: ip * 0.85 });

    // Announcements band: one at a time, about 8 seconds each.
    if (notes.length) {
      const per = 8;
      const i = Math.floor(t / per) % notes.length;
      const lt = t % per;
      const p = ease.outCubic(seg(lt, 0, 0.6)) * (1 - ease.inCubic(seg(lt, per - 0.5, 0.5)));
      const bw = 1500;
      roundRect(ctx, cx - bw / 2, 880, bw, 110, 55);
      ctx.fillStyle = rgba(ink, 0.08);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - bw / 2 + 55, 935, 30, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, String(i + 1), cx - bw / 2 + 55, 937, { size: 30, weight: 900, color: onColor(accent) });
      text(ctx, notes[i], cx - bw / 2 + 110 + (1 - p) * 30, 937, { size: fitSize(ctx, notes[i], bw - 160, 40, 700), weight: 700, color: ink, align: 'left', alpha: p });
    }
  },
};
