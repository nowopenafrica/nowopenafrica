import { type MotionTemplate, SIZE, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines } from './videoKit.ts';
import { ctaPill, safeArea } from './adKit.ts';
import { parcel } from './travelKit.ts';

// Delivery coverage: your hub in the centre and rings around it, one ring
// per delivery time (same day, next day, 2–3 days). Each city appears on the
// ring for its delivery time, joined to the hub by a route that parcels run
// along. Distance on screen shows delivery time, not geography, and it is
// labelled as such.

const TAU = Math.PI * 2;

export const deliveryCoverage: MotionTemplate = {
  id: 'delivery-coverage',
  name: 'Delivery Coverage',
  description: 'Your hub in the centre with rings around it, one per delivery time (same day, next day, 2–3 days); each city lands on the ring for its delivery time, joined to the hub by a route that parcels run along. Distance shows delivery time, not geography, and says so. For couriers, logistics companies and online shops. Landscape, vertical reel and square. Choose 10, 15 or 20 seconds.',
  deliverableId: 'data.processes-timelines-and-maps.animated-location-map',
  alsoFits: [],
  specId: 'social-landscape-16x9',
  width: 1920,
  height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.vertical('ig-reel'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 8,
  fields: [
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'SwiftLine Logistics', maxLength: 40 },
    { key: 'title', label: 'Title', type: 'text', default: 'Where we deliver', maxLength: 36 },
    { key: 'hub', label: 'Hub name', type: 'text', default: 'Lagos hub', maxLength: 20 },
    {
      key: 'cities',
      label: 'Cities (one per line, "city — delivery time", up to 8)',
      type: 'longtext',
      default: 'Ikeja — Same day\nLekki — Same day\nIbadan — Next day\nAbeokuta — Next day\nAbuja — 2–3 days\nPort Harcourt — 2–3 days\nKano — 2–3 days',
      maxLength: 320,
      help: 'Up to three different delivery times; each gets its own ring. Use times you meet every week.',
    },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a delivery', maxLength: 26 },
    { key: 'contact', label: 'Phone or website', type: 'text', default: '0805 000 0000 · swiftline.example', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#F2A900' },
    { key: 'background', label: 'Background', type: 'color', default: '#0F1A2B' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const sq = shape === 'square';
    const S = safeArea(shape, w, h);
    const cities = lines(v.cities, 8).map((l) => {
      const m = /^(.*?)\s+(?:—|–|-|\|)\s+(.*)$/.exec(l);
      return m ? { name: m[1], time: m[2] } : { name: l, time: '' };
    });
    const tiers: string[] = [];
    for (const c of cities) if (!tiers.includes(c.time) && tiers.length < 3) tiers.push(c.time);
    const tierOf = (c: { time: string }) => Math.max(0, tiers.indexOf(c.time) === -1 ? tiers.length - 1 : tiers.indexOf(c.time));
    const nt = Math.max(1, tiers.length);
    const ringsAt = 0.8;
    const citiesAt = 2.2;
    const endAt = d - 3;
    const cityGap = Math.min(0.6, (endAt - 1 - citiesAt) / Math.max(1, cities.length));

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Header.
    const hp = ease.outCubic(seg(t, 0.1, 0.6));
    brandMark(ctx, img.logo, v.brand, S.x, S.y + 26, S.w * 0.5, 50, accent, 'left', hp);
    text(ctx, v.title, S.x, S.y + 100, { size: fitSize(ctx, v.title, land ? S.w * 0.4 : S.w, land ? 80 : 74, 900), weight: 900, color: ink, align: 'left', alpha: hp });

    // Network area.
    const A: Box = land ? { x: 560, y: 60, w: w - 560 - 60, h: h - 120 } : sq ? { x: 60, y: 210, w: w - 120, h: h - 300 } : { x: 40, y: S.y + 170, w: w - 80, h: S.h - 170 };
    const cx = A.x + A.w / 2;
    const cy = A.y + A.h / 2;
    const maxR = Math.min(A.w * (land ? 0.46 : 0.44), A.h * 0.46);
    const rOf = (k: number) => maxR * (0.36 + (0.64 * (k + 1)) / nt);
    const sx = land ? 1.25 : 1;

    // Rings with their delivery-time labels.
    for (let k = 0; k < nt; k++) {
      const p = ease.outCubic(seg(t, ringsAt + k * 0.25, 0.7));
      if (p <= 0) continue;
      const r = rOf(k) * p;
      ctx.save();
      ctx.strokeStyle = rgba(accent, 0.35 - k * 0.07);
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 10]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * sx, r, 0, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      const label = tiers[k] || '';
      ctx.font = font(28, 800);
      const lw = ctx.measureText(label).width + 30;
      const ly = cy - r - 2;
      roundRect(ctx, cx - lw / 2, ly - 22, lw, 44, 22);
      ctx.fillStyle = mix(bg, accent, 0.25 + k * 0.1);
      ctx.fill();
      text(ctx, label, cx, ly + 1, { size: 28, weight: 800, color: ink, alpha: p });
      ctx.restore();
    }

    // Cities: placed on their ring, spread around it.
    // Every city gets its own angle, so names never stack; the ring is its delivery time.
    const N = Math.max(1, cities.length);
    const place = (i: number): [number, number] => {
      const a = -Math.PI / 2 + Math.PI / N + (i / N) * TAU;
      const r = rOf(tierOf(cities[i]));
      return [cx + Math.cos(a) * r * sx, cy + Math.sin(a) * r];
    };
    cities.forEach((c, i) => {
      const at = citiesAt + i * cityGap;
      const rp = ease.inOutCubic(seg(t, at, 0.6));
      if (rp <= 0) return;
      const [px, py] = place(i);
      // Route.
      ctx.strokeStyle = rgba(accent, 0.6);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + (px - cx) * rp, cy + (py - cy) * rp);
      ctx.stroke();
      // Parcels running out along the route, once it is drawn.
      if (rp >= 1) {
        for (let q = 0; q < 2; q++) {
          const f = ((t - at - 0.6) * 0.45 + q * 0.5 + i * 0.13) % 1;
          if (f < 0) continue;
          parcel(ctx, cx + (px - cx) * f, cy + (py - cy) * f, 24, '#C8935A', accent);
        }
      }
      // Node and name.
      const np = ease.outBack(seg(t, at + 0.45, 0.45));
      if (np <= 0.001) return;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(Math.max(0, np), Math.max(0, np));
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, TAU);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = bg;
      ctx.stroke();
      ctx.restore();
      const right = px >= cx;
      const fs = sq ? 32 : 36;
      ctx.font = font(fs, 800);
      const tw = Math.min(380, ctx.measureText(c.name).width + 30);
      const tx = Math.max(12, Math.min(w - 12 - tw, right ? px + 26 : px - 26 - tw));
      ctx.save();
      ctx.globalAlpha = Math.min(1, np);
      roundRect(ctx, tx, py - 26, tw, 52, 12);
      ctx.fillStyle = rgba('#ffffff', 0.95);
      ctx.fill();
      text(ctx, c.name, tx + tw / 2, py + 1, { size: fitSize(ctx, c.name, tw - 20, fs, 800), weight: 800, color: '#15171c' });
      ctx.restore();
    });

    // Hub, pulsing.
    const hb = ease.outBack(seg(t, 0.4, 0.6));
    if (hb > 0.001) {
      const pulse = (t * 0.8) % 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 70 + pulse * 70, 0, TAU);
      ctx.fillStyle = rgba(accent, 0.25 * (1 - pulse));
      ctx.fill();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(hb, hb);
      ctx.beginPath();
      ctx.arc(0, 0, 76, 0, TAU);
      ctx.fillStyle = accent;
      ctx.fill();
      parcel(ctx, 0, -14, 64, mix(accent, '#000000', 0.25), onColor(accent));
      ctx.restore();
      text(ctx, v.hub, cx, cy + 110, { size: fitSize(ctx, v.hub, 320, 36, 900), weight: 900, color: ink, alpha: Math.min(1, hb) });
    }

    // Honesty note.
    const note = 'Rings show delivery time, not distance or location.';
    text(ctx, note, land ? S.x : w / 2, land ? h - 110 : sq ? h - 50 : A.y + A.h + 30, { size: fitSize(ctx, note, land ? 460 : S.w, 26, 600), weight: 600, color: rgba(ink, 0.6), align: land ? 'left' : 'center' });

    // Landscape: the tiers as a legend under the title.
    if (land) {
      tiers.forEach((tier, k) => {
        const p = ease.outCubic(seg(t, citiesAt + k * 0.6, 0.5));
        const y = S.y + 230 + k * 120;
        const names = cities.filter((c) => tierOf(c) === k).map((c) => c.name).join(', ');
        text(ctx, tier, S.x, y, { size: fitSize(ctx, tier, 400, 44, 900), weight: 900, color: accent, align: 'left', alpha: p });
        text(ctx, names, S.x, y + 46, { size: fitSize(ctx, names, 400, 28, 500), weight: 500, color: rgba(ink, 0.85), align: 'left', alpha: p });
      });
    }

    // Close.
    const ep = ease.outCubic(seg(t, endAt, 0.6));
    if (ep > 0) {
      const bh = land ? 170 : sq ? 170 : 260;
      const by = land || sq ? h - bh : S.y + S.h - bh + 30;
      ctx.save();
      ctx.globalAlpha = ep;
      ctx.translate(0, (1 - ep) * 50);
      ctx.fillStyle = mix(bg, '#000000', 0.4);
      if (land || sq) ctx.fillRect(0, by, w, bh);
      else {
        roundRect(ctx, S.x - 20, by, S.w + 40, bh, 30);
        ctx.fill();
      }
      if (land || sq) {
        text(ctx, v.contact, S.x, by + bh / 2, { size: fitSize(ctx, v.contact, S.w * 0.5, 36, 700), weight: 700, color: ink, align: 'left' });
        ctx.font = font(40, 800);
        const cw = Math.min(S.w * 0.45, ctx.measureText(v.cta).width + 100);
        ctaPill(ctx, v.cta, S.x + S.w - cw, by + bh / 2, S.w * 0.45, accent, ease.outBack(seg(t, endAt + 0.3, 0.6)), { size: 40, height: 92 });
      } else {
        ctaPill(ctx, v.cta, w / 2, by + 90, S.w, accent, ease.outBack(seg(t, endAt + 0.3, 0.6)), { align: 'center', size: 42, height: 96 });
        text(ctx, v.contact, w / 2, by + 190, { size: fitSize(ctx, v.contact, S.w, 34, 700), weight: 700, color: ink });
      }
      ctx.restore();
    }
  },
};
