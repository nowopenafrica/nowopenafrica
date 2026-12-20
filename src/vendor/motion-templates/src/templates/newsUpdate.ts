import { type MotionTemplate, type Shape, ease, fitSize, footage, font, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { FOUR_SIZES, clipFields, paragraph, scrimBottom } from './videoKit.ts';

// News-style package over your footage: a live bug, a tag and headline in a
// lower third, and a scrolling ticker. Kept clear of app buttons in vertical.
const POS: Record<Shape, { lower: number; ticker: number; left: number; width: number; head: number; bugY: number }> = {
  vertical: { lower: 1040, ticker: 1420, left: 60, width: 900, head: 70, bugY: 250 },
  portrait: { lower: 880, ticker: 1250, left: 50, width: 980, head: 62, bugY: 60 },
  square: { lower: 690, ticker: 990, left: 50, width: 980, head: 56, bugY: 50 },
  landscape: { lower: 640, ticker: 990, left: 90, width: 1420, head: 64, bugY: 60 },
};

export const newsUpdate: MotionTemplate = {
  id: 'news-update-video',
  name: 'News Update',
  description: 'Your footage presented like a news report: live bug, a tag and headline in a lower third and a scrolling ticker. For company news, community notices and media pages. Four layouts: 9:16, 4:5, 1:1 and 16:9.',
  deliverableId: 'corporate.corporate-communication.corporate-news-update',
  alsoFits: ['broadcast.television-programme-graphics.news-headline-graphic', 'broadcast.television-programme-graphics.news-ticker'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [FOUR_SIZES()[3], ...FOUR_SIZES('social-story-9x16').slice(0, 3)],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 6,
  fields: [
    ...clipFields('News footage'),
    { key: 'channel', label: 'Channel or company', type: 'text', default: 'KIGALI DAILY', maxLength: 24 },
    { key: 'tag', label: 'Tag', type: 'select', default: 'BREAKING', options: ['BREAKING', 'UPDATE', 'LIVE', 'EXCLUSIVE', 'ANNOUNCEMENT'] },
    { key: 'headline', label: 'Headline', type: 'text', default: 'New electric bus route links Kimironko to the city centre', maxLength: 90 },
    { key: 'detail', label: 'Second line', type: 'text', default: 'Service starts Monday · fares from RWF 400', maxLength: 70 },
    { key: 'place', label: 'Location', type: 'text', default: 'KIGALI', maxLength: 20 },
    { key: 'ticker', label: 'Ticker items (one per line)', type: 'longtext', default: 'Buses every 10 minutes at peak times\nCard and mobile money accepted on board\nSecond route to Nyabugogo planned for March' },
    { key: 'accent', label: 'Tag colour', type: 'color', default: '#E1251B' },
    { key: 'bar', label: 'Bar colour', type: 'color', default: '#FFFFFF' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const P = POS[shape];
    const { accent, bar } = v;
    footage(ctx, img.clip, 0, 0, w, h, t, accent);
    scrimBottom(ctx, w, h, 0.55, 0.55);
    const out = 1 - seg(t, d - 0.8, 0.6);

    // Channel bug with live dot and location.
    const bp = ease.outCubic(seg(t, 0.2, 0.5)) * out;
    if (bp > 0) {
      ctx.save();
      ctx.globalAlpha = bp;
      ctx.font = font(34, 900);
      const cw = ctx.measureText(v.channel).width;
      ctx.font = font(28, 800);
      const pw = ctx.measureText(v.place).width;
      const bw = cw + pw + 110;
      const bx = w - P.left - bw;
      roundRect(ctx, bx, P.bugY - 32, bw, 64, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fill();
      text(ctx, v.channel, bx + 22, P.bugY + 2, { size: 34, weight: 900, color: '#FFFFFF', align: 'left' });
      const blink = Math.floor(t * 1.5) % 2 ? 1 : 0.35;
      ctx.fillStyle = rgba(accent, blink);
      ctx.beginPath();
      ctx.arc(bx + cw + 52, P.bugY, 9, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, v.place, bx + cw + 72, P.bugY + 2, { size: 28, weight: 800, color: '#FFFFFF', align: 'left' });
      ctx.restore();
    }

    // Lower third: tag block, then headline bar wipes, then detail.
    const tp = ease.outExpo(seg(t, 0.6, 0.5)) * out;
    ctx.font = font(38, 900);
    const tagW = ctx.measureText(v.tag).width + 50;
    if (tp > 0) {
      ctx.fillStyle = accent;
      ctx.fillRect(P.left, P.lower, tagW * tp, 64);
      ctx.save();
      ctx.beginPath();
      ctx.rect(P.left, P.lower, tagW * tp, 64);
      ctx.clip();
      text(ctx, v.tag, P.left + 25, P.lower + 34, { size: 38, weight: 900, color: onColor(accent), align: 'left', spacing: 2 });
      ctx.restore();
    }
    const hp = ease.outExpo(seg(t, 0.9, 0.7)) * out;
    if (hp > 0) {
      ctx.font = font(P.head, 900);
      const top = P.lower + 64;
      ctx.save();
      // Measure the headline at its fitted size first, to size the bar.
      const probe = paragraph(ctx, v.headline, -9999, -9999, P.width - 60, P.head * 2.3, { max: P.head, weight: 900, color: '#000', lineH: 1.08 });
      const barH = probe.height + 40;
      ctx.fillStyle = bar;
      ctx.fillRect(P.left, top, P.width * hp, barH);
      ctx.beginPath();
      ctx.rect(P.left, top, P.width * hp, barH);
      ctx.clip();
      paragraph(ctx, v.headline, P.left + 30, top + 20, P.width - 60, P.head * 2.3, { max: P.head, weight: 900, color: onColor(bar), lineH: 1.08, alpha: seg(t, 1.1, 0.3) });
      ctx.restore();
      const dp = ease.outCubic(seg(t, 1.6, 0.5)) * out;
      const ds = fitSize(ctx, v.detail, P.width - 60, shape === 'landscape' ? 40 : 36, 700);
      ctx.save();
      ctx.globalAlpha = dp;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(P.left, top + barH, P.width * dp, ds + 32);
      text(ctx, v.detail, P.left + 30, top + barH + (ds + 32) / 2, { size: ds, weight: 700, color: '#FFFFFF', align: 'left' });
      ctx.restore();
    }

    // Ticker.
    const kp = ease.outCubic(seg(t, 2.0, 0.5)) * out;
    if (kp > 0) {
      const items = v.ticker.split('\n').map((s) => s.trim()).filter(Boolean);
      const th = shape === 'landscape' ? 70 : 64;
      const ty = shape === 'landscape' ? h - th : P.ticker;
      ctx.save();
      ctx.globalAlpha = kp;
      ctx.fillStyle = '#0F0F12';
      ctx.fillRect(0, ty, w, th);
      ctx.font = font(th * 0.48, 700);
      const unit = items.map((s) => `${s}   •   `).join('');
      const uw = Math.max(1, ctx.measureText(unit).width);
      const off = ((t - 2) * 140) % uw;
      ctx.beginPath();
      ctx.rect(170, ty, w - 170, th);
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.textBaseline = 'middle';
      for (let x = 170 - off; x < w; x += uw) ctx.fillText(unit, x, ty + th / 2 + 2);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = kp;
      ctx.fillStyle = accent;
      ctx.fillRect(0, ty, 170, th);
      text(ctx, 'NEWS', 85, ty + th / 2 + 2, { size: th * 0.42, weight: 900, color: onColor(accent), spacing: 2 });
      ctx.restore();
    }
  },
};
