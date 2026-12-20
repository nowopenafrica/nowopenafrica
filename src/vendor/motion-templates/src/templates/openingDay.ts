import { type MotionTemplate, font, cover, ease, fitSize, inOut, rgba, roundRect, seg, text, onColor, lerp } from '../engine.ts';

// Shutters open on a "NOW OPEN" headline, then the details rise in a card.
// Text stays inside the middle of the frame, clear of the Story UI at the top
// and the reply bar at the bottom.
export const openingDay: MotionTemplate = {
  id: 'opening-day-story',
  name: 'Grand Opening Story',
  description: 'Shutters open on your headline, then the date, address and call to action rise in. For restaurants, shops and salons opening their doors.',
  deliverableId: 'social.instagram.stories.restaurant-and-shop-opening-story',
  alsoFits: [
    'product.retail-and-in-store-displays.store-opening-announcement',
    'social.instagram.stories.business-announcement-story',
    'social.whatsapp-and-messaging-platforms.animated-business-status',
  ],
  specId: 'ig-story',
  width: 1080,
  height: 1920,
  fps: 30,
  duration: 10,
  loop: false,
  posterTime: 6,
  fields: [
    { key: 'business', label: 'Business name', type: 'text', default: 'Mama Put Kitchen', maxLength: 40 },
    { key: 'kicker', label: 'Small line above the headline', type: 'text', default: 'We are', maxLength: 30 },
    { key: 'headline', label: 'Headline', type: 'text', default: 'NOW OPEN', maxLength: 24 },
    { key: 'date', label: 'Date and time', type: 'text', default: 'Saturday 14 June · 10am', maxLength: 40 },
    { key: 'address', label: 'Address', type: 'text', default: '12 Admiralty Way, Lekki, Lagos', maxLength: 60 },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Come and taste the difference', maxLength: 40 },
    { key: 'photo', label: 'Background photo (optional)', type: 'image' },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFB800' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#1B1033' },
  ],
  render({ ctx, w, h, t, v, img }) {
    const accent = v.accent;
    const bg = v.background;
    const ink = onColor(bg);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (img.photo) {
      ctx.save();
      cover(ctx, img.photo, 0, 0, w, h, lerp(1.12, 1, ease.outCubic(seg(t, 0, 10))));
      ctx.fillStyle = rgba(bg, 0.62);
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else {
      // Soft glow so the plain colour version still has depth.
      const g = ctx.createRadialGradient(w / 2, h * 0.42, 50, w / 2, h * 0.42, h * 0.7);
      g.addColorStop(0, rgba(accent, 0.28));
      g.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Confetti-like light bars drifting upwards.
    for (let i = 0; i < 14; i++) {
      const x = ((i * 157) % w) + 20;
      const y = h - ((t * (60 + (i % 5) * 25) + i * 210) % (h + 200));
      ctx.fillStyle = rgba(accent, 0.18 + (i % 3) * 0.08);
      ctx.fillRect(x, y, 6, 40 + (i % 4) * 20);
    }

    const cx = w / 2;
    text(ctx, v.kicker, cx, 480, { size: 64, weight: 500, color: ink, alpha: inOut(t, 0.9, 99, 0.6), spacing: 6 });

    // Headline: each word scales in with a little overshoot.
    const words = v.headline.split(/\s+/).filter(Boolean);
    const lineSize = Math.min(...words.map((wd) => fitSize(ctx, wd, w * 0.86, 220, 900)));
    words.forEach((wd, i) => {
      const p = ease.outBack(seg(t, 1.1 + i * 0.25, 0.7));
      const y = 620 + lineSize / 2 + i * lineSize * 0.95;
      ctx.save();
      ctx.translate(cx, y);
      ctx.scale(Math.max(0.001, p), Math.max(0.001, p));
      text(ctx, wd, 0, 0, { size: lineSize, weight: 900, color: accent, alpha: seg(t, 1.1 + i * 0.25, 0.3) });
      ctx.restore();
    });

    const afterHead = 620 + lineSize / 2 + words.length * lineSize * 0.95 - lineSize * 0.4;
    // Rule draws across.
    const rule = ease.inOutCubic(seg(t, 2.6, 0.8));
    ctx.fillStyle = ink;
    ctx.fillRect(cx - 220 * rule, afterHead - 20, 440 * rule, 6);

    const bp = ease.outCubic(seg(t, 3.0, 0.8));
    const bSize = fitSize(ctx, v.business, w * 0.84, 84, 800);
    text(ctx, v.business, cx, afterHead + 75 + (1 - bp) * 60, { size: bSize, weight: 800, color: ink, alpha: bp });

    // Details card.
    const cp = ease.outCubic(seg(t, 4.0, 0.9));
    const cardY = lerp(h, Math.max(afterHead + 150, 1180), cp);
    ctx.save();
    ctx.globalAlpha = cp;
    roundRect(ctx, 90, cardY, w - 180, 230, 36);
    ctx.fillStyle = rgba('#FFFFFF', 0.12);
    ctx.fill();
    ctx.strokeStyle = rgba(accent, 0.8);
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, v.date, cx, cardY + 80, { size: fitSize(ctx, v.date, w - 260, 58, 700), color: ink });
    text(ctx, v.address, cx, cardY + 158, { size: fitSize(ctx, v.address, w - 260, 44, 500), weight: 500, color: ink, alpha: 0.85 });
    ctx.restore();

    // Call to action pill, gently pulsing.
    const pp = ease.outBack(seg(t, 5.4, 0.7));
    if (pp > 0) {
      const pulse = 1 + 0.03 * Math.sin((t - 5.4) * 5);
      const cs = fitSize(ctx, v.cta, w - 320, 50, 800);
      ctx.font = font(cs, 800);
      const pw = Math.min(w - 200, ctx.measureText(v.cta).width + 140);
      ctx.save();
      ctx.translate(cx, Math.min(1560, Math.max(afterHead + 150, 1180) + 330));
      ctx.scale(pp * pulse, pp * pulse);
      roundRect(ctx, -pw / 2, -60, pw, 120, 60);
      ctx.fillStyle = accent;
      ctx.fill();
      text(ctx, v.cta, 0, 2, { size: cs, weight: 800, color: onColor(accent) });
      ctx.restore();
    }

    // Shutters (drawn last, over everything) slide away to reveal.
    const sp = ease.inOutCubic(seg(t, 0.15, 1.0));
    if (sp < 1) {
      ctx.fillStyle = accent;
      ctx.fillRect(0, -sp * (h / 2), w, h / 2);
      ctx.fillRect(0, h / 2 + sp * (h / 2), w, h / 2);
      ctx.fillStyle = rgba('#000000', 0.15);
      for (let y = 40; y < h / 2; y += 80) {
        ctx.fillRect(0, y - sp * (h / 2), w, 8);
        ctx.fillRect(0, h / 2 + y + sp * (h / 2), w, 8);
      }
    }
  },
};
