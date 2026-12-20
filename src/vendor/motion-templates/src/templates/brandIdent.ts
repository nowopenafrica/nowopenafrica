import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, seg, text } from '../engine.ts';
import { brandMark, clipFields } from './videoKit.ts';

// A short brand ident: your footage, a sweep of light, then your logo locks up
// with the tagline typing in underneath. For the start or end of videos,
// presentations and channel content. Landscape 16:9 and square 1:1.

export const brandIdent: MotionTemplate = {
  id: 'brand-ident-video',
  name: 'Brand Ident',
  description: 'Your footage, a sweep of light, then your logo locks up with your tagline typing in underneath. For the start or end of your videos. Landscape 16:9 and square 1:1. Choose 6, 8 or 10 seconds.',
  deliverableId: 'corporate.corporate-identity.corporate-brand-ident',
  alsoFits: [
    'corporate.corporate-identity.corporate-identity-reveal',
    'corporate.corporate-identity.brand-tagline-animation',
    'corporate.corporate-identity.corporate-closing-sequence',
    'social.youtube.channel-ident',
    'tech.app-and-software-motion.technology-brand-ident',
  ],
  specId: 'yt-landscape',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('yt-landscape'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 8,
  durations: [6, 8, 10],
  loop: false,
  posterTime: 5.5,
  fields: [
    ...clipFields('Background clip (optional)'),
    { key: 'logo', label: 'Logo (PNG with transparency works best)', type: 'image' },
    { key: 'brand', label: 'Brand name (shown if there is no logo)', type: 'text', default: 'NURU ENERGY', maxLength: 30 },
    { key: 'tagline', label: 'Tagline', type: 'text', default: 'Power for every home', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFB400' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#0B1F3A' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const sq = shape === 'square';
    const cx = w / 2;
    const cy = h / 2 - (sq ? 40 : 30);
    const lockAt = Math.min(2.2, d * 0.3);

    // Footage, fading into the brand colour as the logo arrives.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.15 - 0.12 * seg(t, 0, d));
    const cover = 0.35 + 0.5 * ease.inOutCubic(seg(t, lockAt - 0.8, 1.2));
    ctx.fillStyle = rgba(bg, cover);
    ctx.fillRect(0, 0, w, h);

    // A diagonal sweep of light across the frame.
    const sp = ease.inOutCubic(seg(t, lockAt - 1.2, 1.1));
    if (sp > 0 && sp < 1) {
      const sx = -w * 0.4 + sp * w * 1.8;
      const g = ctx.createLinearGradient(sx - 300, 0, sx + 300, 0);
      g.addColorStop(0, rgba(accent, 0));
      g.addColorStop(0.5, rgba(accent, 0.55));
      g.addColorStop(1, rgba(accent, 0));
      ctx.save();
      ctx.translate(0, 0);
      ctx.transform(1, 0, -0.3, 1, h * 0.15, 0);
      ctx.fillStyle = g;
      ctx.fillRect(sx - 300, 0, 600, h);
      ctx.restore();
    }

    // Lockup: the logo grows out of a line, then the tagline types in.
    const lp = ease.outBack(seg(t, lockAt, 0.8));
    const reveal = ease.outExpo(seg(t, lockAt, 0.9));
    const lw = sq ? 760 : 900;
    const lh = sq ? 300 : 280;
    if (reveal > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - lw / 2 - 40, cy - (lh / 2 + 40) * reveal, lw + 80, (lh + 80) * reveal);
      ctx.clip();
      ctx.translate(cx, cy);
      const s = 0.9 + 0.1 * lp;
      ctx.scale(s, s);
      brandMark(ctx, img.logo, v.brand, 0, 0, lw, lh, onColor(bg), 'center', 1);
      ctx.restore();
    }
    const lineP = ease.outExpo(seg(t, lockAt - 0.3, 0.7));
    ctx.fillStyle = accent;
    const lineW = (sq ? 500 : 640) * lineP * (1 - 0.6 * reveal);
    ctx.fillRect(cx - lineW / 2, cy + lh / 2 + 40, lineW, 6);

    const typeAt = lockAt + 0.9;
    const chars = Math.floor(v.tagline.length * seg(t, typeAt, Math.min(1.6, v.tagline.length * 0.06)));
    if (chars > 0) {
      const tag = v.tagline.slice(0, chars);
      const size = fitSize(ctx, v.tagline, sq ? 900 : 1400, sq ? 54 : 60, 600);
      text(ctx, tag, cx, cy + lh / 2 + 110, { size, weight: 600, color: onColor(bg), alpha: 0.92, spacing: 2 });
    }

    // Gentle fade to the brand colour in the last half-second.
    const out = seg(t, d - 0.5, 0.5);
    if (out > 0) {
      ctx.fillStyle = rgba(bg, out * 0.6);
      ctx.fillRect(0, 0, w, h);
    }
  },
};
