import { type MotionTemplate, font, contain, ease, fitSize, fitWrapped, onColor, rgba, roundRect, seg, text, lerp } from '../engine.ts';

// The product turns slowly on a lit plinth while feature callouts pop out
// around it; the price and call to action close.
export const productSpotlight: MotionTemplate = {
  id: 'product-spotlight',
  name: 'Product Spotlight',
  description: 'Your product floats on a lit plinth while three feature callouts pop in around it, then the price and call to action. For launches, showcases and promos.',
  deliverableId: 'product.product-advertising.product-showcase',
  alsoFits: [
    'product.product-advertising.product-feature-animation',
    'product.product-advertising.product-launch-video',
    'social.animated-flyers-and-posters.animated-product-launch-flyer',
    'social.facebook.animated-facebook-product-promotion',
  ],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  fps: 30,
  duration: 10,
  loop: false,
  posterTime: 6.5,
  fields: [
    { key: 'kicker', label: 'Small line at the top', type: 'text', default: 'NEW IN', maxLength: 20 },
    { key: 'name', label: 'Product name', type: 'text', default: 'Shea Glow Body Butter', maxLength: 40 },
    { key: 'features', label: 'Three features (one per line)', type: 'longtext', default: '100% raw shea\nNo added fragrance\nMade in Tamale', help: 'Keep each to a few words.' },
    { key: 'price', label: 'Price', type: 'text', default: '₵85', maxLength: 20 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Order on WhatsApp', maxLength: 30 },
    { key: 'product', label: 'Product photo (cut-out PNG works best)', type: 'image' },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#2BB673' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#F3EFE7' },
  ],
  render({ ctx, w, h, t, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const px = 360; // product column centre; callouts stack on the right
    // Big soft circle behind the product.
    const cp = ease.outCubic(seg(t, 0, 1));
    ctx.fillStyle = rgba(accent, 0.16);
    ctx.beginPath();
    ctx.arc(px, 640, 300 * cp, 0, Math.PI * 2);
    ctx.fill();

    // Plinth.
    ctx.fillStyle = rgba(ink === '#FFFFFF' ? '#FFFFFF' : '#000000', 0.08);
    ctx.beginPath();
    ctx.ellipse(px, 900, 210 * cp, 36 * cp, 0, 0, Math.PI * 2);
    ctx.fill();

    // Product rises and floats.
    const pp = ease.outBack(seg(t, 0.5, 0.9));
    const float = Math.sin(t * 1.6) * 10;
    ctx.save();
    ctx.translate(px, lerp(1000, 640, pp) + float);
    ctx.globalAlpha = seg(t, 0.5, 0.3);
    ctx.rotate(Math.sin(t * 0.8) * 0.03);
    if (img.product) contain(ctx, img.product, -220, -250, 440, 480);
    else {
      // Placeholder jar.
      roundRect(ctx, -130, -140, 260, 290, 36);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      roundRect(ctx, -145, -195, 290, 70, 18);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, 'Your product', 0, 10, { size: 36, weight: 700, color: '#555555' });
    }
    ctx.restore();

    text(ctx, v.kicker, cx, 120, { size: 40, weight: 800, color: accent, alpha: ease.outCubic(seg(t, 0.3, 0.5)), spacing: 8 });
    const np = ease.outCubic(seg(t, 1.2, 0.6));
    const nm = fitWrapped(ctx, v.name, w * 0.84, 160, 78, 900, undefined, 1.05);
    nm.lines.forEach((ln, i) => text(ctx, ln, cx, 210 + i * nm.size * 1.05 + (1 - np) * 30, { size: nm.size, weight: 900, color: ink, alpha: np }));

    // Feature callouts in a column on the right, each with a leader line
    // back to the product.
    const feats = v.features.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 3);
    const boxX = 640;
    const boxMax = w - 50 - boxX;
    feats.forEach((ft, i) => {
      const y = 520 + i * 140;
      const p = ease.outBack(seg(t, 2.2 + i * 0.5, 0.5));
      if (p <= 0) return;
      const lp = ease.outCubic(seg(t, 2.2 + i * 0.5, 0.4));
      const ax = px + 200;
      const ay = 560 + i * 80;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(lerp(ax, boxX, lp), lerp(ay, y, lp));
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(ax, ay, 8, 0, Math.PI * 2);
      ctx.fill();
      const fs = fitSize(ctx, ft, boxMax - 56, 36, 800);
      ctx.font = font(fs, 800);
      const bw = Math.min(boxMax, ctx.measureText(ft).width + 56);
      ctx.save();
      ctx.translate(boxX, y);
      ctx.scale(p, p);
      roundRect(ctx, 0, -36, bw, 72, 36);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.6);
      ctx.lineWidth = 2;
      ctx.stroke();
      text(ctx, ft, bw / 2, 2, { size: fs, weight: 800, color: '#111111' });
      ctx.restore();
    });

    // Price and CTA.
    const prp = ease.outBack(seg(t, 4.2, 0.6));
    if (prp > 0) {
      ctx.save();
      ctx.translate(cx, 1060);
      ctx.scale(prp, prp);
      text(ctx, v.price, 0, 0, { size: fitSize(ctx, v.price, w * 0.6, 110, 900), weight: 900, color: ink });
      ctx.restore();
    }
    const ctp = ease.outBack(seg(t, 4.8, 0.6));
    if (ctp > 0) {
      const cs = fitSize(ctx, v.cta, 560, 48, 800);
      ctx.save();
      ctx.translate(cx, 1200);
      ctx.scale(ctp, ctp);
      roundRect(ctx, -320, -56, 640, 112, 56);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.cta, 0, 2, { size: cs, weight: 800, color: onColor(accent) });
      ctx.restore();
    }
  },
};
