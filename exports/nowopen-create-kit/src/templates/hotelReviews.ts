import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text, wrap } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, mixHex, safeArea } from './adKit.ts';

// Hotel guest book: the rating and its source over your photo, then a guest
// book opens and each guest's words are written onto the page, signed with
// their name, before the page turns to the next. Ends on the booking button.
// Reviews must be real guests' words, used with their permission.

const quoteOf = (l: string): [string, string] => {
  const m = /^(.*)\s+(?:—|–|\|)\s+([^—–|]+)$/.exec(l);
  return m ? [m[1].replace(/^["“]|["”]$/g, ''), m[2]] : [l.replace(/^["“]|["”]$/g, ''), ''];
};

/** Five stars, filled to `value` out of 5, centred at (x, y). */
function stars(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, value: number, on: string, off: string) {
  const gap = s * 0.18;
  const total = 5 * s + 4 * gap;
  for (let i = 0; i < 5; i++) {
    const cx = x - total / 2 + s / 2 + i * (s + gap);
    const path = () => {
      ctx.beginPath();
      for (let j = 0; j < 10; j++) {
        const r = j % 2 ? s * 0.22 : s * 0.5;
        const a = -Math.PI / 2 + (j * Math.PI) / 5;
        ctx.lineTo(cx + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.closePath();
    };
    path();
    ctx.fillStyle = off;
    ctx.fill();
    const f = Math.max(0, Math.min(1, value - i));
    if (f > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - s / 2, y - s / 2, s * f, s);
      ctx.clip();
      path();
      ctx.fillStyle = on;
      ctx.fill();
      ctx.restore();
    }
  }
}

export const hotelReviews: MotionTemplate = {
  id: 'hotel-guest-book',
  name: 'Hotel Guest Book',
  description: 'Your rating fills in as gold stars over your photo with where it comes from, then a guest book opens and each guest’s words are written onto the page and signed with their name before the page turns, ending on the booking button. For hotels, lodges, guest houses and short-lets. Story, portrait and square. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.food-and-hospitality.hospitality-campaign',
  alsoFits: [],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7,
  fields: [
    { key: 'photo', label: 'Photo of the hotel (optional)', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Hotel name', type: 'text', default: 'The Palm Court Hotel', maxLength: 40 },
    { key: 'rating', label: 'Average rating out of 5', type: 'text', default: '4.7', maxLength: 4, help: 'Your real average rating, as it stands today.' },
    { key: 'ratingSource', label: 'Where the rating comes from', type: 'text', default: 'from 320 guest reviews', maxLength: 50, help: 'Say where and how many, e.g. "from 320 reviews on our booking page".' },
    {
      key: 'reviews',
      label: 'Reviews (one per line, "words — name, city", up to 3)',
      type: 'longtext',
      default: 'Spotless room, warm staff and the best breakfast in town. — Adaeze, Enugu\nQuiet, safe and close to everything. We will be back. — Kwame, Accra\nThe team made our anniversary weekend unforgettable. — Funmi and Tunde, Ibadan',
      maxLength: 420,
      help: 'Use real guests’ words, unchanged, with their permission.',
    },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book direct for the best rate', maxLength: 34 },
    { key: 'contact', label: 'Phone or website', type: 'text', default: '0809 000 0000 · palmcourt.example', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#C9A227' },
    { key: 'background', label: 'Background', type: 'color', default: '#2B1E16' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const sq = shape === 'square';
    const S = safeArea(shape, w, h);
    const revs = lines(v.reviews, 3).map(quoteOf);
    const rating = Math.max(0, Math.min(5, Number(v.rating) || 0));
    const bookAt = 2.6;
    const endAt = d - 3.2;

    // Photo, dimmed.
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (img.photo) {
      cover(ctx, img.photo, 0, 0, w, h, 1.1 - 0.1 * seg(t, 0, d));
      ctx.fillStyle = rgba(bg, 0.7);
      ctx.fillRect(0, 0, w, h);
    } else {
      const g = ctx.createRadialGradient(w / 2, h * 0.3, 0, w / 2, h * 0.3, Math.max(w, h));
      g.addColorStop(0, mix(bg, accent, 0.25));
      g.addColorStop(1, bg);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Header: brand, stars filling, rating and source. Moves up when the book opens.
    const up = ease.inOutCubic(seg(t, bookAt - 0.4, 0.8));
    const hy0 = S.y + S.h * 0.4;
    const hy1 = S.y + (sq ? 40 : 60);
    const hy = hy0 + (hy1 - hy0) * up;
    const hs = 1 - 0.38 * up;
    brandMark(ctx, img.logo, v.brand, w / 2, hy - 150 * hs, S.w * 0.8, 80 * hs, ink, 'center', ease.outCubic(seg(t, 0.1, 0.6)) * (1 - up));
    const sp = ease.outCubic(seg(t, 0.4, 1.4));
    const big = sq ? 96 : 120;
    if (up < 1) {
      text(ctx, (rating * sp).toFixed(1), w / 2, hy, { size: big * 1.5 * hs, weight: 900, color: ink, alpha: (1 - up) * ease.outCubic(seg(t, 0.3, 0.5)) });
    }
    stars(ctx, w / 2, hy + (up < 1 ? 130 * hs : 0), big * 0.8 * (1 - 0.35 * up), rating * sp, accent, rgba(ink, 0.2));
    text(ctx, up < 1 ? v.ratingSource : `${v.rating} · ${v.ratingSource}`, w / 2, hy + (up < 1 ? 220 * hs : 70), {
      size: fitSize(ctx, v.ratingSource, S.w, 40 * (1 - 0.15 * up), 600),
      weight: 600,
      color: rgba(ink, 0.85),
      alpha: ease.outCubic(seg(t, 1.2, 0.6)),
    });

    // The guest book.
    const top = hy1 + 130;
    const ctaH = sq ? 150 : 210;
    const B: Box = { x: S.x + (sq ? 40 : 0), y: top, w: S.w - (sq ? 80 : 0), h: S.y + S.h - top - ctaH };
    const open = ease.outCubic(seg(t, bookAt, 0.8));
    if (open > 0) {
      const paper = mixHex('#F6EEDC', accent, 0.06);
      const pink = '#3a2c20';
      ctx.save();
      ctx.globalAlpha = open;
      ctx.translate(0, (1 - open) * 80);
      // Cover edges and page stack.
      roundRect(ctx, B.x - 18, B.y - 14, B.w + 36, B.h + 28, 18);
      ctx.fillStyle = mixHex(bg, accent, 0.35);
      ctx.fill();
      for (let i = 3; i > 0; i--) {
        roundRect(ctx, B.x + i * 3, B.y + i * 3, B.w, B.h, 8);
        ctx.fillStyle = mixHex(paper, '#000000', 0.06 * i);
        ctx.fill();
      }
      roundRect(ctx, B.x, B.y, B.w, B.h, 8);
      ctx.fillStyle = paper;
      ctx.fill();
      // Ruled lines and the margin.
      ctx.strokeStyle = 'rgba(80,110,160,0.18)';
      ctx.lineWidth = 2;
      for (let y = B.y + 90; y < B.y + B.h - 30; y += 62) {
        ctx.beginPath();
        ctx.moveTo(B.x + 30, y);
        ctx.lineTo(B.x + B.w - 30, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(200,60,60,0.3)';
      ctx.beginPath();
      ctx.moveTo(B.x + 90, B.y + 20);
      ctx.lineTo(B.x + 90, B.y + B.h - 20);
      ctx.stroke();
      text(ctx, 'GUEST BOOK', B.x + B.w / 2, B.y + 48, { size: 28, weight: 800, color: mix(pink, paper, 0.4), spacing: 6 });

      // Reviews in turn: written on, then the page turns.
      if (revs.length) {
        const span = endAt - (bookAt + 0.8);
        const per = span / revs.length;
        const rt = t - bookAt - 0.8;
        const k = Math.max(0, Math.min(revs.length - 1, Math.floor(rt / per)));
        const lt = rt - k * per;
        const [q, who] = revs[k];
        const write = seg(lt, 0.1, Math.min(2.2, per * 0.5));
        // Measure as paragraph() will lay it out, without drawing.
        const qs = `“${q}”`;
        const fit = { size: sq ? 64 : 84, lines: [] as string[] };
        for (; fit.size > 14; fit.size -= 2) {
          ctx.font = font(fit.size, 400, SERIF);
          fit.lines = wrap(ctx, qs, B.w - 170);
          if (fit.lines.length * fit.size * 1.3 <= B.h - 260 && fit.lines.every((l) => ctx.measureText(l).width <= B.w - 170)) break;
        }
        // Reveal the words left to right, line by line, like handwriting.
        const qy = B.y + 110 + Math.max(0, (B.h - 260 - fit.lines.length * fit.size * 1.3) / 2);
        ctx.save();
        const lh = fit.size * 1.3;
        const doneLines = write * fit.lines.length;
        ctx.beginPath();
        for (let i = 0; i < fit.lines.length; i++) {
          const f = Math.max(0, Math.min(1, doneLines - i));
          if (f > 0) ctx.rect(B.x + 110, qy + i * lh - 6, (B.w - 150) * f, lh + 4);
        }
        ctx.clip();
        paragraph(ctx, qs, B.x + 120, qy, B.w - 170, B.h - 260, { max: sq ? 64 : 84, weight: 400, family: SERIF, color: pink, lineH: 1.3 });
        ctx.restore();
        const sigp = ease.outCubic(seg(lt, 0.1 + Math.min(2.2, per * 0.5), 0.6));
        text(ctx, `— ${who}`, B.x + B.w - 50, B.y + B.h - 70, { size: fitSize(ctx, `— ${who}`, B.w - 150, 44, 400, SERIF), weight: 400, family: SERIF, color: mix(accent, '#000000', 0.25), align: 'right', alpha: sigp });
        // Page turn at the end of each review but the last.
        if (k < revs.length - 1) {
          const tp = seg(lt, per - 0.7, 0.7);
          if (tp > 0) {
            const pw = B.w * Math.cos(tp * Math.PI);
            const x0 = B.x;
            ctx.save();
            const g = ctx.createLinearGradient(x0, 0, x0 + Math.abs(pw), 0);
            g.addColorStop(0, mixHex(paper, '#000000', 0.12));
            g.addColorStop(1, paper);
            if (pw > 0) {
              roundRect(ctx, x0, B.y, pw, B.h, 8);
              ctx.fillStyle = g;
              ctx.fill();
            } else {
              roundRect(ctx, x0 + pw, B.y, -pw, B.h, 8);
              ctx.fillStyle = mixHex(paper, '#000000', 0.08);
              ctx.fill();
            }
            // A shadow on the page beneath.
            ctx.fillStyle = `rgba(0,0,0,${0.15 * Math.sin(tp * Math.PI)})`;
            ctx.fillRect(B.x, B.y, B.w, B.h);
            ctx.restore();
          }
        }
        // Page count.
        text(ctx, `${k + 1} / ${revs.length}`, B.x + 60, B.y + B.h - 70, { size: 26, weight: 700, color: mix(pink, paper, 0.5) });
      }
      ctx.restore();
    }

    // Booking button.
    const cp = ease.outBack(seg(t, endAt, 0.6));
    ctaPill(ctx, v.cta, w / 2, B.y + B.h + ctaH * 0.42, S.w, accent, cp, { align: 'center', size: 42, height: 96 });
    text(ctx, v.contact, w / 2, B.y + B.h + ctaH * 0.42 + 84, { size: fitSize(ctx, v.contact, S.w, 32, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 0.3, 0.5)) });
  },
};
