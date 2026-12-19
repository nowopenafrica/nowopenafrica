import { type MotionTemplate, SIZE, ease, fitSize, font, footage, onColor, rgba, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph, scrimBottom } from './videoKit.ts';
import { ctaPill, safeArea } from './adKit.ts';

// Cultural tourism: woven strips in a geometric pattern slide in from both
// sides and part to reveal your footage, framed by pattern bands. Each
// chapter of the visit (taste, craft, rhythm, history) arrives as one large
// word with a line about it, a pattern band wiping between chapters, then
// opening times and how to plan a visit.

/** A strip of a woven geometric pattern: diamonds, chevrons and dots. */
export function patternBand(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c1: string, c2: string, c3: string, shift = 0) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = c3;
  ctx.fillRect(x, y, w, h);
  const u = h;
  const start = x - u * 2 + (((shift % (u * 2)) + u * 2) % (u * 2));
  for (let i = 0, px = start; px < x + w + u; i++, px += u) {
    // Diamond.
    ctx.beginPath();
    ctx.moveTo(px + u / 2, y + h * 0.12);
    ctx.lineTo(px + u * 0.88, y + h / 2);
    ctx.lineTo(px + u / 2, y + h * 0.88);
    ctx.lineTo(px + u * 0.12, y + h / 2);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? c1 : c2;
    ctx.fill();
    // Inner diamond.
    ctx.beginPath();
    ctx.moveTo(px + u / 2, y + h * 0.34);
    ctx.lineTo(px + u * 0.66, y + h / 2);
    ctx.lineTo(px + u / 2, y + h * 0.66);
    ctx.lineTo(px + u * 0.34, y + h / 2);
    ctx.closePath();
    ctx.fillStyle = c3;
    ctx.fill();
    // Edge triangles.
    ctx.fillStyle = i % 2 ? c2 : c1;
    ctx.beginPath();
    ctx.moveTo(px, y);
    ctx.lineTo(px + u * 0.2, y);
    ctx.lineTo(px, y + h * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(px, y + h);
    ctx.lineTo(px + u * 0.2, y + h);
    ctx.lineTo(px, y + h * 0.8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export const culturalTourism: MotionTemplate = {
  id: 'cultural-tourism',
  name: 'Cultural Tourism',
  description: 'Woven strips in a geometric pattern slide in from both sides and part to reveal your footage, framed by pattern bands; each part of the visit (taste, craft, rhythm, history) arrives as one large word with a line about it, a pattern band wiping between them, then opening times and how to plan a visit. For heritage sites, museums, festivals, cultural tours and tourism boards. Landscape, vertical reel and portrait. Choose 20, 30 or 45 seconds.',
  deliverableId: 'lifestyle.travel-and-tourism.cultural-tourism-video',
  alsoFits: ['lifestyle.travel-and-tourism.tourism-campaign'],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 30,
  durations: [20, 30, 45],
  loop: false,
  posterTime: 7,
  fields: [
    ...clipFields('Footage of the place, people and events'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Name of the place or tour', type: 'text', default: 'Old Town Heritage Trail', maxLength: 40 },
    { key: 'title', label: 'Opening line', type: 'text', default: 'Come and see where it all began', maxLength: 50 },
    {
      key: 'chapters',
      label: 'Chapters (one per line, "word — line", up to 4)',
      type: 'longtext',
      default: 'Taste — Street food recipes passed down for generations\nCraft — Weavers, dyers and potters at work\nRhythm — Talking drums every Friday evening\nHistory — City walls that have stood for 500 years',
      maxLength: 320,
      help: 'Describe what visitors can really see and do.',
    },
    { key: 'visit', label: 'Opening times and prices', type: 'text', default: 'Open daily, 9am – 6pm · Guided tours from ₦5,000', maxLength: 70, help: 'Current times and prices.' },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Plan your visit', maxLength: 30 },
    { key: 'contact', label: 'Phone, website or address', type: 'text', default: '0806 000 0000 · oldtowntrail.example', maxLength: 50 },
    { key: 'accent', label: 'Pattern colour 1', type: 'color', default: '#D4572A' },
    { key: 'accent2', label: 'Pattern colour 2', type: 'color', default: '#F2C14E' },
    { key: 'background', label: 'Background', type: 'color', default: '#2A1810' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, accent2, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const S = safeArea(shape, w, h);
    const chs = lines(v.chapters, 4).map((l) => {
      const m = /^(.*?)\s+(?:—|–|-|\|)\s+(.*)$/.exec(l);
      return m ? [m[1], m[2]] : [l, ''];
    });
    const n = Math.max(1, chs.length);
    const openEnd = 2.2;
    const titleEnd = openEnd + 3;
    const endAt = d - 4.2;
    const per = (endAt - titleEnd) / n;
    const band = land ? 64 : 72;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.08 - 0.08 * seg(t, 0, d));
    scrimBottom(ctx, w, h, land ? 0.35 : 0.4, 0.8);

    // Frame bands, scrolling slowly.
    const fr = ease.outCubic(seg(t, openEnd - 0.4, 0.8));
    patternBand(ctx, 0, -band + band * fr, w, band, accent, accent2, bg, t * 20);
    patternBand(ctx, 0, h - band * fr, w, band, accent2, accent, bg, -t * 20);

    // Title.
    const tp = Math.min(ease.outCubic(seg(t, openEnd, 0.8)), 1 - ease.inCubic(seg(t, titleEnd - 0.5, 0.5)));
    if (tp > 0) {
      const ty = land ? S.y + S.h * 0.62 : S.y + S.h * 0.55;
      brandMark(ctx, img.logo, v.brand, land ? S.x : w / 2, ty - 70, S.w * 0.7, 90, '#ffffff', land ? 'left' : 'center', tp);
      paragraph(ctx, v.title, land ? S.x : w / 2, ty + 10, land ? S.w * 0.7 : S.w, 260, { max: land ? 84 : 88, weight: 900, color: '#ffffff', align: land ? 'left' : 'center', lineH: 1.05, alpha: tp });
    }

    // Chapters.
    if (t >= titleEnd - 0.1 && t < endAt + 0.1) {
      const k = Math.max(0, Math.min(n - 1, Math.floor((t - titleEnd) / per)));
      const lt = t - titleEnd - k * per;
      const [word, line] = chs[k] ?? ['', ''];
      const wp = ease.outCubic(seg(lt, 0.35, 0.6));
      const out = ease.inCubic(seg(lt, per - 0.5, 0.45));
      const W = word.toUpperCase();
      const B: Box = land ? { x: S.x, y: S.y + S.h * 0.45, w: S.w * 0.75, h: S.h * 0.55 } : { x: S.x, y: S.y + S.h * 0.48, w: S.w, h: S.h * 0.52 };
      const ws = fitSize(ctx, W, B.w, land ? 200 : 170, 900);
      ctx.save();
      ctx.globalAlpha = wp * (1 - out);
      // The word rises out of a clip line.
      ctx.beginPath();
      ctx.rect(0, B.y - ws, w, ws * 1.05);
      ctx.clip();
      text(ctx, W, B.x, B.y - ws * 0.5 + (1 - wp) * ws, { size: ws, weight: 900, color: '#ffffff', align: 'left', baseline: 'middle' });
      ctx.restore();
      // Pattern underline that draws across.
      const ul = ease.inOutCubic(seg(lt, 0.6, 0.7));
      ctx.save();
      ctx.globalAlpha = 1 - out;
      ctx.font = font(ws, 900);
      patternBand(ctx, B.x, B.y + 16, Math.min(B.w, ctx.measureText(W).width) * ul, 34, accent, accent2, bg, lt * 30);
      ctx.restore();
      paragraph(ctx, line, B.x, B.y + 80, B.w, B.h - 100, { max: land ? 54 : 56, weight: 700, color: '#ffffff', lineH: 1.15, alpha: ease.outCubic(seg(lt, 0.9, 0.6)) * (1 - out) });
      // Chapter counter.
      text(ctx, `${String(k + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`, land ? S.x + S.w : S.x, S.y + 30, { size: 30, weight: 800, color: accent2, align: land ? 'right' : 'left', alpha: 1 - out, spacing: 3 });
      // Band wipe between chapters.
      if (k < n - 1) {
        const wipe = seg(lt, per - 0.45, 0.9);
        if (wipe > 0 && wipe < 1) {
          const bx = -w * 0.4 + wipe * w * 1.8;
          ctx.save();
          ctx.translate(bx, 0);
          ctx.rotate(0.18);
          patternBand(ctx, -w * 0.2, -h, w * 0.35, h * 3, accent, accent2, bg, 0);
          ctx.restore();
        }
      }
    }

    // End: background panel with visit details.
    if (t >= endAt) {
      const ep = ease.inOutCubic(seg(t, endAt, 0.7));
      ctx.fillStyle = rgba(bg, 0.92 * ep);
      ctx.fillRect(0, band, w, h - band * 2);
      const cx = w / 2;
      const top = land ? h * 0.24 : S.y + S.h * 0.18;
      const a = (x: number) => ease.outCubic(seg(t, endAt + x, 0.5));
      brandMark(ctx, img.logo, v.brand, cx, top, S.w * 0.8, land ? 110 : 120, ink, 'center', a(0.3));
      patternBand(ctx, cx - 160 * a(0.4), top + 90, 320 * a(0.4), 26, accent, accent2, bg, t * 30);
      paragraph(ctx, v.visit, cx, top + 150, land ? S.w * 0.7 : S.w, 160, { max: land ? 48 : 52, weight: 700, color: ink, align: 'center', lineH: 1.2, alpha: a(0.6) });
      ctaPill(ctx, v.cta, cx, top + (land ? 330 : 400), S.w, accent, ease.outBack(seg(t, endAt + 0.9, 0.6)), { align: 'center' });
      text(ctx, v.contact, cx, top + (land ? 430 : 510), { size: fitSize(ctx, v.contact, S.w, 36, 600), weight: 600, color: ink, alpha: a(1.2) });
    }

    // Opening: woven strips slide in from both sides, hold, then part.
    if (t < openEnd + 0.1) {
      const rows = land ? 9 : 14;
      const rh = h / rows;
      for (let i = 0; i < rows; i++) {
        const dir = i % 2 ? 1 : -1;
        const inP = ease.outCubic(seg(t, i * 0.03, 0.6));
        const outP = ease.inCubic(seg(t, 1.2 + i * 0.05, 0.8));
        const x = dir * (1 - inP) * w + -dir * outP * w * 1.05;
        patternBand(ctx, x, i * rh, w, rh + 1, i % 2 ? accent : accent2, i % 2 ? accent2 : accent, bg, i * 37);
      }
    }
  },
};
