# Adding a template

Templates are written in the NowOpen Africa repo (`src/motion/templates/`) and reach Create through this kit. Writing one in Create directly works too, but port it back so the catalogue, review and thumbnails stay in one place.

## Steps

1. **Find the deliverable.**
   - Every template is built for an existing catalogue deliverable (`docs/motion-bible/motion-taxonomy.json` in nowopenafrica, or the `motion_deliverables` table).
   - Pick its `deliverableId`, and `alsoFits` for the others it serves unchanged.
   - Don't invent a deliverable. If none fits, add it to the catalogue first (`src/data/motion/taxonomy.ts`), marked as an addition beyond the brief.
2. **Pick the sizes.** Use the `SIZE.*` helpers. Each size's `specId` must be one of the deliverable's specs, or a spec the build accepts:

   | Size | Pixels | Usual spec |
   |---|---|---|
   | `SIZE.vertical` | 1080×1920 | `ig-reel` |
   | `SIZE.portrait` | 1080×1350 | `social-feed-4x5` |
   | `SIZE.square` | 1080×1080 | `social-feed-1x1` |
   | `SIZE.landscape` | 1920×1080 | `social-landscape-16x9`, `yt-landscape`, `presentation-16x9` |

3. **Pick the lengths** (`durations`). They must fall inside every size's spec range (`manifest/specs.json`).
4. **Write the file**, `src/motion/templates/myTemplate.ts`:

```ts
import { type MotionTemplate, SIZE, ease, fitSize, footage, onColor, seg, text } from '../engine.ts';
import { brandMark, clipFields, paragraph } from './videoKit.ts';

export const myTemplate: MotionTemplate = {
  id: 'my-template',                       // kebab-case, never changes once published
  name: 'My Template',
  description: 'What the customer sees and gets. Sizes. Lengths.',
  deliverableId: 'corporate.corporate-communication.company-introduction',
  alsoFits: [],
  specId: 'social-landscape-16x9', width: 1920, height: 1080,
  sizes: [SIZE.landscape('social-landscape-16x9'), SIZE.square('social-feed-1x1')],
  fps: 30, duration: 15, durations: [15, 20, 30], loop: false, posterTime: 5,
  fields: [
    ...clipFields(),                       // clip, clipStart, sound
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Business name', type: 'text', default: 'Realistic African business', maxLength: 40 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#FFB400' },
    { key: 'background', label: 'Brand colour', type: 'color', default: '#0B1F3A' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    ctx.fillStyle = v.background; ctx.fillRect(0, 0, w, h);
    footage(ctx, img.clip, 0, 0, w, h, t, v.accent, 1.05);
    const p = ease.outCubic(seg(t, 0.5, 0.6));          // 0→1 between 0.5 s and 1.1 s
    brandMark(ctx, img.logo, v.brand, 100, 100, 300, 80, '#FFFFFF', 'left', p);
    // …branch layout on `shape` for each size
  },
};
```

5. **Register it** in `src/motion/templates/index.ts`.
6. **Check it:** run `npm run motion:build`. It verifies:
   - the deliverable exists and is customer-facing
   - every size × length is inside its spec
   - clip sound is never offered on a spec with audio `not_allowed`
   - every field default is filled
7. **Make thumbnails:** run `npm run motion:thumbs` (Playwright).
8. **Look at it:** open Template Studio (`/motion/templates/my-template?size=square`) or the kit demo. Check every size at several moments, with and without clips and a logo, with the longest text the `maxLength` allows.
9. **Rebuild the kit:** run `npm run motion:kit`.
10. **Review:** the seed adds the template as `in_review`. An admin approves it, then publishes it with a quality score of 85 or more.

## Helpers

From `engine.ts`:

| Helper | What it does |
|---|---|
| `seg(t, start, dur)` | Progress 0→1 of a step. |
| `ease.outCubic / outBack / outExpo / inOutCubic` | Easing curves. |
| `text(ctx, s, x, y, { size, weight, color, align, alpha, spacing })` | Draw one line of text. |
| `fitSize(ctx, s, maxW, max, weight)` | Largest size that fits the width. |
| `wrap` | Wrap text into lines. |
| `roundRect` | Rounded rectangle path. |
| `rgba(hex, a)` | Hex colour with alpha. |
| `onColor(bg)` | Black or white text for a background. |
| `cover` / `contain` | Fit an image to a box. |
| `footage(ctx, clip, x, y, w, h, t, tint, zoom)` | The clip, or moving light when there's none. |
| `rng(seed)` | Seeded random numbers. |

From `videoKit.ts`:

| Helper | What it does |
|---|---|
| `clipFields(label)` | One clip with its start point and sound choice. |
| `multiClipFields(labels)` | Several clips plus one sound choice. |
| `FOUR_SIZES()` | Vertical, portrait, square and landscape. |
| `paragraph(ctx, s, x, y, maxW, maxH, opts)` | Wrapped text fitted to a box; returns its height. |
| `brandMark(ctx, logo, name, x, y, maxW, maxH, color, align, alpha)` | Logo, or the name when there is no logo. |
| `countUp(value, p)` | Animate a typed figure. |
| `lines(s, max)` | One item per line. |
| `scrimBottom` / `scrimTop` | Darken behind text. |
| `splitBox` / `collageBoxes` / `clipTile` | Multi-clip layouts. |

For multi-clip templates that cut between clips, give the template `clipTime(key, t, d)`, so each clip starts from its own start point when its turn comes.

## Style rules

These match the existing templates.

- **Default content:**
  - Default text is a realistic African small-business example in plain, specific words.
  - No lorem ipsum, and no real brands or people.
- **Layout:**
  - Vertical layouts keep text out of the bottom ~420 px and the right ~120 px.
  - Text is never smaller than about 26 px at 1080 wide.
  - Use `onColor()` against the brand colour, so any colour the customer picks stays readable.
- **Media:**
  - No stock media and no music; system fonts only.
  - Images and clips always come from the customer.
- **Pace:**
  - Something should move in the first 0.5 s.
  - Every line should hold long enough to read: about 1 s per 3 words.
  - The last 3–5 s carry the call to action or the brand.
