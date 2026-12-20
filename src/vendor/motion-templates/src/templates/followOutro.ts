import { type MotionTemplate, cover, ease, fitSize, font, onColor, rgba, roundRect, seg, text, lerp } from '../engine.ts';

// A closing card: a hand cursor taps "Follow", the button flips to a tick and
// the schedule line appears.
export const followOutro: MotionTemplate = {
  id: 'vertical-follow-outro',
  name: 'Follow Outro',
  description: 'A 6-second closing card: a cursor taps Follow, the button turns into a tick and your posting schedule appears. For TikTok, Reels and YouTube Shorts.',
  deliverableId: 'social.tiktok.tiktok-outro',
  alsoFits: ['social.youtube.youtube-shorts-outro'],
  specId: 'tiktok-video',
  width: 1080,
  height: 1920,
  fps: 30,
  duration: 6,
  loop: false,
  posterTime: 4.5,
  fields: [
    { key: 'headline', label: 'Headline', type: 'text', default: 'Enjoyed this?', maxLength: 30 },
    { key: 'handle', label: 'Handle', type: 'text', default: '@chefamaka', maxLength: 30 },
    { key: 'button', label: 'Button text', type: 'text', default: 'Follow', maxLength: 14 },
    { key: 'done', label: 'Button text after the tap', type: 'text', default: 'Following', maxLength: 14 },
    { key: 'schedule', label: 'Line under the button', type: 'text', default: 'New recipes every Friday', maxLength: 40 },
    { key: 'avatar', label: 'Your photo or logo (optional)', type: 'image' },
    { key: 'accent', label: 'Button colour', type: 'color', default: '#FE2C55' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#101014' },
  ],
  render({ ctx, w, h, t, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Soft spotlight.
    const g = ctx.createRadialGradient(w / 2, 800, 40, w / 2, 800, 900);
    g.addColorStop(0, rgba(accent, 0.22));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const hp = ease.outCubic(seg(t, 0.1, 0.6));
    text(ctx, v.headline, cx, 470 + (1 - hp) * 40, { size: fitSize(ctx, v.headline, w * 0.84, 96, 900), weight: 900, color: ink, alpha: hp });

    const ap = ease.outBack(seg(t, 0.4, 0.6));
    if (ap > 0) {
      ctx.save();
      ctx.translate(cx, 780);
      ctx.scale(ap, ap);
      ctx.beginPath();
      ctx.arc(0, 0, 170, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 160, 0, Math.PI * 2);
      ctx.save();
      ctx.clip();
      if (img.avatar) cover(ctx, img.avatar, -160, -160, 320, 320);
      else {
        ctx.fillStyle = accent;
        ctx.fillRect(-160, -160, 320, 320);
        text(ctx, v.handle.replace(/^@/, '').slice(0, 1).toUpperCase() || '★', 0, 8, { size: 180, weight: 900, color: onColor(accent) });
      }
      ctx.restore();
      ctx.restore();
    }
    text(ctx, v.handle, cx, 1020, { size: fitSize(ctx, v.handle, w * 0.8, 58, 800), weight: 800, color: ink, alpha: ease.outCubic(seg(t, 0.8, 0.5)) });

    // Button: appears, gets tapped at 2.4s, flips to the "done" state.
    const bp = ease.outBack(seg(t, 1.1, 0.5));
    const tap = seg(t, 2.3, 0.25);
    const press = 1 - 0.08 * Math.sin(tap * Math.PI);
    const flipped = t >= 2.45;
    const label = flipped ? `✓  ${v.done}` : v.button;
    const fill = flipped ? rgba(ink, 0.14) : accent;
    const bw = 520;
    if (bp > 0) {
      ctx.save();
      ctx.translate(cx, 1190);
      ctx.scale(bp * press, bp * press);
      roundRect(ctx, -bw / 2, -70, bw, 140, 24);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.font = font(60, 800);
      text(ctx, label, 0, 3, { size: fitSize(ctx, label, bw - 80, 60, 800), weight: 800, color: flipped ? ink : onColor(accent) });
      ctx.restore();
    }

    // Tap ripple.
    const rp = seg(t, 2.35, 0.6);
    if (rp > 0 && rp < 1) {
      ctx.strokeStyle = rgba(ink, 1 - rp);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx + 120, 1210, 30 + rp * 110, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Hand cursor glides in, taps, leaves.
    const inP = ease.inOutCubic(seg(t, 1.5, 0.8));
    const outP = ease.inCubic(seg(t, 3.0, 0.6));
    if (inP > 0 && outP < 1) {
      const x = lerp(w + 80, cx + 120, inP) + outP * 400;
      const y = lerp(1600, 1230, inP) + outP * 300 + (tap > 0 && tap < 1 ? 12 * Math.sin(tap * Math.PI) : 0);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.4);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 6;
      roundRect(ctx, -22, 0, 44, 120, 22); // finger
      ctx.fill();
      ctx.stroke();
      roundRect(ctx, -46, 70, 120, 110, 40); // palm
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const sp = ease.outCubic(seg(t, 3.0, 0.6));
    text(ctx, v.schedule, cx, 1380 + (1 - sp) * 30, { size: fitSize(ctx, v.schedule, w * 0.84, 50, 600), weight: 600, color: ink, alpha: sp * 0.85 });
  },
};
