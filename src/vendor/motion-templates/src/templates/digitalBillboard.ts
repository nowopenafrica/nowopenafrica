import { type MotionTemplate, font, cover, ease, fitSize, fitWrapped, inOut, onColor, rgba, roundRect, seg, text } from '../engine.ts';

// A short, loopable roadside spot: few words, very large type, one offer.
// It starts and ends on the same plain frame so it loops cleanly on a screen.
export const digitalBillboard: MotionTemplate = {
  id: 'digital-billboard-spot',
  name: 'Digital Billboard Spot',
  description: 'A clean, loopable 8-second screen ad: headline, one offer and a short call to action in very large type, with a photo panel. Sizes and length must be confirmed with the screen owner.',
  deliverableId: 'outdoor.billboard-advertising.urban-digital-billboard',
  alsoFits: [
    'outdoor.billboard-advertising.digital-led-billboard-advertisement',
    'outdoor.billboard-advertising.roadside-digital-billboard',
    'outdoor.billboard-advertising.highway-digital-billboard',
  ],
  specId: 'dooh-landscape',
  width: 1920,
  height: 1080,
  fps: 25,
  duration: 8,
  loop: true,
  posterTime: 4,
  fields: [
    { key: 'brand', label: 'Brand', type: 'text', default: 'SwiftNet', maxLength: 24 },
    { key: 'headline', label: 'Headline (keep it under 7 words)', type: 'text', default: 'Fast internet for every home', maxLength: 50 },
    { key: 'offer', label: 'Offer', type: 'text', default: 'From ₦9,900 a month', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Dial *123#', maxLength: 24 },
    { key: 'photo', label: 'Photo (optional)', type: 'image' },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#00C2FF' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#071A3A' },
  ],
  render({ ctx, w, h, t, d, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Photo panel on the right with a slanted edge.
    const pp = inOut(t, 0.2, d - 0.2, 0.8);
    const panelX = w * 0.58 + (1 - pp) * 200;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(panelX + 140, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(panelX, h);
    ctx.closePath();
    ctx.clip();
    if (img.photo) {
      ctx.globalAlpha = pp;
      cover(ctx, img.photo, panelX, 0, w - panelX, h, 1.05 - 0.05 * (t / d));
    } else {
      ctx.fillStyle = rgba(accent, 0.25 * pp);
      ctx.fillRect(panelX, 0, w - panelX, h);
      // Concentric arcs as a placeholder graphic.
      ctx.strokeStyle = rgba(accent, 0.6 * pp);
      ctx.lineWidth = 10;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(w * 0.82, h * 0.62, 80 + i * 90 + Math.sin(t * 2 + i) * 6, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
    }
    ctx.restore();
    // Accent edge.
    ctx.save();
    ctx.globalAlpha = pp;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(panelX + 140, 0);
    ctx.lineTo(panelX, h);
    ctx.stroke();
    ctx.restore();

    const left = 110;
    const colW = w * 0.5;
    const hp = inOut(t, 0.5, d - 0.4, 0.6);
    const hd = fitWrapped(ctx, v.headline, colW, 460, 130, 900, undefined, 1.02);
    ctx.save();
    ctx.globalAlpha = hp;
    hd.lines.forEach((ln, i) =>
      text(ctx, ln, left + (1 - hp) * -60, 200 + hd.size / 2 + i * hd.size * 1.02, { size: hd.size, weight: 900, color: ink, align: 'left' }),
    );
    ctx.restore();
    const below = 200 + hd.lines.length * hd.size * 1.02 + 30;

    const op = inOut(t, 1.6, d - 0.3, 0.5);
    const os = fitSize(ctx, v.offer, colW, 86, 900);
    ctx.save();
    ctx.globalAlpha = op;
    ctx.translate(left, below + 60);
    ctx.scale(0.8 + 0.2 * ease.outBack(seg(t, 1.6, 0.6)), 0.8 + 0.2 * ease.outBack(seg(t, 1.6, 0.6)));
    text(ctx, v.offer, 0, 0, { size: os, weight: 900, color: accent, align: 'left' });
    ctx.restore();

    const cp = inOut(t, 2.4, d - 0.25, 0.5);
    const cs = fitSize(ctx, v.cta, colW - 80, 64, 900);
    ctx.save();
    ctx.globalAlpha = cp;
    ctx.font = font(cs, 900);
    roundRect(ctx, left, below + 140, Math.min(colW, ctx.measureText(v.cta).width + 90), 120, 18);
    ctx.fillStyle = accent;
    ctx.fill();
    text(ctx, v.cta, left + 45, below + 202, { size: cs, weight: 900, color: onColor(accent), align: 'left' });
    ctx.restore();

    text(ctx, v.brand, left, h - 90, { size: fitSize(ctx, v.brand, colW, 56, 900), weight: 900, color: ink, align: 'left', alpha: inOut(t, 0.3, d - 0.2, 0.5) * 0.9, spacing: 3 });
  },
};
