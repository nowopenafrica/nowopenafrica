import { type MotionTemplate, SERIF, SIZE, ease, fitSize, font, footage, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, clipFields, lines, paragraph } from './videoKit.ts';
import { drawIcon, mixHex, safeArea } from './adKit.ts';

// Recipe: the dish name and quick facts (serves, time) over the cooking
// footage, the ingredients list ticking in, then each step in turn with a
// large step number and a progress bar, ending on "Enjoy!" and who made it.
// Vertical reel, portrait and landscape.

export const recipeSteps: MotionTemplate = {
  id: 'recipe-steps',
  name: 'Recipe Steps',
  description: 'The dish name and quick facts over your cooking footage, the ingredients ticking in, then each step in turn with a large step number and a progress bar, ending on “Enjoy!” and who made it. For restaurants, food brands and food creators. Vertical reel, portrait and landscape. Choose 20, 30 or 45 seconds.',
  deliverableId: 'lifestyle.food-and-hospitality.recipe-animation',
  alsoFits: [],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: [SIZE.vertical('ig-reel'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
  fps: 30,
  duration: 30,
  durations: [20, 30, 45],
  loop: false,
  posterTime: 7,
  fields: [
    ...clipFields('Cooking footage'),
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'dish', label: 'Dish', type: 'text', default: 'Party Jollof Rice', maxLength: 40 },
    { key: 'serves', label: 'Serves', type: 'text', default: 'Serves 6', maxLength: 20 },
    { key: 'time', label: 'Time', type: 'text', default: '1 hr 15 min', maxLength: 20 },
    { key: 'ingredients', label: 'Ingredients (one per line, up to 8)', type: 'longtext', default: '4 cups long-grain rice\n6 plum tomatoes\n3 red bell peppers\n2 scotch bonnets\n2 onions\n3 tbsp tomato paste\n4 cups chicken stock\nThyme, curry, bay leaves', maxLength: 400 },
    { key: 'steps', label: 'Steps (one per line, up to 6)', type: 'longtext', default: 'Blend the tomatoes, peppers, scotch bonnets and one onion.\nFry the other onion, add the tomato paste and fry for 5 minutes.\nAdd the blend and cook down until the oil rises.\nStir in the stock and seasoning, then the washed rice.\nCover with foil and the lid; cook on low for 30 minutes.\nTurn off and let it rest 10 minutes for the party bottom.', maxLength: 700 },
    { key: 'closing', label: 'Closing line', type: 'text', default: 'Enjoy!', maxLength: 30 },
    { key: 'credit', label: 'Credit', type: 'text', default: 'Recipe by Chef Tunde · @tundecooks', maxLength: 50 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#E85D04' },
    { key: 'paper', label: 'Card colour', type: 'color', default: '#FFF8EE' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, paper } = v;
    const ink = onColor(paper);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const ings = lines(v.ingredients, 8);
    const steps = lines(v.steps, 6);
    const ingAt = 2.4;
    const stepsAt = Math.max(ingAt + 1.2 + ings.length * 0.25 + 1.8, d * 0.3);
    const endAt = d - 3;
    const per = (endAt - stepsAt) / Math.max(1, steps.length);

    footage(ctx, img.clip, 0, 0, w, h, t, accent, 1.1 - 0.06 * seg(t, 0, d));
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, w, h);

    // The card: on the right in landscape, the lower part in tall sizes.
    const card: Box = land ? { x: 1020, y: 90, w: 800, h: 900 } : { x: S.x, y: vert ? S.y + 380 : S.y + 300, w: S.w, h: vert ? S.h - 380 : S.h - 300 };
    const cin = ease.outCubic(seg(t, 0.3, 0.7));
    ctx.save();
    ctx.translate(0, (1 - cin) * 80);
    ctx.globalAlpha = cin;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 30;
    roundRect(ctx, card.x, card.y, card.w, card.h, 32);
    ctx.fillStyle = paper;
    ctx.fill();
    ctx.restore();

    // Title block above the card (tall) or at the card's top (landscape).
    const tp = ease.outCubic(seg(t, 0.5, 0.7));
    const tx = land ? S.x : S.x;
    const ty = land ? S.y + 40 : S.y;
    if (img.logo) brandMark(ctx, img.logo, '', tx, ty + 20, 240, 60, '#FFFFFF', 'left', tp);
    const tt = paragraph(ctx, v.dish, tx, ty + (img.logo ? 70 : 0), land ? 820 : S.w, land ? 260 : 200, { max: land ? 110 : vert ? 104 : 84, weight: 900, color: '#FFFFFF', alpha: tp, lineH: 1.0 });
    const chipsY = ty + (img.logo ? 70 : 0) + tt.height + 50;
    let cx = tx;
    [['clock', v.time], ['plate', v.serves]].forEach(([icon, s], i) => {
      if (!s) return;
      const p = ease.outBack(seg(t, 1.0 + i * 0.2, 0.5));
      if (t <= 1.0 + i * 0.2) return;
      const fs = land ? 34 : 36;
      ctx.font = font(fs, 800);
      const cw = ctx.measureText(s).width + 96;
      ctx.save();
      ctx.translate(cx + cw / 2, chipsY);
      ctx.scale(p, p);
      roundRect(ctx, -cw / 2, -32, cw, 64, 32);
      ctx.fillStyle = accent;
      ctx.fill();
      drawIcon(ctx, icon as 'clock', -cw / 2 + 36, 0, 32, onColor(accent));
      text(ctx, s, -cw / 2 + 64, 2, { size: fs, weight: 800, color: onColor(accent), align: 'left' });
      ctx.restore();
      cx += cw + 16;
    });

    const inner: Box = { x: card.x + 50, y: card.y + 50, w: card.w - 100, h: card.h - 100 };

    // Ingredients, ticking in; they give way to the steps.
    const ingOut = ease.inOutCubic(seg(t, stepsAt - 0.6, 0.6));
    if (ingOut < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - ingOut;
      text(ctx, 'INGREDIENTS', inner.x, inner.y + 20, { size: land ? 34 : 36, weight: 900, color: accent, align: 'left', spacing: 4 });
      const two = !land && ings.length > 4;
      const colW = two ? inner.w / 2 : inner.w;
      const rowH = Math.min(land ? 86 : vert ? 96 : 66, (inner.h - 90) / Math.ceil(ings.length / (two ? 2 : 1)));
      ings.forEach((s, i) => {
        const at = ingAt + 1.2 + i * 0.25;
        if (t <= at) return;
        const p = ease.outCubic(seg(t, at, 0.4));
        const col = two ? Math.floor(i / Math.ceil(ings.length / 2)) : 0;
        const row = two ? i % Math.ceil(ings.length / 2) : i;
        const x = inner.x + col * colW;
        const y = inner.y + 100 + row * rowH;
        ctx.save();
        ctx.globalAlpha *= p;
        ctx.beginPath();
        ctx.arc(x + 18, y, 18, 0, Math.PI * 2);
        ctx.fillStyle = mixHex(accent, paper, 0.75);
        ctx.fill();
        drawIcon(ctx, 'check', x + 18, y, 24, accent);
        ctx.restore();
        text(ctx, s, x + 52 + (1 - p) * 20, y + 2, { size: fitSize(ctx, s, colW - 70, land ? 38 : vert ? 40 : 32, 600), weight: 600, color: ink, align: 'left', alpha: p });
      });
      ctx.restore();
    }

    // Steps, one at a time.
    if (t > stepsAt - 0.2 && t < endAt + 0.6) {
      const i = Math.min(steps.length - 1, Math.max(0, Math.floor((t - stepsAt) / per)));
      const local = t - stepsAt - i * per;
      const p = ease.outCubic(seg(local, 0, 0.5)) * (1 - ease.inCubic(seg(local, per - 0.35, 0.35)));
      const ns = land ? 220 : vert ? 260 : 180;
      text(ctx, String(i + 1).padStart(2, '0'), inner.x - 6, inner.y + ns * 0.42, { size: ns, weight: 900, color: rgba(accent, 0.9), align: 'left', alpha: p });
      ctx.font = font(ns, 900);
      const nw = ctx.measureText(String(i + 1).padStart(2, '0')).width;
      text(ctx, `STEP ${i + 1} OF ${steps.length}`, inner.x + nw + 24, inner.y + ns * 0.42, { size: land ? 30 : 32, weight: 800, color: ink, align: 'left', alpha: p * 0.6, spacing: 3 });
      paragraph(ctx, steps[i] ?? '', inner.x, inner.y + ns + 30 + (1 - p) * 20, inner.w, inner.h - ns - 120, { max: land ? 60 : vert ? 76 : 52, weight: 700, family: SERIF, color: ink, alpha: p, lineH: 1.2 });
      // Progress bar along the card's foot.
      const prog = Math.min(1, (t - stepsAt) / (endAt - stepsAt));
      roundRect(ctx, inner.x, inner.y + inner.h - 14, inner.w, 14, 7);
      ctx.fillStyle = rgba(ink, 0.1);
      ctx.fill();
      roundRect(ctx, inner.x, inner.y + inner.h - 14, inner.w * prog, 14, 7);
      ctx.fillStyle = accent;
      ctx.fill();
    }

    // Closing.
    const ep = ease.outBack(seg(t, endAt + 0.3, 0.7));
    if (t > endAt + 0.3) {
      ctx.save();
      ctx.translate(card.x + card.w / 2, card.y + card.h * 0.42);
      ctx.scale(ep, ep);
      text(ctx, v.closing, 0, 0, { size: fitSize(ctx, v.closing, card.w - 100, land ? 150 : 160, 400, SERIF), weight: 400, family: SERIF, color: accent });
      ctx.restore();
      paragraph(ctx, v.credit, card.x + card.w / 2, card.y + card.h * 0.42 + 120, card.w - 100, 120, { max: land ? 40 : 44, weight: 700, color: ink, align: 'center', alpha: ease.outCubic(seg(t, endAt + 0.8, 0.5)) });
    }
  },
};
