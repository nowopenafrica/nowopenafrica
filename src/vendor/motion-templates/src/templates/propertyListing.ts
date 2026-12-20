import { type MotionTemplate, font, cover, ease, fitSize, onColor, rgba, roundRect, seg, text, lerp } from '../engine.ts';

// Three photos with slow pan-and-zoom and cross-fades, a price tag, key
// features and the agent's contact on a closing card.
export const propertyListing: MotionTemplate = {
  id: 'property-listing-reel',
  name: 'Property Listing Reel',
  description: 'Three photos with slow pan-and-zoom, the price and key features, then a closing card with the agent’s contact. For sales and rentals.',
  deliverableId: 'property.property-marketing.property-listing-video',
  alsoFits: ['property.property-marketing.property-promotional-video', 'property.property-marketing.real-estate-advertisement'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  fps: 30,
  duration: 15,
  loop: false,
  posterTime: 3,
  fields: [
    { key: 'status', label: 'Tag', type: 'text', default: 'FOR SALE', maxLength: 16 },
    { key: 'title', label: 'Property', type: 'text', default: '4-Bedroom Detached Duplex', maxLength: 50 },
    { key: 'location', label: 'Location', type: 'text', default: 'Lekki Phase 1, Lagos', maxLength: 50 },
    { key: 'price', label: 'Price', type: 'text', default: '₦250,000,000', maxLength: 24 },
    { key: 'features', label: 'Key features (one per line)', type: 'longtext', default: '4 bedrooms · all en suite\nFitted kitchen & BQ\nParking for 3 cars\nC of O', help: 'Up to 4 short lines.' },
    { key: 'agent', label: 'Agent or agency', type: 'text', default: 'Adeyemi Homes', maxLength: 40 },
    { key: 'contact', label: 'Contact', type: 'text', default: 'Call / WhatsApp 0803 000 0000', maxLength: 50 },
    { key: 'photo1', label: 'Photo 1 (front)', type: 'image' },
    { key: 'photo2', label: 'Photo 2 (inside)', type: 'image' },
    { key: 'photo3', label: 'Photo 3 (another room)', type: 'image' },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E8B04A' },
    { key: 'background', label: 'Card colour', type: 'color', default: '#14213D' },
  ],
  render({ ctx, w, h, t, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const photos = [img.photo1, img.photo2, img.photo3];
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Photo segments: 0–4, 4–8, 8–11.5, then the closing card.
    const slots = [[0, 4.4], [4, 8.4], [8, 12]];
    slots.forEach(([a, b], i) => {
      const alpha = Math.min(seg(t, a, 0.5), 1 - seg(t, b - 0.4, 0.4));
      if (alpha <= 0) return;
      const p = seg(t, a, b - a);
      ctx.save();
      ctx.globalAlpha = alpha;
      const im = photos[i];
      if (im) {
        ctx.translate(lerp(i % 2 ? -30 : 30, 0, p), 0);
        cover(ctx, im, -40, 0, w + 80, h, lerp(1.14, 1.02, p));
      } else {
        // Placeholder: a simple house drawing so the layout is visible without photos.
        const gr = ctx.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, ['#8EC5FF', '#F4E3C9', '#D9E4DD'][i]);
        gr.addColorStop(1, ['#3B6EA8', '#BFA07A', '#8BA89A'][i]);
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = rgba('#FFFFFF', 0.55);
        ctx.beginPath();
        ctx.moveTo(240, 900);
        ctx.lineTo(540, 640);
        ctx.lineTo(840, 900);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(290, 900, 500, 380);
        text(ctx, `Add photo ${i + 1}`, w / 2, 520, { size: 44, weight: 600, color: '#1F2937', alpha: 0.7 });
      }
      ctx.restore();
    });

    // Bottom gradient for legibility over photos.
    const g = ctx.createLinearGradient(0, h * 0.45, 0, h);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const left = 80;
    const out = 1 - seg(t, 11.5, 0.5);

    // Tag + title + location (first photo).
    const tp = ease.outBack(seg(t, 0.4, 0.5)) * out;
    if (tp > 0) {
      ctx.save();
      ctx.translate(left, 300);
      ctx.scale(tp, tp);
      ctx.font = font(44, 900);
      roundRect(ctx, 0, -45, ctx.measureText(v.status).width + v.status.length * 3 + 60, 90, 10);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.status, 30, 2, { size: 44, weight: 900, color: onColor(accent), align: 'left', spacing: 3 });
      ctx.restore();
    }
    const head = ease.outCubic(seg(t, 0.8, 0.6)) * (1 - seg(t, 3.8, 0.4));
    text(ctx, v.title, left, 1300 + (1 - head) * 30, { size: fitSize(ctx, v.title, w - 2 * left, 78, 900), weight: 900, color: '#FFFFFF', align: 'left', alpha: head });
    ctx.fillStyle = accent;
    ctx.globalAlpha = head;
    ctx.fillRect(left, 1372, 8, 36);
    ctx.globalAlpha = 1;
    text(ctx, v.location, left + 28, 1390, { size: fitSize(ctx, v.location, w - 2 * left - 60, 46, 600), weight: 600, color: '#FFFFFF', align: 'left', alpha: head * 0.9 });

    // Price (second photo).
    const pp = ease.outBack(seg(t, 4.5, 0.6)) * (1 - seg(t, 7.8, 0.4));
    if (pp > 0) {
      ctx.save();
      ctx.translate(left, 1340);
      ctx.scale(pp, pp);
      text(ctx, 'ASKING', 0, -90, { size: 40, weight: 700, color: accent, align: 'left', spacing: 6 });
      text(ctx, v.price, 0, 0, { size: fitSize(ctx, v.price, w - 2 * left, 120, 900), weight: 900, color: '#FFFFFF', align: 'left' });
      ctx.restore();
    }

    // Features list (third photo).
    const feats = v.features.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 4);
    feats.forEach((ft, i) => {
      const p = ease.outCubic(seg(t, 8.4 + i * 0.35, 0.5)) * (1 - seg(t, 11.6, 0.4));
      if (p <= 0) return;
      const y = 1180 + i * 110;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.translate((1 - p) * -60, 0);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(left + 18, y, 14, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, ft, left + 60, y, { size: fitSize(ctx, ft, w - 2 * left - 60, 52, 700), weight: 700, color: '#FFFFFF', align: 'left' });
      ctx.restore();
    });

    // Closing card slides up.
    const cp = ease.outCubic(seg(t, 11.8, 0.7));
    if (cp > 0) {
      ctx.save();
      ctx.translate(0, (1 - cp) * h);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, w, 14);
      const cx = w / 2;
      text(ctx, v.title, cx, 640, { size: fitSize(ctx, v.title, w * 0.84, 70, 900), weight: 900, color: ink });
      text(ctx, v.price, cx, 780, { size: fitSize(ctx, v.price, w * 0.84, 110, 900), weight: 900, color: accent });
      text(ctx, v.location, cx, 890, { size: fitSize(ctx, v.location, w * 0.84, 46, 600), weight: 600, color: ink, alpha: 0.85 });
      ctx.fillStyle = rgba(ink, 0.25);
      ctx.fillRect(cx - 200, 990, 400, 2);
      text(ctx, v.agent, cx, 1100, { size: fitSize(ctx, v.agent, w * 0.84, 64, 800), weight: 800, color: ink });
      roundRect(ctx, 110, 1190, w - 220, 130, 65);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.contact, cx, 1257, { size: fitSize(ctx, v.contact, w - 300, 48, 800), weight: 800, color: onColor(accent) });
      ctx.restore();
    }
  },
};
