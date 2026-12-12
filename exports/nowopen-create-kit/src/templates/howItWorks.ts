import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, lines, multiClipFields, paragraph } from './videoKit.ts';

// Three steps, one clip each: a big step number, a title and a line of
// explanation beside the clip, a progress track along the bottom, then all
// three steps ticked off with a call to action. Landscape 16:9.

const END = 4.5;
const INTRO = 1.6;

const split = (s: string): [string, string] => {
  const m = /^(.*?)\s*(?:—|–|:| - )\s*(.+)$/.exec(s);
  return m ? [m[1], m[2]] : [s, ''];
};

const timing = (d: number) => {
  const len = (d - END - INTRO) / 3;
  return [INTRO, INTRO + len, INTRO + 2 * len, d - END];
};

export const howItWorks: MotionTemplate = {
  id: 'how-it-works-video',
  name: 'How It Works',
  description: 'Three steps, each on its own clip, with a big step number, a title and a line of explanation, a progress track along the bottom, then all three ticked off with a call to action. Landscape 16:9. Choose 20, 30 or 45 seconds.',
  deliverableId: 'corporate.business-development-and-sales.customer-journey-animation',
  alsoFits: [
    'corporate.business-development-and-sales.sales-process-animation',
    'education.explainer-videos.process-explainer',
    'education.instructional-and-demonstration.process-demonstration',
    'tech.app-and-software-motion.fintech-and-mobile-money-promotion',
  ],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [20, 30, 45],
  loop: false,
  posterTime: 4,
  fields: [
    ...multiClipFields(['Step 1 clip', 'Step 2 clip', 'Step 3 clip']),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'Haraka Pay', maxLength: 40 },
    { key: 'heading', label: 'Heading', type: 'text', default: 'Get paid in three steps', maxLength: 50 },
    { key: 'steps', label: 'Steps (3 lines, "Title — explanation")', type: 'longtext', default: 'Sign up — Open your account in two minutes with your ID\nShare your link — Send customers your payment link or QR code\nGet paid — Money lands in your mobile wallet the same day', maxLength: 300 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Start free today', maxLength: 30 },
    { key: 'contact', label: 'Contact line', type: 'text', default: 'harakapay.africa', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#22C55E' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#0F172A' },
  ],
  clipTime(key, t, d) {
    const s = timing(d);
    const i = Number(key.replace('clip', '')) - 1;
    return t - s[i];
  },
  render({ ctx, w, h, t, d, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const s = timing(d);
    const steps = [0, 1, 2].map((i) => split(lines(v.steps, 3)[i] ?? `Step ${i + 1}`));
    const clips = [img.clip1, img.clip2, img.clip3];
    const endP = ease.inOutCubic(seg(t, s[3], 0.7));
    let cur = 0;
    while (cur < 2 && t >= s[cur + 1]) cur++;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Header.
    brandMark(ctx, img.logo, v.brand, 100, 90, 260, 56, ink, 'left', ease.outCubic(seg(t, 0.1, 0.5)));
    const hp = ease.outCubic(seg(t, 0.3, 0.6));
    text(ctx, v.heading, 100, 190 - (1 - hp) * 20, { size: fitSize(ctx, v.heading, 1700, 64, 900), weight: 900, color: ink, align: 'left', alpha: hp });

    // Clip frame on the right; each step's clip slides up into it.
    const F = { x: 820, y: 270, w: 1000, h: 563 };
    const frameP = ease.outCubic(seg(t, 0.6, 0.8)) * (1 - endP);
    if (frameP > 0) {
      ctx.save();
      ctx.globalAlpha = frameP;
      roundRect(ctx, F.x, F.y, F.w, F.h, 28);
      ctx.clip();
      // The new clip slides up over the previous one.
      const inP = cur === 0 ? 1 : ease.inOutCubic(seg(t, s[cur], 0.6));
      if (inP < 1) footage(ctx, clips[cur - 1], F.x, F.y, F.w, F.h, t, accent, 1.06);
      footage(ctx, clips[cur], F.x, F.y + F.h * (1 - inP), F.w, F.h, t, accent, 1.06);
      ctx.restore();
    }

    // Step text on the left.
    if (endP < 1) {
      const lt = t - s[cur];
      const p = ease.outCubic(seg(lt, 0.1, 0.6)) * (cur === 2 ? 1 : 1 - seg(t, s[cur + 1] - 0.35, 0.35)) * (1 - endP) * (t >= INTRO ? 1 : 0);
      const [title, detail] = steps[cur];
      text(ctx, String(cur + 1).padStart(2, '0'), 100, 400 + (1 - p) * 30, { size: 200, weight: 900, color: accent, align: 'left', alpha: p });
      paragraph(ctx, title, 100, 520 + (1 - p) * 20, 640, 160, { max: 64, weight: 900, color: ink, alpha: p, lineH: 1.05 });
      paragraph(ctx, detail, 100, 690, 640, 150, { max: 36, weight: 500, color: ink, alpha: p * 0.8, lineH: 1.25 });
    }

    // Progress track with three nodes.
    const trackP = ease.outCubic(seg(t, 0.8, 0.6)) * (1 - endP);
    if (trackP > 0) {
      const x0 = 120;
      const x1 = w - 120;
      const y = 950;
      ctx.save();
      ctx.globalAlpha = trackP;
      ctx.fillStyle = rgba(ink, 0.18);
      ctx.fillRect(x0, y - 3, x1 - x0, 6);
      const prog = t < INTRO ? 0 : Math.min(1, (t - INTRO) / (s[3] - INTRO));
      ctx.fillStyle = accent;
      ctx.fillRect(x0, y - 3, (x1 - x0) * prog, 6);
      for (let i = 0; i < 3; i++) {
        const nx = x0 + ((x1 - x0) * (i + 0.5)) / 3;
        const on = t >= s[i] + 0.2;
        ctx.beginPath();
        ctx.arc(nx, y, on ? 20 : 14, 0, Math.PI * 2);
        ctx.fillStyle = on ? accent : bg;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = on ? accent : rgba(ink, 0.4);
        ctx.stroke();
        text(ctx, steps[i][0], nx, y + 50, { size: fitSize(ctx, steps[i][0], 480, 28, 700), weight: 700, color: ink, alpha: on ? 0.95 : 0.5 });
      }
      ctx.restore();
    }

    // End: all three steps ticked, then the call to action.
    if (endP > 0) {
      const cw = 500;
      const gap = 60;
      const x0 = (w - cw * 3 - gap * 2) / 2;
      steps.forEach(([title], i) => {
        const p = ease.outBack(seg(t, s[3] + 0.3 + i * 0.2, 0.5));
        if (p <= 0) return;
        const x = x0 + i * (cw + gap);
        ctx.save();
        ctx.globalAlpha = Math.min(1, p);
        roundRect(ctx, x, 300, cw, 230, 24);
        ctx.fillStyle = rgba(ink, 0.07);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x + 70, 370, 34, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.strokeStyle = onColor(accent);
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x + 54, 371);
        ctx.lineTo(x + 66, 383);
        ctx.lineTo(x + 87, 358);
        ctx.stroke();
        ctx.restore();
        paragraph(ctx, title, x + 40, 430, cw - 80, 90, { max: 44, weight: 800, color: ink, alpha: Math.min(1, p) });
      });
      const cp = ease.outBack(seg(t, s[3] + 1.2, 0.6));
      if (cp > 0) {
        const cs = fitSize(ctx, v.cta, 900, 50, 800);
        ctx.font = font(cs, 800);
        const bw = ctx.measureText(v.cta).width + 130;
        ctx.save();
        ctx.translate(w / 2, 680);
        ctx.scale(cp, cp);
        roundRect(ctx, -bw / 2, -56, bw, 112, 56);
        ctx.fillStyle = accent;
        ctx.fill();
        text(ctx, v.cta, 0, 2, { size: cs, weight: 800, color: onColor(accent) });
        ctx.restore();
      }
      text(ctx, v.contact, w / 2, 820, { size: fitSize(ctx, v.contact, 1200, 40, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, s[3] + 1.6, 0.5)) * 0.85 });
    }
  },
};
