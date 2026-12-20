import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, paragraph } from './videoKit.ts';

// The last seconds of a YouTube video: a branded background with clear space
// where the creator places YouTube's own end-screen elements (two videos and
// a subscribe button) in YouTube Studio. The frames drawn here are guides for
// that placement; YouTube sets the elements' exact sizes, so the creator lines
// them up in Studio. Landscape 16:9.

// Where the guide frames sit (1920×1080).
const VID_A = { x: 1000, y: 150, w: 800, h: 450 };
const VID_B = { x: 1000, y: 640, w: 520, h: 293 };
const SUB = { x: 250, y: 790, r: 110 };

export const youtubeEndScreen: MotionTemplate = {
  id: 'youtube-end-screen',
  name: 'YouTube End Screen',
  description: 'A branded end screen for the last seconds of your YouTube video, with clear space for YouTube’s own "watch next" videos and subscribe button, which you place in YouTube Studio. Your clip can keep playing behind it. Landscape 16:9. Choose 10, 15 or 20 seconds.',
  deliverableId: 'social.youtube.animated-end-screen',
  alsoFits: ['corporate.corporate-identity.corporate-closing-sequence'],
  specId: 'yt-landscape',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('yt-landscape')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 4,
  fields: [
    ...clipFields('Background clip (optional, e.g. the last shot of your video)'),
    { key: 'logo', label: 'Logo or channel picture (optional)', type: 'image' },
    { key: 'channel', label: 'Channel or business name', type: 'text', default: 'Mama Ngozi’s Kitchen', maxLength: 40 },
    { key: 'heading', label: 'Heading', type: 'text', default: 'Thanks for watching!', maxLength: 40 },
    { key: 'line', label: 'Line under it', type: 'text', default: 'New recipes every Friday. Watch the next one →', maxLength: 70 },
    { key: 'subscribe', label: 'Words beside the subscribe space', type: 'text', default: 'Subscribe for more', maxLength: 30 },
    { key: 'frames', label: 'Frames for YouTube’s elements', type: 'select', default: 'Show frames', options: ['Show frames', 'Hide frames'], help: 'Frames mark where to put YouTube’s video and subscribe elements in YouTube Studio. YouTube sets their exact size, so line them up there.' },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF3B30' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#161616' },
  ],
  render({ ctx, w, h, t, d, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);

    // Clip behind, under a strong brand-colour cover.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.05 + 0.05 * seg(t, 0, d));
    const cover = 0.55 + 0.33 * ease.outCubic(seg(t, 0, 0.8));
    ctx.fillStyle = rgba(bg, cover);
    ctx.fillRect(0, 0, w, h);

    // Slow diagonal stripes for movement.
    ctx.save();
    ctx.globalAlpha = 0.05;
    ctx.fillStyle = ink;
    const off = (t * 40) % 160;
    ctx.transform(1, 0, -0.5, 1, 0, 0);
    for (let x = -400 + off; x < w + 800; x += 160) ctx.fillRect(x, 0, 60, h);
    ctx.restore();

    // Left: channel, heading, line.
    const bp = ease.outBack(seg(t, 0.2, 0.7));
    brandMark(ctx, img.logo, v.channel, 120, 170, 320, 90, ink, 'left', Math.min(1, bp));
    const hp = ease.outCubic(seg(t, 0.5, 0.6));
    const head = paragraph(ctx, v.heading, 120, 280 + (1 - hp) * 30, 800, 230, { max: 96, weight: 900, color: ink, alpha: hp, lineH: 1.02 });
    ctx.fillStyle = accent;
    ctx.fillRect(120, 300 + head.height, 150 * ease.outExpo(seg(t, 0.8, 0.7)), 8);
    paragraph(ctx, v.line, 120, 340 + head.height, 780, 160, { max: 40, weight: 600, color: ink, alpha: ease.outCubic(seg(t, 1, 0.6)) * 0.85, lineH: 1.25 });

    // Guide frames where YouTube's elements go.
    if (v.frames !== 'Hide frames') {
      const fp = ease.outCubic(seg(t, 0.9, 0.7));
      const dash = (b: { x: number; y: number; w: number; h: number }, delay: number) => {
        const p = ease.outCubic(seg(t, 0.9 + delay, 0.6));
        if (p <= 0) return;
        ctx.save();
        ctx.globalAlpha = p;
        roundRect(ctx, b.x, b.y, b.w, b.h, 18);
        ctx.fillStyle = rgba('#000000', 0.35);
        ctx.fill();
        ctx.setLineDash([22, 14]);
        ctx.lineDashOffset = -t * 20;
        ctx.lineWidth = 4;
        ctx.strokeStyle = rgba(ink, 0.55);
        ctx.stroke();
        ctx.restore();
      };
      dash(VID_A, 0);
      dash(VID_B, 0.2);
      if (fp > 0) {
        ctx.save();
        ctx.globalAlpha = ease.outCubic(seg(t, 1.3, 0.6));
        ctx.beginPath();
        ctx.arc(SUB.x, SUB.y, SUB.r, 0, Math.PI * 2);
        ctx.fillStyle = rgba(accent, 0.25);
        ctx.fill();
        ctx.setLineDash([18, 12]);
        ctx.lineDashOffset = -t * 20;
        ctx.lineWidth = 5;
        ctx.strokeStyle = accent;
        ctx.stroke();
        ctx.restore();
      }
    }
    // A small "subscribe" cue beside the subscribe space (design text, not a button).
    const sp = ease.outCubic(seg(t, 1.6, 0.6));
    text(ctx, v.subscribe, SUB.x + SUB.r + 40, SUB.y, { size: fitSize(ctx, v.subscribe, 520, 42, 800), weight: 800, color: ink, align: 'left', alpha: sp });
  },
};
