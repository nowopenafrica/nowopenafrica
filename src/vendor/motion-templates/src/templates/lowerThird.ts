import { type MotionTemplate, ease, fitSize, font, inOut, onColor, rgba, seg, text } from '../engine.ts';

// Name strap for interviews, panels and livestreams. Browsers cannot reliably
// record transparent video, so it renders on green (for keying) or black,
// and the preview can show a checkerboard to judge the layout.
export const lowerThird: MotionTemplate = {
  id: 'speaker-lower-third',
  name: 'Speaker Name Strap',
  description: 'A name and title strap that wipes in, holds and wipes out. Exports on green for keying over footage, or on black.',
  deliverableId: 'events.conference-and-exhibition.speaker-lower-third',
  alsoFits: [
    'social.youtube.video-lower-third',
    'broadcast.television-programme-graphics.lower-third',
    'film.documentary-and-storytelling.documentary-lower-third',
  ],
  specId: 'stage-led-16x9',
  width: 1920,
  height: 1080,
  fps: 25,
  duration: 6,
  loop: false,
  posterTime: 3,
  fields: [
    { key: 'name', label: 'Name', type: 'text', default: 'Dr. Amina Bello', maxLength: 40 },
    { key: 'role', label: 'Title or organisation', type: 'text', default: 'Chief Executive, Sahel Agritech', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF7A00' },
    { key: 'bar', label: 'Strap colour', type: 'color', default: '#FFFFFF' },
    { key: 'screen', label: 'Background', type: 'select', default: 'Green screen', options: ['Green screen', 'Black', 'Checkerboard (preview only)'] },
  ],
  render({ ctx, w, h, t, d, v }) {
    if (v.screen === 'Black') ctx.fillStyle = '#000000';
    else if (v.screen.startsWith('Checker')) {
      for (let y = 0; y < h; y += 40) for (let x = 0; x < w; x += 40) {
        ctx.fillStyle = (x + y) / 40 % 2 ? '#2a2a2a' : '#3a3a3a';
        ctx.fillRect(x, y, 40, 40);
      }
      ctx.fillStyle = 'transparent';
    } else ctx.fillStyle = '#00B140';
    if (!v.screen.startsWith('Checker')) ctx.fillRect(0, 0, w, h);

    const x = 140;
    const y = h - 300;
    const out = 1 - ease.inCubic(seg(t, d - 1.0, 0.6));
    const ns = fitSize(ctx, v.name, 900, 64, 800);
    const rs = fitSize(ctx, v.role, 900, 38, 500);
    ctx.font = font(ns, 800);
    const nameW = ctx.measureText(v.name).width;
    ctx.font = font(rs, 500);
    const roleW = ctx.measureText(v.role).width;
    const barW = Math.max(nameW, roleW) + 120;

    // Accent block wipes first, the strap follows it.
    const a = ease.outExpo(seg(t, 0.2, 0.6)) * out;
    ctx.fillStyle = v.accent;
    ctx.fillRect(x, y, 18, 170 * a);

    const b = ease.outExpo(seg(t, 0.45, 0.7)) * out;
    ctx.fillStyle = v.bar;
    ctx.fillRect(x + 18, y, barW * b, 104);
    ctx.fillStyle = rgba(v.accent, 1);
    ctx.fillRect(x + 18, y + 104, Math.min(barW, roleW + 84) * ease.outExpo(seg(t, 0.65, 0.7)) * out, 66);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 18, y, barW * b, 170);
    ctx.clip();
    const np = ease.outCubic(seg(t, 0.8, 0.5));
    text(ctx, v.name, x + 60, y + 54 + (1 - np) * 30, { size: ns, weight: 800, color: onColor(v.bar), align: 'left', alpha: np * out });
    const rp = ease.outCubic(seg(t, 1.0, 0.5));
    text(ctx, v.role, x + 60 - (1 - rp) * 40, y + 138, { size: rs, weight: 500, color: onColor(v.accent), align: 'left', alpha: rp * inOut(t, 0, d - 0.5, 0.4) });
    ctx.restore();
  },
};
