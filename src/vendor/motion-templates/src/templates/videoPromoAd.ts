import { type MotionTemplate, type Shape, ease, fitSize, footage, font, onColor, roundRect, seg, text } from '../engine.ts';
import { type Box, FOUR_SIZES, clipFields, lerpBox, paragraph, scrimBottom } from './videoKit.ts';

// Your footage carries the ad; headline, offer and call to action build over
// it, then the clip shrinks into a branded end card for the last 4 seconds.
// Layouts: text over the lower part of the clip on vertical, portrait and
// square; a solid brand panel beside the clip on landscape.
interface Layout {
  clip: Box;
  end: Box; // where the clip sits on the end card
  text: Box; // headline/offer/CTA column
  panel?: Box; // solid colour behind the text (landscape)
  bug: { x: number; y: number };
  align: CanvasTextAlign;
  head: number; // max headline size
}

const LAYOUT: Record<Shape, (w: number, h: number) => Layout> = {
  // Vertical keeps everything above the bottom ~420 px and left of the right
  // ~120 px, where Reels/TikTok put their own buttons.
  vertical: (w, h) => ({ clip: { x: 0, y: 0, w, h }, end: { x: 140, y: 300, w: 800, h: 800 }, text: { x: 80, y: 860, w: 860, h: 620 }, bug: { x: 80, y: 260 }, align: 'left', head: 108 }),
  portrait: (w, h) => ({ clip: { x: 0, y: 0, w, h }, end: { x: 190, y: 110, w: 700, h: 560 }, text: { x: 70, y: 760, w: 940, h: 540 }, bug: { x: 70, y: 80 }, align: 'left', head: 92 }),
  square: (w, h) => ({ clip: { x: 0, y: 0, w, h }, end: { x: 240, y: 90, w: 600, h: 420 }, text: { x: 70, y: 600, w: 940, h: 430 }, bug: { x: 70, y: 70 }, align: 'left', head: 84 }),
  landscape: (w, h) => ({ clip: { x: 740, y: 0, w: w - 740, h }, end: { x: 960, y: 170, w: 840, h: 520 }, text: { x: 90, y: 200, w: 580, h: 700 }, panel: { x: 0, y: 0, w: 740, h }, bug: { x: 90, y: 90 }, align: 'left', head: 96 }),
};

