import { type MotionTemplate, SIZE, cover, ease, fitSize, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, mixHex, safeArea } from './adKit.ts';

// Hotel weekend offer: a door hanger swings onto a door handle over your
// photo. The front shows the offer and the price; it flips to show what the
// stay includes and when it is valid, then the booking button and contact
// slide in beneath it. Square, portrait and story.

export const hotelOffer: MotionTemplate = {
  id: 'hotel-weekend-offer',
  name: 'Hotel Weekend Offer',
  description: 'A door hanger swings onto a door handle over your photo: the offer and price on the front, then it flips to show what the stay includes and when the offer is valid, with the booking button and contact beneath. For hotels, resorts, guest houses and short-let apartments. Square, portrait and story. Choose 10, 15 or 20 seconds.',
  deliverableId: 'digital.digital-campaign-advertising.animated-promotional-offer',
  alsoFits: ['lifestyle.food-and-hospitality.hospitality-campaign'],
  specId: 'social-feed-1x1',
  width: 1080,
  height: 1080,
  sizes: [SIZE.square('social-feed-1x1'), SIZE.portrait('social-feed-4x5'), SIZE.vertical('social-story-9x16')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 3,
  fields: [
    { key: 'photo', label: 'Photo of the hotel or room', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Hotel name', type: 'text', default: 'The Palm Court Hotel', maxLength: 40 },
    { key: 'kicker', label: 'Kicker', type: 'text', default: 'Weekend getaway', maxLength: 30 },
    { key: 'offer', label: 'The offer', type: 'text', default: 'Stay 2 nights, pay for 1', maxLength: 50 },
    { key: 'price', label: 'Price', type: 'text', default: '₦85,000', maxLength: 20, help: 'The full price a guest pays, with taxes if they apply.' },
    { key: 'priceNote', label: 'Price note', type: 'text', default: 'per room, two nights', maxLength: 40 },
    { key: 'includes', label: 'Includes (one per line, up to 3)', type: 'longtext', default: 'Breakfast for two\nLate check-out at 2pm\nPool and gym access', maxLength: 150 },
    { key: 'valid', label: 'When it is valid', type: 'text', default: 'Fri – Sun stays until 31 March', maxLength: 50 },
    { key: 'terms', label: 'Terms (short)', type: 'text', default: 'Subject to availability.', maxLength: 60 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Reserve now', maxLength: 26 },
    { key: 'contact', label: 'Phone or website', type: 'text', default: '0809 000 0000 · palmcourt.example', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E07A5F' },
    { key: 'background', label: 'Background', type: 'color', default: '#1E2A3A' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const sq = shape === 'square';
    const S = safeArea(shape, w, h);
    const inc = lines(v.includes, 3);
    const flipAt = d * 0.42;
    const ctaAt = d * 0.66;

    // Photo, slowly pushing in, darkened towards the hanger side.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (img.photo) cover(ctx, img.photo, 0, 0, w, h, 1.08 - 0.08 * seg(t, 0, d));
    else {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, mix(accent, bg, 0.55));
      g.addColorStop(1, bg);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = rgba(bg, 0.55);
    ctx.fillRect(0, 0, w, h);

    // Brand along the top.
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 40, S.w * 0.7, 70, '#ffffff', 'left', ease.outCubic(seg(t, 0.2, 0.6)));

    // The hanger: hung from a handle, swinging with damped motion.
    const hw = Math.min(S.w * (sq ? 0.56 : 0.76), 640);
    const ctaRoom = sq ? 200 : 260;
    const hh = Math.min(S.h - 150 - ctaRoom, hw * 1.7);
    const hx = sq ? S.x + S.w - hw / 2 - 10 : S.x + S.w / 2;
    const hy = S.y + 140;
    // Handle.
    ctx.save();
    ctx.fillStyle = '#b8b8c0';
    ctx.beginPath();
    ctx.arc(hx, hy, 30, 0, Math.PI * 2);
    ctx.fill();
    roundRect(ctx, hx - 4, hy - 16, sq ? -hw * 0.5 : hw * 0.42, 32, 16);
    ctx.fill();
    ctx.restore();

    const drop = ease.outCubic(seg(t, 0.3, 0.7));
    const st = Math.max(0, t - 0.6);
    const angle = (1 - drop) * 0.9 + 0.32 * Math.exp(-st * 1.6) * Math.cos(st * 5.2) * drop + 0.03 * Math.exp(-Math.max(0, t - flipAt) * 2) * Math.sin(Math.max(0, t - flipAt) * 6) * (t > flipAt ? 1 : 0);
    const flip = ease.inOutCubic(seg(t, flipAt, 0.7));
    const sx = Math.abs(Math.cos(flip * Math.PI));
    const back = flip > 0.5;
    ctx.save();
    ctx.translate(hx, hy - (1 - drop) * 200);
    ctx.globalAlpha = drop;
    ctx.rotate(angle);
    ctx.scale(Math.max(0.02, sx), 1);
    // Shadow.
    ctx.save();
    ctx.translate(14, 18);
    roundRect(ctx, -hw / 2, -50, hw, hh, 34);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fill();
    ctx.restore();
    // Card with the hole and the slit.
    ctx.beginPath();
    roundRect(ctx, -hw / 2, -50, hw, hh, 34);
    ctx.moveTo(48, 0);
    ctx.arc(0, 0, 48, 0, Math.PI * 2, true);
    const paper = mixHex(bg, '#ffffff', 0.92);
    ctx.fillStyle = back ? paper : accent;
    ctx.fill('evenodd');
    const cink = back ? onColor(paper) : onColor(accent);
    ctx.fillStyle = back ? accent : rgba('#000000', 0.18);
    ctx.fillRect(-4, 48, 8, 46);
    const top = 120;
    const iw = hw - 90;
    if (!back) {
      text(ctx, v.kicker.toUpperCase(), 0, top + 20, { size: fitSize(ctx, v.kicker.toUpperCase(), iw, 34, 800), weight: 800, color: rgba(cink, 0.8), spacing: 4 });
      ctx.fillStyle = rgba(cink, 0.5);
      ctx.fillRect(-60, top + 56, 120, 4);
      const op = paragraph(ctx, v.offer, 0, top + 86, iw, hh * 0.38, { max: Math.min(86, hw * 0.13), weight: 900, color: cink, align: 'center', lineH: 1.02 });
      const py = top + 86 + op.height + (hh - top - 86 - op.height - 50) / 2;
      text(ctx, v.price, 0, py - 6, { size: fitSize(ctx, v.price, iw, Math.min(110, hw * 0.17), 900), weight: 900, color: cink });
      text(ctx, v.priceNote, 0, py + 58, { size: fitSize(ctx, v.priceNote, iw, 34, 600), weight: 600, color: rgba(cink, 0.8) });
    } else {
      // Mirror back so the text reads the right way round after the flip.
      text(ctx, 'YOUR STAY INCLUDES', 0, top + 20, { size: fitSize(ctx, 'YOUR STAY INCLUDES', iw, 30, 800), weight: 800, color: accent, spacing: 3 });
      const rh = Math.min(110, (hh - top - 260) / Math.max(1, inc.length));
      inc.forEach((it, i) => {
        const p = ease.outCubic(seg(t, flipAt + 0.5 + i * 0.2, 0.5));
        const y = top + 80 + i * rh + rh / 2;
        ctx.save();
        ctx.globalAlpha *= p;
        ctx.beginPath();
        ctx.arc(-iw / 2 + 26, y, 24, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        drawIcon(ctx, 'check', -iw / 2 + 26, y, 26, onColor(accent));
        paragraph(ctx, it, -iw / 2 + 66, y - Math.min(40, rh * 0.36) * 0.6, iw - 66, rh, { max: Math.min(40, rh * 0.36), weight: 700, color: cink, lineH: 1.1 });
        ctx.restore();
      });
      const vy = hh - 50 - 150;
      ctx.fillStyle = rgba(cink, 0.12);
      ctx.fillRect(-iw / 2, vy - 20, iw, 2);
      drawIcon(ctx, 'calendar', -iw / 2 + 22, vy + 30, 36, accent);
      paragraph(ctx, v.valid, -iw / 2 + 60, vy + 10, iw - 60, 70, { max: 34, weight: 700, color: cink, lineH: 1.1 });
      paragraph(ctx, v.terms, -iw / 2, vy + 84, iw, 50, { max: 24, weight: 500, color: rgba(cink, 0.65), lineH: 1.1 });
    }
    ctx.restore();

    // Button and contact beneath the hanger.
    const by = hy + hh - 50 + (sq ? 70 : 100);
    const cp = ease.outBack(seg(t, ctaAt, 0.6));
    const bx = sq ? hx : S.x + S.w / 2;
    ctaPill(ctx, v.cta, bx, by, Math.min(S.w, sq ? hw + 80 : S.w), accent, cp, { align: 'center', size: 44, height: 96 });
    text(ctx, v.contact, bx, by + 92, { size: fitSize(ctx, v.contact, sq ? hw + 120 : S.w, 34, 600), weight: 600, color: '#ffffff', alpha: ease.outCubic(seg(t, ctaAt + 0.3, 0.5)) });
  },
};
