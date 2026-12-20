import { type MotionTemplate, SIZE, cover, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph, scrimBottom } from './videoKit.ts';
import { ctaPill, drawIcon, priceTag, safeArea } from './adKit.ts';

// Property ad on your walkthrough footage: the price, location and a spec
// strip (bedrooms, bathrooms, size), the features ticked off one by one, then
// an agent card with photo and phone. Vertical, portrait and landscape.

export const propertyShowcase: MotionTemplate = {
  id: 'property-showcase-video',
  name: 'Property Showcase',
  description: 'Your walkthrough footage with the price, location and bedrooms, bathrooms and size, the features ticked off one by one, then an agent card with photo and phone. Vertical, portrait and landscape. Choose 15, 20 or 30 seconds.',
  deliverableId: 'property.property-marketing.property-feature-showcase',
  alsoFits: [
    'property.property-marketing.property-promotional-video',
    'property.property-marketing.property-launch-announcement',
    'property.property-marketing.estate-promotional-animation',
  ],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 20,
  durations: [15, 20, 30],
  loop: false,
  posterTime: 5,
  fields: [
    ...clipFields('Your walkthrough footage'),
    { key: 'logo', label: 'Agency logo (optional)', type: 'image' },
    { key: 'agent', label: 'Agent photo (optional)', type: 'image' },
    { key: 'brand', label: 'Agency name', type: 'text', default: 'Savanna Homes', maxLength: 30 },
    { key: 'status', label: 'Label', type: 'text', default: 'For sale', maxLength: 20 },
    { key: 'title', label: 'Property', type: 'text', default: '4-bedroom villa with garden', maxLength: 50 },
    { key: 'location', label: 'Location', type: 'text', default: 'Runda, Nairobi', maxLength: 40 },
    { key: 'price', label: 'Price', type: 'text', default: 'KSh 48M', maxLength: 20 },
    { key: 'beds', label: 'Bedrooms', type: 'text', default: '4', maxLength: 4 },
    { key: 'baths', label: 'Bathrooms', type: 'text', default: '3', maxLength: 4 },
    { key: 'area', label: 'Size', type: 'text', default: '320 m²', maxLength: 12 },
    { key: 'features', label: 'Features (one per line, up to 4)', type: 'longtext', default: 'Borehole and solar backup\nDSQ and 2-car garage\n24-hour gated security\n10 min to Two Rivers Mall', maxLength: 200 },
    { key: 'agentName', label: 'Agent name', type: 'text', default: 'Wanjiru Kamau', maxLength: 40 },
    { key: 'phone', label: 'Phone', type: 'text', default: '0722 000 000', maxLength: 30 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Book a viewing', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E0B44C' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#1D2B24' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const feats = lines(v.features, 4);
    const endAt = d - 5;
    const featAt = 4.2;
    const featEach = Math.min(1.4, (endAt - featAt - 0.5) / Math.max(1, feats.length));
    const out = 1 - ease.inOutCubic(seg(t, endAt, 0.6));
    const ink = onColor(bg);

    // Footage: full frame; on landscape it leaves room for the info panel.
    const panelW = land ? 700 : 0;
    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.1 - 0.08 * seg(t, 0, d));
    if (!land) scrimBottom(ctx, w, h, 0.4, 0.9);

    // Info panel (landscape) slides in from the right.
    const pp = ease.outCubic(seg(t, 0.3, 0.8));
    if (land) {
      ctx.fillStyle = rgba(bg, 0.92);
      ctx.fillRect(w - panelW * pp, 0, panelW, h);
    }
    const P: Box = land ? { x: w - panelW + 70, y: 90, w: panelW - 140, h: h - 180 } : S;

    // Status label and agency.
    brandMark(ctx, img.logo, v.brand, land ? 100 : S.x, land ? 100 : S.y + 30, 280, 64, '#FFFFFF', 'left', ease.outCubic(seg(t, 0.2, 0.5)) * out);
    const before = out;
    const lp = ease.outBack(seg(t, 0.6, 0.5)) * before;
    if (lp > 0) {
      const label = v.status.toUpperCase();
      const y0 = land ? P.y + 40 : S.y + S.h - (shape === 'vertical' ? 960 : 800);
      ctx.save();
      ctx.globalAlpha = Math.min(1, lp);
      ctx.font = font(30, 800);
      const lw = ctx.measureText(label).width + 44;
      roundRect(ctx, P.x, y0 - 28, lw, 56, 8);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();
      text(ctx, label, P.x + 22, y0 + 2, { size: 30, weight: 800, color: onColor(accent), align: 'left', alpha: Math.min(1, lp), spacing: 3 });
    }

    // Title, location, price.
    const tp = ease.outCubic(seg(t, 0.9, 0.6)) * before;
    const ty = land ? P.y + 100 : S.y + S.h - (shape === 'vertical' ? 900 : 740);
    const title = paragraph(ctx, v.title, P.x, ty + (1 - tp) * 20, P.w, land ? 200 : 200, { max: land ? 64 : 76, weight: 900, color: land ? ink : '#FFFFFF', alpha: tp, lineH: 1.04 });
    const locY = ty + title.height + 40;
    ctx.save();
    ctx.globalAlpha = tp;
    drawIcon(ctx, 'pin', P.x + 18, locY, 36, accent);
    ctx.restore();
    text(ctx, v.location, P.x + 50, locY, { size: fitSize(ctx, v.location, P.w - 60, 38, 700), weight: 700, color: land ? ink : '#FFFFFF', align: 'left', alpha: tp });
    priceTag(ctx, v.price, P.x + 30, locY + 100, land ? 54 : 60, accent, ease.outBack(seg(t, 1.6, 0.6)) * before);

    // Spec strip: bedrooms, bathrooms, size.
    const specs: ['bed' | 'bath' | 'area', string][] = [['bed', v.beds], ['bath', v.baths], ['area', v.area]];
    const sy = locY + 210;
    const sw = P.w / 3;
    specs.forEach(([icon, val], i) => {
      if (!val) return;
      const p = ease.outCubic(seg(t, 2.2 + i * 0.2, 0.5)) * before;
      if (p <= 0) return;
      const x = P.x + i * sw;
      ctx.save();
      ctx.globalAlpha = p;
      drawIcon(ctx, icon, x + 30, sy, 48, accent);
      ctx.restore();
      text(ctx, val, x + 70, sy + 2, { size: fitSize(ctx, val, sw - 80, 44, 900), weight: 900, color: land ? ink : '#FFFFFF', align: 'left', alpha: p });
    });

    // Features: ticked off one by one, replacing the previous on portrait.
    const fy = sy + 90;
    const room = land ? P.y + P.h - fy : S.y + S.h - fy;
    const rowH = Math.min(70, room / Math.max(1, feats.length));
    feats.forEach((f, i) => {
      const p = ease.outCubic(seg(t, featAt + i * featEach, 0.5)) * before;
      if (p <= 0) return;
      const y = fy + i * rowH + rowH / 2;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.beginPath();
      ctx.arc(P.x + 20, y, 20, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      drawIcon(ctx, 'check', P.x + 20, y, 24, onColor(accent));
      ctx.restore();
      text(ctx, f, P.x + 60 + (1 - p) * 20, y + 1, { size: fitSize(ctx, f, P.w - 70, rowH > 60 ? 34 : 28, 600), weight: 600, color: land ? ink : '#FFFFFF', align: 'left', alpha: p * 0.95 });
    });

    // Agent card.
    const ep = ease.inOutCubic(seg(t, endAt, 0.7));
    if (ep > 0) {
      ctx.fillStyle = rgba(bg, 0.94 * ep);
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = land ? 380 : h * 0.36;
      const r = land ? 150 : 170;
      const ap = ease.outBack(seg(t, endAt + 0.3, 0.7));
      if (ap > 0) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(ap, ap);
        ctx.beginPath();
        ctx.arc(0, 0, r + 10, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.clip();
        if (img.agent) cover(ctx, img.agent, -r, -r, r * 2, r * 2);
        else {
          ctx.fillStyle = bg;
          ctx.fillRect(-r, -r, r * 2, r * 2);
          brandMark(ctx, img.logo, v.brand, 0, 0, r * 1.5, r, ink, 'center', 1);
        }
        ctx.restore();
      }
      const np = ease.outCubic(seg(t, endAt + 0.7, 0.5));
      text(ctx, v.agentName, cx, cy + r + 80, { size: fitSize(ctx, v.agentName, w - 200, 60, 900), weight: 900, color: ink, alpha: np });
      text(ctx, `${v.brand} · ${v.phone}`, cx, cy + r + 145, { size: fitSize(ctx, `${v.brand} · ${v.phone}`, w - 200, 38, 600), weight: 600, color: ink, alpha: np * 0.85 });
      ctaPill(ctx, v.cta, cx, cy + r + 270, Math.min(w - 200, 700), accent, ease.outBack(seg(t, endAt + 1.1, 0.6)), { align: 'center' });
    }
  },
};
