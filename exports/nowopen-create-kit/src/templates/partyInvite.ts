import { type MotionTemplate, SIZE, ease, fitSize, font, onColor, rgba, rng, roundRect, seg, text } from '../engine.ts';
import { paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, mixHex, safeArea } from './adKit.ts';

// Party invitation: "You're invited" flickers on like a neon sign, the big
// number (or a word) inflates like a foil balloon and bobs, sparkles twinkle,
// then a ticket-style card lists when, where and the dress code, with an
// RSVP button. Vertical story, portrait and square.

export const partyInvite: MotionTemplate = {
  id: 'birthday-party-invite',
  name: 'Birthday Party Invitation',
  description: '“You’re invited” flickers on like a neon sign, the age inflates like a shiny foil balloon and bobs, sparkles twinkle, then a card lists when, where and the dress code with an RSVP button. For birthday parties and other celebrations. Vertical story, portrait and square. Choose 10 or 15 seconds.',
  deliverableId: 'social.animated-flyers-and-posters.animated-birthday-flyer',
  alsoFits: ['events.entertainment-and-celebrations.birthday-animation'],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 12,
  durations: [10, 12, 15],
  loop: false,
  posterTime: 7,
  fields: [
    { key: 'kicker', label: 'Neon line', type: 'text', default: 'You’re invited', maxLength: 24 },
    { key: 'big', label: 'Big number or word', type: 'text', default: '30', maxLength: 4, help: 'An age works best: up to 4 characters.' },
    { key: 'title', label: 'Whose party', type: 'text', default: 'Chidi’s 30th Birthday Party', maxLength: 40 },
    { key: 'when', label: 'When', type: 'text', default: 'Saturday 20 March · 7pm till late', maxLength: 50 },
    { key: 'where', label: 'Where', type: 'text', default: 'The Rooftop, Victoria Island', maxLength: 50 },
    { key: 'dress', label: 'Dress code (optional)', type: 'text', default: 'Dress code: all white', maxLength: 40 },
    { key: 'cta', label: 'RSVP button', type: 'text', default: 'RSVP by 10 March', maxLength: 30 },
    { key: 'contact', label: 'RSVP contact', type: 'text', default: 'WhatsApp 0803 000 0000', maxLength: 40 },
    { key: 'accent', label: 'Neon colour', type: 'color', default: '#FF3EA5' },
    { key: 'second', label: 'Balloon colour', type: 'color', default: '#FFC93C' },
    { key: 'background', label: 'Background', type: 'color', default: '#160B2E' },
  ],
  render({ ctx, w, h, t, d, shape, v }) {
    const { accent, second, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const sq = shape === 'square';
    const vert = shape === 'vertical';
    const k = d / 12;
    const cardAt = 3.6 * k;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Light beams sweeping.
    for (const [x0, c, ph] of [[w * 0.15, accent, 0], [w * 0.85, second, 1.5]] as const) {
      const a = Math.sin(t * 0.8 + ph) * 0.35;
      ctx.save();
      ctx.translate(x0, h + 50);
      ctx.rotate(a);
      const g = ctx.createLinearGradient(0, 0, 0, -h * 1.2);
      g.addColorStop(0, rgba(c, 0.22));
      g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(30, 0);
      ctx.lineTo(220, -h * 1.2);
      ctx.lineTo(-220, -h * 1.2);
      ctx.fill();
      ctx.restore();
    }
    // Twinkling sparkles.
    const r = rng(30);
    for (let i = 0; i < 40; i++) {
      const x = r() * w;
      const y = r() * h;
      const tw = Math.max(0, Math.sin(t * (2 + r() * 2) + i * 1.3));
      const s = (6 + r() * 10) * tw;
      if (s < 1) continue;
      ctx.fillStyle = rgba(i % 2 ? second : '#FFFFFF', 0.8 * tw);
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s * 0.25, y - s * 0.25);
      ctx.lineTo(x + s, y);
      ctx.lineTo(x + s * 0.25, y + s * 0.25);
      ctx.lineTo(x, y + s);
      ctx.lineTo(x - s * 0.25, y + s * 0.25);
      ctx.lineTo(x - s, y);
      ctx.lineTo(x - s * 0.25, y - s * 0.25);
      ctx.fill();
    }

    // Neon "You're invited": flickers on, then glows steadily.
    const on = t < 0.4 ? 0 : t < 1.2 ? (Math.sin(t * 60) > -0.2 ? 1 : 0.15) : 1;
    const ny = sq ? S.y + 60 : S.y + 60;
    const ns = fitSize(ctx, v.kicker, S.w, sq ? 80 : 96, 400, '"Brush Script MT", "Segoe Script", cursive');
    ctx.save();
    ctx.globalAlpha = on;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 30;
    text(ctx, v.kicker, w / 2, ny, { size: ns, weight: 400, family: '"Brush Script MT", "Segoe Script", cursive', color: mixHex(accent, '#FFFFFF', 0.55) });
    ctx.shadowBlur = 0;
    ctx.restore();

    // Foil balloon number: inflates, then bobs.
    const inflate = ease.outBack(seg(t, 1.0, 1.0));
    const shrink = ease.inOutCubic(seg(t, cardAt - 0.4, 0.8));
    const bigS0 = sq ? 380 : vert ? 560 : 440;
    const bigS = bigS0 * (1 - (sq ? 0.25 : 0.38) * shrink);
    const by0 = sq ? h * 0.45 : vert ? h * 0.4 : h * 0.42;
    const by1 = sq ? S.y + 300 : vert ? S.y + 300 : S.y + 330;
    const by = by0 + (by1 - by0) * shrink + Math.sin(t * 2) * 10;
    const bx = sq ? w / 2 - 230 * shrink : w / 2;
    if (t > 1.0) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.sin(t * 1.6) * 0.03);
      ctx.scale(inflate, inflate);
      ctx.font = font(bigS, 900);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const big = v.big;
      const tw = ctx.measureText(big).width;
      const fit = Math.min(1, (sq ? S.w * 0.55 : S.w) / tw);
      ctx.scale(fit, fit);
      // Outline for the puffy edge, then the foil gradient, then a highlight.
      ctx.lineJoin = 'round';
      ctx.lineWidth = bigS * 0.12;
      ctx.strokeStyle = mixHex(second, '#000000', 0.25);
      ctx.strokeText(big, 0, 0);
      const g = ctx.createLinearGradient(-tw / 2, -bigS / 2, tw / 2, bigS / 2);
      g.addColorStop(0, mixHex(second, '#FFFFFF', 0.7));
      g.addColorStop(0.35, second);
      g.addColorStop(0.6, mixHex(second, '#FFFFFF', 0.45));
      g.addColorStop(1, mixHex(second, '#000000', 0.2));
      ctx.lineWidth = bigS * 0.08;
      ctx.strokeStyle = g;
      ctx.strokeText(big, 0, 0);
      ctx.fillStyle = g;
      ctx.fillText(big, 0, 0);
      // Moving shine.
      const sx = -tw / 2 + ((t * 0.5) % 1.4) * tw;
      const sg = ctx.createLinearGradient(sx - 60, 0, sx + 60, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0.55)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      // Filling the glyphs again keeps the shine inside the number.
      ctx.fillStyle = sg;
      ctx.fillText(big, 0, 0);
      ctx.restore();
      // String.
      ctx.save();
      ctx.globalAlpha = inflate > 0.5 ? 1 : 0;
      ctx.strokeStyle = rgba('#FFFFFF', 0.6);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bx, by + bigS * 0.45);
      ctx.bezierCurveTo(bx + 30, by + bigS * 0.65, bx - 30, by + bigS * 0.8, bx + Math.sin(t * 2) * 10, by + bigS * (1 - 0.5 * shrink));
      ctx.stroke();
      ctx.restore();
    }

    // Title under the balloon (tall), beside it in square.
    const tp = ease.outCubic(seg(t, 2.2 * k, 0.7));
    const ty = sq ? S.y + 300 : vert ? S.y + 520 : by1 + bigS0 * 0.62 * (1 - 0.38) + 60;
    if (sq) {
      paragraph(ctx, v.title, S.x + S.w * 0.52, ty - 120, S.w * 0.48, 260, { max: 64, weight: 900, color: ink, align: 'left', alpha: tp * shrink, lineH: 1.05 });
    } else {
      const tyy = by0 + bigS0 * 0.55 + 70 + (ty - (by0 + bigS0 * 0.55 + 70)) * shrink;
      paragraph(ctx, v.title, w / 2, tyy, S.w, 200, { max: vert ? 80 : 64, weight: 900, color: ink, align: 'center', alpha: tp, lineH: 1.05 });
    }

    // Details card.
    const cp = ease.outBack(seg(t, cardAt, 0.8));
    if (t > cardAt) {
      const cw = S.w;
      const rows = [['calendar', v.when], ['pin', v.where], ['star', v.dress]].filter(([, s]) => s) as [Parameters<typeof drawIcon>[1], string][];
      const rowH = sq ? 70 : vert ? 92 : 80;
      const ch = rows.length * rowH + (sq ? 200 : vert ? 230 : 220);
      const cx = S.x;
      const cy = sq ? S.y + S.h - ch : vert ? S.y + 730 : S.y + S.h - ch;
      ctx.save();
      ctx.translate(cx + cw / 2, cy + ch / 2 + (1 - Math.min(1, cp)) * 200);
      ctx.globalAlpha = Math.min(1, cp);
      roundRect(ctx, -cw / 2, -ch / 2, cw, ch, 36);
      ctx.fillStyle = rgba('#FFFFFF', 0.1);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.8);
      ctx.lineWidth = 3;
      ctx.setLineDash([16, 10]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      rows.forEach(([icon, s], i) => {
        const p = ease.outCubic(seg(t, cardAt + 0.4 + i * 0.2, 0.5));
        const y = cy + 70 + i * rowH;
        ctx.save();
        ctx.globalAlpha = p;
        drawIcon(ctx, icon, cx + 70, y, sq ? 40 : 48, second);
        ctx.restore();
        text(ctx, s, cx + 120 + (1 - p) * 20, y + 2, { size: fitSize(ctx, s, cw - 160, sq ? 36 : vert ? 46 : 40, 700), weight: 700, color: ink, align: 'left', alpha: p });
      });
      const py = cy + 70 + rows.length * rowH + (sq ? 30 : 50);
      ctaPill(ctx, v.cta, w / 2, py, cw - 120, accent, ease.outBack(seg(t, cardAt + 1.1, 0.6)), { align: 'center', height: sq ? 84 : 100, size: sq ? 38 : 46 });
      text(ctx, v.contact, w / 2, py + (sq ? 80 : 100), { size: fitSize(ctx, v.contact, cw - 80, sq ? 30 : 36, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, cardAt + 1.4, 0.5)) * 0.85 });
    }
  },
};
