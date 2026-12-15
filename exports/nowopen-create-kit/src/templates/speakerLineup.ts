import { type MotionTemplate, SIZE, ease, fitSize, onColor, rgba, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { endCard, mixHex, parts, personCircle, safeArea } from './adKit.ts';

// Speaker lineup: each speaker gets a featured moment (large photo, name and
// role), then all of them gather in one row or grid, then how to register.
// Vertical story, portrait and landscape stage screen.

const KEYS = ['speaker1', 'speaker2', 'speaker3', 'speaker4'];

export const speakerLineup: MotionTemplate = {
  id: 'event-speaker-lineup',
  name: 'Speaker Lineup',
  description: 'Each speaker gets a featured moment with a large photo, name and role, then the whole lineup gathers together and the video ends on how to register. For conferences, summits, church conferences and panels. Vertical story, portrait and landscape stage screen. Choose 15, 20 or 30 seconds.',
  deliverableId: 'events.event-promotion.event-speaker-introduction',
  alsoFits: ['events.conference-and-exhibition.speaker-introduction', 'faith.worship-and-live-presentation.worship-speaker-introduction', 'faith.worship-and-live-presentation.conference-speaker-graphics'],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('stage-led-16x9')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 3.5,
  fields: [
    ...KEYS.map((key, i) => ({ key, label: `Speaker ${i + 1} photo`, type: 'image' as const })),
    { key: 'speakers', label: 'Speakers (one per line, "Name — role", in photo order, up to 4)', type: 'longtext', default: 'Dr Amara Nwosu — CEO, Kora Health\nTunde Bakare — Founder, Farmcrowd\nWanjiru Mwangi — Director, Nairobi Tech Hub\nKofi Mensah — Partner, Accra Ventures', maxLength: 300 },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'kicker', label: 'Kicker', type: 'text', default: 'MEET THE SPEAKERS', maxLength: 30 },
    { key: 'event', label: 'Event name', type: 'text', default: 'Africa Builders Summit 2027', maxLength: 50 },
    { key: 'when', label: 'Date and venue', type: 'text', default: '14 March · Landmark Centre, Lagos', maxLength: 60 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Register free', maxLength: 30 },
    { key: 'contact', label: 'Link', type: 'text', default: 'buildersummit.africa', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F7B32B' },
    { key: 'background', label: 'Background', type: 'color', default: '#101935' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const people = lines(v.speakers, 4).map(parts);
    const n = Math.max(1, people.length);
    const endAt = d - 3.5;
    const groupAt = endAt - 3;
    const firstAt = 1.6;
    const slot = (groupAt - firstAt) / n;

    // Background: diagonal light bands drifting.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const x = ((t * 40 + i * w * 0.4) % (w * 1.6)) - w * 0.3;
      ctx.fillStyle = rgba(accent, 0.05 + i * 0.01);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 140, 0);
      ctx.lineTo(x + 140 - h * 0.5, h);
      ctx.lineTo(x - h * 0.5, h);
      ctx.fill();
    }
    ctx.restore();

    // Header: brand, kicker and event name stay at the top.
    const hp = ease.outCubic(seg(t, 0.2, 0.6));
    brandMark(ctx, img.logo, v.event, S.x, S.y + 26, land ? 600 : S.w, 56, ink, 'left', hp * (img.logo ? 1 : 0));
    text(ctx, v.kicker, S.x, S.y + (img.logo ? 100 : 30), { size: fitSize(ctx, v.kicker, S.w, 38, 900), weight: 900, color: accent, align: 'left', alpha: hp, spacing: 4 });
    if (!img.logo) paragraph(ctx, v.event, S.x, S.y + 70, land ? 1100 : S.w, 130, { max: land ? 60 : 64, weight: 900, color: ink, alpha: hp, lineH: 1.04 });

    // Featured speaker.
    const fi = Math.floor((t - firstAt) / slot);
    if (t >= firstAt && t < groupAt && fi < n) {
      const lt = t - firstAt - fi * slot;
      const p = ease.outCubic(seg(lt, 0, 0.5)) * (1 - ease.inCubic(seg(lt, slot - 0.35, 0.35)));
      const [name = '', role = ''] = people[fi];
      const r = land ? 260 : shape === 'vertical' ? 300 : 230;
      const cx = land ? S.x + 360 : w / 2;
      const cy = land ? h / 2 + 60 : S.y + (shape === 'vertical' ? 560 : 470);
      ctx.save();
      ctx.globalAlpha = p;
      // Accent arc sweeping round the photo.
      ctx.strokeStyle = accent;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ease.outCubic(seg(lt, 0.1, 0.9)));
      ctx.stroke();
      ctx.translate(cx, cy);
      ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
      personCircle(ctx, img[KEYS[fi]], 0, 0, r, accent, rgba(ink, 0.15), 0);
      ctx.restore();
      const tx = land ? cx + r + 110 : w / 2;
      const ty = land ? cy - 70 : cy + r + 90;
      const align = land ? 'left' : 'center';
      const tw = land ? w - tx - 100 : S.w;
      if (land) text(ctx, `0${fi + 1}`, tx, ty - 50, { size: 34, weight: 900, color: accent, align, alpha: p });
      const nm = paragraph(ctx, name, tx + (1 - p) * (land ? 40 : 0), ty, tw, 180, { max: land ? 84 : 72, weight: 900, color: ink, align, alpha: p, lineH: 1.02 });
      paragraph(ctx, role, tx, ty + nm.height + 16, tw, 110, { max: land ? 42 : 40, weight: 600, color: ink, align, alpha: p * 0.8 });
    }

    // The whole lineup together.
    const gOut = 1 - ease.inCubic(seg(t, endAt - 0.2, 0.4));
    if (t > groupAt && gOut > 0) {
      const cols = land ? n : 2;
      const rows = Math.ceil(n / cols);
      const area: Box = land ? { x: S.x, y: 300, w: S.w, h: 640 } : { x: S.x, y: S.y + 220, w: S.w, h: S.h - 260 };
      const cw = area.w / cols;
      const chh = Math.min(area.h / rows, land ? 640 : 460);
      const r = Math.min(cw * 0.36, chh * 0.3);
      people.forEach(([name = '', role = ''], i) => {
        if (t <= groupAt + i * 0.12) return;
        const p = ease.outBack(seg(t, groupAt + i * 0.12, 0.5)) * gOut;
        const cx = area.x + (i % cols) * cw + cw / 2;
        const cy = area.y + Math.floor(i / cols) * chh + r + 10;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p);
        ctx.translate(cx, cy);
        ctx.scale(p, p);
        personCircle(ctx, img[KEYS[i]], 0, 0, r, accent, accent, 6);
        ctx.restore();
        text(ctx, name, cx, cy + r + 50, { size: fitSize(ctx, name, cw - 30, 40, 800), weight: 800, color: ink, alpha: Math.min(1, p) });
        text(ctx, role, cx, cy + r + 96, { size: fitSize(ctx, role, cw - 30, 28, 600), weight: 600, color: ink, alpha: Math.min(1, p) * 0.75 });
      });
    }

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      const dark = mixHex(bg, '#000000', 0.3);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, h * (1 - ep), w, h * ep);
      ctx.clip();
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.event, cta: v.cta, lines: [v.when, v.contact], ink: onColor(dark), accent, big: land ? 1 : 1.1 });
      ctx.restore();
    }
  },
};
