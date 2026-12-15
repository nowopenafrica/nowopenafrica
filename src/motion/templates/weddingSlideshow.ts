import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, footage, rgba, seg, text } from '../engine.ts';
import { lines, paragraph, scrimBottom } from './videoKit.ts';

// Wedding photo slideshow: the couple's photos one after another, each with a
// slow push or pan and a soft crossfade, an optional caption per photo, the
// names over the first photo and a thank-you card at the end. Only the
// photos added are used. Landscape, vertical reel and square.

const KEYS = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6', 'photo7', 'photo8'];

export const weddingSlideshow: MotionTemplate = {
  id: 'wedding-photo-slideshow',
  name: 'Wedding Photo Slideshow',
  description: 'Up to eight of your wedding photos, each with a slow push or pan and a soft crossfade, a caption under each if you like, the couple’s names over the first photo and a thank-you card at the end. Only the photos you add are used. Landscape, vertical reel and square. Choose 20, 30 or 60 seconds.',
  deliverableId: 'photo.slideshows-and-montages.wedding-photo-slideshow',
  alsoFits: [],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 30,
  durations: [20, 30, 60],
  loop: false,
  posterTime: 2.5,
  fields: [
    ...KEYS.map((key, i) => ({ key, label: `Photo ${i + 1}`, type: 'image' as const })),
    { key: 'names', label: 'Names', type: 'text', default: 'Adaeze & Tobenna', maxLength: 40 },
    { key: 'date', label: 'Date', type: 'text', default: '12 April 2027', maxLength: 30 },
    { key: 'captions', label: 'Captions (one per line, from the second photo on; the first carries the names)', type: 'longtext', default: 'The first look\nI do\nThe celebration', maxLength: 400 },
    { key: 'thanks', label: 'Closing message', type: 'text', default: 'Thank you for celebrating with us', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#D9B26F' },
    { key: 'background', label: 'Background', type: 'color', default: '#1B1612' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const land = shape === 'landscape';
    const photos = KEYS.map((k) => img[k]).filter(Boolean) as CanvasImageSource[];
    // Without photos yet, four stand-in frames so the layout still reads.
    const n = photos.length || 4;
    const caps = (v.captions ?? '').split('\n').map((c) => c.trim());
    const endAt = d - 4;
    const slot = endAt / n;
    const fade = Math.min(1.2, slot * 0.3);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Draw the current photo and, during the crossfade, the next one on top.
    const idx = Math.min(n - 1, Math.floor(t / slot));
    const drawPhoto = (i: number, alpha: number) => {
      if (alpha <= 0 || i >= n) return;
      const local = (t - i * slot) / (slot + fade);
      const zoomIn = i % 2 === 0;
      const z = zoomIn ? 1.04 + 0.1 * local : 1.14 - 0.1 * local;
      const dx = (i % 3 === 1 ? -1 : i % 3 === 2 ? 1 : 0) * w * 0.03 * (local - 0.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(dx, 0);
      if (photos[i]) cover(ctx, photos[i], 0, 0, w, h, z);
      else footage(ctx, null, 0, 0, w, h, t + i * 7, accent, z);
      ctx.restore();
    };
    drawPhoto(idx, 1);
    const into = t - (idx + 1) * slot + fade;
    if (idx + 1 < n && into > 0) drawPhoto(idx + 1, ease.inOutCubic(seg(into, 0, fade)));

    scrimBottom(ctx, w, h, 0.6, 0.7);

    // Names over the first photo.
    const np = ease.outCubic(seg(t, 0.6, 1.2)) * (1 - ease.inCubic(seg(t, slot - 0.6, 0.6)));
    if (np > 0) {
      ctx.fillStyle = rgba('#000000', 0.25 * np);
      ctx.fillRect(0, 0, w, h);
      text(ctx, v.names, w / 2, h * 0.47, { size: fitSize(ctx, v.names, w * 0.84, land ? 130 : 120, 400, SERIF), weight: 400, family: SERIF, color: '#FFFFFF', alpha: np });
      ctx.save();
      ctx.globalAlpha = np;
      ctx.fillStyle = accent;
      ctx.fillRect(w / 2 - 80, h * 0.47 + (land ? 90 : 95), 160, 2);
      ctx.restore();
      text(ctx, v.date.toUpperCase(), w / 2, h * 0.47 + (land ? 140 : 150), { size: fitSize(ctx, v.date.toUpperCase(), w * 0.8, 38, 500), weight: 500, color: '#FFFFFF', alpha: np * 0.9, spacing: 8 });
    }

    // Caption for the current photo (from the second photo on).
    const cap = idx > 0 ? caps[idx - 1] ?? '' : '';
    if (cap && idx > 0 && t < endAt) {
      const local = t - idx * slot;
      const cp = ease.outCubic(seg(local, 0.6, 0.8)) * (1 - ease.inCubic(seg(local, slot - 0.8, 0.6)));
      const cy = land ? h - 130 : shape === 'vertical' ? h - 520 : h - 150;
      text(ctx, cap, w / 2, cy + (1 - cp) * 20, { size: fitSize(ctx, cap, w * 0.8, land ? 60 : 64, 400, SERIF), weight: 400, family: SERIF, color: '#FFFFFF', alpha: cp });
    }

    // Thank-you card: the background colour rises, a small frame of the last photo.
    const ep = ease.inOutCubic(seg(t, endAt, 1));
    if (ep > 0) {
      ctx.save();
      ctx.globalAlpha = ep;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      const pp = ease.outCubic(seg(t, endAt + 0.4, 1));
      const fw = land ? 520 : shape === 'vertical' ? 640 : 520;
      const fh = fw * 0.75;
      const fx = w / 2 - fw / 2;
      const fy = land ? 150 : shape === 'vertical' ? 420 : 110;
      ctx.save();
      ctx.globalAlpha = pp;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(fx - 14, fy - 14, fw + 28, fh + 28);
      footage(ctx, photos[n - 1] ?? null, fx, fy, fw, fh, t, accent);
      ctx.restore();
      const ty = fy + fh + (land ? 110 : 120);
      text(ctx, v.names, w / 2, ty, { size: fitSize(ctx, v.names, w * 0.84, land ? 90 : 96, 400, SERIF), weight: 400, family: SERIF, color: '#FFFFFF', alpha: ease.outCubic(seg(t, endAt + 0.9, 0.8)) });
      paragraph(ctx, v.thanks, w / 2, ty + (land ? 70 : 80), w * 0.8, 120, { max: land ? 40 : 46, weight: 500, color: accent, align: 'center', alpha: ease.outCubic(seg(t, endAt + 1.3, 0.8)) });
    }
  },
};
