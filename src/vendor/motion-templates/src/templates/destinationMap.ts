import { type MotionTemplate, SIZE, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, mixHex, safeArea } from './adKit.ts';
import { curveTo, onCurve, plane } from './travelKit.ts';

// Destination map: an illustrative island drawn on a moving sea (labelled
// not to scale — it is not real geography), the trip's stops dropping in as
// numbered pins in order while a plane, car or boat travels the route
// between them, matched to a list of what happens at each stop.

const TAU = Math.PI * 2;

function boat(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-s * 0.5, s * 0.05);
  ctx.lineTo(s * 0.5, s * 0.05);
  ctx.lineTo(s * 0.32, s * 0.3);
  ctx.lineTo(-s * 0.32, s * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-s * 0.02, -s * 0.45);
  ctx.lineTo(-s * 0.02, 0);
  ctx.lineTo(-s * 0.38, 0);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(s * 0.04, -s * 0.38);
  ctx.lineTo(s * 0.04, 0);
  ctx.lineTo(s * 0.3, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export const destinationMap: MotionTemplate = {
  id: 'destination-map',
  name: 'Destination Map',
  description: 'An illustrative island on a moving sea, labelled not to scale, where the trip’s stops drop in as numbered pins in order while a plane, car or boat travels the route between them, matched to a list of what happens at each stop. For tour operators, travel agents, resorts and tourism boards. Landscape, vertical reel and square. Choose 10, 15 or 20 seconds.',
  deliverableId: 'lifestyle.travel-and-tourism.destination-map-animation',
  alsoFits: [],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 9,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'Sunway Travel & Tours', maxLength: 40 },
    { key: 'title', label: 'Title', type: 'text', default: 'Your Zanzibar route', maxLength: 36 },
    {
      key: 'stops',
      label: 'Stops in order (one per line, "place — what you do", up to 5)',
      type: 'longtext',
      default: 'Stone Town — Spice market and the old fort\nJozani Forest — Red colobus monkeys\nPaje — Kitesurfing on the lagoon\nMnemba — Snorkelling with turtles\nNungwi — Beaches and a sunset cruise',
      maxLength: 360,
      help: 'The map is illustrative: pins are placed in the order you list them, not where the places really are.',
    },
    { key: 'vehicle', label: 'How you travel between stops', type: 'select', default: 'Car', options: ['Plane', 'Car', 'Boat'] },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Ask for the full itinerary', maxLength: 34 },
    { key: 'contact', label: 'Phone or website', type: 'text', default: '0807 000 0000 · sunwaytravel.example', maxLength: 50 },
    { key: 'accent', label: 'Pin colour', type: 'color', default: '#F26B3A' },
    { key: 'land', label: 'Land colour', type: 'color', default: '#EAD7A8' },
    { key: 'background', label: 'Sea colour', type: 'color', default: '#0E5A74' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: sea, land } = v;
    const seaInk = onColor(sea);
    const isLand = shape === 'landscape';
    const sq = shape === 'square';
    const S = safeArea(shape, w, h);
    const stops = lines(v.stops, 5).map((l) => {
      const m = /^(.*?)\s+(?:—|–|-|\|)\s+(.*)$/.exec(l);
      return m ? [m[1], m[2]] : [l, ''];
    });
    const n = stops.length;
    const startAt = 1.8;
    const endAt = d - 2.8;
    const per = n ? (endAt - startAt) / n : 1;

    // Sea with drifting wave marks.
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = rgba(seaInk, 0.12);
    ctx.lineWidth = 3;
    for (let row = 0; row < 14; row++) {
      for (let col = 0; col < 8; col++) {
        const x = ((col * 290 + row * 137 + t * 22) % (w + 300)) - 150;
        const y = row * (h / 13) + 30;
        ctx.beginPath();
        ctx.arc(x, y, 18, Math.PI * 1.15, Math.PI * 1.85);
        ctx.arc(x + 36, y, 18, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
    }

    // Map area and list area.
    const M: Box = isLand ? { x: 40, y: 60, w: 1160, h: h - 120 } : sq ? { x: 40, y: 150, w: w - 80, h: h - 330 } : { x: 40, y: S.y + 70, w: w - 80, h: 860 };
    const L: Box | null = isLand ? { x: 1240, y: S.y + 150, w: w - 1240 - 90, h: S.h - 330 } : sq ? null : { x: S.x, y: M.y + M.h + 30, w: S.w, h: S.y + S.h - (M.y + M.h + 30) };

    // Island: a wobbly blob, drawn in with a coastline.
    const cx = M.x + M.w / 2;
    const cy = M.y + M.h / 2;
    const rx = M.w * 0.42;
    const ry = M.h * 0.42;
    const rad = (a: number) => 1 + 0.14 * Math.sin(3 * a + 1) + 0.08 * Math.sin(5 * a + 2) + 0.05 * Math.sin(9 * a + 0.5);
    const grow = ease.outCubic(seg(t, 0.1, 1.2));
    const blob = (k: number) => {
      ctx.beginPath();
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * TAU;
        const r = rad(a) * k;
        const x = cx + Math.cos(a) * rx * r;
        const y = cy + Math.sin(a) * ry * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    ctx.save();
    ctx.globalAlpha = grow;
    // Shallow water ring, then the land.
    blob(1.08 * (0.9 + 0.1 * grow));
    ctx.fillStyle = mixHex(sea, '#ffffff', 0.25);
    ctx.fill();
    blob(0.9 + 0.1 * grow);
    ctx.fillStyle = land;
    ctx.fill();
    ctx.strokeStyle = mixHex(land, '#000000', 0.2);
    ctx.lineWidth = 4;
    ctx.stroke();
    // A few hills and trees, for texture.
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 0.25 + ((i * 37) % 10) / 20;
      const x = cx + Math.cos(a) * rx * r * 0.85;
      const y = cy + Math.sin(a) * ry * r * 0.85;
      ctx.fillStyle = rgba(mixHex(land, '#2F7D4A', 0.6), 0.5);
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, TAU);
      ctx.arc(x + 18, y + 6, 11, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Pins along an arc inside the island.
    const pin = (i: number): [number, number] => {
      const a = n === 1 ? -Math.PI / 2 : -Math.PI * 0.95 + (i / (n - 1)) * Math.PI * 1.7;
      const r = 0.55 + 0.12 * Math.sin(i * 2.1);
      return [cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r * 0.9 + (i % 2 ? 30 : -10)];
    };
    const k = n ? Math.max(-1, Math.min(n - 1, Math.floor((t - startAt) / per))) : -1;
    // Routes so far.
    for (let i = 1; i < n; i++) {
      const p = seg(t, startAt + i * per - per * 0.55, per * 0.5);
      if (p <= 0) continue;
      const a = pin(i - 1);
      const b = pin(i);
      const c: [number, number] = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.25, (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.25];
      ctx.save();
      ctx.setLineDash([14, 12]);
      ctx.strokeStyle = mixHex(accent, '#000000', 0.15);
      ctx.lineWidth = 6;
      ctx.beginPath();
      curveTo(ctx, a, c, b, ease.inOutCubic(p));
      ctx.stroke();
      ctx.restore();
      if (p < 1) {
        const [vx, vy, va] = onCurve(a, c, b, ease.inOutCubic(p));
        ctx.beginPath();
        ctx.arc(vx, vy, 34, 0, TAU);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        if (v.vehicle === 'Plane') plane(ctx, vx, vy, 48, va, accent);
        else if (v.vehicle === 'Boat') boat(ctx, vx, vy, 44, accent);
        else drawIcon(ctx, 'car', vx, vy, 40, accent);
      }
    }
    // Pins and their name tags.
    for (let i = 0; i < n; i++) {
      const ds = seg(t, startAt + i * per, 0.55);
      if (ds <= 0) continue;
      const dp = ease.outBack(ds);
      const [px, py] = pin(i);
      const cur = i === k;
      const s = cur ? 1.15 : 0.9;
      ctx.save();
      ctx.translate(px, py - (1 - Math.min(1, dp)) * 120);
      ctx.scale(s, s);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 16, 6, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -56, 30, Math.PI * 0.85, Math.PI * 0.15);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = cur ? accent : mixHex(accent, '#ffffff', 0.25);
      ctx.fill();
      text(ctx, String(i + 1), 0, -56, { size: 30, weight: 900, color: onColor(accent) });
      ctx.restore();
      const name = stops[i][0];
      const tp = Math.min(1, dp);
      ctx.font = font(sq ? 30 : 32, 800);
      const tw = Math.min(360, ctx.measureText(name).width + 34);
      const right = px < cx + rx * 0.3;
      const tx = right ? px + 30 : px - 30 - tw;
      roundRect(ctx, tx, py - 108, tw, 52, 12);
      ctx.fillStyle = rgba('#ffffff', 0.92 * tp);
      ctx.fill();
      text(ctx, name, tx + tw / 2, py - 80, { size: fitSize(ctx, name, tw - 24, sq ? 30 : 32, 800), weight: 800, color: '#1d1d1f', alpha: tp });
    }

    // Title and the honesty note.
    const tp0 = ease.outCubic(seg(t, 0.3, 0.6));
    const tY = isLand ? 100 : sq ? 80 : S.y + 10;
    const tX = isLand ? 1240 : w / 2;
    text(ctx, v.title, tX, tY + (isLand ? 60 : 0), { size: fitSize(ctx, v.title, isLand ? w - 1240 - 90 : S.w, isLand ? 64 : 66, 900), weight: 900, color: seaInk, align: isLand ? 'left' : 'center', alpha: tp0 });
    text(ctx, 'Illustrative map, not to scale', M.x + 24, M.y + M.h - 16, { size: 24, weight: 600, color: rgba(seaInk, 0.75), align: 'left' });

    // The list: each stop with its note, the current one highlighted.
    if (L && n && !isLand) {
      // Vertical: one large card for the current stop.
      if (k >= 0) {
        const lt = t - startAt - k * per;
        const cp = Math.min(ease.outCubic(seg(lt, 0.2, 0.5)), 1 - ease.inCubic(seg(t, endAt - 0.4, 0.4)));
        const [name, note] = stops[k];
        const ch = Math.min(L.h - 20, 300);
        ctx.save();
        ctx.globalAlpha = cp;
        ctx.translate(0, (1 - cp) * 40);
        roundRect(ctx, L.x, L.y, L.w, ch, 28);
        ctx.fillStyle = rgba('#ffffff', 0.95);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(L.x + 70, L.y + 80, 44, 0, TAU);
        ctx.fillStyle = accent;
        ctx.fill();
        text(ctx, String(k + 1), L.x + 70, L.y + 80, { size: 48, weight: 900, color: onColor(accent) });
        text(ctx, name, L.x + 140, L.y + 80, { size: fitSize(ctx, name, L.w - 170, 58, 900), weight: 900, color: '#1d1d1f', align: 'left' });
        text(ctx, `STOP ${k + 1} OF ${n}`, L.x + L.w - 30, L.y + 26, { size: 22, weight: 800, color: '#8a8a90', align: 'right', baseline: 'top', spacing: 2 });
        paragraph(ctx, note, L.x + 40, L.y + 150, L.w - 80, ch - 170, { max: 46, weight: 600, color: '#3a3a40', lineH: 1.15 });
        ctx.restore();
      }
    } else if (L && n) {
      const rh = Math.min(isLand ? 130 : 110, L.h / n);
      stops.forEach(([name, note], i) => {
        const p = ease.outCubic(seg(t, startAt + i * per + 0.2, 0.5));
        if (p <= 0) return;
        const y = L.y + i * rh;
        const cur = i === k && t < endAt;
        ctx.save();
        ctx.globalAlpha = p;
        roundRect(ctx, L.x, y, L.w, rh - 14, 18);
        ctx.fillStyle = cur ? rgba('#ffffff', 0.95) : rgba('#ffffff', 0.14);
        ctx.fill();
        const ink2 = cur ? '#1d1d1f' : seaInk;
        ctx.beginPath();
        ctx.arc(L.x + 44, y + (rh - 14) / 2, 26, 0, TAU);
        ctx.fillStyle = accent;
        ctx.fill();
        text(ctx, String(i + 1), L.x + 44, y + (rh - 14) / 2, { size: 28, weight: 900, color: onColor(accent) });
        const fs = Math.min(38, rh * 0.32);
        text(ctx, name, L.x + 90, y + (rh - 14) * 0.34, { size: fitSize(ctx, name, L.w - 110, fs, 800), weight: 800, color: ink2, align: 'left' });
        text(ctx, note, L.x + 90, y + (rh - 14) * 0.7, { size: fitSize(ctx, note, L.w - 110, fs * 0.78, 500), weight: 500, color: cur ? '#4a4a50' : rgba(seaInk, 0.85), align: 'left' });
        ctx.restore();
      });
    }

    // Close: a band with the brand, button and contact.
    const ep = ease.outCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      const bh = isLand ? 200 : sq ? 190 : 300;
      const by = isLand ? h - bh : sq ? h - bh : S.y + S.h - bh + 40;
      ctx.save();
      ctx.globalAlpha = ep;
      ctx.translate(0, (1 - ep) * 60);
      ctx.fillStyle = mix(sea, '#000000', 0.35);
      if (isLand || sq) ctx.fillRect(0, by, w, bh);
      else {
        roundRect(ctx, S.x - 20, by, S.w + 40, bh, 30);
        ctx.fill();
      }
      const inner: Box = isLand || sq ? { x: S.x, y: by, w: S.w, h: bh } : { x: S.x, y: by, w: S.w, h: bh };
      if (isLand || sq) {
        brandMark(ctx, img.logo, v.brand, inner.x, inner.y + bh / 2 - 30, inner.w * 0.4, 70, seaInk, 'left');
        text(ctx, v.contact, inner.x, inner.y + bh / 2 + 40, { size: fitSize(ctx, v.contact, inner.w * 0.45, 32, 600), weight: 600, color: rgba(seaInk, 0.85), align: 'left' });
        ctx.font = font(40, 800);
        const cw = Math.min(inner.w * 0.5, ctx.measureText(v.cta).width + 100);
        ctaPill(ctx, v.cta, inner.x + inner.w - cw, inner.y + bh / 2, inner.w * 0.5, accent, ease.outBack(seg(t, endAt + 0.3, 0.6)), { size: 40, height: 92 });
      } else {
        brandMark(ctx, img.logo, v.brand, w / 2, by + 60, S.w * 0.7, 70, seaInk, 'center');
        ctaPill(ctx, v.cta, w / 2, by + 160, S.w, accent, ease.outBack(seg(t, endAt + 0.3, 0.6)), { align: 'center', size: 40, height: 92 });
        text(ctx, v.contact, w / 2, by + 245, { size: fitSize(ctx, v.contact, S.w, 32, 600), weight: 600, color: rgba(seaInk, 0.85) });
      }
      ctx.restore();
    }
  },
};
