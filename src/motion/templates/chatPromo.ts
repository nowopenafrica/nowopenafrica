import { type MotionTemplate, SIZE, contain, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text, wrap } from '../engine.ts';
import { lines } from './videoKit.ts';
import { ctaPill, safeArea } from './adKit.ts';

// Service promotion as a chat: a generic messaging screen with your business
// at the top. A customer's question pops in on the right, typing dots, then
// your answers arrive one by one on the left (what you do, prices, how to
// book). A card slides up with the button and your number. Made for status
// updates. Vertical status, portrait and square.

export const chatPromo: MotionTemplate = {
  id: 'chat-service-promo',
  name: 'Chat-Style Service Promo',
  description: 'A simple chat screen with your business at the top: a customer’s question pops in, typing dots, then your answers arrive one by one (what you do, prices, how to book), and a card slides up with your button and number. Made for status updates and stories. Vertical, portrait and square. Choose 10, 15 or 20 seconds.',
  deliverableId: 'social.whatsapp-and-messaging-platforms.animated-service-promotion',
  alsoFits: ['social.instagram.stories.service-promotion-story'],
  specId: 'whatsapp-status',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('whatsapp-status'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 8,
  fields: [
    { key: 'logo', label: 'Profile picture or logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'Zee’s Home Beauty', maxLength: 30 },
    { key: 'question', label: 'Customer’s question', type: 'text', default: 'Hi! Do you do home service?', maxLength: 80 },
    {
      key: 'replies',
      label: 'Your replies (one per line, up to 3)',
      type: 'longtext',
      default: 'Yes! We come to you anywhere in Abuja.\nBraids from ₦25,000, nails from ₦8,000.\nBook a slot for this weekend.',
      maxLength: 300,
      help: 'Use your real prices and areas.',
    },
    { key: 'cta', label: 'Call to action', type: 'text', default: 'Chat with us', maxLength: 30 },
    { key: 'contact', label: 'Phone number', type: 'text', default: '0803 000 0000', maxLength: 30 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#3A86FF' },
    { key: 'background', label: 'Chat background', type: 'color', default: '#EEF1F6' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    const S = safeArea(shape, w, h);
    const vert = shape === 'vertical';
    const sq = shape === 'square';
    const reps = lines(v.replies, 3);
    const k = d / 15;
    const qAt = 0.8;
    const typeAt = 2.0 * k;
    const firstRep = 3.0 * k;
    const repGap = 1.7 * k;
    const cardAt = d - 3.4;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // Faint pattern of dots.
    ctx.fillStyle = rgba(ink, 0.04);
    for (let y = 30; y < h; y += 60) for (let x = (y / 60) % 2 ? 30 : 0; x < w; x += 60) ctx.fillRect(x, y, 6, 6);

    // Header bar.
    const barH = vert ? 200 : sq ? 130 : 150;
    const barTop = vert ? S.y - 140 : 0;
    ctx.fillStyle = accent;
    ctx.fillRect(0, barTop, w, barH);
    const av = barH * 0.32;
    const ax = S.x + av;
    const ay = barTop + barH / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, ay, av, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();
    if (img.logo) contain(ctx, img.logo, ax - av, ay - av, av * 2, av * 2);
    else text(ctx, v.brand.charAt(0).toUpperCase(), ax, ay + 2, { size: av, weight: 900, color: accent });
    ctx.restore();
    text(ctx, v.brand, ax + av + 24, ay - barH * 0.1, { size: fitSize(ctx, v.brand, S.w - av * 2 - 40, vert ? 46 : 36, 800), weight: 800, color: onColor(accent), align: 'left' });
    const typing = t > typeAt && t < firstRep + (reps.length - 1) * repGap;
    text(ctx, typing ? 'typing…' : 'online', ax + av + 24, ay + barH * 0.18, { size: vert ? 30 : 24, weight: 500, color: rgba(onColor(accent), 0.8), align: 'left' });

    // Bubbles, stacking upward from the bottom like a real chat.
    const fs = vert ? 44 : sq ? 32 : 36;
    const maxBW = S.w * 0.78;
    const pad = fs * 0.6;
    type Bub = { s: string; mine: boolean; at: number };
    const bubs: Bub[] = [{ s: v.question, mine: true, at: qAt }, ...reps.map((s, i) => ({ s, mine: false, at: firstRep + i * repGap }))];
    const shown = bubs.filter((b) => t > b.at);
    ctx.font = font(fs, 500);
    const sizes = shown.map((b) => {
      const ls = wrap(ctx, b.s, maxBW - pad * 2);
      const bw = Math.max(...ls.map((l) => ctx.measureText(l).width)) + pad * 2;
      return { ls, bw, bh: ls.length * fs * 1.25 + pad * 1.6 };
    });
    const bottom = (vert ? S.y + S.h - 40 : h - (sq ? 60 : 80)) - (t > cardAt ? (vert ? 360 : 300) * ease.inOutCubic(seg(t, cardAt, 0.6)) : 0);
    const isTyping = t > typeAt && shown.length < bubs.length;
    let y = bottom - (isTyping ? fs * 2.2 : 0);
    for (let i = shown.length - 1; i >= 0; i--) {
      const b = shown[i];
      const { ls, bw, bh } = sizes[i];
      y -= bh;
      const p = ease.outBack(seg(t, b.at, 0.4));
      const x = b.mine ? S.x + S.w - bw : S.x;
      ctx.save();
      ctx.translate(b.mine ? x + bw : x, y + bh);
      ctx.scale(Math.max(0, p), Math.max(0, p));
      ctx.translate(b.mine ? -bw : 0, -bh);
      ctx.shadowColor = 'rgba(0,0,0,0.08)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      roundRect(ctx, 0, 0, bw, bh, fs * 0.6);
      ctx.fillStyle = b.mine ? mix(accent, '#ffffff', 0.78) : '#FFFFFF';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#1A1A1A';
      ctx.font = font(fs, 500);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ls.forEach((l, j) => ctx.fillText(l, pad, pad * 0.8 + j * fs * 1.25));
      ctx.restore();
      y -= fs * 0.6;
    }
    // Typing dots under the last bubble.
    if (isTyping) {
      const ty = bottom - fs * 1.1;
      ctx.save();
      roundRect(ctx, S.x, ty - fs * 0.7, fs * 3.2, fs * 1.4, fs * 0.7);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        const a = 0.3 + 0.7 * Math.max(0, Math.sin(t * 8 - i * 0.8));
        ctx.fillStyle = rgba('#555555', a);
        ctx.beginPath();
        ctx.arc(S.x + fs * 0.8 + i * fs * 0.8, ty, fs * 0.17, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Card with the button and number.
    if (t > cardAt) {
      const cp = ease.outCubic(seg(t, cardAt, 0.6));
      const ch = vert ? 320 : 260;
      const cy = (vert ? S.y + S.h : h - 30) - ch + (1 - cp) * ch * 1.5;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.18)';
      ctx.shadowBlur = 30;
      roundRect(ctx, S.x, cy, S.w, ch, 36);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();
      ctaPill(ctx, v.cta, w / 2, cy + ch * 0.38, S.w - 80, accent, t > cardAt + 0.3 ? ease.outBack(seg(t, cardAt + 0.3, 0.5)) : 0, { align: 'center', height: vert ? 110 : 90, size: vert ? 48 : 40 });
      text(ctx, v.contact, w / 2, cy + ch * 0.78, { size: fitSize(ctx, v.contact, S.w - 80, vert ? 50 : 40, 800), weight: 800, color: '#1A1A1A', alpha: ease.outCubic(seg(t, cardAt + 0.6, 0.5)) });
    }
  },
};
