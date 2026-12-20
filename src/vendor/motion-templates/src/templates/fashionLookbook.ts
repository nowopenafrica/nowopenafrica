import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, mix, onColor, rgba, seg, text } from '../engine.ts';
import { type Box, brandMark, lines } from './videoKit.ts';
import { ctaPill, safeArea } from './adKit.ts';

// Fashion collection reveal: an editorial lookbook. The collection name and
// season set the page, then each look opens through vertical blinds with a
// big look number and its name, a progress rule counting the looks; the
// finale lines every look up as a contact strip with the shop button.
// Vertical reel, portrait and landscape.

const KEYS = ['photo1', 'photo2', 'photo3', 'photo4', 'photo5', 'photo6'];

export const fashionLookbook: MotionTemplate = {
  id: 'fashion-collection-reveal',
  name: 'Fashion Collection Lookbook',
  description: 'An editorial lookbook: the collection name and season set the page, then each look opens through vertical blinds with a big look number and its name while a rule counts the looks, and the finale lines every look up as a contact strip with your shop button. Only the photos you add are used. For designers, boutiques and fashion brands. Vertical reel, portrait and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.fashion.fashion-collection-reveal',
  alsoFits: ['lifestyle.fashion.lookbook-animation'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7.5,
  fields: [
    ...KEYS.map((key, i) => ({ key, label: `Look ${i + 1} photo`, type: 'image' as const })),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand', type: 'text', default: 'Adire House', maxLength: 30 },
    { key: 'collection', label: 'Collection name', type: 'text', default: 'The Indigo Edit', maxLength: 40 },
    { key: 'season', label: 'Season', type: 'text', default: 'Resort 2027', maxLength: 30 },
    { key: 'looks', label: 'Look names (one per line, in photo order)', type: 'longtext', default: 'Adire wrap dress\nIndigo kaftan\nTie-dye co-ord\nStarch-resist shirt\nAdire palazzo set\nEvening boubou', maxLength: 400 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Shop the collection', maxLength: 30 },
    { key: 'contact', label: 'Website or handle', type: 'text', default: 'adirehouse.com · @adirehouse', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#2E4B8F' },
    { key: 'paper', label: 'Page colour', type: 'color', default: '#F1ECE4' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, paper } = v;
    const ink = onColor(paper);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const photos = KEYS.map((k) => img[k]).filter(Boolean) as CanvasImageSource[];
    const n = photos.length || 4;
    const names = lines(v.looks, 6);
    const introEnd = 2.4;
    const finAt = d - 3.6;
    const per = (finAt - introEnd) / n;

    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);

    const drawLook = (i: number, b: Box, z = 1) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(b.x, b.y, b.w, b.h);
      ctx.clip();
      drawLookIn(i, b, z);
      ctx.restore();
    };
    const drawLookIn = (i: number, b: Box, z: number) => {
      if (photos[i]) cover(ctx, photos[i], b.x, b.y, b.w, b.h, z);
      else {
        const g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
        g.addColorStop(0, mix(accent, '#ffffff', 0.25 + 0.1 * (i % 3)));
        g.addColorStop(1, mix(accent, '#000000', 0.3));
        ctx.fillStyle = g;
        ctx.fillRect(b.x, b.y, b.w, b.h);
      }
    };

    // Masthead: brand and season, always on the page.
    const mp = ease.outCubic(seg(t, 0, 0.7));
    brandMark(ctx, img.logo, v.brand.toUpperCase(), land ? S.x : w / 2, land ? S.y + 20 : S.y - (vert ? 120 : 10), land ? 400 : 500, 50, ink, land ? 'left' : 'center', mp);
    text(ctx, v.season.toUpperCase(), land ? S.x + S.w : w / 2, land ? S.y + 20 : S.y + (vert ? -60 : 40), { size: 26, weight: 700, color: accent, align: land ? 'right' : 'center', alpha: mp, spacing: 6 });

    // Intro: collection title huge, then it shrinks to the page header.
    const shrink = ease.inOutCubic(seg(t, introEnd - 0.6, 0.6));
    const tp = ease.outCubic(seg(t, 0.3, 0.9));
    const bigSize = fitSize(ctx, v.collection, S.w, land ? 150 : vert ? 130 : 110, 400, SERIF);
    const smallSize = fitSize(ctx, v.collection, land ? 440 : S.w, land ? 60 : 56, 400, SERIF);
    const tSize = bigSize + (smallSize - bigSize) * shrink;
    const tY = h / 2 + ((land ? S.y + S.h - 60 : vert ? S.y + 30 : S.y + 110) - h / 2) * shrink;
    const tX = land ? w / 2 + (S.x + 220 - w / 2) * shrink : w / 2;

    // Looks.
    const frame: Box = land ? { x: w / 2 - 340, y: S.y + 70, w: 680, h: S.h - 170 } : vert ? { x: S.x + 40, y: S.y + 100, w: S.w - 80, h: S.h - 340 } : { x: S.x + 90, y: S.y + 170, w: S.w - 180, h: S.h - 380 };
    const fin = ease.inOutCubic(seg(t, finAt, 0.8));
    if (t > introEnd - 0.2 && fin < 1) {
      const i = Math.min(n - 1, Math.max(0, Math.floor((t - introEnd) / per)));
      const local = t - introEnd - i * per;
      // Previous look under the blinds.
      if (i > 0) drawLook(i - 1, frame, 1.08);
      // Blinds open on the current look.
      const slats = 7;
      const op = ease.inOutCubic(seg(local, 0, 0.8));
      ctx.save();
      ctx.beginPath();
      for (let s = 0; s < slats; s++) {
        const sw = frame.w / slats;
        ctx.rect(frame.x + s * sw + (sw * (1 - op)) / 2, frame.y, sw * op + 1, frame.h);
      }
      ctx.clip();
      drawLook(i, frame, 1.1 - 0.06 * seg(local, 0, per));
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 1 - fin;
      ctx.strokeStyle = rgba(ink, 0.8);
      ctx.lineWidth = 2;
      ctx.strokeRect(frame.x - 14, frame.y - 14, frame.w + 28, frame.h + 28);
      ctx.restore();

      // Look number and name.
      const np = ease.outCubic(seg(local, 0.5, 0.6)) * (1 - fin);
      const num = String(i + 1).padStart(2, '0');
      const name = names[i] ?? '';
      if (land) {
        text(ctx, num, frame.x - 60, frame.y + 120, { size: 200, weight: 400, family: SERIF, color: accent, align: 'right', alpha: np });
        text(ctx, 'LOOK', frame.x - 60, frame.y + 250, { size: 28, weight: 800, color: ink, align: 'right', alpha: np, spacing: 8 });
        text(ctx, name, frame.x + frame.w + 60, frame.y + frame.h - 60, { size: fitSize(ctx, name, S.x + S.w - frame.x - frame.w - 60, 56, 400, SERIF), weight: 400, family: SERIF, color: ink, align: 'left', alpha: np });
      } else {
        text(ctx, num, frame.x + 30, frame.y + frame.h + (vert ? 10 : 0), { size: vert ? 200 : 150, weight: 400, family: SERIF, color: accent, align: 'left', alpha: np });
        text(ctx, `LOOK ${num}`, frame.x + frame.w, frame.y + frame.h + (vert ? 80 : 60), { size: 26, weight: 800, color: ink, align: 'right', alpha: np, spacing: 6 });
        text(ctx, name, frame.x + frame.w, frame.y + frame.h + (vert ? 140 : 110), { size: fitSize(ctx, name, frame.w * 0.62, vert ? 54 : 44, 400, SERIF), weight: 400, family: SERIF, color: ink, align: 'right', alpha: np });
      }
      // Progress rule: one tick per look.
      const ry = land ? S.y + S.h - 40 : S.y + S.h - 10;
      const rx0 = land ? S.x + S.w - 500 : S.x;
      const rw = land ? 500 : S.w;
      for (let j = 0; j < n; j++) {
        const segW = rw / n;
        ctx.fillStyle = j <= i ? accent : rgba(ink, 0.18);
        ctx.globalAlpha = 1 - fin;
        ctx.fillRect(rx0 + j * segW + 4, ry, segW - 8, 6);
        ctx.globalAlpha = 1;
      }
    }

    // Collection title on top of everything (moves to the header).
    text(ctx, v.collection, tX, tY, { size: tSize, weight: 400, family: SERIF, color: ink, align: 'center', alpha: tp });

    // Finale: contact strip of every look.
    if (fin > 0) {
      const cols = land ? n : Math.min(3, n);
      const rows = Math.ceil(n / cols);
      const area: Box = land ? { x: S.x, y: S.y + 120, w: S.w, h: 520 } : { x: S.x, y: vert ? S.y + 120 : S.y + 180, w: S.w, h: vert ? S.h - 520 : S.h - 480 };
      const gap = 16;
      const cw = (area.w - gap * (cols - 1)) / cols;
      const ch = Math.min(cw * 1.35, (area.h - gap * (rows - 1)) / rows);
      const oy = area.y + (area.h - (ch * rows + gap * (rows - 1))) / 2;
      for (let j = 0; j < n; j++) {
        const p = ease.outCubic(seg(t, finAt + j * 0.1, 0.6));
        if (p <= 0) continue;
        const b: Box = { x: area.x + (j % cols) * (cw + gap), y: oy + Math.floor(j / cols) * (ch + gap) + (1 - p) * 60, w: cw, h: ch };
        ctx.save();
        ctx.globalAlpha = p;
        ctx.beginPath();
        ctx.rect(b.x, b.y, b.w, b.h);
        ctx.clip();
        drawLook(j, b);
        ctx.restore();
        text(ctx, String(j + 1).padStart(2, '0'), b.x + 14, b.y + b.h - 26, { size: 28, weight: 800, color: '#FFFFFF', align: 'left', alpha: p });
      }
      const cp = t > finAt + 0.8 ? ease.outBack(seg(t, finAt + 0.8, 0.6)) : 0;
      const by = land ? S.y + S.h - 110 : S.y + S.h - (vert ? 150 : 130);
      ctaPill(ctx, v.cta, w / 2, by, S.w, accent, cp, { align: 'center', height: land ? 96 : 104 });
      text(ctx, v.contact, w / 2, by + (land ? 80 : 100), { size: fitSize(ctx, v.contact, S.w, 32, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, finAt + 1.2, 0.5)) });
    }
  },
};
