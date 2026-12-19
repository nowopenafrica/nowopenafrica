import { type MotionTemplate, SIZE, ease, fitSize, footage, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph, scrimBottom } from './videoKit.ts';
import { type IconName, drawIcon, endCard, parts, safeArea } from './adKit.ts';

// Hotel room showcase: a key card slides into a door lock, the light turns
// green and the doors part on your footage. The hotel name, then each room
// type on a brass room plate with its nightly rate, the amenities as icons,
// and a booking card. Vertical reel, landscape and portrait.

/** Pick an icon from the words of an amenity. */
export function amenityIcon(s: string): IconName {
  const l = s.toLowerCase();
  if (/wi-?fi|internet/.test(l)) return 'wifi';
  if (/pool|swim/.test(l)) return 'pool';
  if (/breakfast|restaurant|dining|meal|bar|food/.test(l)) return 'plate';
  if (/shuttle|parking|airport|car|transfer|taxi/.test(l)) return 'car';
  if (/gym|fitness/.test(l)) return 'bolt';
  if (/spa|garden|green/.test(l)) return 'leaf';
  if (/secur|safe|guard|cctv/.test(l)) return 'shield';
  if (/24|hour|reception|front desk/.test(l)) return 'clock';
  if (/bed|room|suite/.test(l)) return 'bed';
  if (/beach|sun|terrace/.test(l)) return 'sun';
  return 'star';
}

