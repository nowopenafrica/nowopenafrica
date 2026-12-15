import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { drawIcon, endCard, mixHex, parts, safeArea } from './adKit.ts';

// Development project (off-plan or new build): a blueprint grid draws itself
// over your render or site footage, the project name and location, unit types
// with prices on cards, the payment plan as steps, the completion date on a
// badge, then how to book. Landscape, vertical and portrait.

export const developmentProject: MotionTemplate = {
  id: 'development-project',
  name: 'Development Project',
  description: 'For new builds and off-plan sales: a blueprint grid draws over your render or site footage, then the project name and location, unit types with prices, the payment plan as steps and the completion date on a badge, ending on how to book an inspection. Landscape, vertical and portrait. Choose 15, 20 or 30 seconds.',
  deliverableId: 'property.property-marketing.development-project-introduction',
  alsoFits: ['property.architecture-and-construction.exterior-building-showcase'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 6,
  fields: [
    ...clipFields('Render or site footage'),
    { key: 'logo', label: 'Developer logo (optional)', type: 'image' },
    { key: 'developer', label: 'Developer', type: 'text', default: 'Cityscape Developments', maxLength: 40 },
    { key: 'project', label: 'Project name', type: 'text', default: 'The Palms Residence', maxLength: 40 },
    { key: 'location', label: 'Location', type: 'text', default: 'Kilimani, Nairobi', maxLength: 40 },
    { key: 'units', label: 'Unit types (one per line, "Type — price", up to 3)', type: 'longtext', default: '1-bed apartment — from KSh 9.5m\n2-bed apartment — from KSh 14m\n3-bed penthouse — from KSh 26m', maxLength: 200 },
    { key: 'plan', label: 'Payment plan (one step per line, up to 3)', type: 'longtext', default: '20% deposit\nBalance over 24 months\nKeys on completion', maxLength: 150, help: 'Your own terms, as offered.' },
    { key: 'completion', label: 'Completion', type: 'text', default: 'Completion Q4 2027', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a site visit', maxLength: 30 },
    { key: 'contact', label: 'Phone or link', type: 'text', default: '0712 000 000 · thepalms.co.ke', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#4CC9F0' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#0B2545' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const units = lines(v.units, 3).map(parts);
    const plan = lines(v.plan, 3);
    const endAt = d - 4;
    const unitsAt = 2.8;
    const planAt = unitsAt + (endAt - unitsAt) * 0.45;

    // Footage, tinted toward the brand colour.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.12 - 0.1 * seg(t, 0, d));
    ctx.fillStyle = rgba(bg, 0.55);
    ctx.fillRect(0, 0, w, h);

    // Blueprint grid drawing itself, then fading back.
    const gp = ease.inOutCubic(seg(t, 0, 1.8));
    const ga = 0.22 - 0.12 * seg(t, 2, 1.5);
    ctx.save();
    ctx.strokeStyle = rgba(accent, ga);
    ctx.lineWidth = 1;
    const step = 80;
    ctx.beginPath();
    for (let x = 0; x <= w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h * gp);
    }
    for (let y = 0; y <= h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w * gp, y);
    }
    ctx.stroke();
    ctx.restore();

    // Developer, project, location.
    const hp = ease.outCubic(seg(t, 0.6, 0.7));
    brandMark(ctx, img.logo, v.developer, S.x, S.y + 30, 360, 56, '#FFFFFF', 'left', hp);
    const pj = paragraph(ctx, v.project, S.x, S.y + 90 + (1 - hp) * 20, land ? 1000 : S.w - 230, land ? 200 : 220, { max: land ? 100 : 96, weight: 900, color: '#FFFFFF', alpha: hp, lineH: 1.0 });
    const ly = S.y + 90 + pj.height + 40;
    ctx.save();
    ctx.globalAlpha = hp;
    drawIcon(ctx, 'pin', S.x + 18, ly, 34, accent);
    ctx.restore();
    text(ctx, v.location, S.x + 48, ly + 2, { size: fitSize(ctx, v.location, S.w - 60, 40, 700), weight: 700, color: '#FFFFFF', align: 'left', alpha: hp });

    // Completion badge, top right (bottom of the header in tall sizes).
    const bp = ease.outBack(seg(t, 1.6, 0.6));
    if (bp > 0) {
      const bx = land ? w - 260 : S.x + S.w - 100;
      const by = land ? 200 : S.y + 150;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(-0.12);
      ctx.scale(bp, bp);
      ctx.beginPath();
      ctx.arc(0, 0, land ? 130 : 100, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = onColor(accent);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, land ? 116 : 88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      paragraph(ctx, v.completion, 0, -40, land ? 190 : 150, 90, { max: land ? 34 : 30, weight: 900, color: onColor(accent), align: 'center', lineH: 1.05 });
      ctx.restore();
    }

    // Body area: units, then the payment plan replaces them.
    const body: Box = land ? { x: S.x, y: 560, w: S.w, h: 380 } : { x: S.x, y: ly + 120, w: S.w, h: S.y + S.h - ly - 120 };
    const uOut = 1 - ease.inCubic(seg(t, planAt - 0.4, 0.4));
    const tall = shape === 'vertical';
    units.forEach(([type = '', price = ''], i) => {
      const p = ease.outBack(seg(t, unitsAt + i * 0.3, 0.5)) * uOut;
      if (p <= 0) return;
      const n = units.length;
      const b: Box = land
        ? { x: body.x + i * ((body.w + 30) / n), y: body.y, w: (body.w + 30) / n - 30, h: 220 }
        : { x: body.x, y: body.y + i * (tall ? 200 : 150), w: body.w, h: tall ? 176 : 130 };
      ctx.save();
      ctx.globalAlpha = Math.min(1, p);
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
      roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 22);
      ctx.fillStyle = rgba(mixHex(bg, '#000000', 0.2), 0.88);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.6);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      const a = Math.min(1, p);
      if (land) {
        text(ctx, type, b.x + 36, b.y + 70, { size: fitSize(ctx, type, b.w - 72, 42, 800), weight: 800, color: '#FFFFFF', align: 'left', alpha: a });
        text(ctx, price, b.x + 36, b.y + 150, { size: fitSize(ctx, price, b.w - 72, 56, 900), weight: 900, color: accent, align: 'left', alpha: a });
      } else {
        text(ctx, type, b.x + 34, b.y + (tall ? 58 : 44), { size: fitSize(ctx, type, b.w - 68, tall ? 48 : 40, 800), weight: 800, color: '#FFFFFF', align: 'left', alpha: a });
        text(ctx, price, b.x + 34, b.y + (tall ? 124 : 94), { size: fitSize(ctx, price, b.w - 68, tall ? 58 : 46, 900), weight: 900, color: accent, align: 'left', alpha: a });
      }
    });

    // Payment plan as numbered steps joined by a line.
    const pIn = seg(t, planAt, 0.01);
    if (pIn > 0) {
      const n = Math.max(1, plan.length);
      const lp = ease.inOutCubic(seg(t, planAt, 0.4 + n * 0.4));
      const out = 1 - seg(t, endAt + 0.6, 0.2);
      text(ctx, 'PAYMENT PLAN', body.x, body.y + 10, { size: 32, weight: 900, color: accent, align: 'left', alpha: ease.outCubic(seg(t, planAt, 0.4)) * out, spacing: 4 });
      const pts = plan.map((_, i) => (land ? { x: n === 1 ? body.x + body.w / 2 : body.x + 220 + (i * (body.w - 440)) / (n - 1), y: body.y + 150 } : { x: body.x + 40, y: body.y + 120 + i * (tall ? 180 : 150) }));
      if (n > 1) {
        ctx.save();
        ctx.globalAlpha = out;
        ctx.strokeStyle = rgba('#FFFFFF', 0.4);
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        const last = pts[n - 1];
        ctx.lineTo(pts[0].x + (last.x - pts[0].x) * lp, pts[0].y + (last.y - pts[0].y) * lp);
        ctx.stroke();
        ctx.restore();
      }
      plan.forEach((s, i) => {
        const p = ease.outBack(seg(t, planAt + 0.3 + i * 0.4, 0.5)) * out;
        if (p <= 0) return;
        const { x, y } = pts[i];
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(p, p);
        ctx.beginPath();
        ctx.arc(0, 0, 32, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.restore();
        text(ctx, String(i + 1), x, y + 2, { size: 32, weight: 900, color: onColor(accent), alpha: Math.min(1, p) });
        if (land) paragraph(ctx, s, x, y + 60, Math.min(420, (body.w - 80) / n), 100, { max: 38, weight: 700, color: '#FFFFFF', align: 'center', alpha: Math.min(1, p) });
        else text(ctx, s, x + 60, y + 2, { size: fitSize(ctx, s, body.w - 110, tall ? 50 : 42, 700), weight: 700, color: '#FFFFFF', align: 'left', alpha: Math.min(1, p) });
      });
    }

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      const dark = mixHex(bg, '#000000', 0.15);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, h * (1 - ep), w, h * ep);
      ctx.clip();
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.project, cta: v.cta, lines: [`${v.location} · ${v.completion}`, v.contact], ink: onColor(dark), accent, big: land ? 1 : 1.1 });
      ctx.restore();
    }
  },
};
