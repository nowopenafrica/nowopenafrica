import { type MotionTemplate, SIZE, ease, fitSize, font, footage, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { type IconName, drawIcon, endCard, parts, personCircle, safeArea } from './adKit.ts';

// Course introduction: class footage in one panel with the course title and
// level; the modules arrive as stops along a learning path, a marker
// travelling down it; then three fact tiles (starts, format, fee) and the
// tutor; ending on how to enrol. Landscape presentation, vertical reel and
// portrait.

const ICONS: IconName[] = ['calendar', 'clock', 'tag'];

export const courseIntro: MotionTemplate = {
  id: 'course-introduction',
  name: 'Course Introduction',
  description: 'Your class or campus footage beside the course title and level; the modules arrive as stops along a learning path with a marker travelling down it; then three fact tiles (when it starts, the format, the fee) and the tutor, ending on how to enrol. For schools, academies, training centres and tutors. Landscape presentation, vertical reel and portrait. Choose 15, 20 or 30 seconds.',
  deliverableId: 'education.education.course-introduction',
  alsoFits: ['education.education.training-video-opener'],
  specId: 'presentation-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('presentation-16x9'), SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 8,
  fields: [
    ...clipFields('Class or campus footage'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'photo', label: 'Tutor’s photo (optional)', type: 'image' },
    { key: 'school', label: 'School or academy', type: 'text', default: 'Lagos Code Academy', maxLength: 40 },
    { key: 'course', label: 'Course title', type: 'text', default: 'Data Analysis with Excel & Power BI', maxLength: 60 },
    { key: 'level', label: 'Level and length', type: 'text', default: 'Beginner · 8 weeks', maxLength: 30 },
    { key: 'modules', label: 'Modules (one per line, up to 6)', type: 'longtext', default: 'Spreadsheet basics\nCleaning messy data\nFormulas & pivot tables\nCharts that tell a story\nPower BI dashboards\nFinal project', maxLength: 300 },
    {
      key: 'facts',
      label: 'Facts (one per line, "label — value", up to 3)',
      type: 'longtext',
      default: 'Starts — Monday 3 March\nFormat — Saturdays, in class or online\nFee — ₦150,000',
      maxLength: 200,
      help: 'Use your real dates and fees.',
    },
    { key: 'tutor', label: 'Tutor', type: 'text', default: 'Taught by Ngozi Eze, data analyst', maxLength: 60 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Enrol now', maxLength: 30 },
    { key: 'contact', label: 'Contact', type: 'text', default: 'lagoscode.ng · 0810 000 0000', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#2F6FED' },
    { key: 'background', label: 'Panel colour', type: 'color', default: '#0E1525' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const mods = lines(v.modules, 6);
    const facts = lines(v.facts, 3).map(parts);
    const modAt = 2.2;
    const factAt = Math.max(modAt + mods.length * 0.5 + 2.2, d * 0.45);
    const endAt = d - 3.4;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Footage panel: slides in from the left (landscape) or drops from the top.
    const fp = ease.outCubic(seg(t, 0, 0.9));
    const fb: Box = land ? { x: 0, y: 0, w: w * 0.44, h } : { x: 0, y: 0, w, h: vert ? h * 0.36 : h * 0.34 };
    ctx.save();
    if (land) ctx.translate(-(1 - fp) * fb.w, 0);
    else ctx.translate(0, -(1 - fp) * fb.h);
    footage(ctx, img.clip, fb.x, fb.y, fb.w, fb.h, t, accent, 1.1 - 0.06 * seg(t, 0, d));
    const sg = land ? ctx.createLinearGradient(0, h * 0.35, 0, h) : ctx.createLinearGradient(0, fb.h * 0.2, 0, fb.h);
    sg.addColorStop(0, rgba('#000000', 0));
    sg.addColorStop(1, rgba('#000000', 0.8));
    ctx.fillStyle = sg;
    ctx.fillRect(fb.x, fb.y, fb.w, fb.h);
    ctx.restore();

    // Title block over the footage.
    const tp = ease.outCubic(seg(t, 0.5, 0.8));
    const tx = land ? 80 : S.x;
    const tw = land ? fb.w - 160 : S.w;
    brandMark(ctx, img.logo, v.school, tx, land ? 90 : vert ? S.y - 100 : 70, 360, 56, '#FFFFFF', 'left', tp);
    const titleH = land ? 300 : vert ? 220 : 170;
    const titleY = land ? h - 140 - titleH : fb.h - 60 - titleH;
    const ttl = paragraph(ctx, v.course, tx, titleY + (1 - tp) * 30, tw, titleH, { max: land ? 80 : vert ? 76 : 62, weight: 900, color: '#FFFFFF', alpha: tp, lineH: 1.04 });
    const lp = ease.outBack(seg(t, 1.1, 0.5));
    if (t > 1.1) {
      const fs = land ? 30 : 30;
      ctx.font = font(fs, 800);
      const lw = ctx.measureText(v.level).width + 44;
      const ly = titleY + ttl.height + 40;
      ctx.save();
      ctx.translate(tx + lw / 2, ly);
      ctx.scale(lp, lp);
      roundRect(ctx, -lw / 2, -fs * 0.85, lw, fs * 1.7, fs * 0.85);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.level, 0, 2, { size: fs, weight: 800, color: onColor(accent) });
      ctx.restore();
    }

    // Right/bottom panel.
    const P: Box = land ? { x: fb.w + 90, y: 110, w: w - fb.w - 190, h: h - 220 } : { x: S.x, y: fb.h + 60, w: S.w, h: (vert ? S.y + S.h : h - 70) - fb.h - 60 };
    const modOut = 1 - ease.inOutCubic(seg(t, factAt - 0.6, 0.6));

    // Learning path with module stops.
    if (modOut > 0 && mods.length) {
      const head = ease.outCubic(seg(t, modAt - 0.6, 0.5)) * modOut;
      text(ctx, 'WHAT YOU WILL LEARN', P.x, P.y + 20, { size: land ? 30 : 28, weight: 800, color: accent, align: 'left', alpha: head, spacing: 4 });
      const top = P.y + (land ? 90 : 80);
      const step = Math.min(land ? 120 : vert ? 118 : 74, (P.h - (land ? 90 : 80) - 20) / mods.length);
      const lineX = P.x + 26;
      const travelled = Math.min(1, Math.max(0, (t - modAt) / (mods.length * 0.5)));
      ctx.save();
      ctx.globalAlpha = modOut;
      ctx.strokeStyle = rgba(ink, 0.18);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(lineX, top);
      ctx.lineTo(lineX, top + step * (mods.length - 1));
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.moveTo(lineX, top);
      ctx.lineTo(lineX, top + step * (mods.length - 1) * travelled);
      ctx.stroke();
      ctx.restore();
      mods.forEach((m, i) => {
        const at = modAt + i * 0.5;
        if (t <= at) return;
        const p = ease.outBack(seg(t, at, 0.5));
        const y = top + i * step;
        ctx.save();
        ctx.globalAlpha = modOut;
        ctx.beginPath();
        ctx.arc(lineX, y, 22 * Math.min(1.2, p), 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.restore();
        text(ctx, String(i + 1), lineX, y + 1, { size: 24, weight: 900, color: onColor(accent), alpha: modOut * Math.min(1, p) });
        const fs = land ? 42 : vert ? 44 : 32;
        text(ctx, m, lineX + 50 + (1 - Math.min(1, p)) * 30, y, { size: fitSize(ctx, m, P.w - 90, fs, 700), weight: 700, color: ink, align: 'left', alpha: modOut * Math.min(1, p) });
      });
    }

    // Fact tiles and tutor.
    const out = 1 - ease.inCubic(seg(t, endAt - 0.4, 0.4));
    if (t > factAt) {
      const n = Math.max(1, facts.length);
      const gap = 20;
      const tileH = land ? 150 : vert ? 170 : 120;
      const tiles: Box[] = facts.map((_, i) => ({ x: P.x, y: P.y + i * (tileH + gap), w: P.w, h: tileH }));
      facts.forEach(([label = '', value = ''], i) => {
        const at = factAt + i * 0.3;
        if (t <= at) return;
        const p = ease.outBack(seg(t, at, 0.6));
        const b = tiles[i];
        ctx.save();
        ctx.globalAlpha = Math.min(1, p) * out;
        ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
        ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
        roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 24);
        ctx.fillStyle = mix(bg, '#ffffff', 0.08);
        ctx.fill();
        ctx.restore();
        const a = Math.min(1, p) * out;
        ctx.save();
        ctx.globalAlpha = a;
        const is = land ? 54 : vert ? 56 : 44;
        const ix = b.x + 30 + is / 2;
        const iy = b.y + b.h / 2;
        drawIcon(ctx, ICONS[i % 3], ix, iy, is, accent);
        ctx.restore();
        const lx = ix + is / 2 + 30;
        const ly = b.y + b.h / 2 - (land || vert ? 26 : 20);
        const lw = b.x + b.w - 30 - lx;
        text(ctx, label.toUpperCase(), lx, ly, { size: land ? 24 : vert ? 26 : 22, weight: 800, color: rgba(ink, 0.6), align: 'left', alpha: a, spacing: 3 });
        text(ctx, value, lx, ly + (land ? 50 : vert ? 50 : 40), { size: fitSize(ctx, value, lw, land ? 44 : vert ? 44 : 34, 800), weight: 800, color: ink, align: 'left', alpha: a });
      });
      // Tutor.
      const tuP = ease.outCubic(seg(t, factAt + 1.1, 0.7)) * out;
      if (tuP > 0) {
        const r = land ? 90 : vert ? 90 : 64;
        const ty = P.y + n * (tileH + gap) + 30 + r;
        personCircle(ctx, img.photo, P.x + r, ty, r * (0.8 + 0.2 * tuP), accent, accent, 6);
        paragraph(ctx, v.tutor, P.x + r * 2 + 40, ty - (land ? 40 : 36), P.w - r * 2 - 40, 100, { max: land ? 40 : vert ? 40 : 32, weight: 700, color: ink, alpha: tuP, lineH: 1.15 });
      }
    }

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      ctx.fillStyle = rgba(bg, ep);
      ctx.fillRect(0, 0, w, h);
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.school, cta: v.cta, lines: [v.course, v.contact], ink, accent, big: land ? 1 : 1.1 });
    }
  },
};
