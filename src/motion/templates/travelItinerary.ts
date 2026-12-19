import { type MotionTemplate, SIZE, cover, ease, fitSize, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { endCard, mixHex, safeArea } from './adKit.ts';
import { curveTo, onCurve, plane } from './travelKit.ts';

// Travel itinerary: the trip's title with a plane drawing a dotted trail,
// then each day in turn as a polaroid that drops onto the page with a
// "Day n" stamp and what happens that day, while the plane hops along a
// route of stops. Ends with the price, what is included and how to book.

export const travelItinerary: MotionTemplate = {
  id: 'travel-itinerary',
  name: 'Travel Itinerary',
  description: 'The trip title with a plane drawing a dotted trail, then each day as a polaroid photo dropping onto the page with a “Day” stamp and that day’s plan, while the plane hops along a route of stops; ends on the price, what is included and how to book. For travel agents, tour operators and hotels selling packages. Vertical reel, landscape and portrait. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.travel-and-tourism.travel-itinerary-animation',
  alsoFits: [],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.landscape('social-landscape-16x9'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 5.5,
  fields: [
    { key: 'photo1', label: 'Day 1 photo', type: 'image' },
    { key: 'photo2', label: 'Day 2 photo', type: 'image' },
    { key: 'photo3', label: 'Day 3 photo', type: 'image' },
    { key: 'photo4', label: 'Day 4 photo', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'Sunway Travel & Tours', maxLength: 40 },
    { key: 'title', label: 'Trip title', type: 'text', default: '5 days in Zanzibar', maxLength: 40 },
    {
      key: 'days',
      label: 'Days (one per line, "day — plan", up to 4; photo 1 goes with line 1)',
      type: 'longtext',
      default: 'Day 1 — Arrive, check in and a sunset dhow cruise\nDay 2 — Stone Town walking tour and spice farm\nDay 3 — Snorkelling at Mnemba and a beach barbecue\nDay 5 — Free morning, then the flight home',
      maxLength: 360,
    },
    { key: 'price', label: 'Price', type: 'text', default: 'From ₦1,250,000 per person', maxLength: 40, help: 'The real price and what it is per (person, couple, room).' },
    { key: 'includes', label: 'What is included', type: 'text', default: 'Flights · 4 nights’ hotel · transfers · tours', maxLength: 70 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book your trip', maxLength: 30 },
    { key: 'contact', label: 'Phone or website', type: 'text', default: '0807 000 0000 · sunwaytravel.example', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F26B3A' },
    { key: 'background', label: 'Background', type: 'color', default: '#FFF6EA' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const S = safeArea(shape, w, h);
    const days = lines(v.days, 4).map((l) => {
      const m = /^(.*?)\s+(?:—|–|-|\|)\s+(.*)$/.exec(l);
      return m ? [m[1], m[2]] : [`Day ${l}`, l];
    });
    const n = Math.max(1, days.length);
    const num = (i: number) => (days[i]?.[0].match(/\d+/) ?? [String(i + 1)])[0];
    const titleEnd = 2.8;
    const endAt = d - 3.6;
    const per = (endAt - titleEnd) / n;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Paper texture: faint grid like a travel journal.
    ctx.strokeStyle = rgba(ink, 0.05);
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Opening: title with a plane drawing a dotted trail across.
    if (t < titleEnd + 0.4) {
      const out = ease.inCubic(seg(t, titleEnd - 0.3, 0.6));
      const fp = ease.inOutCubic(seg(t, 0.1, 2.2));
      const a: [number, number] = [-100, S.y + S.h * 0.62];
      const c: [number, number] = [w * 0.5, S.y + S.h * 0.05];
      const b: [number, number] = [w + 100, S.y + S.h * 0.4];
      ctx.save();
      ctx.globalAlpha = 1 - out;
      ctx.setLineDash([18, 16]);
      ctx.strokeStyle = rgba(accent, 0.7);
      ctx.lineWidth = 5;
      ctx.beginPath();
      curveTo(ctx, a, c, b, fp);
      ctx.stroke();
      ctx.setLineDash([]);
      const [px, py, pa] = onCurve(a, c, b, fp);
      plane(ctx, px, py, land ? 110 : 120, pa, accent);
      const tp = ease.outCubic(seg(t, 0.5, 0.8));
      brandMark(ctx, img.logo, v.brand, w / 2, S.y + S.h * 0.38, S.w * 0.6, 70, ink, 'center', tp);
      paragraph(ctx, v.title, w / 2, S.y + S.h * 0.46, S.w, 300, { max: land ? 130 : 140, weight: 900, color: ink, align: 'center', lineH: 1.0, alpha: ease.outCubic(seg(t, 0.8, 0.7)) });
      ctx.restore();
    }

    // Route strip: stops as dots; the plane hops to the current day's stop.
    const R: Box = land ? { x: S.x + 40, y: S.y + S.h - 60, w: S.w - 80, h: 0 } : { x: S.x + 40, y: S.y + 40, w: S.w - 80, h: 0 };
    const rp = ease.outCubic(seg(t, titleEnd - 0.2, 0.6)) * (1 - ease.inCubic(seg(t, endAt - 0.2, 0.5)));
    if (rp > 0 && t < endAt + 0.4) {
      ctx.save();
      ctx.globalAlpha = rp;
      const sx = (i: number) => R.x + (n === 1 ? R.w / 2 : (R.w * i) / (n - 1));
      ctx.setLineDash([12, 12]);
      ctx.strokeStyle = rgba(ink, 0.3);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(R.x, R.y);
      ctx.lineTo(R.x + R.w, R.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const k = Math.max(0, Math.min(n - 1, Math.floor((t - titleEnd) / per)));
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.arc(sx(i), R.y, i <= k ? 16 : 11, 0, Math.PI * 2);
        ctx.fillStyle = i <= k ? accent : bg;
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4;
        ctx.stroke();
        text(ctx, num(i), sx(i), R.y + 46, { size: 26, weight: 800, color: i <= k ? accent : rgba(ink, 0.4) });
      }
      const hop = ease.inOutCubic(seg(t - titleEnd - k * per, 0, 0.9));
      const from = k === 0 ? R.x - 80 : sx(k - 1);
      const a: [number, number] = [from, R.y];
      const b: [number, number] = [sx(k), R.y];
      const c: [number, number] = [(from + sx(k)) / 2, R.y - 90];
      const [px, py, pa] = onCurve(a, c, b, hop);
      plane(ctx, px, py - 30, 64, hop >= 1 ? 0 : pa, ink);
      ctx.restore();
    }

    // Days: one polaroid and plan at a time.
    if (days.length && t >= titleEnd - 0.1 && t < endAt + 0.3) {
      const k = Math.max(0, Math.min(n - 1, Math.floor((t - titleEnd) / per)));
      const lt = t - titleEnd - k * per;
      const [label, plan] = days[k];
      const drop = ease.outBack(seg(lt, 0.15, 0.7));
      const out = ease.inCubic(seg(lt, per - 0.45, 0.45));
      const tilt = (k % 2 ? 0.05 : -0.05) * (1 - out) + (k % 2 ? -0.4 : 0.4) * out;
      const P: Box = land
        ? { x: S.x + 40, y: S.y + 10, w: 640, h: 740 }
        : vert
          ? { x: S.x + (S.w - 700) / 2, y: S.y + 130, w: 700, h: 780 }
          : { x: S.x + (S.w - 520) / 2, y: S.y + 100, w: 520, h: 600 };
      ctx.save();
      ctx.globalAlpha = Math.min(1, drop * 2) * (1 - out);
      ctx.translate(P.x + P.w / 2 + out * w * 0.5, P.y + P.h / 2 - (1 - Math.min(1, drop)) * 300);
      ctx.rotate(tilt);
      // Shadow, frame, photo.
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(-P.w / 2 + 14, -P.h / 2 + 18, P.w, P.h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-P.w / 2, -P.h / 2, P.w, P.h);
      const ph = P.h - P.w * 0.08 - 120;
      const ib: Box = { x: -P.w / 2 + P.w * 0.06, y: -P.h / 2 + P.w * 0.06, w: P.w * 0.88, h: ph };
      const photo = img[`photo${k + 1}`];
      if (photo) cover(ctx, photo, ib.x, ib.y, ib.w, ib.h, 1.05);
      else {
        const g = ctx.createLinearGradient(0, ib.y, 0, ib.y + ib.h);
        g.addColorStop(0, mixHex(accent, '#87CEEB', 0.55 + (k % 2) * 0.2));
        g.addColorStop(0.62, mixHex(accent, '#FFD27F', 0.5));
        g.addColorStop(0.63, mixHex('#1E6F8C', accent, 0.15));
        g.addColorStop(1, '#174D63');
        ctx.fillStyle = g;
        ctx.fillRect(ib.x, ib.y, ib.w, ib.h);
        ctx.beginPath();
        ctx.arc(ib.x + ib.w * (0.3 + 0.15 * k), ib.y + ib.h * 0.55, ib.w * 0.12, Math.PI, 0);
        ctx.fillStyle = 'rgba(255,240,200,0.9)';
        ctx.fill();
      }
      // Caption on the polaroid: the day.
      text(ctx, label, 0, P.h / 2 - 66, { size: fitSize(ctx, label, P.w * 0.8, 52, 800), weight: 800, color: '#2a2a2a' });
      // Tape.
      ctx.fillStyle = rgba(accent, 0.55);
      ctx.save();
      ctx.translate(0, -P.h / 2);
      ctx.rotate(-0.04);
      ctx.fillRect(-80, -22, 160, 44);
      ctx.restore();
      ctx.restore();

      // Stamp.
      const sp = ease.outBack(seg(lt, 0.7, 0.4));
      if (sp > 0) {
        const sxp = land ? P.x + P.w - 30 : P.x + P.w - 40;
        const syp = P.y + 40;
        ctx.save();
        ctx.globalAlpha = (1 - out) * Math.min(1, sp);
        ctx.translate(sxp, syp);
        ctx.rotate(0.22);
        ctx.scale(2 - sp, 2 - sp);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 62, 0, Math.PI * 2);
        ctx.stroke();
        text(ctx, 'DAY', 0, -18, { size: 26, weight: 900, color: accent, spacing: 4 });
        text(ctx, num(k), 0, 22, { size: 54, weight: 900, color: accent });
        ctx.restore();
      }

      // Plan text.
      const tp = ease.outCubic(seg(lt, 0.6, 0.6)) * (1 - out);
      const T: Box = land ? { x: P.x + P.w + 90, y: S.y + 160, w: S.x + S.w - (P.x + P.w + 90), h: S.h - 320 } : { x: S.x, y: P.y + P.h + 40, w: S.w, h: S.y + S.h - (P.y + P.h + 40) };
      text(ctx, v.title.toUpperCase(), T.x, T.y + 20, { size: fitSize(ctx, v.title.toUpperCase(), T.w, 30, 800), weight: 800, color: accent, align: 'left', alpha: tp, spacing: 3 });
      paragraph(ctx, plan, T.x, T.y + 60, T.w, T.h - 60, { max: land ? 76 : vert ? 72 : 58, weight: 800, color: ink, lineH: 1.1, alpha: tp });
    }

    // End: price, includes and how to book.
    if (t >= endAt) {
      const box: Box = land ? { x: 360, y: 120, w: w - 720, h: h - 240 } : S;
      const pp = ease.outBack(seg(t, endAt + 0.1, 0.6));
      ctx.save();
      ctx.translate(box.x + box.w / 2, box.y + box.h * (land ? 0.08 : 0.1));
      ctx.scale(pp, pp);
      ctx.rotate(-0.03);
      const pw = Math.min(box.w, fitSize(ctx, v.price, box.w - 80, 64, 900) * v.price.length * 0.6 + 80);
      roundRect(ctx, -pw / 2, -56, pw, 112, 20);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.price, 0, 2, { size: fitSize(ctx, v.price, pw - 60, 64, 900), weight: 900, color: onColor(accent) });
      ctx.restore();
      text(ctx, v.includes, box.x + box.w / 2, box.y + box.h * (land ? 0.08 : 0.1) + 110, { size: fitSize(ctx, v.includes, box.w, 40, 600), weight: 600, color: mix(ink, accent, 0.2), alpha: ease.outCubic(seg(t, endAt + 0.4, 0.5)) });
      endCard(ctx, { box: { x: box.x, y: box.y + box.h * 0.22, w: box.w, h: box.h * 0.78 }, t, at: endAt + 0.4, logo: img.logo, brand: v.brand, cta: v.cta, lines: [v.contact], ink, accent });
    }
  },
};
