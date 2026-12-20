import { type MotionTemplate, SERIF, SIZE, ease, fitSize, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { brandMark, lines, multiClipFields, paragraph } from './videoKit.ts';
import { type IconName, ctaPill, drawIcon, safeArea } from './adKit.ts';

// Hotel, lodge and travel ad: three of your clips dissolve into each other
// behind a postcard-style title with a passport stamp, a row of amenities with
// icons, the "from" rate you set, then how to book. Landscape and vertical.

const END = 4.5;
const AMENITY_ICONS: Record<string, IconName> = { wifi: 'wifi', pool: 'pool', restaurant: 'plate', food: 'plate', breakfast: 'plate', parking: 'car', transfer: 'car', airport: 'car', spa: 'heart', beach: 'pool' };
const iconFor = (s: string): IconName => {
  const k = Object.keys(AMENITY_ICONS).find((x) => s.toLowerCase().includes(x));
  return k ? AMENITY_ICONS[k] : 'star';
};

const cuts = (d: number) => {
  const len = (d - END) / 3;
  return [0, len, 2 * len];
};

export const hotelTravelAd: MotionTemplate = {
  id: 'hotel-travel-ad',
  name: 'Hotel & Travel Ad',
  description: 'Three of your clips dissolve behind a postcard-style title and stamp, a row of amenities with icons, your "from" rate, then how to book. For hotels, lodges, tour operators and travel agents. Landscape and vertical. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.travel-and-tourism.hotel-showcase',
  alsoFits: [
    'lifestyle.food-and-hospitality.hotel-promotional-video',
    'lifestyle.travel-and-tourism.destination-promotional-video',
    'lifestyle.travel-and-tourism.travel-agency-promotion',
    'lifestyle.travel-and-tourism.tourism-campaign',
  ],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 3.5,
  fields: [
    ...multiClipFields(['Clip 1 (the view)', 'Clip 2 (rooms)', 'Clip 3 (activities)']),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Hotel or agency name', type: 'text', default: 'Baobab Beach Lodge', maxLength: 30 },
    { key: 'kicker', label: 'Small line above the place', type: 'text', default: 'Greetings from', maxLength: 24 },
    { key: 'place', label: 'Place', type: 'text', default: 'Diani Beach', maxLength: 30 },
    { key: 'line', label: 'Line under it', type: 'text', default: 'White sand, warm water, slow mornings', maxLength: 60 },
    { key: 'amenities', label: 'Amenities (one per line, up to 4)', type: 'longtext', default: 'Free Wi-Fi\nInfinity pool\nBreakfast included\nAirport transfer', maxLength: 160 },
    { key: 'rate', label: 'Rate (as you set it)', type: 'text', default: 'From $85 per night', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book your stay', maxLength: 30 },
    { key: 'contact', label: 'Booking contact', type: 'text', default: 'baobablodge.co.ke · +254 700 000 000', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F28C28' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#0E4D64' },
  ],
  clipTime(key, t, d) {
    const c = cuts(d);
    const i = Number(key.replace('clip', '')) - 1;
    // Each clip starts just before its dissolve begins.
    return t - Math.max(0, c[i] - 0.8);
  },
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const land = shape === 'landscape';
    const S = safeArea(shape, w, h);
    const c = cuts(d);
    const endAt = d - END;
    const clips = [img.clip1, img.clip2, img.clip3];
    const out = 1 - ease.inOutCubic(seg(t, endAt, 0.7));

    // Clips dissolve into each other over the 0.8 s before each cut.
    let cur = 0;
    while (cur < 2 && t >= c[cur + 1]) cur++;
    footage(ctx, clips[cur], 0, 0, w, h, t, accent, 1.12 - 0.06 * seg(t, c[cur], (cur < 2 ? c[cur + 1] : d) - c[cur]));
    // Upcoming dissolve: draw the next clip over the current one.
    if (cur < 2 && t > c[cur + 1] - 0.8) {
      ctx.save();
      ctx.globalAlpha = ease.inOutCubic(seg(t, c[cur + 1] - 0.8, 0.8));
      footage(ctx, clips[cur + 1], 0, 0, w, h, t, accent, 1.12);
      ctx.restore();
    }
    const g = ctx.createLinearGradient(0, land ? 0 : h * 0.3, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0.65)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Postcard title: kicker, place in serif, the line.
    const cx = S.x;
    const ty = land ? 520 : S.y + S.h - 700;
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 30, 300, 70, '#FFFFFF', 'left', ease.outCubic(seg(t, 0.2, 0.5)) * out);
    const kp = ease.outCubic(seg(t, 0.5, 0.6)) * out;
    text(ctx, v.kicker, cx, ty, { size: fitSize(ctx, v.kicker, S.w, 44, 400, SERIF), weight: 400, family: SERIF, color: '#FFFFFF', align: 'left', alpha: kp });
    const pp = ease.outCubic(seg(t, 0.8, 0.9)) * out;
    ctx.save();
    ctx.globalAlpha = pp;
    ctx.translate(cx, ty + 40);
    const place = paragraph(ctx, v.place, 0, (1 - pp) * 30, land ? 1200 : S.w, land ? 220 : 300, { max: land ? 150 : 140, weight: 700, family: SERIF, color: '#FFFFFF', lineH: 0.98, stroke: rgba('#000000', 0.2) });
    ctx.restore();
    paragraph(ctx, v.line, cx, ty + 70 + place.height, land ? 1100 : S.w, 120, { max: 42, weight: 600, color: '#FFFFFF', alpha: ease.outCubic(seg(t, 1.4, 0.6)) * out * 0.92 });

    // Passport stamp with the rate.
    const sp = ease.outBack(seg(t, 2.0, 0.5)) * out;
    if (sp > 0 && v.rate) {
      const sx = land ? w - 330 : S.x + S.w - 190;
      const sy = land ? 260 : S.y + 330;
      const r = land ? 150 : 150;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-0.18);
      ctx.scale(1.4 - 0.4 * sp, 1.4 - 0.4 * sp);
      ctx.globalAlpha = Math.min(1, sp);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r - 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = rgba(accent, 0.18);
      ctx.fill();
      const words = v.rate.split(' ');
      const mid = Math.ceil(words.length / 2);
      const l1 = words.slice(0, mid).join(' ');
      const l2 = words.slice(mid).join(' ');
      text(ctx, l1, 0, -20, { size: fitSize(ctx, l1, r * 1.5, 46, 900), weight: 900, color: '#FFFFFF' });
      text(ctx, l2, 0, 32, { size: fitSize(ctx, l2, r * 1.5, 34, 700), weight: 700, color: '#FFFFFF' });
      ctx.restore();
    }

    // Amenities with icons along the bottom.
    const am = lines(v.amenities, 4);
    const ay = land ? h - 150 : S.y + S.h - 120;
    const cols = land ? am.length : 2;
    const aw = (land ? w - 200 : S.w) / Math.max(1, cols);
    am.forEach((a, i) => {
      const p = ease.outCubic(seg(t, 2.8 + i * 0.25, 0.5)) * out;
      if (p <= 0) return;
      const x = S.x + (i % cols) * aw;
      const y = ay - (land ? 0 : (1 - Math.floor(i / cols)) * 100);
      ctx.save();
      ctx.globalAlpha = p;
      roundRect(ctx, x, y - 38, 76, 76, 38);
      ctx.fillStyle = rgba('#FFFFFF', 0.92);
      ctx.fill();
      drawIcon(ctx, iconFor(a), x + 38, y, 40, bg);
      ctx.restore();
      text(ctx, a, x + 96, y + 2, { size: fitSize(ctx, a, aw - 110, 34, 700), weight: 700, color: '#FFFFFF', align: 'left', alpha: p });
    });

    // Booking card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      ctx.fillStyle = rgba(bg, 0.92 * ep);
      ctx.fillRect(0, 0, w, h);
      const ink = onColor(bg);
      const mx = w / 2;
      const my = land ? 300 : h * 0.32;
      const bp = ease.outCubic(seg(t, endAt + 0.3, 0.6));
      brandMark(ctx, img.logo, v.brand, mx, my, land ? 800 : S.w, 170, ink, 'center', bp);
      text(ctx, v.place, mx, my + 160, { size: fitSize(ctx, v.place, land ? 1400 : S.w, 64, 700, SERIF), weight: 700, family: SERIF, color: ink, alpha: bp });
      text(ctx, v.rate, mx, my + 240, { size: fitSize(ctx, v.rate, land ? 1400 : S.w, 40, 700), weight: 700, color: accent, alpha: ease.outCubic(seg(t, endAt + 0.6, 0.5)) });
      ctaPill(ctx, v.cta, mx, my + 370, land ? 800 : S.w, accent, ease.outBack(seg(t, endAt + 0.9, 0.6)), { align: 'center' });
      text(ctx, v.contact, mx, my + 490, { size: fitSize(ctx, v.contact, land ? 1400 : S.w, 38, 600), weight: 600, color: ink, alpha: ease.outCubic(seg(t, endAt + 1.2, 0.5)) * 0.9 });
    }
  },
};