export const videoPromoAd: MotionTemplate = {
  id: 'video-promo-ad',
  name: 'Video Promo Ad',
  description: 'Your footage with a headline, offer and call to action building over it, then a branded end card. Four layouts: 9:16, 4:5, 1:1 and 16:9. Choose 15, 20 or 30 seconds.',
  deliverableId: 'social.instagram.reels.reels-advertisement',
  alsoFits: [
    'social.tiktok.tiktok-promotional-video',
    'social.tiktok.tiktok-product-advertisement',
    'social.youtube.youtube-promotional-advertisement',
    'social.facebook.animated-facebook-advertisement',
    'social.x-and-other-social-platforms.animated-social-advertisement',
    'digital.digital-campaign-advertising.promotional-display-advertisement',
    'digital.digital-campaign-advertising.brand-awareness-advertisement',
  ],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'yt-landscape'),
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 6,
  fields: [
    ...clipFields(),
    { key: 'brand', label: 'Brand', type: 'text', default: 'Zuri Juice Co.', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Cold-pressed. Made fresh in Nairobi every morning.', maxLength: 80 },
    { key: 'offer', label: 'Offer', type: 'text', default: 'Buy 2, get 1 free', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Order on WhatsApp', maxLength: 30 },
    { key: 'contact', label: 'Contact line on the end card', type: 'text', default: '0712 000 000 · zurijuice.co.ke', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF7A1A' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#14301F' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const L = LAYOUT[shape](w, h);
    const { accent, background: bg } = v;
    const endAt = d - 4;
    const endP = ease.inOutCubic(seg(t, endAt, 0.8));

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Clip: full layout box, easing into the end-card box.
    const cb = lerpBox(L.clip, L.end, endP);
    ctx.save();
    if (endP > 0) {
      roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 28 * endP);
      ctx.clip();
    }
    footage(ctx, img.clip, cb.x, cb.y, cb.w, cb.h, t, accent, 1.06 - 0.06 * seg(t, 0, d));
    ctx.restore();

    const before = 1 - seg(t, endAt - 0.2, 0.4);
    if (!L.panel) {
      ctx.save();
      ctx.globalAlpha = before;
      scrimBottom(ctx, w, h, shape === 'vertical' ? 0.36 : 0.4, 0.82);
      ctx.restore();
    } else {
      ctx.fillStyle = bg;
      ctx.fillRect(L.panel.x, L.panel.y, L.panel.w * Math.max(before, 1 - endP), L.panel.h);
    }
    const ink = L.panel ? onColor(bg) : '#FFFFFF';

    // Brand bug.
    const bp = ease.outCubic(seg(t, 0.3, 0.5)) * before;
    if (bp > 0) {
      ctx.save();
      ctx.globalAlpha = bp;
      ctx.font = font(36, 800);
      const bw = ctx.measureText(v.brand).width + 48;
      roundRect(ctx, L.bug.x, L.bug.y - 32, bw, 64, 32);
      ctx.fillStyle = L.panel ? accent : 'rgba(0,0,0,0.45)';
      ctx.fill();
      text(ctx, v.brand, L.bug.x + 24, L.bug.y + 2, { size: 36, weight: 800, color: L.panel ? onColor(accent) : '#FFFFFF', align: 'left' });
      ctx.restore();
    }

    // Headline → offer → call to action, stacked in the text column.
    const T = L.text;
    const hp = ease.outCubic(seg(t, 0.7, 0.7)) * before;
    const head = paragraph(ctx, v.headline, T.x, T.y + (1 - hp) * 40, T.w, T.h * 0.55, { max: L.head, weight: 900, color: ink, alpha: hp, lineH: 1.05 });
    let y = T.y + head.height + 30;

    const offerAt = Math.min(endAt - 3, d * 0.3);
    const op = ease.outBack(seg(t, offerAt, 0.6)) * before;
    if (op > 0) {
      const os = fitSize(ctx, v.offer, T.w - 60, 64, 900);
      ctx.font = font(os, 900);
      const ow = ctx.measureText(v.offer).width + 60;
      ctx.save();
      ctx.translate(T.x, y + 50);
      ctx.scale(op, op);
      ctx.rotate(-0.03);
      roundRect(ctx, 0, -50, ow, 100, 14);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.offer, 30, 3, { size: os, weight: 900, color: onColor(accent), align: 'left' });
      ctx.restore();
    }
    y += 140;

    const ctaAt = Math.min(endAt - 1.5, d * 0.5);
    const cp = ease.outCubic(seg(t, ctaAt, 0.5)) * before;
    if (cp > 0) {
      const cs = fitSize(ctx, v.cta, T.w - 80, 46, 800);
      text(ctx, `${v.cta}  →`, T.x + (1 - cp) * -30, y + 30, { size: cs, weight: 800, color: ink, align: 'left', alpha: cp });
      ctx.fillStyle = accent;
      ctx.fillRect(T.x, y + 66, 120 * cp, 6);
    }

    // End card text under (or beside) the framed clip.
    const ep = ease.outCubic(seg(t, endAt + 0.5, 0.6));
    if (ep > 0) {
      const ink2 = onColor(bg);
      const land = shape === 'landscape';
      const cx = land ? 480 : w / 2;
      const top = land ? 330 : L.end.y + L.end.h + (shape === 'vertical' ? 110 : 70);
      const tw = land ? 720 : w - 160;
      const big = shape === 'square' ? 64 : 80;
      text(ctx, v.brand, cx, top + (1 - ep) * 30, { size: fitSize(ctx, v.brand, tw, big, 900), weight: 900, color: ink2, alpha: ep });
      const pp = ease.outBack(seg(t, endAt + 0.9, 0.5));
      if (pp > 0) {
        const cs = fitSize(ctx, v.cta, tw - 120, 46, 800);
        ctx.font = font(cs, 800);
        const pw = Math.min(tw, ctx.measureText(v.cta).width + 110);
        ctx.save();
        ctx.translate(cx, top + (shape === 'square' ? 110 : 140));
        ctx.scale(pp, pp);
        roundRect(ctx, -pw / 2, -50, pw, 100, 50);
        ctx.fillStyle = accent;
        ctx.fill();
        text(ctx, v.cta, 0, 2, { size: cs, weight: 800, color: onColor(accent) });
        ctx.restore();
      }
      text(ctx, v.contact, cx, top + (shape === 'square' ? 200 : 250), { size: fitSize(ctx, v.contact, tw, 36, 600), weight: 600, color: ink2, alpha: ease.outCubic(seg(t, endAt + 1.2, 0.5)) * 0.85 });
    }
  },
};
