import { type MotionTemplate, SIZE, ease, fitSize, font, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, lines, paragraph } from './videoKit.ts';
import { drawIcon, mixHex, parts, safeArea } from './adKit.ts';

// Event programme: a timeline line draws down the screen and each session
// pops in beside its time, then a highlight travels down the day. Animated,
// no footage. Vertical story, portrait and landscape stage screen.

export const eventProgramme: MotionTemplate = {
  id: 'event-programme',
  name: 'Event Programme',
  description: 'The day’s running order: a timeline draws down the screen, each session pops in beside its time, then a highlight travels down the day. For conferences, weddings, church programmes and launches. Vertical story, portrait and landscape stage screen. Choose 10, 15 or 20 seconds.',
  deliverableId: 'events.event-promotion.event-schedule-animation',
  alsoFits: ['faith.worship-and-live-presentation.service-schedule-animation', 'events.conference-and-exhibition.session-introduction'],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('stage-led-16x9')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 6,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'kicker', label: 'Kicker', type: 'text', default: 'PROGRAMME', maxLength: 24 },
    { key: 'event', label: 'Event name', type: 'text', default: 'Women in Business Breakfast', maxLength: 50 },
    { key: 'when', label: 'Date and venue', type: 'text', default: 'Saturday 8 February · Radisson Blu, Accra', maxLength: 60 },
    {
      key: 'sessions',
      label: 'Sessions (one per line, "time — session — detail", up to 6)',
      type: 'longtext',
      default: '08:00 — Registration & breakfast\n09:00 — Welcome address — Mrs Efua Asante\n09:30 — Keynote: Growing past ten staff\n10:30 — Panel: Getting your first loan\n12:00 — Networking lunch\n13:30 — Close & group photo',
      maxLength: 400,
    },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E4572E' },
    { key: 'background', label: 'Background', type: 'color', default: '#FFF8F0' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const rows = lines(v.sessions, 6).map(parts);
    const n = Math.max(1, rows.length);
    const listAt = 1.2;
    const step = Math.min(0.5, (d * 0.45) / n);
    const tourAt = listAt + n * step + 0.6;
    const tourSlot = (d - 0.6 - tourAt) / n;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Soft corner shapes.
    ctx.fillStyle = rgba(accent, 0.08);
    ctx.beginPath();
    ctx.arc(w + 60, -60, Math.min(w, h) * 0.45 + Math.sin(t) * 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-80, h + 80, Math.min(w, h) * 0.35, 0, Math.PI * 2);
    ctx.fill();

    // Header (left column in landscape).
    const hp = ease.outCubic(seg(t, 0.1, 0.6));
    const hw = land ? 640 : S.w;
    let y = S.y;
    if (img.logo) {
      brandMark(ctx, img.logo, '', S.x, y + 40, 260, 80, ink, 'left', hp);
      y += 100;
    }
    text(ctx, v.kicker, S.x, y + 20, { size: fitSize(ctx, v.kicker, hw, 34, 900), weight: 900, color: accent, align: 'left', alpha: hp, spacing: 5 });
    const ev = paragraph(ctx, v.event, S.x, y + 60, hw, land ? 330 : 200, { max: land ? 80 : 72, weight: 900, color: ink, alpha: hp, lineH: 1.03 });
    const wy = y + 60 + ev.height + 24;
    ctx.save();
    ctx.globalAlpha = hp;
    drawIcon(ctx, 'calendar', S.x + 20, wy + 22, 34, accent);
    ctx.restore();
    paragraph(ctx, v.when, S.x + 54, wy, hw - 54, 100, { max: 34, weight: 600, color: ink, alpha: hp * 0.85 });

    // Timeline.
    const lx = land ? 820 : S.x + 20;
    const top = land ? S.y + 20 : wy + 140;
    const bottom = land ? S.y + S.h - 20 : S.y + S.h;
    const rowH = (bottom - top) / n;
    const lp = ease.inOutCubic(seg(t, listAt - 0.3, n * step + 0.3));
    ctx.save();
    ctx.strokeStyle = rgba(ink, 0.18);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(lx, top + rowH / 2);
    ctx.lineTo(lx, top + rowH / 2 + (rowH * (n - 1)) * lp);
    ctx.stroke();
    ctx.restore();

    // Which row is highlighted, eased between rows.
    const tourPos = t < tourAt ? -1 : Math.min(n - 1, (t - tourAt) / tourSlot);
    const curRow = Math.floor(tourPos);
    const moveP = ease.inOutCubic(Math.min(1, ((tourPos - curRow) * tourSlot) / 0.5));
    const hlY = tourPos < 0 ? -1 : top + rowH / 2 + rowH * (curRow + (curRow < n - 1 ? moveP : 0));
    if (hlY > 0) {
      const hp2 = ease.outCubic(seg(t, tourAt, 0.4));
      ctx.save();
      ctx.globalAlpha = hp2;
      roundRect(ctx, lx - 30, hlY - rowH * 0.44, (land ? w - 100 : S.x + S.w) - lx + 30, rowH * 0.88, 22);
      ctx.fillStyle = rgba(accent, 0.12);
      ctx.fill();
      ctx.restore();
    }

    rows.forEach(([time = '', title = '', detail = ''], i) => {
      const at = listAt + i * step;
      if (t <= at) return;
      const p = ease.outBack(seg(t, at, 0.45));
      const cy = top + rowH / 2 + rowH * i;
      const near = hlY > 0 ? Math.max(0, 1 - Math.abs(hlY - cy) / rowH) : 0;
      // Dot on the line.
      ctx.save();
      ctx.translate(lx, cy);
      ctx.scale(p, p);
      ctx.beginPath();
      ctx.arc(0, 0, 14 + near * 6, 0, Math.PI * 2);
      ctx.fillStyle = near > 0.5 ? accent : bg;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = accent;
      ctx.stroke();
      ctx.restore();
      // Time pill, then the session.
      const a = Math.min(1, p);
      const vert = shape === 'vertical';
      const ts = land ? 34 : vert ? 40 : 32;
      const ph = vert ? 62 : 52;
      ctx.font = font(ts, 900);
      const pw = ctx.measureText(time).width + 36;
      ctx.save();
      ctx.globalAlpha = a;
      roundRect(ctx, lx + 40, cy - ph / 2 - (detail ? 18 : 0), pw, ph, ph / 2);
      ctx.fillStyle = near > 0.5 ? accent : mixHex(bg, ink, 0.1);
      ctx.fill();
      ctx.restore();
      text(ctx, time, lx + 40 + pw / 2, cy - (detail ? 18 : 0) + 1, { size: ts, weight: 900, color: near > 0.5 ? onColor(accent) : ink, alpha: a });
      const sx = lx + 40 + pw + 24;
      const sw = (land ? w - 100 : S.x + S.w) - sx - 10;
      text(ctx, title, sx + (1 - a) * 30, cy - (detail ? 18 : 0) + 2, { size: fitSize(ctx, title, sw, land ? 42 : vert ? 50 : 38, 800), weight: 800, color: ink, align: 'left', alpha: a });
      if (detail) text(ctx, detail, sx, cy + (vert ? 36 : 30), { size: fitSize(ctx, detail, sw, land ? 30 : vert ? 34 : 28, 600), weight: 600, color: ink, align: 'left', alpha: a * 0.7 });
    });
  },
};