export const hotelRooms: MotionTemplate = {
  id: 'hotel-room-showcase',
  name: 'Hotel Room Showcase',
  description: 'A key card slides into a door lock, the light turns green and the doors open on your footage. Then the hotel name, each room type on a brass room plate with its nightly rate, the amenities with icons, and a booking card. For hotels, guest houses, lodges and serviced apartments. Vertical reel, landscape and portrait. Choose 15, 20 or 30 seconds.',
  deliverableId: 'lifestyle.food-and-hospitality.hotel-promotional-video',
  alsoFits: ['lifestyle.travel-and-tourism.hotel-showcase'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.landscape('social-landscape-16x9'), SIZE.portrait('social-feed-4x5')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 7,
  fields: [
    ...clipFields('Footage of your rooms'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Hotel name', type: 'text', default: 'The Palm Court Hotel', maxLength: 40 },
    { key: 'tagline', label: 'Tagline', type: 'text', default: 'Rest easy in the heart of the city', maxLength: 60 },
    {
      key: 'rooms',
      label: 'Rooms (one per line, "room — rate", up to 3)',
      type: 'longtext',
      default: 'Standard Room — ₦45,000 / night\nDeluxe King — ₦65,000 / night\nExecutive Suite — ₦120,000 / night',
      maxLength: 200,
      help: 'Use your current rates, and say if taxes or breakfast are extra.',
    },
    { key: 'amenities', label: 'Amenities (one per line, up to 4)', type: 'longtext', default: 'Free Wi-Fi\nOutdoor pool\nBreakfast included\nAirport shuttle', maxLength: 160, help: 'Only what every guest gets.' },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book your stay', maxLength: 30 },
    { key: 'contact', label: 'Phone, website or address', type: 'text', default: '0809 000 0000 · 4 Marina Road, Lagos', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#C9A227' },
    { key: 'background', label: 'Background', type: 'color', default: '#15212C' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const S = safeArea(shape, w, h);
    const rooms = lines(v.rooms, 3).map((l) => {
      const m = /^(.*?)\s+(?:—|–|-|\|)\s+(.*)$/.exec(l);
      return m ? [m[1], m[2]] : [l, ''];
    });
    const amen = lines(v.amenities, 4);
    const openEnd = 2.6;
    const endAt = d - 3.6;
    const a1 = openEnd + Math.min(3.2, d * 0.14);
    const a2 = a1 + (endAt - a1) * 0.64;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Footage: full frame in tall sizes, the left side in landscape.
    const F: Box = land ? { x: 0, y: 0, w: w * 0.56, h } : { x: 0, y: 0, w, h };
    const zoom = 1.06 - 0.06 * seg(t, 0, d);
    footage(ctx, img.clip, F.x, F.y, F.w, F.h, t, accent, zoom);
    if (!land) scrimBottom(ctx, w, h, 0.3, 0.85);
    else {
      const g = ctx.createLinearGradient(F.w - 260, 0, F.w, 0);
      g.addColorStop(0, rgba(bg, 0));
      g.addColorStop(1, bg);
      ctx.fillStyle = g;
      ctx.fillRect(F.w - 260, 0, 260, h);
    }

    // Text panel area.
    const P: Box = land ? { x: F.w + 40, y: S.y, w: w - F.w - 40 - 100, h: S.h } : { x: S.x, y: S.y + S.h * 0.38, w: S.w, h: S.h * 0.62 };

    // Title: name and tagline, from the door opening to the rooms.
    const tp = Math.min(ease.outCubic(seg(t, openEnd - 0.2, 0.7)), 1 - ease.inCubic(seg(t, a1 - 0.5, 0.5)));
    if (tp > 0) {
      const ty = land ? P.y + P.h * 0.36 : P.y + P.h * 0.3;
      ctx.save();
      ctx.globalAlpha = tp;
      ctx.translate(0, (1 - tp) * 30);
      const cx = land ? P.x : P.x;
      ctx.fillStyle = accent;
      ctx.fillRect(cx, ty - 120, 90 * tp, 6);
      brandMark(ctx, img.logo, v.brand, cx, ty - 30, P.w, land ? 120 : 130, ink, 'left');
      paragraph(ctx, v.tagline, cx, ty + 50, P.w, 160, { max: land ? 54 : 58, weight: 500, color: rgba(ink, 0.9), lineH: 1.15 });
      ctx.restore();
    }

    // Rooms: one brass plate at a time.
    if (rooms.length && t >= a1 - 0.1 && t < a2 + 0.1) {
      const per = (a2 - a1) / rooms.length;
      const k = Math.min(rooms.length - 1, Math.floor((t - a1) / per));
      const lt = t - a1 - k * per;
      const pin = ease.outBack(seg(lt, 0, 0.6));
      const pout = ease.inCubic(seg(lt, per - 0.4, 0.4));
      const [name, rate] = rooms[k];
      const pw = Math.min(P.w, land ? 640 : 760);
      const ph = land ? 400 : 440;
      const px = land ? P.x + (P.w - pw) / 2 : P.x;
      const py = land ? P.y + (P.h - ph) / 2 - 20 : P.y + P.h - ph - 40;
      ctx.save();
      ctx.globalAlpha = 1 - pout;
      ctx.translate(px + pw / 2 + pout * -120, py + ph / 2);
      ctx.rotate((1 - Math.min(1, pin)) * 0.08);
      ctx.scale(Math.max(0, pin), Math.max(0, pin));
      // Brass plate with a bevel and four screws.
      const g = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
      g.addColorStop(0, mix(accent, '#ffffff', 0.35));
      g.addColorStop(0.5, accent);
      g.addColorStop(1, mix(accent, '#000000', 0.3));
      roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 26);
      ctx.fillStyle = g;
      ctx.fill();
      roundRect(ctx, -pw / 2 + 16, -ph / 2 + 16, pw - 32, ph - 32, 18);
      ctx.strokeStyle = rgba('#000000', 0.25);
      ctx.lineWidth = 3;
      ctx.stroke();
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.arc(sx * (pw / 2 - 38), sy * (ph / 2 - 38), 9, 0, Math.PI * 2);
        ctx.fillStyle = mix(accent, '#000000', 0.4);
        ctx.fill();
      }
      const pink = onColor(accent);
      text(ctx, `ROOM ${String(k + 1).padStart(2, '0')}`, 0, -ph / 2 + 80, { size: 30, weight: 800, color: rgba(pink, 0.7), spacing: 6 });
      paragraph(ctx, name, 0, -ph / 2 + 120, pw - 120, 130, { max: 64, weight: 800, color: pink, align: 'center', lineH: 1.05 });
      text(ctx, rate, 0, ph / 2 - 90, { size: fitSize(ctx, rate, pw - 120, 56, 900), weight: 900, color: pink });
      ctx.restore();
      // Room dots.
      rooms.forEach((_, i) => {
        ctx.beginPath();
        ctx.arc(px + pw / 2 + (i - (rooms.length - 1) / 2) * 34, py + ph + 44, i === k ? 9 : 6, 0, Math.PI * 2);
        ctx.fillStyle = i === k ? accent : rgba(ink, 0.4);
        ctx.fill();
      });
    }

    // Amenities: chips with icons, in a column.
    if (amen.length && t >= a2 - 0.1 && t < endAt + 0.2) {
      const out = ease.inCubic(seg(t, endAt - 0.4, 0.4));
      const ch = land ? 120 : 130;
      const gap = 26;
      const total = amen.length * ch + (amen.length - 1) * gap;
      const y0 = land ? P.y + (P.h - total) / 2 + 40 : P.y + P.h - total - 30;
      const hp = ease.outCubic(seg(t, a2, 0.5));
      text(ctx, 'Every stay includes', P.x, y0 - 70, { size: land ? 42 : 46, weight: 800, color: accent, align: 'left', alpha: hp * (1 - out) });
      amen.forEach((a, i) => {
        const p = ease.outBack(seg(t, a2 + 0.25 + i * 0.22, 0.55));
        if (p <= 0) return;
        const y = y0 + i * (ch + gap);
        ctx.save();
        ctx.globalAlpha = Math.min(1, p) * (1 - out);
        ctx.translate((1 - p) * -60, 0);
        roundRect(ctx, P.x, y, P.w, ch, ch / 2);
        ctx.fillStyle = rgba(bg, 0.82);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(P.x + ch / 2, y + ch / 2, ch / 2 - 12, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        drawIcon(ctx, amenityIcon(a), P.x + ch / 2, y + ch / 2, ch * 0.42, onColor(accent));
        text(ctx, a, P.x + ch + 26, y + ch / 2 + 2, { size: fitSize(ctx, a, P.w - ch - 60, land ? 46 : 50, 700), weight: 700, color: onColor(bg), align: 'left' });
        ctx.restore();
      });
    }

    // End card: the background colour wipes up over everything.
    if (t >= endAt) {
      const wp = ease.inOutCubic(seg(t, endAt, 0.7));
      ctx.fillStyle = bg;
      ctx.fillRect(0, h * (1 - wp), w, h * wp);
      ctx.fillStyle = accent;
      ctx.fillRect(0, h * (1 - wp) - 10, w, 10);
      const parts2 = parts(v.contact);
      endCard(ctx, { box: land ? { x: 300, y: 120, w: w - 600, h: h - 240 } : S, t, at: endAt + 0.3, logo: img.logo, brand: v.brand, cta: v.cta, lines: [parts2.join(' · ')], ink, accent });
    }

    // Opening: door with a key-card lock, then the doors part.
    if (t < openEnd + 0.1) {
      const op = ease.inOutCubic(seg(t, 1.55, 1.0));
      const door = mix(bg, accent, 0.12);
      const half = w / 2;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * op * half * 1.05, 0);
        const x0 = side < 0 ? 0 : half;
        ctx.fillStyle = door;
        ctx.fillRect(x0, 0, half, h);
        // Panels.
        ctx.strokeStyle = rgba(accent, 0.35);
        ctx.lineWidth = 4;
        const m = Math.min(half, h) * 0.12;
        ctx.strokeRect(x0 + m, m, half - 2 * m, h * 0.42 - m);
        ctx.strokeRect(x0 + m, h * 0.5, half - 2 * m, h * 0.5 - m);
        ctx.fillStyle = rgba('#000000', 0.25);
        ctx.fillRect(side < 0 ? half - 6 : half, 0, 6, h);
        ctx.restore();
      }
      // Lock and card on the right door's edge.
      const lx = half + 90 + op * half * 1.05;
      const ly = h * 0.46;
      const lw = Math.min(150, w * 0.12);
      const lh = lw * 1.9;
      roundRect(ctx, lx - lw / 2, ly - lh / 2, lw, lh, 18);
      ctx.fillStyle = '#2a2a30';
      ctx.fill();
      ctx.fillStyle = '#121216';
      ctx.fillRect(lx - lw * 0.34, ly - lh * 0.08, lw * 0.68, 10);
      const green = t > 1.3;
      ctx.beginPath();
      ctx.arc(lx, ly - lh * 0.3, 11, 0, Math.PI * 2);
      ctx.fillStyle = green ? '#3BD16F' : '#E5484D';
      ctx.fill();
      if (green) {
        const gl = ctx.createRadialGradient(lx, ly - lh * 0.3, 0, lx, ly - lh * 0.3, 60);
        gl.addColorStop(0, 'rgba(59,209,111,0.55)');
        gl.addColorStop(1, 'rgba(59,209,111,0)');
        ctx.fillStyle = gl;
        ctx.fillRect(lx - 60, ly - lh * 0.3 - 60, 120, 120);
      }
      // The card slides down into the slot, then back up.
      const cin = ease.outCubic(seg(t, 0.3, 0.8)) - ease.inCubic(seg(t, 1.25, 0.3)) * 0.5;
      const cw = lw * 0.6;
      const chh = lw * 0.95;
      const cy = ly - lh * 0.08 - chh - 260 * (1 - cin) + chh * 0.35;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, ly - lh * 0.08 + 5);
      ctx.clip();
      roundRect(ctx, lx - cw / 2, cy, cw, chh, 10);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.fillStyle = rgba(onColor(accent), 0.5);
      ctx.fillRect(lx - cw / 2, cy + chh * 0.18, cw, chh * 0.1);
      ctx.restore();
    }
  },
};
