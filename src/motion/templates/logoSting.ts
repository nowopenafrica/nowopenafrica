import { type MotionTemplate, contain, ease, fitSize, onColor, rgba, rng, seg, text, lerp } from '../engine.ts';

// Particles converge, the logo lands with a light sweep, the tagline settles.
export const logoSting: MotionTemplate = {
  id: 'logo-sting',
  name: 'Logo Sting',
  description: 'Particles gather into your logo, which lands with a light sweep and a tagline. A 5-second opener or closer for videos, adverts and presentations.',
  deliverableId: 'corporate.corporate-identity.corporate-logo-sting',
  alsoFits: [
    'corporate.corporate-identity.animated-corporate-logo',
    'events.stage-and-led-screen-content.event-logo-animation',
  ],
  specId: 'yt-landscape',
  width: 1920,
  height: 1080,
  fps: 30,
  duration: 5,
  loop: false,
  posterTime: 3.6,
  fields: [
    { key: 'logo', label: 'Logo (PNG with transparent background works best)', type: 'image' },
    { key: 'brand', label: 'Brand name (used when there is no logo)', type: 'text', default: 'NOVA', maxLength: 20 },
    { key: 'tagline', label: 'Tagline', type: 'text', default: 'Powering Africa’s next idea', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#7C5CFF' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#0A0A14' },
  ],
  render({ ctx, w, h, t, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2 - 40;

    // Particles fly in from a ring and collapse to the centre.
    const r = rng(42);
    const gather = ease.inOutCubic(seg(t, 0.1, 1.5));
    for (let i = 0; i < 120; i++) {
      const ang = r() * Math.PI * 2;
      const dist = 500 + r() * 600;
      const spin = (1 - gather) * 1.5;
      const px = cx + Math.cos(ang + spin) * dist * (1 - gather);
      const py = cy + Math.sin(ang + spin) * dist * (1 - gather) * 0.7;
      const a = (1 - seg(t, 1.5, 0.3)) * seg(t, 0, 0.3);
      if (a <= 0) continue;
      ctx.fillStyle = rgba(i % 3 ? accent : ink, a * 0.9);
      ctx.beginPath();
      ctx.arc(px, py, 2 + r() * 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shockwave at landing.
    const sw = seg(t, 1.55, 0.8);
    if (sw > 0 && sw < 1) {
      ctx.strokeStyle = rgba(accent, 1 - sw);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, 80 + ease.outCubic(sw) * 500, 0, Math.PI * 2);
      ctx.stroke();
    }

    const lp = ease.outBack(seg(t, 1.5, 0.7));
    if (lp > 0) {
      ctx.save();
      ctx.translate(cx, cy);
      const s = lerp(0.4, 1, lp);
      ctx.scale(s, s);
      ctx.globalAlpha = seg(t, 1.5, 0.2);
      if (img.logo) contain(ctx, img.logo, -360, -200, 720, 400);
      else {
        const size = fitSize(ctx, v.brand, 900, 220, 900);
        text(ctx, v.brand, 0, 0, { size, weight: 900, color: ink, spacing: 12 });
      }
      ctx.restore();

      // Light sweep across the mark.
      const gp = seg(t, 2.3, 0.9);
      if (gp > 0 && gp < 1) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gx = lerp(cx - 600, cx + 600, ease.inOutCubic(gp));
        const g = ctx.createLinearGradient(gx - 120, 0, gx + 120, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - 500, cy - 220, 1000, 440);
        ctx.restore();
      }
    }

    const tp = ease.outCubic(seg(t, 2.6, 0.8));
    const ts = fitSize(ctx, v.tagline, w * 0.7, 52, 500);
    text(ctx, v.tagline, cx, cy + 270 + (1 - tp) * 20, { size: ts, weight: 500, color: ink, alpha: tp * 0.9, spacing: 2 });
    ctx.fillStyle = accent;
    const lw = 220 * ease.inOutCubic(seg(t, 2.9, 0.6));
    ctx.fillRect(cx - lw / 2, cy + 320, lw, 4);
  },
};
