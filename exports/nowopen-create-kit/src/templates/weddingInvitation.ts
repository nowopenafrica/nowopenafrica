import { type MotionTemplate, SERIF, cover, ease, fitSize, fitWrapped, onColor, rgba, rng, seg, text } from '../engine.ts';

// A framed invitation: a gold border draws itself on, petals drift, and the
// couple's names, date and venue appear in turn.
export const weddingInvitation: MotionTemplate = {
  id: 'wedding-invitation',
  name: 'Wedding Invitation',
  description: 'A gold frame draws itself on while petals drift; then the couple’s names, date, venue and RSVP appear. For white weddings, traditional weddings and engagements.',
  deliverableId: 'events.entertainment-and-celebrations.wedding-invitation-animation',
  alsoFits: ['events.entertainment-and-celebrations.traditional-wedding-invitation-animation'],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  fps: 30,
  duration: 12,
  loop: false,
  posterTime: 8,
  fields: [
    { key: 'intro', label: 'Opening line', type: 'text', default: 'Together with their families', maxLength: 50 },
    { key: 'names', label: 'Couple', type: 'text', default: 'Tolu & Chidi', maxLength: 40 },
    { key: 'invite', label: 'Invitation line', type: 'text', default: 'request the pleasure of your company at their wedding', maxLength: 90 },
    { key: 'date', label: 'Date and time', type: 'text', default: 'Saturday 9 August · 11am', maxLength: 50 },
    { key: 'venue', label: 'Venue', type: 'text', default: 'Holy Trinity Church, Victoria Island', maxLength: 70 },
    { key: 'reception', label: 'Reception (optional)', type: 'text', default: 'Reception: Oriental Hotel, Lekki', maxLength: 70 },
    { key: 'hashtag', label: 'Hashtag or RSVP', type: 'text', default: '#TC2025 · RSVP 0803 000 0000', maxLength: 60 },
    { key: 'photo', label: 'Couple photo (optional)', type: 'image' },
    { key: 'accent', label: 'Gold / accent colour', type: 'color', default: '#C9A24B' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#0F2A22' },
  ],
  render({ ctx, w, h, t, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Photo sits faintly behind the text when provided.
    if (img.photo) {
      ctx.save();
      ctx.globalAlpha = 0.28 * ease.outCubic(seg(t, 0, 2));
      cover(ctx, img.photo, 0, 0, w, h, 1.1 - 0.08 * seg(t, 0, 12));
      ctx.restore();
    }

    // Frame draws on: a rounded rectangle traced with a dash offset.
    const m = 90;
    const top = 230;
    const bottom = h - 230;
    const per = 2 * (w - 2 * m) + 2 * (bottom - top);
    const fp = ease.inOutCubic(seg(t, 0.2, 2.2));
    for (const [inset, lw] of [[0, 4], [18, 2]] as const) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = lw;
      ctx.setLineDash([per * fp, per]);
      ctx.beginPath();
      ctx.rect(m + inset, top + inset, w - 2 * (m + inset), bottom - top - 2 * inset);
      ctx.stroke();
      ctx.restore();
    }
    // Corner diamonds.
    const cp = ease.outBack(seg(t, 2.2, 0.6));
    for (const [x, y] of [[m, top], [w - m, top], [m, bottom], [w - m, bottom]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.scale(cp, cp);
      ctx.fillStyle = accent;
      ctx.fillRect(-16, -16, 32, 32);
      ctx.restore();
    }

    // Drifting petals.
    const r = rng(23);
    for (let i = 0; i < 26; i++) {
      const x0 = r() * w;
      const speed = 40 + r() * 50;
      const y = ((t * speed + r() * h) % (h + 80)) - 40;
      ctx.save();
      ctx.translate(x0 + Math.sin(t * 0.8 + i) * 40, y);
      ctx.rotate(t * 0.6 + i);
      ctx.fillStyle = rgba(i % 2 ? accent : '#F2D7D9', 0.55);
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const cx = w / 2;
    const f = (s: number, d = 1) => ease.outCubic(seg(t, s, d));
    text(ctx, v.intro, cx, 420, { size: fitSize(ctx, v.intro, w * 0.7, 40, 400, SERIF), weight: 400, family: SERIF, color: ink, alpha: f(2.4) * 0.85 });

    const np = f(3.0, 1.4);
    const ns = fitSize(ctx, v.names, w * 0.72, 150, 400, SERIF);
    text(ctx, v.names, cx, 600 + (1 - np) * 30, { size: ns, weight: 400, family: SERIF, color: accent, alpha: np, spacing: (1 - np) * 20 });

    const inv = fitWrapped(ctx, v.invite, w * 0.66, 140, 44, 400, SERIF, 1.3);
    inv.lines.forEach((ln, i) => text(ctx, ln, cx, 790 + i * inv.size * 1.3, { size: inv.size, weight: 400, family: SERIF, color: ink, alpha: f(4.2) * 0.9 }));

    const lp = ease.inOutCubic(seg(t, 5.0, 0.8));
    ctx.fillStyle = accent;
    ctx.fillRect(cx - 140 * lp, 960, 280 * lp, 2);

    text(ctx, v.date, cx, 1060, { size: fitSize(ctx, v.date, w * 0.7, 54, 700), weight: 700, color: ink, alpha: f(5.4) });
    const vn = fitWrapped(ctx, v.venue, w * 0.68, 120, 42, 500, undefined, 1.25);
    vn.lines.forEach((ln, i) => text(ctx, ln, cx, 1150 + i * vn.size * 1.25, { size: vn.size, weight: 500, color: ink, alpha: f(5.9) * 0.85 }));
    if (v.reception) text(ctx, v.reception, cx, 1320, { size: fitSize(ctx, v.reception, w * 0.68, 38, 500, SERIF), weight: 500, family: SERIF, color: ink, alpha: f(6.5) * 0.8 });
    text(ctx, v.hashtag, cx, 1500, { size: fitSize(ctx, v.hashtag, w * 0.68, 40, 700), weight: 700, color: accent, alpha: f(7.1) });
  },
};
