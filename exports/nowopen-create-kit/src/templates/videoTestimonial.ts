import { type MotionTemplate, type Shape, SERIF, ease, fitSize, footage, font, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, FOUR_SIZES, clipFields, paragraph } from './videoKit.ts';

// A customer speaking in a framed clip, with star rating, their words and
// their name. The frame sits on top in tall sizes and beside the words in
// square and landscape.
interface Layout {
  clip: Box;
  words: Box;
  quoteSize: number;
}

const LAYOUT: Record<Shape, (w: number, h: number) => Layout> = {
  vertical: () => ({ clip: { x: 70, y: 250, w: 940, h: 700 }, words: { x: 90, y: 1000, w: 860, h: 460 }, quoteSize: 56 }),
  portrait: () => ({ clip: { x: 60, y: 60, w: 960, h: 660 }, words: { x: 80, y: 770, w: 920, h: 520 }, quoteSize: 50 }),
  square: () => ({ clip: { x: 50, y: 50, w: 470, h: 980 }, words: { x: 570, y: 110, w: 450, h: 860 }, quoteSize: 46 }),
  landscape: () => ({ clip: { x: 70, y: 70, w: 960, h: 940 }, words: { x: 1110, y: 150, w: 730, h: 780 }, quoteSize: 52 }),
};

export const videoTestimonial: MotionTemplate = {
  id: 'video-testimonial',
  name: 'Video Testimonial',
  description: 'A customer speaking in a framed clip, with their star rating, their words and their name. Four layouts: 9:16, 4:5, 1:1 and 16:9. 15, 20 or 30 seconds.',
  deliverableId: 'social.instagram.reels.reels-testimonial',
  alsoFits: [
    'product.product-advertising.product-testimonial',
    'social.instagram.feed.animated-testimonial',
    'corporate.corporate-communication.corporate-testimonial',
    'social.instagram.stories.testimonial-story',
  ],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'social-landscape-16x9'),
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7,
  fields: [
    ...clipFields('Customer clip'),
    { key: 'quote', label: 'What they said', type: 'longtext', default: 'I ordered on Monday and it was at my shop in Kumasi by Wednesday. Customer service actually answers the phone!', maxLength: 220 },
    { key: 'name', label: 'Name', type: 'text', default: 'Akosua Mensah', maxLength: 40 },
    { key: 'role', label: 'Who they are', type: 'text', default: 'Owner, Akos Provisions, Kumasi', maxLength: 60 },
    { key: 'rating', label: 'Stars', type: 'select', default: '5', options: ['5', '4', '3', 'None'] },
    { key: 'brand', label: 'Your brand', type: 'text', default: 'SupplyHub', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F5B301' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#F6F1E9' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const L = LAYOUT[shape](w, h);
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Accent shape behind the clip.
    const ap = ease.outCubic(seg(t, 0, 0.8));
    ctx.fillStyle = rgba(accent, 0.9);
    roundRect(ctx, L.clip.x + 24, L.clip.y + 24, L.clip.w * ap, L.clip.h, 36);
    ctx.fill();

    // Framed clip slides in.
    const cp = ease.outCubic(seg(t, 0.2, 0.8));
    const c = L.clip;
    ctx.save();
    ctx.globalAlpha = cp;
    ctx.translate(0, (1 - cp) * 60);
    roundRect(ctx, c.x, c.y, c.w, c.h, 36);
    ctx.clip();
    footage(ctx, img.clip, c.x, c.y, c.w, c.h, t, accent);
    ctx.restore();

    const W = L.words;
    let y = W.y;
    // Stars pop one by one.
    const stars = v.rating === 'None' ? 0 : Number(v.rating) || 0;
    if (stars) {
      for (let i = 0; i < 5; i++) {
        const sp = ease.outBack(seg(t, 0.9 + i * 0.12, 0.4));
        if (sp <= 0) continue;
        ctx.save();
        ctx.translate(W.x + 24 + i * 58, y + 24);
        ctx.scale(sp, sp);
        ctx.fillStyle = i < stars ? accent : rgba(ink, 0.15);
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const r = k % 2 ? 11 : 25;
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      y += 80;
    }

    // Quote fades in, then holds; the name follows.
    const qp = ease.outCubic(seg(t, 1.5, 1.0));
    text(ctx, '“', W.x - 6, y + 30, { size: 140, weight: 700, family: SERIF, color: accent, align: 'left', alpha: qp });
    y += 70;
    const q = paragraph(ctx, v.quote, W.x, y + (1 - qp) * 20, W.w, W.h - 260, { max: L.quoteSize, weight: 500, family: SERIF, color: ink, alpha: qp, lineH: 1.28 });
    y += q.height + 40;

    const np = ease.outCubic(seg(t, 2.6, 0.6));
    ctx.fillStyle = accent;
    ctx.fillRect(W.x, y, 70 * np, 6);
    text(ctx, v.name, W.x, y + 52, { size: fitSize(ctx, v.name, W.w, 44, 800), weight: 800, color: ink, align: 'left', alpha: np });
    text(ctx, v.role, W.x, y + 104, { size: fitSize(ctx, v.role, W.w, 32, 500), weight: 500, color: ink, align: 'left', alpha: np * 0.75 });

    // Brand tag, bottom of the words column (or bottom right on landscape).
    const bp = ease.outCubic(seg(t, Math.min(d - 3, 4), 0.6));
    if (bp > 0 && v.brand) {
      ctx.font = font(30, 800);
      const bw = ctx.measureText(v.brand).width + 40;
      // Tall sizes: on the clip's corner, clear of the name. Wide sizes: under the words.
      const tall = shape === 'vertical' || shape === 'portrait';
      const bx = tall ? L.clip.x + 30 : shape === 'landscape' ? w - 70 - bw : W.x;
      const by = tall ? L.clip.y + 56 : shape === 'landscape' ? h - 110 : W.y + W.h - 20;
      ctx.save();
      ctx.globalAlpha = bp;
      roundRect(ctx, bx, by - 26, bw, 52, 26);
      ctx.fillStyle = ink;
      ctx.fill();
      text(ctx, v.brand, bx + 20, by + 2, { size: 30, weight: 800, color: bg, align: 'left' });
      ctx.restore();
    }
  },
};
