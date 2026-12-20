import { type MotionTemplate, SIZE, cover, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, paragraph } from './videoKit.ts';

// A company announcement: a kicker, the headline, a short paragraph and the
// date, over your footage. Add a photo of a person for appointments and
// welcomes ("Please welcome our new CFO"); it appears in a ring with their
// name and role. Landscape 16:9 and square 1:1.

interface Layout {
  clip: Box;
  text: Box;
  photo: { x: number; y: number; r: number };
  head: number;
  bug: { x: number; y: number };
}

const LAYOUT: Record<'landscape' | 'square', Layout> = {
  landscape: { clip: { x: 0, y: 0, w: 1920, h: 1080 }, text: { x: 110, y: 300, w: 980, h: 640 }, photo: { x: 1480, y: 470, r: 250 }, head: 96, bug: { x: 110, y: 110 } },
  square: { clip: { x: 0, y: 0, w: 1080, h: 470 }, text: { x: 80, y: 560, w: 920, h: 460 }, photo: { x: 860, y: 450, r: 140 }, head: 72, bug: { x: 80, y: 80 } },
};

export const corporateAnnouncement: MotionTemplate = {
  id: 'corporate-announcement-video',
  name: 'Company Announcement',
  description: 'A kicker, headline, short paragraph and date over your footage. Add a person’s photo for appointments and welcomes: it appears in a ring with their name and role. Landscape 16:9 and square 1:1. Choose 10, 15 or 20 seconds.',
  deliverableId: 'corporate.corporate-communication.corporate-announcement',
  alsoFits: [
    'corporate.corporate-communication.employee-announcement',
    'corporate.corporate-communication.corporate-milestone-announcement',
    'social.linkedin.animated-corporate-announcement',
    'social.x-and-other-social-platforms.animated-social-announcement',
  ],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 5,
  fields: [
    ...clipFields(),
    { key: 'photo', label: 'Person’s photo (optional, for appointments)', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Company name', type: 'text', default: 'Pamoja Bank', maxLength: 40 },
    { key: 'kicker', label: 'Kicker', type: 'text', default: 'Announcement', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'We are opening our first branch in Kigali', maxLength: 80 },
    { key: 'body', label: 'Short paragraph', type: 'longtext', default: 'From 3 March, customers in Rwanda can open accounts, get business loans and send money home from our new branch on KN 4 Avenue.', maxLength: 240 },
    { key: 'name', label: 'Person’s name (with the photo)', type: 'text', default: 'Aline Uwase', maxLength: 40 },
    { key: 'role', label: 'Person’s role (with the photo)', type: 'text', default: 'Country Manager, Rwanda', maxLength: 50 },
    { key: 'date', label: 'Date line', type: 'text', default: 'Kigali · 3 March 2026', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#00B3A4' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#0A2540' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const L = LAYOUT[shape === 'square' ? 'square' : 'landscape'];
    const sq = shape === 'square';
    const ink = onColor(bg);
    const out = 1 - ease.inOutCubic(seg(t, d - 0.6, 0.6)) * 0.4;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    footage(ctx, img.clip, L.clip.x, L.clip.y, L.clip.w, L.clip.h, t, accent, 1.08 - 0.06 * seg(t, 0, d));

    if (!sq) {
      // Brand colour over the left two-thirds, fading into the clip.
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, rgba(bg, 0.96));
      g.addColorStop(0.5, rgba(bg, 0.85));
      g.addColorStop(0.8, rgba(bg, img.photo ? 0.55 : 0.1));
      g.addColorStop(1, rgba(bg, img.photo ? 0.45 : 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = accent;
      ctx.fillRect(0, L.clip.h, w * ease.outExpo(seg(t, 0.3, 0.8)), 8);
    }

    // Logo bug.
    brandMark(ctx, img.logo, v.brand, L.bug.x, L.bug.y, 280, 64, sq ? '#FFFFFF' : ink, 'left', ease.outCubic(seg(t, 0.2, 0.5)));

    // Kicker pill, headline, body, date.
    const T = L.text;
    const kp = ease.outBack(seg(t, 0.5, 0.5));
    if (kp > 0) {
      const label = v.kicker.toUpperCase();
      const ks = 30;
      ctx.font = font(ks, 800);
      const kw = ctx.measureText(label).width + 50;
      ctx.save();
      ctx.translate(T.x, T.y);
      ctx.scale(kp, kp);
      roundRect(ctx, 0, -30, kw, 60, 30);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, label, 25, 2, { size: ks, weight: 800, color: onColor(accent), align: 'left', spacing: 3 });
      ctx.restore();
    }
    const hp = ease.outCubic(seg(t, 0.8, 0.7));
    const head = paragraph(ctx, v.headline, T.x, T.y + 60 + (1 - hp) * 30, T.w - (sq && img.photo ? 180 : 0), T.h * 0.5, { max: L.head, weight: 900, color: ink, alpha: hp, lineH: 1.04 });
    const bp = ease.outCubic(seg(t, 1.5, 0.7));
    const body = paragraph(ctx, v.body, T.x, T.y + 100 + head.height, T.w, T.h * 0.36, { max: sq ? 34 : 40, weight: 500, color: ink, alpha: bp * 0.85, lineH: 1.3 });
    const dp = ease.outCubic(seg(t, 2.2, 0.5));
    const dateY = T.y + 150 + head.height + body.height;
    text(ctx, v.date, T.x, dateY, { size: fitSize(ctx, v.date, T.w, 32, 700), weight: 700, color: accent, align: 'left', alpha: dp });
    if (sq && img.photo && v.name) {
      const who = v.role ? `${v.name} · ${v.role}` : v.name;
      text(ctx, who, T.x, Math.min(h - 50, dateY + 50), { size: fitSize(ctx, who, T.w, 30, 700), weight: 700, color: ink, align: 'left', alpha: ease.outCubic(seg(t, 1.8, 0.6)) });
    }

    // Person: photo in a ring, with name and role.
    if (img.photo) {
      const P = L.photo;
      const pp = ease.outBack(seg(t, 1.2, 0.8));
      if (pp > 0) {
        ctx.save();
        ctx.translate(P.x, P.y);
        ctx.scale(pp, pp);
        ctx.beginPath();
        ctx.arc(0, 0, P.r + 14, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, P.r, 0, Math.PI * 2);
        ctx.clip();
        cover(ctx, img.photo, -P.r, -P.r, P.r * 2, P.r * 2);
        ctx.restore();
        // Rotating arc around the ring.
        ctx.save();
        ctx.strokeStyle = rgba('#FFFFFF', 0.8 * Math.min(1, pp));
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(P.x, P.y, P.r + 34, t * 0.8, t * 0.8 + 1.4);
        ctx.stroke();
        ctx.restore();
      }
      if (!sq) {
        const np = ease.outCubic(seg(t, 1.8, 0.6));
        text(ctx, v.name, P.x, P.y + P.r + 90, { size: fitSize(ctx, v.name, 640, 52, 900), weight: 900, color: '#FFFFFF', alpha: np });
        text(ctx, v.role, P.x, P.y + P.r + 150, { size: fitSize(ctx, v.role, 640, 34, 600), weight: 600, color: '#FFFFFF', alpha: np * 0.85 });
      }
    }

    if (out < 1) {
      ctx.fillStyle = rgba(bg, 1 - out);
      ctx.fillRect(0, 0, w, h);
    }
  },
};
