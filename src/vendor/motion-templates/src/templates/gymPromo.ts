import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { ctaPill, parts, safeArea } from './adKit.ts';

// Gym membership promo: your training footage in high contrast, three punch
// words slamming in on the beat between slanted stripes, then membership
// plans on cards that flip up side by side, an opening offer, and the
// address. Vertical, portrait and square.

export const gymPromo: MotionTemplate = {
  id: 'gym-membership-promo',
  name: 'Gym Membership Promo',
  description: 'Your training footage in high contrast, three punch words slamming in on the beat between slanted stripes, then your membership plans on cards that flip up side by side, an offer badge and the address. For gyms, boot camps, boxing and dance studios. Vertical, portrait and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'social.facebook.animated-facebook-reel',
  alsoFits: ['social.tiktok.tiktok-campaign-creative'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 8.5,
  fields: [
    ...clipFields('Training footage'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Gym name', type: 'text', default: 'Ironhouse Gym', maxLength: 30 },
    { key: 'words', label: 'Punch words (one per line, up to 3)', type: 'longtext', default: 'Stronger\nFitter\nEvery day', maxLength: 60 },
    {
      key: 'plans',
      label: 'Plans (one per line, "plan — price — detail", up to 3)',
      type: 'longtext',
      default: 'Daily — ₦3,000 — Gym floor access\nMonthly — ₦25,000 — Gym floor and classes\nQuarterly — ₦65,000 — Plus a fitness check',
      maxLength: 240,
      help: 'Use the prices you charge today.',
    },
    { key: 'offer', label: 'Offer badge (optional)', type: 'text', default: 'First session free', maxLength: 24 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Join today', maxLength: 24 },
    { key: 'contact', label: 'Address and hours', type: 'text', default: '5 Admiralty Way, Lekki · Open 5am – 10pm', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#D4FF3A' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent } = v;
    const on = onColor(accent);
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const words = lines(v.words, 3);
    const plans = lines(v.plans, 3).map(parts);
    const beat = 0.75;
    const wordsEnd = 0.4 + Math.max(1, words.length) * beat + 0.6;
    const plansAt = wordsEnd + 0.2;
    const endAt = d - 3.4;

    // Footage, desaturated feel through a dark wash; a little punch-zoom on each beat.
    const bi = Math.floor((t - 0.4) / beat);
    const punch = t < wordsEnd && bi >= 0 ? 1 - ease.outCubic(seg(t - 0.4 - bi * beat, 0, 0.3)) : 0;
    footage(ctx, img.clip, 0, 0, w, h, t, '#555555', 1.06 + punch * 0.05);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, h * 0.4, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.75)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Slanted stripes that sweep across between words.
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-0.22);
    const sweep = t < wordsEnd ? ((t - 0.4) / beat) % 1 : 1;
    for (let i = 0; i < 3; i++) {
      const sx = -w * 1.2 + (sweep + i * 0.12) * w * 2.4;
      ctx.fillStyle = rgba(accent, 0.18 - i * 0.05);
      ctx.fillRect(sx, -h, 60 - i * 15, h * 2);
    }
    ctx.restore();

    brandMark(ctx, img.logo, v.brand, S.x, S.y + 30, S.w * 0.6, vert ? 60 : 48, '#FFFFFF', 'left', ease.outCubic(seg(t, 0, 0.4)));

    // Punch words: each slams in large and holds until the next.
    if (t < wordsEnd + 0.2) {
      const k = Math.min(words.length - 1, Math.max(0, bi));
      const local = t - 0.4 - k * beat;
      const word = (words[k] ?? '').toUpperCase();
      const slam = ease.outCubic(seg(local, 0, 0.18));
      const out = 1 - ease.inCubic(seg(t, wordsEnd - 0.3, 0.3));
      if (t >= 0.4 && word) {
        const size = fitSize(ctx, word, S.w, vert ? 220 : 180, 900);
        const shake = (1 - ease.outCubic(seg(local, 0.15, 0.25))) * 10;
        ctx.save();
        ctx.globalAlpha = slam * out;
        ctx.translate(w / 2 + Math.sin(local * 90) * shake, h / 2 + (vert ? -40 : 0));
        ctx.scale(1.5 - 0.5 * slam, 1.5 - 0.5 * slam);
        ctx.rotate(-0.04);
        text(ctx, word, 6, 8, { size, weight: 900, color: rgba('#000000', 0.5) });
        text(ctx, word, 0, 0, { size, weight: 900, color: k === words.length - 1 ? accent : '#FFFFFF' });
        ctx.restore();
      }
    }

    // Plan cards flip up side by side (stacked in vertical).
    const toEnd = ease.inOutCubic(seg(t, endAt, 0.5));
    const n = Math.max(1, plans.length);
    const stack = vert;
    const gap = 24;
    const area: Box = stack ? { x: S.x, y: S.y + 220, w: S.w, h: S.h - 340 } : { x: S.x, y: S.y + (sq ? 170 : 220), w: S.w, h: S.h - (sq ? 350 : 440) };
    const cw = stack ? area.w : (area.w - gap * (n - 1)) / n;
    const ch = stack ? Math.min(250, (area.h - gap * (n - 1)) / n) : area.h;
    // Centre the stacked cards in their area.
    if (stack) area.y += (area.h - (ch * n + gap * (n - 1))) / 2;
    plans.forEach(([name = '', price = '', detail = ''], i) => {
      const p = ease.outBack(seg(t, plansAt + i * 0.25, 0.6)) * (1 - toEnd);
      if (p <= 0) return;
      const x = stack ? area.x : area.x + i * (cw + gap);
      const y = stack ? area.y + i * (ch + gap) : area.y;
      const hot = i === Math.min(1, n - 1);
      ctx.save();
      ctx.translate(x + cw / 2, y + ch);
      ctx.scale(1, Math.max(0.01, p));
      ctx.globalAlpha = Math.min(1, p);
      roundRect(ctx, -cw / 2, -ch, cw, ch, 24);
      ctx.fillStyle = hot ? accent : 'rgba(20,20,20,0.88)';
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.8);
      ctx.lineWidth = 3;
      ctx.stroke();
      const ink = hot ? on : '#FFFFFF';
      if (stack) {
        text(ctx, name.toUpperCase(), -cw / 2 + 40, -ch + 64, { size: fitSize(ctx, name.toUpperCase(), cw * 0.5, 40, 900), weight: 900, color: ink, align: 'left', spacing: 2 });
        text(ctx, detail, -cw / 2 + 40, -ch + 128, { size: fitSize(ctx, detail, cw * 0.55, 30, 500), weight: 500, color: rgba(ink, 0.8), align: 'left' });
        text(ctx, price, cw / 2 - 40, -ch / 2, { size: fitSize(ctx, price, cw * 0.4, 76, 900), weight: 900, color: ink, align: 'right' });
      } else {
        const fs = sq ? 30 : 34;
        text(ctx, name.toUpperCase(), 0, -ch + 60, { size: fitSize(ctx, name.toUpperCase(), cw - 40, fs, 900), weight: 900, color: ink, spacing: 2 });
        text(ctx, price, 0, -ch / 2 - 10, { size: fitSize(ctx, price, cw - 36, sq ? 64 : 72, 900), weight: 900, color: ink });
        paragraph(ctx, detail, 0, -ch / 2 + 50, cw - 40, ch / 2 - 70, { max: sq ? 24 : 28, weight: 500, color: rgba(ink, 0.85), align: 'center', lineH: 1.2 });
      }
      ctx.restore();
    });

    // Offer badge spinning in at the corner of the plans.
    const op = ease.outBack(seg(t, plansAt + n * 0.25 + 0.4, 0.6)) * (1 - toEnd);
    if (op > 0 && v.offer) {
      const r = vert ? 120 : 96;
      // Above the top-right corner of the plans, clear of the card titles.
      const bx = S.x + S.w - r * 0.8;
      const by = area.y - r * 0.85;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(0.2 - (1 - op) * 1.5);
      ctx.scale(op, op);
      ctx.beginPath();
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        const rr = i % 2 ? r : r * 0.88;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      paragraph(ctx, v.offer.toUpperCase(), 0, -r * 0.42, r * 1.45, r * 0.9, { max: vert ? 34 : 28, weight: 900, color: '#111111', align: 'center', lineH: 1.0 });
      ctx.restore();
    }

    // End: big gym name, button, address.
    const ep = ease.outCubic(seg(t, endAt + 0.2, 0.6));
    if (ep > 0) {
      ctx.fillStyle = rgba('#000000', 0.35 * ep);
      ctx.fillRect(0, 0, w, h);
      const cy = S.y + S.h * 0.42;
      ctx.save();
      ctx.globalAlpha = ep;
      ctx.translate(w / 2, cy);
      ctx.scale(1.2 - 0.2 * ep, 1.2 - 0.2 * ep);
      if (img.logo) brandMark(ctx, img.logo, v.brand, 0, 0, S.w * 0.8, 200, '#FFFFFF', 'center', 1);
      else text(ctx, v.brand.toUpperCase(), 0, 0, { size: fitSize(ctx, v.brand.toUpperCase(), S.w, vert ? 150 : 120, 900), weight: 900, color: '#FFFFFF' });
      ctx.restore();
      ctx.fillStyle = accent;
      ctx.fillRect(w / 2 - 80 * ep, cy + (vert ? 110 : 90), 160 * ep, 8);
      ctaPill(ctx, v.cta.toUpperCase(), w / 2, cy + (vert ? 230 : 180), S.w, accent, ease.outBack(seg(t, endAt + 0.6, 0.6)), { align: 'center', size: vert ? 50 : 40, height: vert ? 116 : 92 });
      paragraph(ctx, v.contact, w / 2, cy + (vert ? 330 : 260), S.w, 120, { max: vert ? 38 : 30, weight: 600, color: '#FFFFFF', align: 'center', alpha: ease.outCubic(seg(t, endAt + 1, 0.5)), lineH: 1.2 });
    }
  },
};
