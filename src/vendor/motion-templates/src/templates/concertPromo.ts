import { type MotionTemplate, SIZE, ease, fitSize, font, footage, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, clipFields, lines, paragraph, scrimBottom } from './videoKit.ts';
import { ctaPill, safeArea } from './adKit.ts';

// Concert and music event promo: your performance footage pulsing to a beat,
// the headliner in huge type with a colour-split glitch on each beat, the
// supporting acts stacked under it, then the date and a ticket stub.
// Vertical story and portrait.

export const concertPromo: MotionTemplate = {
  id: 'concert-promo',
  name: 'Concert & Music Event Promo',
  description: 'Your performance footage pulsing to a beat, the headliner in huge type with a colour-split flicker on each beat, the supporting acts stacked under it, then the date, venue and a ticket stub with the price. For concerts, parties, festivals and worship nights. Vertical story and portrait. Choose 10, 15 or 20 seconds.',
  deliverableId: 'events.entertainment-and-celebrations.concert-promotion',
  alsoFits: ['events.entertainment-and-celebrations.music-event-promotion', 'events.entertainment-and-celebrations.festival-announcement', 'faith.worship-and-live-presentation.worship-night-opener'],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 9.25,
  fields: [
    ...clipFields('Performance footage'),
    { key: 'title', label: 'Event name', type: 'text', default: 'AFROBEATS NIGHT', maxLength: 30 },
    { key: 'headliner', label: 'Headliner', type: 'text', default: 'ADA BLAQ', maxLength: 24 },
    { key: 'acts', label: 'Supporting acts (one per line, up to 4)', type: 'longtext', default: 'DJ Kemi\nThe Lagos Horns\nMC Tobi\nSpecial guests', maxLength: 160 },
    { key: 'date', label: 'Date and time', type: 'text', default: 'FRI 27 DEC · 8PM', maxLength: 30 },
    { key: 'venue', label: 'Venue', type: 'text', default: 'Eko Convention Centre, Lagos', maxLength: 50 },
    { key: 'tickets', label: 'Ticket price', type: 'text', default: 'Tickets from ₦15,000', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Get tickets', maxLength: 24 },
    { key: 'contact', label: 'Where to buy', type: 'text', default: 'tix.africa/afrobeatsnight', maxLength: 50 },
    { key: 'bpm', label: 'Pulse speed', type: 'select', default: '120 bpm', options: ['90 bpm', '100 bpm', '120 bpm', '128 bpm'], help: 'Match it roughly to your clip’s music.' },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF2E88' },
    { key: 'second', label: 'Second colour', type: 'color', default: '#00E5FF' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, second } = v;
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const beat = 60 / (parseInt(v.bpm, 10) || 120);
    const bt = (t % beat) / beat;
    const kick = Math.pow(1 - bt, 4);
    const acts = lines(v.acts, 4);
    const infoAt = d * 0.55;
    const ticketAt = d - 4;

    // Footage, punching in on every beat.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.08 + 0.03 * kick);
    ctx.fillStyle = 'rgba(8,4,20,0.45)';
    ctx.fillRect(0, 0, w, h);
    // Coloured light from the sides on the beat.
    for (const [x, c] of [[0, accent], [w, second]] as const) {
      const g = ctx.createRadialGradient(x, h * 0.4, 0, x, h * 0.4, w * 0.9);
      g.addColorStop(0, rgba(c, 0.25 + 0.25 * kick));
      g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    scrimBottom(ctx, w, h, 0.5, 0.75);

    // Event name at the top.
    const tp = ease.outCubic(seg(t, 0.2, 0.5));
    text(ctx, v.title, w / 2, S.y + 30, { size: fitSize(ctx, v.title, S.w, 54, 900), weight: 900, color: '#FFFFFF', alpha: tp, spacing: 8 });

    // Headliner: huge, with a colour split that jumps on the beat.
    const hp = ease.outExpo(seg(t, 0.5, 0.8));
    const hs = fitSize(ctx, v.headliner, S.w - 40, vert ? 230 : 190, 900);
    const hy = S.y + (vert ? 260 : 220);
    const split = (4 + 12 * kick) * hp;
    ctx.save();
    ctx.translate(w / 2, hy);
    ctx.scale(0.6 + 0.4 * hp + 0.02 * kick, 0.6 + 0.4 * hp + 0.02 * kick);
    ctx.font = font(hs, 900);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = Math.min(1, hp * 1.5);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = accent;
    ctx.fillText(v.headliner, -split, 0);
    ctx.fillStyle = second;
    ctx.fillText(v.headliner, split, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(v.headliner, 0, 0);
    ctx.restore();

    // Supporting acts, stacked; they make way when the ticket arrives.
    const kp = ease.outBack(seg(t, ticketAt, 0.7));
    const away = ease.inOutCubic(seg(t, ticketAt - 0.2, 0.6));
    const actsTop = hy + hs * 0.7 + 30;
    let ay = actsTop;
    acts.forEach((a, i) => {
      const p = ease.outCubic(seg(t, 1.2 + i * 0.25, 0.5)) * (1 - away);
      const as = fitSize(ctx, a.toUpperCase(), S.w, vert ? 64 : 52, 800);
      text(ctx, a.toUpperCase(), w / 2 + (1 - p) * (i % 2 ? 60 : -60), ay, { size: as, weight: 800, color: i % 2 ? second : '#FFFFFF', alpha: p, spacing: 3 });
      ay += as * 1.25;
    });

    // Date and venue strip.
    const ip = ease.outCubic(seg(t, infoAt, 0.5));
    if (ip > 0) {
      const sy = ay + 40 + (actsTop - ay) * away;
      ctx.save();
      ctx.globalAlpha = ip;
      ctx.fillStyle = accent;
      const sw = S.w * ip;
      ctx.fillRect(w / 2 - sw / 2, sy, sw, 6);
      ctx.restore();
      text(ctx, v.date, w / 2, sy + 70, { size: fitSize(ctx, v.date, S.w, vert ? 76 : 62, 900), weight: 900, color: '#FFFFFF', alpha: ip });
      paragraph(ctx, v.venue, w / 2, sy + 124, S.w, 90, { max: 40, weight: 600, color: '#FFFFFF', align: 'center', alpha: ip * 0.9 });
    }

    // Ticket stub slides up with the price and button.
    if (kp > 0) {
      const tw = Math.min(S.w, 760);
      const th = vert ? 300 : 260;
      const b: Box = { x: w / 2 - tw / 2, y: S.y + S.h - th + (1 - kp) * 400, w: tw, h: th };
      ctx.save();
      ctx.globalAlpha = Math.min(1, kp);
      // The stub with a notch punched in each side: clip to the stub, then
      // fill even-odd so the notch circles stay open.
      ctx.save();
      ctx.beginPath();
      ctx.rect(b.x, b.y, b.w, b.h);
      ctx.clip();
      roundRect(ctx, b.x, b.y, b.w, b.h, 24);
      for (const nx of [b.x, b.x + b.w]) {
        ctx.moveTo(nx + 26, b.y + b.h * 0.62);
        ctx.arc(nx, b.y + b.h * 0.62, 26, 0, Math.PI * 2);
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fill('evenodd');
      ctx.restore();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.setLineDash([12, 10]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(b.x + 40, b.y + b.h * 0.62);
      ctx.lineTo(b.x + b.w - 40, b.y + b.h * 0.62);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      text(ctx, v.tickets, w / 2, b.y + b.h * 0.3, { size: fitSize(ctx, v.tickets, b.w - 80, 54, 900), weight: 900, color: '#111111', alpha: Math.min(1, kp) });
      ctaPill(ctx, v.cta, w / 2 - b.w / 2 + 40, b.y + b.h * 0.82, b.w * 0.45, accent, Math.min(1, kp), { height: 72, size: 34 });
      text(ctx, v.contact, b.x + b.w - 40, b.y + b.h * 0.82, { size: fitSize(ctx, v.contact, b.w * 0.45, 28, 700), weight: 700, color: '#333333', align: 'right', alpha: Math.min(1, kp) });
    }
  },
};
