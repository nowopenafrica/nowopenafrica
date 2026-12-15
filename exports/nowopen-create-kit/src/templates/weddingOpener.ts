import { type MotionTemplate, SERIF, SIZE, ease, fitSize, footage, rgba, seg, text } from '../engine.ts';
import { clipFields, paragraph } from './videoKit.ts';

// Wedding opening sequence: the first seconds of a wedding film. Cinema bars
// slide in over the couple's footage, a warm grade settles, the two names
// reveal from behind a thin gold line with an "&" between them, then the date
// and venue. It closes on an optional line as the bars meet.
// Landscape film, vertical story and portrait.

export const weddingOpener: MotionTemplate = {
  id: 'wedding-opening-sequence',
  name: 'Wedding Film Opener',
  description: 'The opening titles for a wedding film: cinema bars slide in over your footage, the couple’s names reveal from behind a thin gold line with an “&” between them, then the date and venue, closing on your own line as the bars meet. Landscape, vertical story and portrait. Choose 10, 15 or 20 seconds.',
  deliverableId: 'events.entertainment-and-celebrations.wedding-opening-sequence',
  alsoFits: [],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 6,
  fields: [
    ...clipFields('Wedding footage'),
    { key: 'kicker', label: 'Small line above', type: 'text', default: 'The wedding of', maxLength: 30 },
    { key: 'name1', label: 'First name', type: 'text', default: 'Adaeze', maxLength: 20 },
    { key: 'name2', label: 'Second name', type: 'text', default: 'Tobenna', maxLength: 20 },
    { key: 'date', label: 'Date', type: 'text', default: '12 . 04 . 2027', maxLength: 30 },
    { key: 'venue', label: 'Venue', type: 'text', default: 'Eko Hotel & Suites, Lagos', maxLength: 50 },
    { key: 'closing', label: 'Closing line (optional)', type: 'text', default: 'Two hearts, one journey', maxLength: 50 },
    { key: 'accent', label: 'Gold colour', type: 'color', default: '#D9B26F' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent } = v;
    const land = shape === 'landscape';
    const k = d / 15;
    const closeAt = d - 2.6;

    // Footage with a slow push and a warm grade.
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.12 - 0.1 * seg(t, 0, d));
    ctx.fillStyle = rgba('#2A1A0A', 0.35 * ease.outCubic(seg(t, 0, 2)));
    ctx.fillRect(0, 0, w, h);
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    // Cinema bars: slide in, then meet at the end.
    const barIn = ease.inOutCubic(seg(t, 0, 1.2));
    const barClose = ease.inOutCubic(seg(t, closeAt - 0.4, 1.1));
    const bar = (land ? h * 0.12 : h * 0.09) * barIn + (h / 2) * barClose;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, bar);
    ctx.fillRect(0, h - bar, w, bar);

    const fadeTitles = 1 - ease.inCubic(seg(t, closeAt - 0.6, 0.8));
    const cy = h * 0.47;

    // Kicker.
    const kp = ease.outCubic(seg(t, 1.0 * k, 0.9));
    const kick = v.kicker.toUpperCase();
    text(ctx, kick, w / 2, land ? cy - 170 : cy - 330, { size: fitSize(ctx, kick, w * 0.7, land ? 30 : 34, 500), weight: 500, color: '#FFFFFF', alpha: kp * fadeTitles * 0.9, spacing: 10 });

    // Names reveal from behind a gold line: each is clipped to above or below it.
    const lineP = ease.inOutCubic(seg(t, 1.4 * k, 1.2));
    const n1p = ease.outCubic(seg(t, 2.0 * k, 1.3));
    const n2p = ease.outCubic(seg(t, 2.5 * k, 1.3));
    const ampP = ease.outBack(seg(t, 2.9 * k, 0.8));
    const nameW = land ? w * 0.36 : w * 0.8;
    const ns = Math.min(fitSize(ctx, v.name1, nameW, land ? 150 : 170, 400, SERIF), fitSize(ctx, v.name2, nameW, land ? 150 : 170, 400, SERIF));
    const gold = accent;
    if (land) {
      // One line: name1 & name2, the line under the names.
      const ly = cy + ns * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, ly);
      ctx.clip();
      text(ctx, v.name1, w / 2 - ns * 0.55, ly - ns * 0.55 + (1 - n1p) * ns, { size: ns, weight: 400, family: SERIF, color: '#FFFFFF', align: 'right', alpha: fadeTitles });
      text(ctx, v.name2, w / 2 + ns * 0.55, ly - ns * 0.55 + (1 - n2p) * ns, { size: ns, weight: 400, family: SERIF, color: '#FFFFFF', align: 'left', alpha: fadeTitles });
      ctx.restore();
      if (t > 2.9 * k) {
        ctx.save();
        ctx.translate(w / 2, ly - ns * 0.55);
        ctx.scale(ampP, ampP);
        text(ctx, '&', 0, 0, { size: ns * 0.8, weight: 400, family: SERIF, color: gold, alpha: fadeTitles });
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = fadeTitles;
      ctx.fillStyle = gold;
      const lw = w * 0.62 * lineP;
      ctx.fillRect(w / 2 - lw / 2, ly + 6, lw, 2);
      ctx.restore();
    } else {
      // Stacked: name1 above the line, & on it, name2 below.
      const ly = cy;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, ly - 40);
      ctx.clip();
      text(ctx, v.name1, w / 2, ly - 40 - ns * 0.55 + (1 - n1p) * ns, { size: ns, weight: 400, family: SERIF, color: '#FFFFFF', alpha: fadeTitles });
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, ly + 40, w, h);
      ctx.clip();
      text(ctx, v.name2, w / 2, ly + 40 + ns * 0.6 - (1 - n2p) * ns, { size: ns, weight: 400, family: SERIF, color: '#FFFFFF', alpha: fadeTitles });
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = fadeTitles;
      ctx.fillStyle = gold;
      const lw = (w * 0.34) * lineP;
      ctx.fillRect(w / 2 - 70 - lw, ly, lw, 2);
      ctx.fillRect(w / 2 + 70, ly, lw, 2);
      ctx.restore();
      if (t > 2.9 * k) {
        ctx.save();
        ctx.translate(w / 2, ly);
        ctx.scale(ampP, ampP);
        text(ctx, '&', 0, 4, { size: 96, weight: 400, family: SERIF, color: gold, alpha: fadeTitles });
        ctx.restore();
      }
    }

    // Date and venue.
    const dp = ease.outCubic(seg(t, 4.0 * k, 1));
    const dy = land ? cy + ns * 0.5 + 80 : cy + 40 + ns * 1.25 + 70;
    text(ctx, v.date, w / 2, dy, { size: fitSize(ctx, v.date, w * 0.8, land ? 46 : 54, 400, SERIF), weight: 400, family: SERIF, color: gold, alpha: dp * fadeTitles, spacing: 6 });
    paragraph(ctx, v.venue, w / 2, dy + (land ? 40 : 50), w * 0.8, 110, { max: land ? 34 : 40, weight: 500, color: '#FFFFFF', align: 'center', alpha: dp * fadeTitles * 0.85 });

    // Closing line between the meeting bars.
    if (v.closing) {
      const cp = ease.outCubic(seg(t, closeAt + 0.7, 0.8)) * (1 - ease.inCubic(seg(t, d - 0.4, 0.4)));
      text(ctx, v.closing, w / 2, h / 2, { size: fitSize(ctx, v.closing, w * 0.8, land ? 64 : 66, 400, SERIF), weight: 400, family: SERIF, color: '#FFFFFF', alpha: cp });
    }
  },
};
