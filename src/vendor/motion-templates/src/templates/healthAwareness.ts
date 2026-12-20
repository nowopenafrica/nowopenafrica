import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph, scrimBottom } from './videoKit.ts';
import { drawIcon, endCard, mixHex, safeArea } from './adKit.ts';

// Health awareness: your footage behind a topic badge and the key message,
// then up to three numbered steps on a card, each ticking in, the source of
// the advice, and a closing card with the helpline. Square, vertical and
// landscape.

export const healthAwareness: MotionTemplate = {
  id: 'health-awareness-ad',
  name: 'Health Awareness',
  description: 'Your footage behind a topic badge and the key message, then up to three numbered steps that tick in on a card, the source of the advice, and a closing card with the helpline. For clinics, pharmacies, NGOs and health programmes. Square, vertical and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'public.public-information-and-campaigns.public-health-awareness-animation',
  alsoFits: ['public.public-information-and-campaigns.public-service-announcement', 'public.public-information-and-campaigns.ngo-awareness-video', 'public.public-information-and-campaigns.community-campaign'],
  specId: 'social-feed-1x1',
  width: 1080,
  height: 1080,
  sizes: [SIZE.square('social-feed-1x1'), SIZE.vertical('ig-reel'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 9,
  fields: [
    ...clipFields('Your footage'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Organisation', type: 'text', default: 'Ikeja Community Clinic', maxLength: 40 },
    { key: 'topic', label: 'Topic', type: 'text', default: 'MALARIA SEASON', maxLength: 24 },
    { key: 'headline', label: 'Key message', type: 'text', default: 'Protect your family tonight', maxLength: 60 },
    {
      key: 'steps',
      label: 'Steps (one per line, up to 3)',
      type: 'longtext',
      default: 'Sleep under a treated mosquito net\nClear standing water around your home\nFever? Get tested within 24 hours',
      maxLength: 200,
      help: 'Use advice from your health authority, in plain words.',
    },
    { key: 'source', label: 'Source of the advice', type: 'text', default: 'Advice from the Lagos State Ministry of Health', maxLength: 60, help: 'Name where your advice comes from. Leave empty to hide.' },
    { key: 'cta', label: 'Closing message', type: 'text', default: 'Free testing at our clinic', maxLength: 30 },
    { key: 'helpline', label: 'Helpline or address', type: 'text', default: 'Call 0800 000 0000 · Mon – Sat', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#2EC4B6' },
    { key: 'background', label: 'Card colour', type: 'color', default: '#0B3C5D' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const steps = lines(v.steps, 3);
    const endAt = d - 4;
    const cardAt = 3.6;
    const slot = (endAt - cardAt - 1.6) / Math.max(1, steps.length);
    const srcAt = cardAt + 0.6 + steps.length * slot;

    // Footage with a colour wash.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.12 - 0.1 * seg(t, 0, d));
    ctx.fillStyle = rgba(bg, 0.35);
    ctx.fillRect(0, 0, w, h);
    scrimBottom(ctx, w, h, 0.3, 0.8);

    // Topic badge and headline; they move up when the card arrives.
    const cardIn = ease.inOutCubic(seg(t, cardAt, 0.7));
    // Landscape has room beside the card, so the headline keeps its size there.
    const shrink = land ? 0 : cardIn;
    const hp = ease.outCubic(seg(t, 0.3, 0.6));
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 26, 360, 56, '#FFFFFF', 'left', hp);
    const by = S.y + 100;
    const ts = fitSize(ctx, v.topic, S.w * 0.7, 36, 900);
    ctx.save();
    ctx.globalAlpha = hp;
    ctx.font = font(ts, 900);
    const bw = Math.min(S.w, ctx.measureText(v.topic).width + 110);
    roundRect(ctx, S.x, by, bw, 64, 32);
    ctx.fillStyle = accent;
    ctx.fill();
    drawIcon(ctx, 'shield', S.x + 36, by + 32, 34, onColor(accent));
    ctx.restore();
    text(ctx, v.topic, S.x + 66, by + 34, { size: ts, weight: 900, color: onColor(accent), align: 'left', alpha: hp, spacing: 2 });
    const hl = ease.outCubic(seg(t, 0.8, 0.7));
    const headTop = by + 100;
    const headSize = land ? 96 : vert ? 104 : 84;
    const fullH = land ? 360 : vert ? 520 : 420;
    const smallH = land ? 200 : vert ? 260 : 180;
    paragraph(ctx, v.headline, S.x, headTop + (1 - hl) * 30, land ? 1100 - 300 * cardIn : S.w, fullH - (fullH - smallH) * shrink, { max: headSize - headSize * 0.35 * shrink, weight: 900, color: '#FFFFFF', alpha: hl, lineH: 1.02 });

    // Steps card.
    if (cardIn > 0) {
      const cb: Box = land
        ? { x: 960, y: 140, w: 860, h: 800 }
        : { x: S.x, y: headTop + smallH + 20, w: S.w, h: S.y + S.h - (headTop + smallH + 20) };
      ctx.save();
      ctx.globalAlpha = cardIn;
      ctx.translate(0, (1 - cardIn) * 80);
      roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 32);
      ctx.fillStyle = rgba(bg, 0.94);
      ctx.fill();
      ctx.restore();
      const ink = onColor(bg);
      const pad = land ? 50 : 36;
      const rowH = (cb.h - pad * 2 - (v.source ? 70 : 0)) / 3;
      steps.forEach((s, i) => {
        const p = ease.outBack(seg(t, cardAt + 0.6 + i * slot, 0.5));
        if (p <= 0) return;
        const cy = cb.y + pad + rowH * i + rowH / 2;
        const r = Math.min(46, rowH * 0.3);
        ctx.save();
        ctx.translate(cb.x + pad + r, cy);
        ctx.scale(p, p);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.restore();
        text(ctx, String(i + 1), cb.x + pad + r, cy + 2, { size: r * 1.1, weight: 900, color: onColor(accent), alpha: Math.min(1, p) });
        // Measure first (drawn invisibly), then centre the text on its number.
        const sx = cb.x + pad + r * 2 + 30;
        const sw = cb.w - pad * 2 - r * 2 - 90;
        const so = { max: land ? 46 : vert ? 46 : 38, weight: 700, color: ink, lineH: 1.1 };
        const m = paragraph(ctx, s, sx, cy, sw, rowH * 0.8, { ...so, alpha: 0 });
        paragraph(ctx, s, sx, cy - m.height / 2, sw, rowH * 0.8, { ...so, alpha: Math.min(1, p) });
        // Tick once the step is in.
        const tk = ease.outCubic(seg(t, cardAt + 0.6 + i * slot + 0.6, 0.4));
        if (tk > 0) {
          ctx.save();
          ctx.globalAlpha = tk;
          drawIcon(ctx, 'check', cb.x + cb.w - pad - 20, cy, 40, accent);
          ctx.restore();
        }
      });
      if (v.source) {
        const sp = ease.outCubic(seg(t, srcAt, 0.5));
        text(ctx, v.source, cb.x + pad, cb.y + cb.h - pad - 20, { size: fitSize(ctx, v.source, cb.w - pad * 2, 30, 600), weight: 600, color: ink, align: 'left', alpha: sp * 0.75 });
      }
    }

    // Closing card with the helpline.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      const dark = mixHex(bg, '#000000', 0.2);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * ep, h);
      ctx.clip();
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = 0.08;
      drawIcon(ctx, 'shield', w * 0.8, h * 0.75, Math.min(w, h) * 0.6, '#FFFFFF');
      ctx.restore();
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.brand, cta: v.cta, lines: [v.helpline, v.source], ink: onColor(dark), accent, big: land ? 1 : 1.1 });
      ctx.restore();
    }
  },
};
