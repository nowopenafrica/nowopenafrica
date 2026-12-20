import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, countUp, lines, paragraph, scrimBottom, scrimTop } from './videoKit.ts';
import { drawIcon, endCard, mixHex, parts, safeArea } from './adKit.ts';

// Real estate agent introduction: the agent's own footage, their name and
// licence line on a nameplate, their track record counting up from the
// numbers they type, the areas they cover as chips, then how to book.
// Vertical, portrait and landscape.

export const agentIntro: MotionTemplate = {
  id: 'real-estate-agent-intro',
  name: 'Real Estate Agent Introduction',
  description: 'Your own footage with your name and licence line on a nameplate, your track record counting up from the numbers you type, the areas you cover as chips, then how to book a viewing. For estate agents, realtors and property firms. Vertical, portrait and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'property.property-marketing.real-estate-agent-introduction',
  alsoFits: [],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 15,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7,
  fields: [
    ...clipFields('Your footage'),
    { key: 'logo', label: 'Agency logo (optional)', type: 'image' },
    { key: 'name', label: 'Your name', type: 'text', default: 'Folake Adeyemi', maxLength: 36 },
    { key: 'title', label: 'Title or licence line', type: 'text', default: 'Registered estate surveyor · ESVARBON', maxLength: 60 },
    { key: 'agency', label: 'Agency', type: 'text', default: 'Adeyemi Homes', maxLength: 36 },
    {
      key: 'stats',
      label: 'Track record (one per line, "number — what", up to 3)',
      type: 'longtext',
      default: '120 — homes sold\n9 — years in Lagos\n4.9 — average client rating',
      maxLength: 160,
      help: 'Use your own real numbers. They count up from zero.',
    },
    { key: 'areas', label: 'Areas you cover (one per line, up to 5)', type: 'longtext', default: 'Lekki\nIkoyi\nVictoria Island\nAjah\nMagodo', maxLength: 120 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a viewing', maxLength: 30 },
    { key: 'contact', label: 'Phone or link', type: 'text', default: '0802 000 0000 · adeyemihomes.ng', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#C8A951' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#0F2A2E' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const stats = lines(v.stats, 3).map(parts);
    const areas = lines(v.areas, 5);
    const endAt = d - 4;
    const statAt = 2.6;
    const areaAt = statAt + 0.6 + stats.length * 0.9 + 1.2;

    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.1 - 0.08 * seg(t, 0, d));
    scrimTop(ctx, w, h, 0.3, 0.6);
    scrimBottom(ctx, w, h, land ? 0.35 : 0.45, 0.85);
    if (land) {
      // Darken the left third for the text column.
      const g = ctx.createLinearGradient(0, 0, w * 0.6, 0);
      g.addColorStop(0, rgba(bg, 0.85));
      g.addColorStop(1, rgba(bg, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Agency at the top.
    const ap = ease.outCubic(seg(t, 0.2, 0.6));
    brandMark(ctx, img.logo, v.agency, S.x, S.y + 30, 320, 60, '#FFFFFF', 'left', ap);

    // Nameplate: accent bar, name, licence line.
    const np = ease.outCubic(seg(t, 0.6, 0.7));
    const ny = land ? 260 : S.y + S.h - (shape === 'vertical' ? 540 : 480);
    ctx.save();
    ctx.globalAlpha = np;
    ctx.fillStyle = accent;
    ctx.fillRect(S.x, ny, 10, land ? 150 : 140);
    ctx.restore();
    const nm = paragraph(ctx, v.name, S.x + 36 + (1 - np) * 30, ny - 4, land ? 760 : S.w - 40, 110, { max: land ? 88 : 80, weight: 900, color: '#FFFFFF', alpha: np, lineH: 1.02 });
    paragraph(ctx, v.title, S.x + 36, ny + nm.height + 10, land ? 760 : S.w - 40, 80, { max: 34, weight: 600, color: accent, alpha: ease.outCubic(seg(t, 1, 0.6)) });

    // Track record: numbers count up.
    const sy = ny + (land ? 230 : 200);
    const cols = stats.length || 1;
    const cw = (land ? 780 : S.w) / cols;
    stats.forEach(([num = '', what = ''], i) => {
      const at = statAt + i * 0.9;
      const p = seg(t, at, 1.2);
      if (p <= 0) return;
      const x = S.x + i * cw;
      const a = ease.outCubic(seg(t, at, 0.4));
      text(ctx, countUp(num, ease.outCubic(p)), x, sy + 40, { size: fitSize(ctx, num, cw - 20, land ? 96 : 88, 900), weight: 900, color: '#FFFFFF', align: 'left', alpha: a });
      paragraph(ctx, what, x, sy + 100, cw - 24, 80, { max: 30, weight: 600, color: '#FFFFFF', alpha: a * 0.8 });
    });

    // Areas as chips.
    let cx = S.x;
    let cy = sy + 210;
    areas.forEach((ar, i) => {
      const p = ease.outBack(seg(t, areaAt + i * 0.15, 0.4)) * (1 - seg(t, endAt - 0.3, 0.3));
      if (p <= 0) return;
      const fs = 32;
      ctx.font = font(fs, 700);
      const cwid = ctx.measureText(ar).width + 90;
      if (cx + cwid > S.x + (land ? 860 : S.w)) {
        cx = S.x;
        cy += 76;
      }
      ctx.save();
      ctx.translate(cx + cwid / 2, cy);
      ctx.scale(p, p);
      roundRect(ctx, -cwid / 2, -30, cwid, 60, 30);
      ctx.fillStyle = rgba('#FFFFFF', 0.16);
      ctx.fill();
      drawIcon(ctx, 'pin', -cwid / 2 + 30, 0, 26, accent);
      text(ctx, ar, -cwid / 2 + 54, 2, { size: fs, weight: 700, color: '#FFFFFF', align: 'left' });
      ctx.restore();
      cx += cwid + 14;
    });

    // End card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      const dark = mixHex(bg, '#000000', 0.1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * ep, h);
      ctx.clip();
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, h);
      const box: Box = land ? { x: 460, y: 160, w: 1000, h: 760 } : S;
      endCard(ctx, { box, t, at: endAt, logo: img.logo, brand: v.name, cta: v.cta, lines: [v.agency, v.contact], ink: onColor(dark), accent, big: land ? 1 : 1.1 });
      ctx.restore();
    }
  },
};
