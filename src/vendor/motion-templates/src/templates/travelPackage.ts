import { type MotionTemplate, SIZE, cover, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, lines, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, mixHex, safeArea } from './adKit.ts';
import { curveTo, onCurve, plane } from './travelKit.ts';

// Travel package deal: a boarding pass prints out of a slot under your
// destination photo. A plane flies the arc between the two airport codes,
// dates and nights fill in, the price stub tears free and turns over to
// list what is included, then the booking button. Vertical reel, portrait
// and landscape.

export const travelPackage: MotionTemplate = {
  id: 'travel-package-deal',
  name: 'Travel Package Deal',
  description: 'A boarding pass prints out under your destination photo: a plane flies the arc between the two airport codes, dates and nights fill in, the price stub tears away and turns over to show what is included, then the booking button. For travel agents and tour operators. Vertical reel, portrait and landscape. Choose 10, 15 or 20 seconds.',
  deliverableId: 'lifestyle.travel-and-tourism.travel-agency-promotion',
  alsoFits: ['digital.digital-campaign-advertising.animated-promotional-offer'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 4.2,
  fields: [
    { key: 'photo', label: 'Destination photo', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'Sunway Travel & Tours', maxLength: 40 },
    { key: 'from', label: 'From (airport code)', type: 'text', default: 'LOS', maxLength: 4 },
    { key: 'fromCity', label: 'From (city)', type: 'text', default: 'Lagos', maxLength: 20 },
    { key: 'to', label: 'To (airport code)', type: 'text', default: 'DXB', maxLength: 4 },
    { key: 'toCity', label: 'To (city)', type: 'text', default: 'Dubai', maxLength: 20 },
    { key: 'dates', label: 'Dates', type: 'text', default: '12 – 17 April', maxLength: 26 },
    { key: 'nights', label: 'Nights', type: 'text', default: '5 nights', maxLength: 16 },
    { key: 'includes', label: 'Included (one per line, up to 4)', type: 'longtext', default: 'Return flights\n4-star hotel with breakfast\nAirport transfers\nDesert safari', maxLength: 160 },
    { key: 'price', label: 'Price', type: 'text', default: '₦1,850,000', maxLength: 18, help: 'The real price today.' },
    { key: 'priceNote', label: 'Price note', type: 'text', default: 'per person, sharing', maxLength: 30 },
    { key: 'terms', label: 'Terms (short)', type: 'text', default: 'Prices change with availability. Visa not included.', maxLength: 70 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book this package', maxLength: 30 },
    { key: 'contact', label: 'Phone or website', type: 'text', default: '0807 000 0000 · sunwaytravel.example', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#1F6FEB' },
    { key: 'background', label: 'Background', type: 'color', default: '#0C1A2E' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const S = safeArea(shape, w, h);
    const inc = lines(v.includes, 4);
    const printAt = 0.5;
    const tearAt = d * 0.48;
    const ctaAt = d * 0.72;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Destination photo: top in tall sizes, left half in landscape.
    const Ph: Box = land ? { x: 0, y: 0, w: w * 0.42, h } : { x: 0, y: 0, w, h: vert ? 760 : 470 };
    if (img.photo) cover(ctx, img.photo, Ph.x, Ph.y, Ph.w, Ph.h, 1.1 - 0.1 * seg(t, 0, d));
    else {
      const g = ctx.createLinearGradient(0, Ph.y, 0, Ph.y + Ph.h);
      g.addColorStop(0, mixHex(accent, '#9FD3F5', 0.5));
      g.addColorStop(0.7, mixHex('#F6C177', accent, 0.15));
      g.addColorStop(1, mixHex(bg, accent, 0.3));
      ctx.fillStyle = g;
      ctx.fillRect(Ph.x, Ph.y, Ph.w, Ph.h);
      // Skyline stand-in.
      ctx.fillStyle = rgba(bg, 0.55);
      for (let i = 0; i < 14; i++) {
        const bw = Ph.w / 14;
        const bh = Ph.h * (0.12 + ((i * 53) % 7) / 18) * (i === 7 ? 2.2 : 1);
        ctx.fillRect(Ph.x + i * bw, Ph.y + Ph.h - bh, bw - 4, bh);
      }
    }
    const fade = land ? ctx.createLinearGradient(Ph.w - 220, 0, Ph.w, 0) : ctx.createLinearGradient(0, Ph.h - 240, 0, Ph.h);
    fade.addColorStop(0, rgba(bg, 0));
    fade.addColorStop(1, bg);
    ctx.fillStyle = fade;
    if (land) ctx.fillRect(Ph.w - 220, 0, 220, h);
    else ctx.fillRect(0, Ph.h - 240, w, 240);
    brandMark(ctx, img.logo, v.brand, land ? 80 : S.x, land ? 90 : S.y - 120, land ? Ph.w - 160 : S.w * 0.7, 64, '#ffffff', 'left', ease.outCubic(seg(t, 0.1, 0.5)));

    // The pass: main part and stub side by side.
    const A: Box = land ? { x: Ph.w + 40, y: 170, w: w - Ph.w - 140, h: 560 } : { x: S.x, y: Ph.h - 90, w: S.w, h: vert ? 640 : 500 };
    const stubW = A.w * 0.3;
    const mainW = A.w - stubW;
    // Slot.
    roundRect(ctx, A.x - 20, A.y - 14, A.w + 40, 18, 9);
    ctx.fillStyle = '#05070c';
    ctx.fill();
    const pp = ease.outCubic(seg(t, printAt, 1.1));
    ctx.save();
    ctx.beginPath();
    ctx.rect(A.x - 40, A.y - 5, A.w + 80, h);
    ctx.clip();
    ctx.translate(0, -(1 - pp) * (A.h + 20));
    const paper = '#FBFAF7';
    const pink = '#1b1f2a';
    // Main body.
    roundRect(ctx, A.x, A.y, mainW, A.h, 24);
    ctx.fillStyle = paper;
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(A.x, A.y + 20, 14, A.h - 40);
    text(ctx, 'BOARDING PASS · HOLIDAY PACKAGE', A.x + 50, A.y + 50, { size: fitSize(ctx, 'BOARDING PASS · HOLIDAY PACKAGE', mainW - 90, 24, 800), weight: 800, color: mix(pink, paper, 0.45), align: 'left', spacing: 3 });
    // Codes and arc.
    const cyy = A.y + 170;
    const lx = A.x + 50;
    const rx = A.x + mainW - 40;
    const cs = fitSize(ctx, v.from + v.to, (mainW - 90) * 0.55, 110, 900);
    text(ctx, v.from, lx, cyy, { size: cs, weight: 900, color: pink, align: 'left' });
    text(ctx, v.to, rx, cyy, { size: cs, weight: 900, color: pink, align: 'right' });
    text(ctx, v.fromCity, lx, cyy + 70, { size: 30, weight: 600, color: mix(pink, paper, 0.4), align: 'left' });
    text(ctx, v.toCity, rx, cyy + 70, { size: 30, weight: 600, color: mix(pink, paper, 0.4), align: 'right' });
    ctx.font = font(cs, 900);
    const fromW = ctx.measureText(v.from).width;
    const toW = ctx.measureText(v.to).width;
    const a: [number, number] = [lx + fromW + 30, cyy];
    const b: [number, number] = [rx - toW - 30, cyy];
    const c: [number, number] = [(a[0] + b[0]) / 2, cyy - 110];
    const fp = ease.inOutCubic(seg(t, printAt + 0.9, 1.4));
    ctx.save();
    ctx.setLineDash([8, 9]);
    ctx.strokeStyle = rgba(accent, 0.7);
    ctx.lineWidth = 4;
    ctx.beginPath();
    curveTo(ctx, a, c, b, Math.max(0.001, fp));
    ctx.stroke();
    ctx.restore();
    const [px, py, pa] = onCurve(a, c, b, fp);
    plane(ctx, px, py, 56, pa, accent);
    // Dates and nights.
    const fy = A.y + A.h - 150;
    ctx.fillStyle = rgba(pink, 0.1);
    ctx.fillRect(A.x + 50, fy - 50, mainW - 90, 2);
    const ip = ease.outCubic(seg(t, printAt + 1.8, 0.6));
    const col = (mainW - 90) / 2;
    text(ctx, 'DATES', A.x + 50, fy - 10, { size: 22, weight: 800, color: mix(pink, paper, 0.5), align: 'left', alpha: ip, spacing: 2 });
    text(ctx, v.dates, A.x + 50, fy + 36, { size: fitSize(ctx, v.dates, col - 20, 44, 800), weight: 800, color: pink, align: 'left', alpha: ip });
    text(ctx, 'STAY', A.x + 50 + col, fy - 10, { size: 22, weight: 800, color: mix(pink, paper, 0.5), align: 'left', alpha: ip, spacing: 2 });
    text(ctx, v.nights, A.x + 50 + col, fy + 36, { size: fitSize(ctx, v.nights, col - 20, 44, 800), weight: 800, color: pink, align: 'left', alpha: ip });
    // Barcode.
    for (let i = 0; i < 46; i++) {
      const bw = (i * 7) % 3 === 0 ? 5 : 2;
      ctx.fillStyle = rgba(pink, 0.85);
      ctx.fillRect(A.x + 50 + i * ((mainW - 90) / 46), A.y + A.h - 62, bw, 34);
    }

    // Stub: tears away and turns over at tearAt.
    const tear = ease.inOutCubic(seg(t, tearAt, 0.8));
    const flip = ease.inOutCubic(seg(t, tearAt + 0.4, 0.7));
    const sx0 = A.x + mainW;
    ctx.save();
    ctx.translate(sx0 + stubW / 2 + tear * (land ? 30 : 24), A.y + A.h / 2 + tear * 40);
    ctx.rotate(tear * 0.06);
    ctx.scale(Math.max(0.02, Math.abs(Math.cos(flip * Math.PI))), 1);
    const back = flip > 0.5;
    roundRect(ctx, -stubW / 2, -A.h / 2, stubW, A.h, 24);
    ctx.fillStyle = back ? accent : paper;
    ctx.fill();
    // Perforation.
    if (tear < 0.05) {
      ctx.strokeStyle = rgba(pink, 0.35);
      ctx.setLineDash([6, 10]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-stubW / 2, -A.h / 2 + 20);
      ctx.lineTo(-stubW / 2, A.h / 2 - 20);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const sInk = back ? onColor(accent) : pink;
    if (!back) {
      text(ctx, 'FROM', 0, -A.h / 2 + 80, { size: 24, weight: 800, color: mix(pink, paper, 0.5), spacing: 3 });
      paragraph(ctx, v.price, 0, -A.h / 2 + 120, stubW - 40, 160, { max: 64, weight: 900, color: accent, align: 'center', lineH: 1 });
      paragraph(ctx, v.priceNote, 0, A.h / 2 - 170, stubW - 40, 120, { max: 28, weight: 600, color: mix(pink, paper, 0.35), align: 'center', lineH: 1.15 });
    } else {
      text(ctx, 'INCLUDED', 0, -A.h / 2 + 60, { size: 22, weight: 800, color: rgba(sInk, 0.8), spacing: 3 });
      const rh = Math.min(110, (A.h - 120) / Math.max(1, inc.length));
      inc.forEach((it, i) => {
        const p = ease.outCubic(seg(t, tearAt + 1.0 + i * 0.18, 0.4));
        const y = -A.h / 2 + 100 + i * rh;
        ctx.save();
        ctx.globalAlpha *= p;
        drawIcon(ctx, 'check', -stubW / 2 + 34, y + 22, 26, sInk);
        paragraph(ctx, it, -stubW / 2 + 58, y + 2, stubW - 72, rh - 6, { max: 26, weight: 700, color: sInk, lineH: 1.1 });
        ctx.restore();
      });
    }
    ctx.restore();
    ctx.restore();

    // Below the pass: terms, then the button and contact.
    const below = A.y + A.h + 30;
    paragraph(ctx, v.terms, A.x, below, A.w, 80, { max: 28, weight: 500, color: rgba(ink, 0.7), lineH: 1.2, alpha: ease.outCubic(seg(t, tearAt + 0.6, 0.5)) });
    const cy = land ? below + 170 : Math.min(S.y + S.h - 110, below + 190);
    ctaPill(ctx, v.cta, land ? A.x : w / 2, cy, A.w, accent, ease.outBack(seg(t, ctaAt, 0.6)), { align: land ? 'left' : 'center', size: 44, height: 100 });
    text(ctx, v.contact, land ? A.x : w / 2, cy + 90, { size: fitSize(ctx, v.contact, A.w, 34, 600), weight: 600, color: ink, align: land ? 'left' : 'center', alpha: ease.outCubic(seg(t, ctaAt + 0.3, 0.5)) });
  },
};
