import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, lines, multiClipFields, paragraph } from './videoKit.ts';

// A short company profile in three chapters, each on its own clip: an opening
// title, "who we are" and "what we do", then an end card with the logo and
// contact details. Chapters change with a wipe led by an accent bar.
// Landscape 16:9, for LinkedIn, Facebook, YouTube and presentations.

const W = 1920;
const H = 1080;
const END = 5; // seconds of end card

/** When each chapter starts, for a film of d seconds. */
const starts = (d: number) => {
  const len = (d - END) / 3;
  return [0, len, 2 * len, d - END];
};

export const companyProfile: MotionTemplate = {
  id: 'company-profile-video',
  name: 'Company Profile',
  description: 'Three chapters on three of your clips, an opening title, who you are and what you do, then an end card with your logo and contact details. Landscape 16:9. Choose 30, 45 or 60 seconds.',
  deliverableId: 'corporate.corporate-communication.company-profile-video',
  alsoFits: [
    'corporate.corporate-communication.company-introduction',
    'corporate.corporate-communication.corporate-overview',
    'corporate.corporate-identity.brand-story-animation',
    'social.linkedin.animated-business-promotion',
  ],
  specId: 'social-landscape-16x9',
  width: W,
  height: H,
  sizes: [SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 30,
  durations: [30, 45, 60],
  loop: false,
  posterTime: 2.6,
  fields: [
    ...multiClipFields(['Opening shot', 'Your team or premises', 'Your work in action']),
    { key: 'logo', label: 'Logo (optional, PNG with transparency works best)', type: 'image' },
    { key: 'brand', label: 'Company name', type: 'text', default: 'Kijani Build & Design', maxLength: 40 },
    { key: 'title', label: 'Opening line', type: 'text', default: 'Building homes East Africa is proud of.', maxLength: 70 },
    { key: 'since', label: 'Small line under it', type: 'text', default: 'Since 2009 · Nairobi · Kampala · Kigali', maxLength: 60 },
    { key: 'aboutTitle', label: 'Chapter 2 heading', type: 'text', default: 'Who we are', maxLength: 30 },
    { key: 'about', label: 'Chapter 2 text', type: 'longtext', default: 'A team of 120 architects, engineers and builders who design and deliver homes, schools and offices, on time and on budget.', maxLength: 200 },
    { key: 'servicesTitle', label: 'Chapter 3 heading', type: 'text', default: 'What we do', maxLength: 30 },
    { key: 'services', label: 'Chapter 3 list (one per line, up to 4)', type: 'longtext', default: 'Architecture & planning\nResidential construction\nSchools & public buildings\nRenovation & fit-out', maxLength: 200 },
    { key: 'contact', label: 'Contact line', type: 'text', default: 'kijanibuild.co.ke · +254 700 000 000', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F2B33D' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#10302A' },
  ],
  clipTime(key, t, d) {
    const s = starts(d);
    if (key === 'clip2') return t - s[1];
    if (key === 'clip3') return t - s[2];
    return t;
  },
  render({ ctx, w, h, t, d, v, img }) {
    const { accent, background: bg } = v;
    const s = starts(d);
    const ink = onColor(bg);
    const brandName = v.brand;

    // The small brand mark that stays in the corner through chapters 1–3.
    const corner = (alpha: number) => {
      if (alpha <= 0) return;
      brandMark(ctx, img.logo, brandName, 90, 84, 260, 64, '#FFFFFF', 'left', alpha);
    };

    const chapter: ((lt: number) => void)[] = [
      // 1 · Opening title over the first clip.
      (lt) => {
        footage(ctx, img.clip1, 0, 0, w, h, t, accent, 1.12 - 0.08 * seg(lt, 0, s[1]));
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0.35, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,0.78)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        corner(ease.outCubic(seg(lt, 0.3, 0.6)));
        const bp = ease.outExpo(seg(lt, 0.5, 0.7));
        ctx.fillStyle = accent;
        ctx.fillRect(90, 650, 140 * bp, 10);
        const hp = ease.outCubic(seg(lt, 0.7, 0.8));
        const para = paragraph(ctx, v.title, 90, 690 + (1 - hp) * 40, 1300, 240, { max: 96, weight: 900, color: '#FFFFFF', alpha: hp, lineH: 1.04 });
        text(ctx, v.since, 92, 690 + para.height + 44, { size: fitSize(ctx, v.since, 1300, 38, 600), weight: 600, color: '#FFFFFF', align: 'left', alpha: ease.outCubic(seg(lt, 1.3, 0.6)) * 0.85 });
      },
      // 2 · Who we are: brand panel on the left, clip on the right.
      (lt) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        footage(ctx, img.clip2, 820, 0, w - 820, h, t, accent, 1.08 - 0.06 * seg(lt, 0, s[2] - s[1]));
        ctx.fillStyle = accent;
        ctx.fillRect(820, 0, 12, h);
        brandMark(ctx, img.logo, brandName, 110, 120, 240, 60, ink, 'left', 0.9);
        const hp = ease.outCubic(seg(lt, 0.4, 0.6));
        text(ctx, v.aboutTitle.toUpperCase(), 110, 360 - (1 - hp) * 20, { size: fitSize(ctx, v.aboutTitle.toUpperCase(), 600, 40, 800), weight: 800, color: accent, align: 'left', alpha: hp, spacing: 6 });
        const pp = ease.outCubic(seg(lt, 0.8, 0.8));
        paragraph(ctx, v.about, 110, 420 + (1 - pp) * 30, 610, 520, { max: 58, weight: 700, color: ink, alpha: pp, lineH: 1.22 });
      },
      // 3 · What we do: clip full frame, list on a frosted panel.
      (lt) => {
        footage(ctx, img.clip3, 0, 0, w, h, t, accent, 1.1 - 0.06 * seg(lt, 0, s[3] - s[2]));
        const panelP = ease.outCubic(seg(lt, 0.2, 0.6));
        ctx.fillStyle = rgba(bg, 0.86);
        ctx.fillRect(0, 0, 820 * panelP, h);
        corner(panelP);
        const items = lines(v.services, 4);
        const hp = ease.outCubic(seg(lt, 0.5, 0.5));
        text(ctx, v.servicesTitle.toUpperCase(), 110, 300, { size: fitSize(ctx, v.servicesTitle.toUpperCase(), 600, 40, 800), weight: 800, color: accent, align: 'left', alpha: hp, spacing: 6 });
        const gap = Math.min(150, 640 / Math.max(1, items.length));
        items.forEach((it, i) => {
          const ip = ease.outCubic(seg(lt, 0.9 + i * 0.45, 0.5));
          if (ip <= 0) return;
          const y = 400 + i * gap;
          ctx.save();
          ctx.globalAlpha = ip;
          roundRect(ctx, 110, y, 64, 64, 14);
          ctx.fillStyle = accent;
          ctx.fill();
          text(ctx, String(i + 1).padStart(2, '0'), 142, y + 34, { size: 28, weight: 900, color: onColor(accent) });
          ctx.restore();
          text(ctx, it, 200 + (1 - ip) * 30, y + 33, { size: fitSize(ctx, it, 560, 46, 800), weight: 800, color: onColor(bg), align: 'left', alpha: ip });
        });
      },
      // 4 · End card.
      (lt) => {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        const lp = ease.outBack(seg(lt, 0.3, 0.7));
        ctx.save();
        ctx.translate(w / 2, 400);
        ctx.scale(0.8 + 0.2 * lp, 0.8 + 0.2 * lp);
        brandMark(ctx, img.logo, brandName, 0, 0, 760, 220, ink, 'center', Math.min(1, lp));
        ctx.restore();
        if (img.logo) text(ctx, brandName, w / 2, 580, { size: fitSize(ctx, brandName, 1200, 56, 800), weight: 800, color: ink, alpha: ease.outCubic(seg(lt, 0.8, 0.5)) });
        const bp = ease.outExpo(seg(lt, 0.9, 0.7));
        ctx.fillStyle = accent;
        ctx.fillRect(w / 2 - 90 * bp, 650, 180 * bp, 8);
        text(ctx, v.contact, w / 2, 730, { size: fitSize(ctx, v.contact, 1400, 44, 700), weight: 700, color: ink, alpha: ease.outCubic(seg(lt, 1.2, 0.6)) * 0.9 });
      },
    ];

    // Which chapter is on screen, and how far the wipe into it has got.
    let i = 0;
    while (i < 3 && t >= s[i + 1]) i++;
    const wipe = i === 0 ? 1 : ease.inOutCubic(seg(t, s[i], 0.7));
    if (wipe < 1) chapter[i - 1](t - s[i - 1]);
    ctx.save();
    if (wipe < 1) {
      ctx.beginPath();
      ctx.rect(0, 0, w * wipe, h);
      ctx.clip();
    }
    chapter[i](t - s[i]);
    ctx.restore();
    if (wipe > 0 && wipe < 1) {
      ctx.fillStyle = accent;
      ctx.fillRect(w * wipe - 24, 0, 48, h);
    }
  },
};
