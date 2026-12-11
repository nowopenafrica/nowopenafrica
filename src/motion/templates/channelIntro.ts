import { type MotionTemplate, font, cover, ease, fitSize, fitWrapped, onColor, rgba, roundRect, seg, text, lerp } from '../engine.ts';

// A quick vertical opener: colour bars wipe through, the avatar pops in and
// the episode title lands. Short enough not to lose viewers.
export const channelIntro: MotionTemplate = {
  id: 'vertical-channel-intro',
  name: 'Short-Video Intro',
  description: 'A 4-second vertical opener: colour bars wipe through, your photo pops in and the episode title lands. For TikTok, Reels and YouTube Shorts series.',
  deliverableId: 'social.tiktok.tiktok-intro',
  alsoFits: ['social.youtube.youtube-shorts-intro', 'social.instagram.reels.reels-intro'],
  specId: 'tiktok-video',
  width: 1080,
  height: 1920,
  fps: 30,
  duration: 5,
  loop: false,
  posterTime: 3.2,
  fields: [
    { key: 'handle', label: 'Handle', type: 'text', default: '@chefamaka', maxLength: 30 },
    { key: 'series', label: 'Series or episode', type: 'text', default: 'Episode 12', maxLength: 30 },
    { key: 'title', label: 'Title', type: 'text', default: 'Lagos street food in 60 seconds', maxLength: 60 },
    { key: 'avatar', label: 'Your photo or logo (optional)', type: 'image' },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FE2C55' },
    { key: 'second', label: 'Second colour', type: 'color', default: '#25F4EE' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#101014' },
  ],
  render({ ctx, w, h, t, v, img }) {
    const { accent, second, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Diagonal bars sweep across, leaving two thin trails.
    const bars = [accent, second, ink];
    bars.forEach((c, i) => {
      const p = ease.inOutCubic(seg(t, 0.05 + i * 0.12, 0.8));
      ctx.save();
      ctx.translate(lerp(-w * 1.6, w * 1.6, p), 0);
      ctx.rotate(-0.35);
      ctx.fillStyle = c;
      ctx.fillRect(-160, -200, 320, h * 1.6);
      ctx.restore();
    });
    const trail = ease.outCubic(seg(t, 0.9, 0.6));
    ctx.fillStyle = accent;
    ctx.fillRect(0, 420, w * trail, 10);
    ctx.fillStyle = second;
    ctx.fillRect(w * (1 - trail), 1720, w * trail, 10);

    // Avatar.
    const cx = w / 2;
    const ap = ease.outBack(seg(t, 0.9, 0.6));
    if (ap > 0) {
      ctx.save();
      ctx.translate(cx, 720);
      ctx.scale(ap, ap);
      ctx.fillStyle = second;
      ctx.beginPath();
      ctx.arc(-8, -8, 190, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(8, 8, 190, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 176, 0, Math.PI * 2);
      ctx.save();
      ctx.clip();
      if (img.avatar) cover(ctx, img.avatar, -176, -176, 352, 352);
      else {
        ctx.fillStyle = bg;
        ctx.fillRect(-176, -176, 352, 352);
        const initial = v.handle.replace(/^@/, '').slice(0, 1).toUpperCase() || '★';
        text(ctx, initial, 0, 8, { size: 200, weight: 900, color: ink });
      }
      ctx.restore();
      ctx.restore();
    }

    const hp = ease.outCubic(seg(t, 1.3, 0.5));
    text(ctx, v.handle, cx, 980 + (1 - hp) * 30, { size: fitSize(ctx, v.handle, w * 0.8, 64, 800), weight: 800, color: ink, alpha: hp });

    // Series tag.
    const sp = ease.outBack(seg(t, 1.6, 0.5));
    if (sp > 0 && v.series) {
      const ss = fitSize(ctx, v.series, 600, 44, 800);
      ctx.save();
      ctx.translate(cx, 1090);
      ctx.scale(sp, sp);
      ctx.font = font(ss * 0.8, 800);
      const pw = Math.min(760, ctx.measureText(v.series.toUpperCase()).width + v.series.length * 3 + 90);
      roundRect(ctx, -pw / 2, -40, pw, 80, 40);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.series.toUpperCase(), 0, 2, { size: ss * 0.8, weight: 800, color: onColor(accent), spacing: 3 });
      ctx.restore();
    }

    // Title words drop in.
    const { size, lines } = fitWrapped(ctx, v.title, w * 0.84, 330, 104, 900, undefined, 1.05);
    lines.forEach((ln, li) => {
      const p = ease.outBack(seg(t, 2.0 + li * 0.18, 0.55));
      const y = 1250 + size / 2 + li * size * 1.05;
      ctx.save();
      ctx.translate(cx, y - (1 - p) * 80);
      ctx.globalAlpha = seg(t, 2.0 + li * 0.18, 0.2);
      text(ctx, ln, 6, 6, { size, weight: 900, color: rgba(second, 0.9) });
      text(ctx, ln, 0, 0, { size, weight: 900, color: ink });
      ctx.restore();
    });
  },
};
