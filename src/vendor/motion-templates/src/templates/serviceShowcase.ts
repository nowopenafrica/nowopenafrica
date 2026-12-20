import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, lines, paragraph } from './videoKit.ts';

// Your services, one at a time: a numbered list on a brand panel beside your
// clip, the current service opening up to show its one-line description, then
// a call to action. Landscape 16:9.

const PANEL = 780;
const END = 4.5;

/** "Name — detail" or "Name: detail" → [name, detail]. */
const split = (s: string): [string, string] => {
  const m = /^(.*?)\s*(?:—|–|:| - )\s*(.+)$/.exec(s);
  return m ? [m[1], m[2]] : [s, ''];
};

export const serviceShowcase: MotionTemplate = {
  id: 'service-showcase-video',
  name: 'Service Showcase',
  description: 'Up to five services listed beside your clip, each opening up in turn with a one-line description, then a call to action. Landscape 16:9. Choose 20, 30 or 45 seconds.',
  deliverableId: 'corporate.business-development-and-sales.service-introduction',
  alsoFits: [
    'corporate.business-development-and-sales.animated-service-catalogue',
    'corporate.business-development-and-sales.business-pitch-video',
    'social.linkedin.animated-business-promotion',
  ],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [20, 30, 45],
  loop: false,
  posterTime: 7,
  fields: [
    ...clipFields('Your video clip (your team at work)'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'Mwangaza Digital', maxLength: 40 },
    { key: 'heading', label: 'Heading', type: 'text', default: 'How we grow your business', maxLength: 50 },
    { key: 'services', label: 'Services (one per line, "Name — what it does", up to 5)', type: 'longtext', default: 'Websites — fast sites that turn visitors into customers\nSocial media — content and ads that reach the right people\nBranding — logos and identities people remember\nPhotography — product and team shoots in our studio', maxLength: 400 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a free consultation', maxLength: 36 },
    { key: 'contact', label: 'Contact line', type: 'text', default: 'mwangaza.digital · 0722 000 000', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#3DD6C4' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#141A33' },
  ],
  render({ ctx, w, h, t, d, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const items = lines(v.services, 5).map(split);
    const n = Math.max(1, items.length);
    const listAt = 1.6;
    const endAt = d - END;
    const slot = (endAt - listAt) / n;
    const active = Math.min(n - 1, Math.max(0, Math.floor((t - listAt) / slot)));
    const endP = ease.inOutCubic(seg(t, endAt, 0.8));

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Clip on the right; at the end it narrows to leave room for the CTA.
    const cx = PANEL + 260 * endP;
    footage(ctx, img.clip, cx, 0, w - cx, h, t, accent, 1.08 - 0.06 * seg(t, 0, d));
    ctx.fillStyle = rgba(bg, 0.25);
    ctx.fillRect(cx, 0, w - cx, h);

    // Name of the current service, large, on the clip.
    if (t > listAt && endP < 1 && items.length) {
      const lt = t - listAt - active * slot;
      const cp = ease.outCubic(seg(lt, 0.15, 0.5)) * (1 - seg(lt, slot - 0.35, 0.35)) * (1 - endP);
      const name = items[active][0];
      const size = fitSize(ctx, name, w - PANEL - 220, 84, 900);
      ctx.font = font(size, 900);
      const tw = ctx.measureText(name).width;
      ctx.save();
      ctx.globalAlpha = cp;
      roundRect(ctx, PANEL + 90, 860 - size * 0.75, tw + 70, size * 1.5, 16);
      ctx.fillStyle = rgba('#000000', 0.55);
      ctx.fill();
      ctx.restore();
      text(ctx, name, PANEL + 125 + (1 - cp) * 30, 860, { size, weight: 900, color: '#FFFFFF', align: 'left', alpha: cp });
    }

    // Brand and heading.
    brandMark(ctx, img.logo, v.brand, 100, 110, 280, 64, ink, 'left', ease.outCubic(seg(t, 0.2, 0.5)) * (1 - endP));
    const hp = ease.outCubic(seg(t, 0.5, 0.6)) * (1 - endP);
    paragraph(ctx, v.heading, 100, 200 + (1 - hp) * 30, PANEL - 180, 150, { max: 60, weight: 900, color: ink, alpha: hp, lineH: 1.06 });

    // The list: every service as a numbered row; the current one opens up.
    const top = 400;
    const rowH = 86;
    const openH = 96;
    let y = top;
    items.forEach(([name, detail], i) => {
      const ip = ease.outCubic(seg(t, 1.0 + i * 0.15, 0.5)) * (1 - endP);
      const on = t >= listAt + i * slot && t < listAt + (i + 1) * slot;
      const openP = on ? ease.outCubic(seg(t - listAt - i * slot, 0, 0.45)) * (1 - seg(t - listAt - i * slot, slot - 0.3, 0.3)) : 0;
      if (ip <= 0) return;
      ctx.save();
      ctx.globalAlpha = ip;
      if (openP > 0) {
        roundRect(ctx, 80, y - 8, PANEL - 150, rowH + openH * openP - 4, 16);
        ctx.fillStyle = rgba(accent, 0.14 * openP);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.fillRect(80, y - 8, 8, rowH + openH * openP - 4);
      }
      text(ctx, String(i + 1).padStart(2, '0'), 130, y + 36, { size: 30, weight: 900, color: accent, align: 'left' });
      text(ctx, name, 200, y + 36, { size: fitSize(ctx, name, PANEL - 300, 44, 800), weight: 800, color: ink, align: 'left', alpha: 0.6 + 0.4 * Math.max(openP, i === active ? 1 : 0) });
      if (openP > 0 && detail) paragraph(ctx, detail, 200, y + 74, PANEL - 320, openH - 8, { max: 30, weight: 500, color: ink, alpha: openP * 0.85, lineH: 1.2 });
      ctx.restore();
      y += rowH + openH * openP;
    });

    // End: call to action and contact on the panel.
    if (endP > 0) {
      const ep = ease.outCubic(seg(t, endAt + 0.4, 0.6));
      const pw = PANEL + 260;
      brandMark(ctx, img.logo, v.brand, pw / 2, 300, 520, 150, ink, 'center', ep);
      const cp = ease.outBack(seg(t, endAt + 0.8, 0.6));
      if (cp > 0) {
        const cs = fitSize(ctx, v.cta, pw - 260, 48, 800);
        ctx.font = font(cs, 800);
        const bw = Math.min(pw - 160, ctx.measureText(v.cta).width + 120);
        ctx.save();
        ctx.translate(pw / 2, 560);
        ctx.scale(cp, cp);
        roundRect(ctx, -bw / 2, -54, bw, 108, 54);
        ctx.fillStyle = accent;
        ctx.fill();
        text(ctx, v.cta, 0, 2, { size: cs, weight: 800, color: onColor(accent) });
        ctx.restore();
      }
      text(ctx, v.contact, pw / 2, 700, { size: fitSize(ctx, v.contact, pw - 160, 38, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 1.2, 0.5)) * 0.85 });
    }
  },
};
