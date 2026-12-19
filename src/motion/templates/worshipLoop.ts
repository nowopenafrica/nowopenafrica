import { type MotionTemplate, SERIF, SIZE, fitSize, mix, rgba, rng, text } from '../engine.ts';
import { paragraph } from './videoKit.ts';

// Worship background loop: slow light rays, rising particles or flowing
// waves in two colours, with an optional word or line breathing softly in
// the middle. Every movement completes a whole number of cycles in the
// chosen length, so the last frame runs straight back into the first.
// Stage screen, story and portrait.

const TAU = Math.PI * 2;

export const worshipLoop: MotionTemplate = {
  id: 'worship-background-loop',
  name: 'Worship Background Loop',
  description: 'Slow light rays, rising particles or flowing waves in two colours, with an optional word or line breathing softly in the middle. Every movement completes whole cycles, so it loops seamlessly behind worship, prayer and altar call. Stage screen 16:9, story and portrait. Choose 10, 20 or 30 seconds and let your player repeat it.',
  deliverableId: 'faith.church-and-ministry.worship-background-loop',
  alsoFits: ['faith.church-and-ministry.prayer-session-background'],
  specId: 'stage-led-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('stage-led-16x9'), SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 20,
  durations: [10, 20, 30],
  loop: true,
  posterTime: 5,
  fields: [
    { key: 'style', label: 'Style', type: 'select', default: 'Light rays', options: ['Light rays', 'Rising particles', 'Flowing waves'] },
    { key: 'word', label: 'Word or line (optional)', type: 'text', default: 'Holy', maxLength: 40 },
    { key: 'small', label: 'Small line under it (optional)', type: 'text', default: '', maxLength: 60 },
    { key: 'color1', label: 'Main colour', type: 'color', default: '#3B1F6B' },
    { key: 'color2', label: 'Light colour', type: 'color', default: '#F2C46D' },
  ],
  render({ ctx, w, h, t, d, shape, v }) {
    const c1 = v.color1;
    const c2 = v.color2;
    const ph = (t / d) * TAU;
    const R = rng(7);

    // Deep gradient base, breathing once per loop.
    const g = ctx.createRadialGradient(w / 2, h * 0.35, 0, w / 2, h * 0.35, Math.max(w, h) * 0.9);
    g.addColorStop(0, mix(c1, c2, 0.18 + 0.05 * Math.sin(ph)));
    g.addColorStop(0.55, c1);
    g.addColorStop(1, mix(c1, '#000000', 0.6));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    if (v.style === 'Rising particles') {
      for (let i = 0; i < 70; i++) {
        const bx = R();
        const by = R();
        const sp = 1 + Math.floor(R() * 2); // whole cycles per loop
        const size = 2 + R() * 7;
        const y = h * (1.05 - ((by + (t / d) * sp) % 1) * 1.1);
        const x = w * bx + Math.sin(ph * sp + i) * 30;
        const tw = 0.5 + 0.5 * Math.sin(ph * 2 + i * 1.3);
        const rg = ctx.createRadialGradient(x, y, 0, x, y, size * 4);
        rg.addColorStop(0, rgba(c2, 0.6 * tw + 0.15));
        rg.addColorStop(1, rgba(c2, 0));
        ctx.fillStyle = rg;
        ctx.fillRect(x - size * 4, y - size * 4, size * 8, size * 8);
      }
    } else if (v.style === 'Flowing waves') {
      for (let k = 0; k < 5; k++) {
        const base = h * (0.55 + k * 0.09);
        const amp = h * (0.05 + 0.015 * k);
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) {
          const u = x / w;
          const y = base + Math.sin(u * TAU * (1 + k * 0.5) + ph * (k % 2 ? 1 : -1) + k) * amp + Math.sin(u * TAU * 2.3 - ph * 2 + k) * amp * 0.3;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        const lg = ctx.createLinearGradient(0, base - amp, 0, h);
        lg.addColorStop(0, rgba(c2, 0.16 - k * 0.02));
        lg.addColorStop(1, rgba(c1, 0));
        ctx.fillStyle = lg;
        ctx.fill();
      }
    } else {
      // Light rays from above the top centre, swaying once per loop.
      ctx.save();
      ctx.translate(w / 2, -h * 0.15);
      ctx.rotate(0.08 * Math.sin(ph));
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 14; i++) {
        const a = -Math.PI / 2 + Math.PI + (i - 6.5) * 0.11;
        const spread = 0.035 + 0.02 * ((i * 7) % 3);
        const inten = 0.05 + 0.05 * (0.5 + 0.5 * Math.sin(ph * (1 + (i % 3)) + i));
        const len = Math.hypot(w, h) * 1.2;
        const lg = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
        lg.addColorStop(0, rgba(c2, inten * 2));
        lg.addColorStop(1, rgba(c2, 0));
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - spread) * len, Math.sin(a - spread) * len);
        ctx.lineTo(Math.cos(a + spread) * len, Math.sin(a + spread) * len);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      // A few motes drifting through the rays.
      for (let i = 0; i < 24; i++) {
        const x = w * (R() + 0.03 * Math.sin(ph + i));
        const y = h * ((R() + t / d) % 1);
        ctx.fillStyle = rgba(c2, 0.25 + 0.2 * Math.sin(ph * 2 + i));
        ctx.beginPath();
        ctx.arc(x, y, 2 + (i % 3), 0, TAU);
        ctx.fill();
      }
    }

    // Soft vignette.
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    // Optional word, breathing.
    if (v.word) {
      const breathe = 0.85 + 0.15 * Math.sin(ph);
      const land = shape === 'landscape';
      const max = land ? 180 : shape === 'vertical' ? 150 : 130;
      const size = fitSize(ctx, v.word, w * 0.8, max, 400, SERIF);
      ctx.save();
      ctx.shadowColor = rgba(c2, 0.6);
      ctx.shadowBlur = 40 * breathe;
      text(ctx, v.word, w / 2, h / 2, { size, weight: 400, family: SERIF, color: '#FFFFFF', alpha: breathe });
      ctx.restore();
      if (v.small) paragraph(ctx, v.small, w / 2, h / 2 + size * 0.7, w * 0.75, 120, { max: land ? 40 : 38, weight: 500, color: rgba('#FFFFFF', 0.8), align: 'center', alpha: breathe });
    }
  },
};
