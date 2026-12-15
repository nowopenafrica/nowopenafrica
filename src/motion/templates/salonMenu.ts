import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, parts, safeArea } from './adKit.ts';

// Salon price list: a photo of your work in an arch, the salon name, then a
// tab bar of service categories (Hair, Nails, Lashes…) with an underline that
// slides from tab to tab while each category's services and prices fill in
// with dotted leaders. Ends on the booking button. Vertical story, portrait
// and square.

/** Group "Category — Service — Price" lines by category, keeping order. */
function groups(src: string) {
  const out: { name: string; items: [string, string][] }[] = [];
  lines(src, 12).forEach((l) => {
    const [cat = '', svc = '', price = ''] = parts(l);
    let g = out.find((x) => x.name === cat);
    if (!g) {
      if (out.length >= 4) return;
      g = { name: cat, items: [] };
      out.push(g);
    }
    if (g.items.length < 4) g.items.push([svc, price]);
  });
  return out;
}

export const salonMenu: MotionTemplate = {
  id: 'salon-price-list',
  name: 'Salon Price List',
  description: 'A photo of your work in an arch with the salon name, then a tab bar of service categories (Hair, Nails, Lashes…) with an underline sliding from tab to tab while each category’s services and prices fill in with dotted leaders, ending on the booking button. For salons, barbers, nail and lash studios and spas. Vertical story, portrait and square. Choose 10, 15 or 20 seconds.',
  deliverableId: 'social.instagram.stories.service-promotion-story',
  alsoFits: ['lifestyle.beauty.salon-promotional-video'],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 5,
  fields: [
    { key: 'photo', label: 'Photo of your work', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Salon name', type: 'text', default: 'Glow Studio', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'Price list', maxLength: 30 },
    {
      key: 'services',
      label: 'Services (one per line, "category — service — price"; up to 4 categories of 4)',
      type: 'longtext',
      default: 'Hair — Knotless braids, mid-back — ₦35,000\nHair — Silk press — ₦15,000\nHair — Wig install — ₦12,000\nNails — Gel manicure — ₦8,000\nNails — Acrylic full set — ₦15,000\nNails — Pedicure — ₦10,000\nLashes — Classic set — ₦12,000\nLashes — Volume set — ₦18,000',
      maxLength: 700,
      help: 'Use the prices you charge today.',
    },
    { key: 'note', label: 'Small print (optional)', type: 'text', default: 'Hair extensions not included.', maxLength: 60 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book your slot', maxLength: 30 },
    { key: 'contact', label: 'Contact', type: 'text', default: '0803 000 0000 · Lekki Phase 1', maxLength: 60 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E4A0B7' },
    { key: 'background', label: 'Background', type: 'color', default: '#1C1418' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const sq = shape === 'square';
    const vert = shape === 'vertical';
    const gs = groups(v.services);
    const n = Math.max(1, gs.length);
    const listAt = 1.8;
    const endAt = d - 2.6;
    const per = (endAt - listAt) / n;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Soft accent glow.
    const glow = ctx.createRadialGradient(w * 0.8, h * 0.15, 0, w * 0.8, h * 0.15, w);
    glow.addColorStop(0, rgba(accent, 0.22));
    glow.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    // Arch photo.
    const ab: Box = sq ? { x: S.x, y: S.y + 40, w: 360, h: 520 } : vert ? { x: w / 2 - 210, y: S.y - 40, w: 420, h: 440 } : { x: S.x, y: S.y + 10, w: 300, h: 360 };
    const ap = ease.outCubic(seg(t, 0, 0.9));
    ctx.save();
    ctx.globalAlpha = ap;
    ctx.translate(0, (1 - ap) * 60);
    const archPath = (b: Box) => {
      ctx.beginPath();
      ctx.moveTo(b.x, b.y + b.h);
      ctx.lineTo(b.x, b.y + b.w / 2);
      ctx.arc(b.x + b.w / 2, b.y + b.w / 2, b.w / 2, Math.PI, 0);
      ctx.lineTo(b.x + b.w, b.y + b.h);
      ctx.closePath();
    };
    archPath({ x: ab.x - 12, y: ab.y - 12, w: ab.w + 24, h: ab.h + 24 });
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    archPath(ab);
    ctx.save();
    ctx.clip();
    if (img.photo) cover(ctx, img.photo, ab.x, ab.y, ab.w, ab.h, 1.08 - 0.08 * seg(t, 0, d));
    else {
      const g = ctx.createLinearGradient(ab.x, ab.y, ab.x + ab.w, ab.y + ab.h);
      g.addColorStop(0, mix(accent, '#ffffff', 0.3));
      g.addColorStop(1, mix(accent, '#000000', 0.4));
      ctx.fillStyle = g;
      ctx.fillRect(ab.x, ab.y, ab.w, ab.h);
    }
    ctx.restore();
    ctx.restore();

    // Name and headline.
    const hp = ease.outCubic(seg(t, 0.4, 0.8));
    const hx = sq ? ab.x + ab.w + 60 : vert ? w / 2 : ab.x + ab.w + 50;
    const hw = sq ? S.x + S.w - hx : vert ? S.w : S.x + S.w - hx;
    const al: 'left' | 'center' = vert ? 'center' : 'left';
    const hy = sq ? S.y + 70 : vert ? ab.y + ab.h + 70 : S.y + 100;
    brandMark(ctx, img.logo, v.brand, hx, hy, hw, 70, ink, al, hp);
    text(ctx, v.headline, hx, hy + (vert ? 100 : 90), { size: fitSize(ctx, v.headline, hw, vert ? 110 : 84, 400, SERIF), weight: 400, family: SERIF, color: accent, align: al, alpha: hp });

    // Tabs.
    const L: Box = sq ? { x: hx, y: S.y + 260, w: hw, h: S.h - 380 } : vert ? { x: S.x, y: hy + 220, w: S.w, h: S.y + S.h - hy - 330 } : { x: S.x, y: ab.y + ab.h + 70, w: S.w, h: S.h - ab.h - 220 };
    const tp = ease.outCubic(seg(t, listAt - 0.6, 0.6));
    const tabFs = vert ? 38 : sq ? 28 : 32;
    ctx.font = font(tabFs, 800);
    const tabW = gs.map((g) => ctx.measureText(g.name.toUpperCase()).width + 4);
    const tabGap = Math.max(20, Math.min(60, (L.w - tabW.reduce((a, b) => a + b, 0)) / Math.max(1, n - 1)));
    const tabX: number[] = [];
    tabW.reduce((x, tw) => (tabX.push(x), x + tw + tabGap), L.x);
    const cur = Math.min(n - 1, Math.max(0, Math.floor((t - listAt) / per)));
    gs.forEach((g, i) => text(ctx, g.name.toUpperCase(), tabX[i], L.y, { size: tabFs, weight: 800, color: i === cur && t > listAt ? accent : rgba(ink, 0.5), align: 'left', alpha: tp, spacing: 2 }));
    // Sliding underline between tabs.
    if (t > listAt && gs.length) {
      const local = t - listAt - cur * per;
      const mv = cur > 0 ? ease.inOutCubic(seg(local, 0, 0.5)) : 1;
      const from = Math.max(0, cur - 1);
      const ux = tabX[from] + (tabX[cur] - tabX[from]) * mv;
      const uw = tabW[from] + (tabW[cur] - tabW[from]) * mv;
      ctx.fillStyle = accent;
      ctx.fillRect(ux, L.y + tabFs * 0.8, uw, 6);
    }
    ctx.fillStyle = rgba(ink, 0.15 * tp);
    ctx.fillRect(L.x, L.y + tabFs * 0.8 + 6, L.w, 2);

    // Items of the current tab.
    if (t > listAt && gs.length) {
      const g = gs[cur];
      const local = t - listAt - cur * per;
      const leave = cur < n - 1 ? 1 - ease.inCubic(seg(local, per - 0.35, 0.35)) : 1 - ease.inCubic(seg(t, endAt - 0.3, 0.3));
      const top = L.y + tabFs + 70;
      const rowH = Math.min(vert ? 150 : sq ? 110 : 120, (L.h - tabFs - 70) / 4);
      g.items.forEach(([svc, price], i) => {
        const p = ease.outCubic(seg(local, 0.25 + i * 0.18, 0.45)) * leave;
        if (p <= 0) return;
        const y = top + i * rowH;
        const fs = vert ? 46 : sq ? 34 : 38;
        const pfs = vert ? 46 : sq ? 34 : 38;
        ctx.font = font(pfs, 900);
        const pw = ctx.measureText(price).width;
        const sw = Math.min(L.w - pw - 60, (ctx.font = font(fs, 600), ctx.measureText(svc).width));
        const dx = (1 - p) * 40;
        text(ctx, svc, L.x + dx, y, { size: fitSize(ctx, svc, L.w - pw - 60, fs, 600), weight: 600, color: ink, align: 'left', alpha: p });
        text(ctx, price, L.x + L.w, y, { size: pfs, weight: 900, color: accent, align: 'right', alpha: p });
        // Dotted leader.
        ctx.save();
        ctx.globalAlpha = p * 0.5;
        ctx.fillStyle = ink;
        for (let x = L.x + sw + 24; x < L.x + L.w - pw - 20; x += 16) {
          ctx.beginPath();
          ctx.arc(x, y + fs * 0.3, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    }

    // Small print and the button.
    const np = ease.outCubic(seg(t, listAt + 0.6, 0.6));
    const footY = sq ? S.y + S.h - 40 : vert ? S.y + S.h - 40 : S.y + S.h - 40;
    if (v.note) paragraph(ctx, v.note, L.x, footY - (vert ? 170 : 130), L.w, 60, { max: vert ? 30 : 24, weight: 500, color: ink, alpha: np * 0.6 });
    const ep = t > endAt ? ease.outBack(seg(t, endAt, 0.6)) : 0;
    ctaPill(ctx, v.cta, vert ? w / 2 : L.x, footY - (vert ? 40 : 30), L.w, accent, ep, { align: vert ? 'center' : 'left', height: vert ? 110 : 90, size: vert ? 46 : 38 });
    const cp = ease.outCubic(seg(t, endAt + 0.4, 0.5));
    if (cp > 0) {
      ctx.fillStyle = rgba(bg, 0.9 * cp);
      roundRect(ctx, L.x - 20, L.y + tabFs + 20, L.w + 40, L.h - tabFs - 40 - (vert ? 140 : 110), 24);
      ctx.fill();
      paragraph(ctx, v.contact, L.x + L.w / 2, L.y + L.h * 0.35, L.w, 120, { max: vert ? 52 : 40, weight: 800, color: ink, align: 'center', alpha: cp, lineH: 1.2 });
    }
  },
};
