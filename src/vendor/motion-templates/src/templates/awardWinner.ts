import { type MotionTemplate, SERIF, SIZE, ease, fitSize, onColor, rgba, rng, seg, text } from '../engine.ts';
import { brandMark, paragraph } from './videoKit.ts';
import { drawIcon, personCircle, safeArea } from './adKit.ts';

// Award winner reveal: the category, a spotlight sweeping the dark while
// "And the winner is" builds suspense, then the winner's photo bursts in with
// gold rays and confetti, their name and what they do. For the screen at the
// ceremony and for the posts after. Landscape stage, portrait and vertical.

export const awardWinner: MotionTemplate = {
  id: 'award-winner',
  name: 'Award Winner Reveal',
  description: 'The award category, a spotlight sweeping the dark while “And the winner is…” builds suspense, then the winner’s photo bursts in with gold rays and confetti, with their name and what they do. For award nights, school prize-givings and staff awards, on the stage screen and on social. Landscape stage screen, portrait and vertical story. Choose 10 or 15 seconds.',
  deliverableId: 'events.stage-and-led-screen-content.award-winner-announcement',
  alsoFits: ['events.entertainment-and-celebrations.award-announcement', 'events.stage-and-led-screen-content.award-ceremony-opener'],
  specId: 'stage-led-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('stage-led-16x9'), SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story')],
  fps: 30,
  duration: 10,
  durations: [10, 15],
  loop: false,
  posterTime: 7.5,
  fields: [
    { key: 'photo', label: 'Winner photo', type: 'image' },
    { key: 'logo', label: 'Event logo (optional)', type: 'image' },
    { key: 'event', label: 'Event', type: 'text', default: 'Lagos SME Awards 2026', maxLength: 40 },
    { key: 'category', label: 'Award category', type: 'text', default: 'Young Entrepreneur of the Year', maxLength: 50 },
    { key: 'suspense', label: 'Build-up line', type: 'text', default: 'And the winner is…', maxLength: 30 },
    { key: 'winner', label: 'Winner', type: 'text', default: 'Chiamaka Eze', maxLength: 36 },
    { key: 'detail', label: 'Line under the name', type: 'text', default: 'Founder, Ọ̀nà Bags', maxLength: 50 },
    { key: 'accent', label: 'Gold colour', type: 'color', default: '#E9C46A' },
    { key: 'background', label: 'Background', type: 'color', default: '#0B0B12' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent: gold, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const revealAt = d * 0.45;
    const r = rng(11);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Before the reveal: a spotlight sweeping across the dark.
    const pre = 1 - ease.inCubic(seg(t, revealAt - 0.3, 0.4));
    if (pre > 0) {
      const sx = w / 2 + Math.sin(t * 1.6) * w * 0.35;
      const g = ctx.createRadialGradient(sx, h * 0.6, 0, sx, h * 0.6, Math.min(w, h) * 0.5);
      g.addColorStop(0, rgba(gold, 0.22 * pre));
      g.addColorStop(1, rgba(gold, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Event and category at the top throughout.
    const tp = ease.outCubic(seg(t, 0.2, 0.7));
    brandMark(ctx, img.logo, v.event, w / 2, S.y + 30, Math.min(S.w, 600), 60, gold, 'center', tp);
    ctx.save();
    ctx.globalAlpha = tp;
    drawIcon(ctx, 'star', w / 2, S.y + 110, 40, gold);
    ctx.restore();
    paragraph(ctx, v.category, w / 2, S.y + 150, land ? 1400 : S.w, land ? 130 : 200, { max: land ? 64 : 70, weight: 400, family: SERIF, color: ink, align: 'center', alpha: tp, lineH: 1.08 });

    // Suspense line, letters appearing one by one.
    if (pre > 0) {
      const chars = Array.from(v.suspense);
      const shown = Math.floor(chars.length * seg(t, 1.6, revealAt - 2.4));
      const s = chars.slice(0, shown).join('');
      text(ctx, s, w / 2, h * (land ? 0.62 : 0.55), { size: fitSize(ctx, v.suspense, S.w, land ? 80 : 76, 700, SERIF), weight: 700, family: SERIF, color: gold, alpha: pre * tp });
    }

    // Reveal.
    const rp = seg(t, revealAt, 1);
    if (rp > 0) {
      const cx = w / 2;
      const cy = land ? h * 0.54 : S.y + S.h * 0.5;
      const rad = land ? 190 : shape === 'vertical' ? 260 : 210;
      // Gold rays turning slowly.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.15);
      const rays = 18;
      for (let i = 0; i < rays; i++) {
        ctx.rotate((Math.PI * 2) / rays);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.max(w, h), -40);
        ctx.lineTo(Math.max(w, h), 40);
        ctx.closePath();
        ctx.fillStyle = rgba(gold, 0.07 * ease.outCubic(rp));
        ctx.fill();
      }
      ctx.restore();
      // A flash at the moment of reveal.
      const flash = 1 - seg(t, revealAt, 0.5);
      if (flash > 0 && flash < 1) {
        ctx.fillStyle = rgba('#FFFFFF', flash * 0.6);
        ctx.fillRect(0, 0, w, h);
      }
      const pp = ease.outBack(rp);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pp, pp);
      personCircle(ctx, img.photo, 0, 0, rad, gold, gold, 12);
      ctx.restore();
      // Confetti falling from the reveal.
      for (let i = 0; i < 90; i++) {
        const sx = r() * w;
        const speed = 200 + r() * 300;
        const life = t - revealAt - r() * 0.4;
        const rot = r() * 6;
        const col = r() < 0.6 ? gold : r() < 0.5 ? '#FFFFFF' : rgba(gold, 0.6);
        if (life <= 0) continue;
        const y = -40 + life * speed;
        if (y > h + 40) continue;
        ctx.save();
        ctx.translate(sx + Math.sin(life * 3 + i) * 30, y);
        ctx.rotate(rot + life * 4);
        ctx.fillStyle = col;
        ctx.fillRect(-7, -3, 14, 6);
        ctx.restore();
      }
      const np = ease.outCubic(seg(t, revealAt + 0.6, 0.6));
      const ny = cy + rad + (land ? 90 : 110);
      text(ctx, v.winner, cx, ny + (1 - np) * 30, { size: fitSize(ctx, v.winner, S.w, land ? 96 : 100, 900), weight: 900, color: ink, alpha: np });
      text(ctx, v.detail, cx, ny + (land ? 80 : 95), { size: fitSize(ctx, v.detail, S.w, land ? 44 : 46, 600), weight: 600, color: gold, alpha: ease.outCubic(seg(t, revealAt + 0.9, 0.6)) });
    }
  },
};
