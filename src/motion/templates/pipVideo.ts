import { type MotionTemplate, type Shape, ease, fitSize, font, onColor, roundRect, seg, text } from '../engine.ts';
import { FOUR_SIZES, TILE_TINTS, clipTile, multiClipFields, paragraph, scrimTop } from './videoKit.ts';

// Picture-in-picture: the main clip fills the frame (a screen recording, a
// scene, a product) and a second clip of the speaker sits in a bubble in the
// corner they choose, with their name beside it. Corners are kept inside each
// size's safe area, below the title.
interface Layout {
  bubble: number;
  /** Insets from each edge for the bubble: top is below the title. */
  inset: { top: number; right: number; bottom: number; left: number };
  titleY: number;
  titleW: number;
  head: number;
}

const LAYOUT: Record<Shape, Layout> = {
  // Vertical: clear of the top ~250 px (title sits there), the bottom ~420 px and the right ~120 px.
  vertical: { bubble: 340, inset: { top: 470, right: 150, bottom: 440, left: 60 }, titleY: 260, titleW: 900, head: 66 },
  portrait: { bubble: 300, inset: { top: 210, right: 50, bottom: 50, left: 50 }, titleY: 54, titleW: 960, head: 56 },
  square: { bubble: 260, inset: { top: 180, right: 40, bottom: 40, left: 40 }, titleY: 44, titleW: 960, head: 50 },
  landscape: { bubble: 320, inset: { top: 190, right: 60, bottom: 60, left: 60 }, titleY: 60, titleW: 1400, head: 60 },
};

export const pipVideo: MotionTemplate = {
  id: 'pip-video',
  name: 'Picture-in-Picture Video',
  description: 'Your main clip fills the frame and a second clip of you talking sits in a corner bubble with your name. For tutorials, reactions, walkthroughs and expert tips. Four layouts: 9:16, 4:5, 1:1 and 16:9.',
  deliverableId: 'photo.frames-layouts-and-reveals.picture-in-picture',
  alsoFits: ['social.instagram.reels.reels-explainer'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'yt-landscape'),
  fps: 30,
  duration: 30,
  durations: [15, 20, 30, 45, 60],
  loop: false,
  posterTime: 3,
  fields: [
    ...multiClipFields(['Main clip (screen or scene)', 'Face clip'], 'Sound from clip 2'),
    { key: 'title', label: 'Title', type: 'text', default: '3 signs you need a dental check-up', maxLength: 60 },
    { key: 'name', label: 'Name', type: 'text', default: 'Dr. Amara Eze', maxLength: 30 },
    { key: 'role', label: 'Role or handle', type: 'text', default: 'Dentist · Abuja', maxLength: 40 },
    { key: 'corner', label: 'Bubble corner', type: 'select', default: 'Bottom left', options: ['Bottom left', 'Bottom right', 'Top left', 'Top right'] },
    { key: 'bubble', label: 'Bubble shape', type: 'select', default: 'Circle', options: ['Circle', 'Rounded square'] },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#14C38E' },
  ],
  render({ ctx, w, h, t, shape, v, img }) {
    const L = LAYOUT[shape];
    const { accent } = v;
    clipTile(ctx, img.clip1, { x: 0, y: 0, w, h }, t, TILE_TINTS[1], 0, 1 + 0.002 * t);
    scrimTop(ctx, w, h, shape === 'vertical' ? 0.24 : 0.2, 0.65);

    // Title.
    const tp = ease.outCubic(seg(t, 0.3, 0.6));
    paragraph(ctx, v.title, w / 2, L.titleY + (1 - tp) * -16, L.titleW, L.head * 2.3, { max: L.head, weight: 900, color: '#FFFFFF', align: 'center', alpha: tp, lineH: 1.06 });

    // Bubble.
    const size = L.bubble;
    const left = v.corner.endsWith('left');
    const top = v.corner.startsWith('Top');
    const bx = left ? L.inset.left : w - L.inset.right - size;
    const by = top ? L.inset.top : h - L.inset.bottom - size - 70; // room for the name tag below
    const bp = ease.outBack(seg(t, 0.6, 0.6));
    if (bp > 0) {
      const breathe = 1 + 0.012 * Math.sin(t * 2);
      const cx = bx + size / 2;
      const cy = by + size / 2;
      const round = v.bubble === 'Circle';
      const r = round ? size / 2 : size * 0.16;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(bp * breathe, bp * breathe);
      ctx.translate(-cx, -cy);
      // Ring.
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 36;
      roundRect(ctx, bx - 10, by - 10, size + 20, size + 20, r + 10);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      clipTile(ctx, img.clip2, { x: bx, y: by, w: size, h: size }, t + 5, TILE_TINTS[2], r);
      // A turning arc on round bubbles.
      if (round) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, size / 2 + 5, t * 1.4, t * 1.4 + 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Name tag under the bubble.
    const np = ease.outCubic(seg(t, 1.0, 0.5));
    if (np > 0) {
      const maxW = Math.min(w - 2 * Math.min(L.inset.left, L.inset.right), size * 2.2);
      const ns = fitSize(ctx, v.name, maxW - 48, shape === 'square' ? 34 : 40, 800);
      const rs = fitSize(ctx, v.role, maxW - 48, shape === 'square' ? 24 : 28, 600);
      ctx.font = font(ns, 800);
      const nw = ctx.measureText(v.name).width;
      ctx.font = font(rs, 600);
      const tw = Math.min(maxW, Math.max(nw, ctx.measureText(v.role).width) + 48);
      const tx = left ? bx : bx + size - tw;
      const ty = by + size + 26;
      ctx.save();
      ctx.globalAlpha = np;
      ctx.translate(0, (1 - np) * 16);
      roundRect(ctx, tx, ty, tw, ns + rs + 36, 14);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(left ? tx : tx + tw - 8, ty + 10, 8, ns + rs + 16);
      text(ctx, v.name, tx + 24, ty + 14 + ns / 2, { size: ns, weight: 800, color: '#111111', align: 'left' });
      text(ctx, v.role, tx + 24, ty + 22 + ns + rs / 2, { size: rs, weight: 600, color: onColor('#FFFFFF'), align: 'left', alpha: 0.7 });
      ctx.restore();
    }
  },
};
