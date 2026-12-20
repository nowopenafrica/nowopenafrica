import { type MotionTemplate, cover, ease, fitSize, onColor, rgba, roundRect, seg, text } from '../engine.ts';

// A loop for a screen at the counter: the list stays put while a highlight
// moves down it and the featured dish changes on the right.
export const menuBoard: MotionTemplate = {
  id: 'digital-menu-board',
  name: 'Digital Menu Board',
  description: 'A 15-second loop for a counter screen: your menu on the left, with a highlight that steps through each dish and shows it large on the right.',
  deliverableId: 'lifestyle.food-and-hospitality.animated-food-menu',
  alsoFits: [
    'digital.digital-screens-and-presentation-advertising.digital-menu-board-animation',
    'product.retail-and-in-store-displays.promotional-digital-menu',
  ],
  specId: 'menu-board',
  width: 1920,
  height: 1080,
  fps: 25,
  duration: 15,
  loop: true,
  posterTime: 1.5,
  fields: [
    { key: 'title', label: 'Title', type: 'text', default: 'Today’s Menu', maxLength: 30 },
    {
      key: 'items',
      label: 'Menu items (one per line: name | price)',
      type: 'longtext',
      default: 'Jollof Rice & Chicken | ₦3,500\nEfo Riro & Pounded Yam | ₦4,000\nSuya Platter | ₦5,500\nPepper Soup (Goat) | ₦3,000\nChapman | ₦1,500',
      help: 'Up to 6 lines. Put a | between the dish and its price.',
    },
    { key: 'footer', label: 'Footer', type: 'text', default: 'Order at the counter · Delivery on WhatsApp', maxLength: 70 },
    { key: 'photo', label: 'Food photo (optional)', type: 'image' },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FF8A00' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#1A120B' },
  ],
  render({ ctx, w, h, t, d, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const items = v.items
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((l) => {
        const [name, price = ''] = l.split('|').map((s) => s.trim());
        return { name, price };
      });
    const n = Math.max(1, items.length);
    const slot = d / n;
    const idx = Math.floor((t % d) / slot);
    const local = (t % d) - idx * slot;

    // Right feature panel.
    const px = 1080;
    ctx.save();
    roundRect(ctx, px, 60, w - px - 60, h - 120, 32);
    ctx.clip();
    if (img.photo) {
      cover(ctx, img.photo, px, 60, w - px - 60, h - 120, 1.04 + 0.04 * Math.sin(t * 0.4));
      const g = ctx.createLinearGradient(0, h * 0.4, 0, h);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.75)');
      ctx.fillStyle = g;
      ctx.fillRect(px, 60, w, h);
    } else {
      ctx.fillStyle = rgba(accent, 0.18);
      ctx.fillRect(px, 60, w, h);
      ctx.strokeStyle = rgba(accent, 0.35);
      ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.arc(px + 380, 420, 60 + i * 50 + ((t * 30) % 50), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    const cur = items[idx] ?? { name: '', price: '' };
    const fin = ease.outCubic(seg(local, 0, 0.6)) * (1 - ease.inCubic(seg(local, slot - 0.4, 0.4)));
    const fx = px + (w - px - 60) / 2;
    const featInk = img.photo ? '#FFFFFF' : ink;
    text(ctx, cur.name, fx, 800 + (1 - fin) * 30, { size: fitSize(ctx, cur.name, w - px - 140, 72, 900), weight: 900, color: featInk, alpha: fin });
    text(ctx, cur.price, fx, 900 + (1 - fin) * 30, { size: 84, weight: 900, color: accent, alpha: fin });

    // Left list.
    text(ctx, v.title, 110, 150, { size: fitSize(ctx, v.title, 900, 92, 900), weight: 900, color: accent, align: 'left' });
    const top = 280;
    const rowH = Math.min(120, 620 / n);
    // Highlight bar slides between rows.
    const prevIdx = (idx - 1 + n) % n;
    const slide = ease.inOutCubic(seg(local, 0, 0.5));
    const fromY = idx === 0 && t < slot ? top : top + prevIdx * rowH;
    const barY = fromY + (top + idx * rowH - fromY) * slide;
    roundRect(ctx, 80, barY, 940, rowH - 14, 18);
    ctx.fillStyle = rgba(accent, 0.9);
    ctx.fill();

    items.forEach((it, i) => {
      const y = top + i * rowH + (rowH - 14) / 2;
      const on = i === idx;
      const col = on ? onColor(accent) : ink;
      const ns = fitSize(ctx, it.name, 640, Math.min(52, rowH * 0.45), 700);
      text(ctx, it.name, 120, y, { size: ns, weight: 700, color: col, align: 'left' });
      text(ctx, it.price, 990, y, { size: Math.min(52, rowH * 0.45), weight: 800, color: on ? col : accent, align: 'right' });
    });

    text(ctx, v.footer, 110, h - 90, { size: fitSize(ctx, v.footer, 900, 38, 500), weight: 500, color: ink, align: 'left', alpha: 0.75 });
  },
};
