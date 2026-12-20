import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, clipFields, countUp, paragraph, scrimBottom } from './videoKit.ts';
import { ctaPill, drawIcon, safeArea } from './adKit.ts';

// Fundraising and NGO campaign ad: your footage of the work, the cause, what a
// gift does, a progress bar filling to the amount raised against your goal
// (both typed by you: nothing is calculated or estimated), then how to give.
// Portrait 4:5, vertical 9:16 and landscape 16:9.

/** First number in a string ("KSh 1,250,000" → 1250000), or NaN. */
const amount = (s: string) => Number((/\d[\d,]*(?:\.\d+)?/.exec(s)?.[0] ?? '').replace(/,/g, ''));

export const fundraisingAd: MotionTemplate = {
  id: 'fundraising-campaign-ad',
  name: 'Fundraising Campaign',
  description: 'Your footage of the work, the cause and what a gift does, a progress bar filling to the amount raised against your goal, then how to give. For NGOs, churches, schools and community groups. Portrait, vertical and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'faith.other-religious-and-community-institutions.fundraising-campaign',
  alsoFits: [
    'faith.other-religious-and-community-institutions.ngo-campaign-video',
    'faith.other-religious-and-community-institutions.charity-campaign-animation',
    'faith.other-religious-and-community-institutions.social-impact-campaign',
  ],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 8,
  fields: [
    ...clipFields('Your footage of the work'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Organisation', type: 'text', default: 'Maji Safi Foundation', maxLength: 40 },
    { key: 'cause', label: 'The cause', type: 'text', default: 'Clean water for Kisumu schools', maxLength: 60 },
    { key: 'story', label: 'Why it matters (short)', type: 'longtext', default: 'Children walk 4 km for water before class. A borehole changes that for good.', maxLength: 140 },
    { key: 'impact', label: 'What a gift does', type: 'text', default: 'KSh 1,000 keeps one child in clean water for a year', maxLength: 70 },
    { key: 'raised', label: 'Raised so far (leave empty to hide the bar)', type: 'text', default: 'KSh 1,840,000', maxLength: 24 },
    { key: 'goal', label: 'Goal', type: 'text', default: 'KSh 3,000,000', maxLength: 24 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Give today', maxLength: 30 },
    { key: 'how', label: 'How to give', type: 'text', default: 'M-Pesa Paybill 000000 · Account WATER', maxLength: 60 },
    { key: 'site', label: 'Website (optional)', type: 'text', default: 'majisafi.org', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#2EC4B6' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#11253D' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const land = shape === 'landscape';
    const S = safeArea(shape, w, h);
    const ink = onColor(bg);
    const endAt = d - 5;
    const barAt = Math.min(6, d * 0.32);
    const out = 1 - ease.inOutCubic(seg(t, endAt, 0.6));

    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.1 - 0.08 * seg(t, 0, d));
    if (land) {
      const g = ctx.createLinearGradient(0, 0, w * 0.75, 0);
      g.addColorStop(0, rgba(bg, 0.92));
      g.addColorStop(1, rgba(bg, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else scrimBottom(ctx, w, h, 0.25, 0.92);

    const X = S.x;
    const TW = land ? 1000 : S.w;
    brandMark(ctx, img.logo, v.brand, X, S.y + 30, 300, 70, '#FFFFFF', 'left', ease.outCubic(seg(t, 0.2, 0.5)) * out);

    // Cause and story, anchored low on tall sizes.
    const top = land ? 220 : S.y + S.h - (shape === 'vertical' ? 820 : 760);
    const cp = ease.outCubic(seg(t, 0.6, 0.7)) * out;
    const cause = paragraph(ctx, v.cause, X, top + (1 - cp) * 30, TW, 240, { max: land ? 84 : 88, weight: 900, color: '#FFFFFF', alpha: cp, lineH: 1.02 });
    const sp = ease.outCubic(seg(t, 1.5, 0.7)) * out;
    const story = paragraph(ctx, v.story, X, top + cause.height + 30, TW, 150, { max: 38, weight: 500, color: '#FFFFFF', alpha: sp * 0.9, lineH: 1.3 });

    // Impact line with a heart.
    const ip = ease.outCubic(seg(t, 3.0, 0.6)) * out;
    const iy = top + cause.height + story.height + 80;
    if (ip > 0) {
      ctx.save();
      ctx.globalAlpha = ip;
      drawIcon(ctx, 'heart', X + 26, iy, 46, accent);
      ctx.restore();
      paragraph(ctx, v.impact, X + 70, iy - 26, TW - 70, 100, { max: 38, weight: 800, color: '#FFFFFF', alpha: ip, lineH: 1.2 });
    }

    // Progress bar: raised against goal, exactly as typed.
    const raised = amount(v.raised);
    const goal = amount(v.goal);
    if (v.raised && raised > 0 && goal > 0) {
      const bp = ease.outCubic(seg(t, barAt, 0.5)) * out;
      const fill = Math.min(1, raised / goal) * ease.inOutCubic(seg(t, barAt + 0.3, 1.8));
      const by = iy + 130;
      if (bp > 0) {
        ctx.save();
        ctx.globalAlpha = bp;
        roundRect(ctx, X, by, TW, 34, 17);
        ctx.fillStyle = rgba('#FFFFFF', 0.2);
        ctx.fill();
        if (fill > 0) {
          roundRect(ctx, X, by, Math.max(34, TW * fill), 34, 17);
          ctx.fillStyle = accent;
          ctx.fill();
        }
        ctx.restore();
        const shownP = fill / Math.max(0.0001, Math.min(1, raised / goal));
        text(ctx, countUp(v.raised, shownP), X, by + 90, { size: fitSize(ctx, v.raised, TW * 0.55, 56, 900), weight: 900, color: '#FFFFFF', align: 'left', alpha: bp });
        text(ctx, `of ${v.goal}`, X + TW, by + 92, { size: fitSize(ctx, `of ${v.goal}`, TW * 0.4, 36, 700), weight: 700, color: '#FFFFFF', align: 'right', alpha: bp * 0.8 });
      }
    }

    // How to give.
    const ep = ease.inOutCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      ctx.fillStyle = rgba(bg, 0.95 * ep);
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = land ? 280 : S.y + S.h * 0.2;
      const bp = ease.outCubic(seg(t, endAt + 0.3, 0.6));
      brandMark(ctx, img.logo, v.brand, cx, cy, land ? 800 : S.w, 160, ink, 'center', bp);
      paragraph(ctx, v.cause, cx, cy + 120, land ? 1300 : S.w, 150, { max: 56, weight: 800, color: ink, align: 'center', alpha: bp });
      ctaPill(ctx, v.cta, cx, cy + 340, land ? 700 : S.w, accent, ease.outBack(seg(t, endAt + 0.8, 0.6)), { align: 'center' });
      const hp = ease.outCubic(seg(t, endAt + 1.1, 0.5));
      paragraph(ctx, v.how, cx, cy + 430, land ? 1300 : S.w, 110, { max: 42, weight: 800, color: accent, align: 'center', alpha: hp });
      if (v.site) text(ctx, v.site, cx, cy + 580, { size: fitSize(ctx, v.site, land ? 1300 : S.w, 36, 600), weight: 600, color: ink, alpha: hp * 0.85 });
    }
  },
};
