import { type MotionTemplate, SERIF, ease, fitWrapped, font, onColor, rgba, seg, text } from '../engine.ts';

// Words rise one by one under a large quotation mark.
export const quotePost: MotionTemplate = {
  id: 'kinetic-quote-post',
  name: 'Kinetic Quote Post',
  description: 'Your quote builds word by word under a large quotation mark, then the author slides in. For thought leadership, scripture, proverbs and customer reviews.',
  deliverableId: 'social.instagram.feed.animated-quote-post',
  alsoFits: ['type.kinetic-and-display-typography.animated-quotes', 'social.instagram.stories.quote-story'],
  specId: 'social-feed-1x1',
  width: 1080,
  height: 1080,
  fps: 30,
  duration: 8,
  loop: false,
  posterTime: 6.5,
  fields: [
    { key: 'quote', label: 'Quote', type: 'longtext', default: 'If you want to go fast, go alone. If you want to go far, go together.', maxLength: 180 },
    { key: 'author', label: 'Author or source', type: 'text', default: 'African proverb', maxLength: 50 },
    { key: 'handle', label: 'Handle or brand (optional)', type: 'text', default: '@nowopenafrica', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#2563EB' },
    { key: 'background', label: 'Background colour', type: 'color', default: '#F7F3EA' },
  ],
  render({ ctx, w, h, t, v }) {
    const { accent, background: bg } = v;
    const ink = onColor(bg);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Big quotation mark drops in.
    const qp = ease.outBack(seg(t, 0.1, 0.8));
    ctx.save();
    ctx.translate(140, 230 - (1 - qp) * 80);
    ctx.globalAlpha = seg(t, 0.1, 0.3);
    text(ctx, '“', 0, 0, { size: 360, weight: 700, family: SERIF, color: accent });
    ctx.restore();

    const box = { x: 120, y: 300, w: w - 240, h: 560 };
    const { size, lines } = fitWrapped(ctx, v.quote, box.w, box.h, 78, 700, SERIF, 1.25);
    ctx.font = font(size, 700, SERIF);
    // Centre the quote and author block vertically.
    box.y = Math.max(300, (h - (lines.length * size * 1.25 + 90)) / 2 + 30);
    const total = v.quote.split(/\s+/).filter(Boolean).length || 1;
    const per = Math.min(0.22, 3.6 / total);
    let k = 0;
    lines.forEach((ln, li) => {
      let x = box.x;
      const y = box.y + size * 0.6 + li * size * 1.25;
      for (const word of ln.split(' ')) {
        const p = ease.outCubic(seg(t, 0.8 + k * per, 0.45));
        text(ctx, word, x, y + (1 - p) * 26, { size, weight: 700, family: SERIF, color: ink, align: 'left', alpha: p });
        x += ctx.measureText(word + ' ').width;
        k++;
      }
    });

    const done = 0.8 + total * per + 0.2;
    const ap = ease.outCubic(seg(t, done, 0.6));
    const ay = box.y + lines.length * size * 1.25 + 60;
    ctx.fillStyle = accent;
    ctx.fillRect(box.x, ay - 4, 70 * ap, 6);
    text(ctx, v.author, box.x + 100 - (1 - ap) * 30, ay, { size: 40, weight: 700, color: ink, align: 'left', alpha: ap });
    text(ctx, v.handle, w / 2, h - 80, { size: 32, weight: 600, color: rgba(ink === '#FFFFFF' ? '#FFFFFF' : '#111111', 0.6), alpha: ease.outCubic(seg(t, done + 0.4, 0.6)) });
  },
};
