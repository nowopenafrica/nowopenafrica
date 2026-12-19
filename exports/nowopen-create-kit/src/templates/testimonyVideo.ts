import { type MotionTemplate, SERIF, SIZE, ease, fitSize, footage, rgba, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph, scrimBottom } from './videoKit.ts';
import { safeArea } from './adKit.ts';

// Church testimony: opens on a title card over the person's footage — the
// word "Testimony" and the headline of what happened — then their name on a
// lower third while key lines from their story appear as large quotes, and
// closes on the church name, a scripture and service times. Vertical story,
// portrait and stage screen.

export const testimonyVideo: MotionTemplate = {
  id: 'church-testimony',
  name: 'Church Testimony',
  description: 'Opens on a title card over the person’s footage with the headline of their testimony, then their name on a lower third while key lines from their story appear as large quotes, closing on the church name, a scripture and service times. Vertical story, portrait and stage screen. Choose 30, 45 or 60 seconds.',
  deliverableId: 'faith.church-and-ministry.church-testimony-video',
  alsoFits: [],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('stage-led-16x9')],
  fps: 30,
  duration: 45,
  durations: [30, 45, 60],
  loop: false,
  posterTime: 2.5,
  fields: [
    ...clipFields('Footage of the person sharing'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'kicker', label: 'Small title', type: 'text', default: 'Testimony', maxLength: 20 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'God gave me a new job after two years of waiting', maxLength: 70, help: 'In the person’s own words, with their permission.' },
    { key: 'name', label: 'Name', type: 'text', default: 'Sister Grace O.', maxLength: 36 },
    { key: 'detail', label: 'Line under the name (optional)', type: 'text', default: 'Member since 2015 · Choir', maxLength: 40 },
    {
      key: 'quotes',
      label: 'Key lines from the story (one per line, up to 4)',
      type: 'longtext',
      default: 'I had sent out over a hundred applications.\nThe church prayed with me every Wednesday.\nThe call came on the morning of my birthday.\nI want you to know: keep trusting Him.',
      maxLength: 400,
      help: 'Lines the person actually said.',
    },
    { key: 'scripture', label: 'Closing scripture (optional)', type: 'text', default: '“Wait for the Lord; be strong and take heart.” — Psalm 27:14', maxLength: 100 },
    { key: 'church', label: 'Church name', type: 'text', default: 'Grace Assembly International', maxLength: 50 },
    { key: 'services', label: 'Service times', type: 'text', default: 'Sundays 8am & 10:30am · Wednesdays 6pm', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E8B04B' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const quotes = lines(v.quotes, 4);
    const introEnd = 4.5;
    const endAt = d - 5;
    const span = (endAt - introEnd - 1) / Math.max(1, quotes.length);

    // Footage throughout; darker under the title and closing cards.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.04);
    const dim = Math.max(1 - ease.inOutCubic(seg(t, introEnd - 0.6, 0.8)), ease.inOutCubic(seg(t, endAt, 0.8)));
    ctx.fillStyle = `rgba(8,6,12,${0.25 + 0.5 * dim})`;
    ctx.fillRect(0, 0, w, h);

    // Title card.
    const tIn = ease.outCubic(seg(t, 0.3, 0.8));
    const tOut = ease.inCubic(seg(t, introEnd - 0.8, 0.7));
    const ta = tIn * (1 - tOut);
    if (ta > 0) {
      const cy = h * (vert ? 0.42 : 0.4);
      const k = v.kicker.toUpperCase();
      text(ctx, k, w / 2, cy - (land ? 150 : 170), { size: land ? 34 : 36, weight: 800, color: accent, alpha: ta, spacing: 10 });
      ctx.fillStyle = rgba(accent, ta);
      const lw = 140 * ease.outCubic(seg(t, 0.6, 0.8));
      ctx.fillRect(w / 2 - lw / 2, cy - (land ? 115 : 130), lw, 4);
      paragraph(ctx, v.headline, w / 2, cy - (land ? 80 : 90) + (1 - tIn) * 30, S.w, land ? 300 : 460, { max: land ? 84 : vert ? 88 : 70, weight: 400, family: SERIF, color: '#FFFFFF', align: 'center', alpha: ta, lineH: 1.12 });
    }

    // Lower third with the name.
    const lp = ease.outCubic(seg(t, introEnd, 0.7)) * (1 - ease.inCubic(seg(t, endAt - 0.5, 0.5)));
    if (lp > 0) {
      const L: Box = land ? { x: S.x, y: S.y + S.h - 130, w: 760, h: 130 } : { x: S.x, y: S.y + S.h - 150, w: S.w, h: 150 };
      scrimBottom(ctx, w, h, h * 0.55, 0.65 * lp);
      ctx.save();
      ctx.globalAlpha = lp;
      ctx.fillStyle = accent;
      ctx.fillRect(L.x, L.y, 8, L.h * lp);
      text(ctx, v.name, L.x + 34 - (1 - lp) * 30, L.y + L.h * 0.34, { size: fitSize(ctx, v.name, L.w - 40, land ? 54 : 58, 800), weight: 800, color: '#FFFFFF', align: 'left' });
      if (v.detail) text(ctx, v.detail, L.x + 34, L.y + L.h * 0.76, { size: fitSize(ctx, v.detail, L.w - 40, land ? 32 : 34, 500), weight: 500, color: rgba('#FFFFFF', 0.8), align: 'left' });
      ctx.restore();
    }

    // Key lines as big quotes, one at a time in the upper part of the frame.
    quotes.forEach((q, i) => {
      const at = introEnd + 1 + i * span;
      const a = Math.min(ease.outCubic(seg(t, at, 0.7)), 1 - ease.inCubic(seg(t, at + span - 0.8, 0.7)));
      if (a <= 0) return;
      const Q: Box = land ? { x: S.x, y: S.y + 20, w: S.w * 0.7, h: S.h * 0.55 } : { x: S.x, y: S.y + 20, w: S.w, h: S.h * 0.5 };
      text(ctx, '“', Q.x - 6, Q.y + 70, { size: land ? 220 : 240, weight: 400, family: SERIF, color: accent, align: 'left', alpha: a });
      paragraph(ctx, q, Q.x, Q.y + (land ? 140 : 170) + (1 - a) * 20, Q.w, Q.h - 150, { max: land ? 72 : vert ? 76 : 60, weight: 400, family: SERIF, color: '#FFFFFF', alpha: a, lineH: 1.15, stroke: rgba('#000000', 0.25) });
    });

    // Closing card.
    const ep = ease.outCubic(seg(t, endAt + 0.4, 0.8));
    if (ep > 0) {
      const cy = h * 0.4;
      if (v.scripture) paragraph(ctx, v.scripture, w / 2, cy - (land ? 200 : 260), S.w * (land ? 0.8 : 1), land ? 200 : 300, { max: land ? 52 : 56, weight: 400, family: SERIF, color: '#FFFFFF', align: 'center', alpha: ep, lineH: 1.2 });
      const bp = ease.outCubic(seg(t, endAt + 1.2, 0.7));
      brandMark(ctx, img.logo, v.church, w / 2, cy + (land ? 110 : 150), S.w, land ? 80 : 90, accent, 'center', bp);
      text(ctx, v.services, w / 2, cy + (land ? 210 : 270), { size: fitSize(ctx, v.services, S.w, land ? 38 : 40, 600), weight: 600, color: '#FFFFFF', alpha: ease.outCubic(seg(t, endAt + 1.6, 0.6)) });
    }
  },
};
