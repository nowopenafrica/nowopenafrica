import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, lines, paragraph } from './videoKit.ts';

// A business event promo: the event name, date, time and venue with drawn
// icons, up to three speakers, then a register call to action. Your clip sits
// behind a slanted edge on landscape and across the top on square.

type Icon = 'date' | 'time' | 'place';

function icon(ctx: CanvasRenderingContext2D, kind: Icon, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'date') {
    roundRect(ctx, x - s / 2, y - s * 0.4, s, s * 0.85, s * 0.12);
    ctx.stroke();
    ctx.fillRect(x - s / 2, y - s * 0.4, s, s * 0.22);
    ctx.beginPath();
    ctx.moveTo(x - s * 0.25, y - s * 0.55);
    ctx.lineTo(x - s * 0.25, y - s * 0.32);
    ctx.moveTo(x + s * 0.25, y - s * 0.55);
    ctx.lineTo(x + s * 0.25, y - s * 0.32);
    ctx.stroke();
  } else if (kind === 'time') {
    ctx.beginPath();
    ctx.arc(x, y, s * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - s * 0.25);
    ctx.lineTo(x, y);
    ctx.lineTo(x + s * 0.2, y + s * 0.12);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(x, y - s * 0.12, s * 0.3, Math.PI, 0);
    ctx.lineTo(x, y + s * 0.5);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y - s * 0.12, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const split = (s: string): [string, string] => {
  const m = /^(.*?)\s*(?:—|–|:| - )\s*(.+)$/.exec(s);
  return m ? [m[1], m[2]] : [s, ''];
};

export const eventPromo: MotionTemplate = {
  id: 'business-event-promo',
  name: 'Business Event Promo',
  description: 'Your event’s name, date, time and venue with drawn icons, up to three speakers, then a register call to action, over your clip. For masterclasses, launches, conferences and community events. Landscape 16:9 and square 1:1. Choose 15, 20 or 30 seconds.',
  deliverableId: 'social.linkedin.animated-professional-event-promotion',
  alsoFits: [
    'faith.other-religious-and-community-institutions.community-event-announcement',
    'social.x-and-other-social-platforms.animated-promotional-graphic',
    'education.education.online-course-promotion',
  ],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 5.5,
  fields: [
    ...clipFields(),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Organiser', type: 'text', default: 'Lagos SME Hub', maxLength: 40 },
    { key: 'kicker', label: 'Kicker', type: 'text', default: 'Free masterclass', maxLength: 30 },
    { key: 'title', label: 'Event name', type: 'text', default: 'Selling online: grow your shop in 2026', maxLength: 70 },
    { key: 'date', label: 'Date', type: 'text', default: 'Saturday 14 February', maxLength: 40 },
    { key: 'time', label: 'Time', type: 'text', default: '10:00 – 13:00 WAT', maxLength: 30 },
    { key: 'venue', label: 'Venue', type: 'text', default: 'Victoria Island, Lagos · and online', maxLength: 50 },
    { key: 'speakers', label: 'Speakers (one per line, "Name — role", up to 3)', type: 'longtext', default: 'Tolu Adeyemi — Founder, ShopEasy\nKwame Mensah — Head of Payments, PayWave', maxLength: 200 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Register free', maxLength: 30 },
    { key: 'link', label: 'Where to register', type: 'text', default: 'lagossmehub.ng/masterclass', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#7C5CFF' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#111827' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const sq = shape === 'square';
    const ink = onColor(bg);
    const ctaAt = d - 4.5;
    const swap = ease.inOutCubic(seg(t, ctaAt, 0.6));
    const speakers = lines(v.speakers, 3).map(split);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Clip: right side behind a slanted edge (landscape), or the top band (square).
    ctx.save();
    ctx.beginPath();
    if (sq) ctx.rect(0, 0, w, 420);
    else {
      const e = 1040 - 120 * ease.outCubic(seg(t, 0, 1));
      ctx.moveTo(e + 160, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h);
      ctx.lineTo(e - 160, h);
      ctx.closePath();
    }
    ctx.clip();
    if (sq) footage(ctx, img.clip, 0, 0, w, 420, t, accent, 1.08);
    else footage(ctx, img.clip, 760, 0, w - 760, h, t, accent, 1.08 - 0.06 * seg(t, 0, d));
    ctx.restore();
    if (!sq) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 12;
      const e = 1040 - 120 * ease.outCubic(seg(t, 0, 1));
      ctx.beginPath();
      ctx.moveTo(e + 160, 0);
      ctx.lineTo(e - 160, h);
      ctx.stroke();
    }

    const X = sq ? 80 : 110;
    const TW = sq ? w - 160 : 820;
    const top = sq ? 470 : 150;
    brandMark(ctx, img.logo, v.brand, sq ? 70 : X, sq ? 70 : top - 40, 260, 56, sq ? '#FFFFFF' : ink, 'left', ease.outCubic(seg(t, 0.2, 0.5)));

    const before = 1 - swap;
    // Kicker and title.
    const kp = ease.outCubic(seg(t, 0.5, 0.5)) * before;
    text(ctx, v.kicker.toUpperCase(), X, top + (sq ? 20 : 90), { size: fitSize(ctx, v.kicker.toUpperCase(), TW, 32, 800), weight: 800, color: accent, align: 'left', alpha: kp, spacing: 5 });
    const tp = ease.outCubic(seg(t, 0.7, 0.7)) * before;
    const title = paragraph(ctx, v.title, X, top + (sq ? 50 : 130) + (1 - tp) * 30, TW, sq ? 170 : 300, { max: sq ? 66 : 84, weight: 900, color: ink, alpha: tp, lineH: 1.04 });

    // Date, time, venue rows.
    let y = top + (sq ? 90 : 190) + title.height;
    const rows: [Icon, string][] = [['date', v.date], ['time', v.time], ['place', v.venue]];
    const rowH = sq ? 58 : 76;
    rows.forEach(([k, s], i) => {
      if (!s) return;
      const p = ease.outCubic(seg(t, 1.4 + i * 0.25, 0.5)) * before;
      if (p <= 0) return;
      ctx.save();
      ctx.globalAlpha = p;
      icon(ctx, k, X + 22, y, sq ? 34 : 40, accent);
      ctx.restore();
      text(ctx, s, X + 70 + (1 - p) * 20, y, { size: fitSize(ctx, s, TW - 80, sq ? 34 : 40, 700), weight: 700, color: ink, align: 'left', alpha: p });
      y += rowH;
    });

    // Speakers (landscape only: square has no room).
    if (!sq && speakers.length) {
      const sy = Math.max(y + 30, 800);
      speakers.forEach(([name, role], i) => {
        const p = ease.outCubic(seg(t, 2.4 + i * 0.3, 0.5)) * before;
        if (p <= 0) return;
        const x = X + i * 280;
        ctx.save();
        ctx.globalAlpha = p;
        ctx.beginPath();
        ctx.arc(x + 32, sy + 32, 32, 0, Math.PI * 2);
        ctx.fillStyle = rgba(accent, 0.25);
        ctx.fill();
        ctx.restore();
        const initials = name.split(/\s+/).map((n) => n[0] ?? '').join('').slice(0, 2).toUpperCase();
        text(ctx, initials, x + 32, sy + 34, { size: 26, weight: 900, color: ink, alpha: p });
        text(ctx, name, x, sy + 100, { size: fitSize(ctx, name, 260, 26, 800), weight: 800, color: ink, align: 'left', alpha: p });
        paragraph(ctx, role, x, sy + 120, 250, 60, { max: 20, weight: 500, color: ink, alpha: p * 0.75 });
      });
    }

    // Call to action.
    if (swap > 0) {
      const ap = ease.outCubic(seg(t, ctaAt + 0.3, 0.6));
      const at = sq ? 520 : 300;
      paragraph(ctx, v.title, X, at + (1 - ap) * 20, TW, sq ? 140 : 220, { max: sq ? 48 : 60, weight: 800, color: ink, alpha: ap * 0.8, lineH: 1.08 });
      text(ctx, `${v.date} · ${v.time}`, X, at + (sq ? 190 : 270), { size: fitSize(ctx, `${v.date} · ${v.time}`, TW, 34, 700), weight: 700, color: accent, align: 'left', alpha: ap });
      const cp = ease.outBack(seg(t, ctaAt + 0.8, 0.6));
      if (cp > 0) {
        const cs = fitSize(ctx, v.cta, TW - 120, 50, 900);
        ctx.font = font(cs, 900);
        const bw = Math.min(TW, ctx.measureText(v.cta).width + 120);
        ctx.save();
        ctx.translate(X, at + (sq ? 290 : 400));
        ctx.scale(cp, cp);
        roundRect(ctx, 0, -55, bw, 110, 55);
        ctx.fillStyle = accent;
        ctx.fill();
        text(ctx, v.cta, bw / 2, 2, { size: cs, weight: 900, color: onColor(accent) });
        ctx.restore();
      }
      text(ctx, v.link, X, at + (sq ? 390 : 520), { size: fitSize(ctx, v.link, TW, 38, 600), weight: 600, color: ink, align: 'left', alpha: ease.outCubic(seg(t, ctaAt + 1.2, 0.5)) * 0.9 });
    }
  },
};
