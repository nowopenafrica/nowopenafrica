import { type MotionTemplate, SERIF, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph, scrimBottom } from './videoKit.ts';
import { endCard, parts, safeArea } from './adKit.ts';

// Private dining and catering: the venue footage with the headline, the
// kinds of events you host as chips, then up to three packages as cards
// (name, what's included, the starting price), ending on how to book.
// Vertical reel, portrait and landscape screen.

export const privateDining: MotionTemplate = {
  id: 'private-dining-catering',
  name: 'Private Dining & Catering',
  description: 'Your venue footage with the headline, the kinds of events you host as chips, then up to three packages as cards with what is included and the starting price, ending on how to book. For restaurants, lounges, hotels and caterers. Vertical reel, portrait and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.food-and-hospitality.hospitality-service-showcase',
  alsoFits: ['lifestyle.food-and-hospitality.hospitality-campaign'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 9,
  fields: [
    ...clipFields('Venue or event footage'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'The Terrace Lounge', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Private dining & events', maxLength: 40 },
    { key: 'occasions', label: 'Occasions (one per line, up to 5)', type: 'longtext', default: 'Birthdays\nBridal showers\nCorporate dinners\nAnniversaries\nProposals', maxLength: 160 },
    {
      key: 'packages',
      label: 'Packages (one per line, "name — what’s included — price", up to 3)',
      type: 'longtext',
      default: 'Intimate — Up to 12 guests, 3-course menu — from ₦250,000\nCelebration — Up to 40 guests, buffet & mocktails — from ₦900,000\nFull venue — Up to 120 guests, DJ & decor — from ₦3,000,000',
      maxLength: 400,
      help: 'Use the prices you actually charge.',
    },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book your event', maxLength: 30 },
    { key: 'contact', label: 'Contact', type: 'text', default: 'events@terracelounge.ng · 0812 000 0000', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#C9A227' },
    { key: 'background', label: 'Card colour', type: 'color', default: '#16202A' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const occ = lines(v.occasions, 5);
    const pk = lines(v.packages, 3).map(parts);
    const occAt = 1.6;
    const pkAt = Math.max(occAt + occ.length * 0.25 + 2.2, d * 0.32);
    const endAt = d - 3.4;

    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.12 - 0.08 * seg(t, 0, d));
    const dim = 0.25 + 0.35 * ease.inOutCubic(seg(t, pkAt - 0.5, 0.8));
    ctx.fillStyle = rgba('#000000', dim);
    ctx.fillRect(0, 0, w, h);
    scrimBottom(ctx, w, h, 0.4, 0.6);

    // Brand and headline.
    const hp = ease.outCubic(seg(t, 0.2, 0.7));
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 30, 360, 60, '#FFFFFF', 'left', hp);
    const hl = paragraph(ctx, v.headline, S.x, S.y + 90 + (1 - hp) * 20, land ? 1000 : S.w, land ? 180 : 240, { max: land ? 96 : vert ? 110 : 84, weight: 400, family: SERIF, color: '#FFFFFF', alpha: hp, lineH: 1.02 });

    // Occasions as chips that wrap.
    let cx = S.x;
    let cy = S.y + 90 + hl.height + 60;
    const chipOut = land ? 1 : 1 - ease.inOutCubic(seg(t, pkAt - 0.6, 0.5));
    occ.forEach((s, i) => {
      const at = occAt + i * 0.25;
      if (t <= at) return;
      const p = ease.outBack(seg(t, at, 0.5)) * chipOut;
      const fs = land ? 34 : vert ? 40 : 32;
      ctx.font = font(fs, 700);
      const cw = ctx.measureText(s).width + 60;
      if (cx + cw > S.x + (land ? 1000 : S.w)) {
        cx = S.x;
        cy += fs * 2;
      }
      ctx.save();
      ctx.translate(cx + cw / 2, cy);
      ctx.scale(p, p);
      roundRect(ctx, -cw / 2, -fs * 0.8, cw, fs * 1.6, fs * 0.8);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = rgba('#000000', 0.35);
      ctx.fill();
      text(ctx, s, 0, 2, { size: fs, weight: 700, color: '#FFFFFF' });
      ctx.restore();
      cx += cw + 14;
    });

    // Package cards.
    const n = Math.max(1, pk.length);
    const area: Box = land ? { x: S.x, y: 470, w: S.w, h: 420 } : { x: S.x, y: vert ? S.y + 420 : S.y + 330, w: S.w, h: vert ? S.h - 440 : S.h - 330 };
    const out = 1 - ease.inCubic(seg(t, endAt - 0.4, 0.4));
    pk.forEach(([name = '', incl = '', price = ''], i) => {
      const at = pkAt + i * 0.5;
      if (t <= at) return;
      const p = ease.outBack(seg(t, at, 0.7));
      const gap = land ? 30 : vert ? 28 : 20;
      const b: Box = land
        ? { x: area.x + i * ((area.w + gap) / n), y: area.y, w: (area.w + gap) / n - gap, h: area.h }
        : { x: area.x, y: area.y + i * ((area.h + gap) / n), w: area.w, h: (area.h + gap) / n - gap };
      ctx.save();
      ctx.globalAlpha = Math.min(1, p) * out;
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2 + (1 - Math.min(1, p)) * 80);
      roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 28);
      ctx.fillStyle = rgba(bg, 0.92);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.7);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(-b.w / 2 + 40, -b.h / 2 + (land ? 50 : 36), 60, 5);
      ctx.restore();
      const a = Math.min(1, p) * out;
      const ox = b.x + 40;
      const iw = b.w - 80;
      if (land) {
        text(ctx, name, ox, b.y + 110, { size: fitSize(ctx, name, iw, 56, 400, SERIF), weight: 400, family: SERIF, color: ink, align: 'left', alpha: a });
        paragraph(ctx, incl, ox, b.y + 160, iw, 120, { max: 34, weight: 500, color: ink, alpha: a * 0.8, lineH: 1.25 });
        text(ctx, price, ox, b.y + b.h - 60, { size: fitSize(ctx, price, iw, 50, 900), weight: 900, color: accent, align: 'left', alpha: a });
      } else {
        const fsN = vert ? 56 : 44;
        text(ctx, name, ox, b.y + b.h * 0.36, { size: fitSize(ctx, name, iw * 0.5, fsN, 400, SERIF), weight: 400, family: SERIF, color: ink, align: 'left', alpha: a });
        text(ctx, price, b.x + b.w - 40, b.y + b.h * 0.36, { size: fitSize(ctx, price, iw * 0.48, vert ? 46 : 38, 900), weight: 900, color: accent, align: 'right', alpha: a });
        paragraph(ctx, incl, ox, b.y + b.h * 0.36 + fsN * 0.7, iw, b.h * 0.5, { max: vert ? 36 : 28, weight: 500, color: ink, alpha: a * 0.8, lineH: 1.2 });
      }
    });

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      ctx.save();
      ctx.fillStyle = rgba(bg, ep);
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.brand, cta: v.cta, lines: [v.headline, v.contact], ink, accent, big: land ? 1 : 1.1 });
    }
  },
};
