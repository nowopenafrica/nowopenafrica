# Integration reference

## 1. The template contract (`src/engine.ts`)

```ts
interface MotionTemplate {
  id: string;                 // stable; equals motion_templates.slug
  name: string;
  description: string;
  deliverableId: string;      // catalogue deliverable it is built for
  alsoFits: string[];         // other deliverables it serves unchanged
  specId: string; width: number; height: number;   // first size
  sizes?: SizeVariant[];      // each { key, label, specId, width, height }
  fps: number;
  duration: number;           // default length (s)
  durations?: number[];       // allowed lengths
  loop: boolean;
  posterTime: number;         // moment for thumbnails / stills
  fields: TemplateField[];    // { key, label, type, default?, options?, maxLength?, help? }
  render(frame: Frame): void;
  clipTime?(key: string, t: number, d: number): number;  // <0 = clip not started yet
}

interface Frame {
  ctx: CanvasRenderingContext2D;
  w: number; h: number;       // the size's pixels (e.g. 1920×1080)
  t: number; d: number;       // time and length in seconds
  shape: 'vertical' | 'portrait' | 'square' | 'landscape';
  v: Record<string, string>;  // field values, defaults filled in
  img: Record<string, CanvasImageSource | null>;  // media by slot key
}
```

### Rules every template follows

These are what make the templates safe to embed in an editor.

- **Pure:**
  - No timers, no `Date.now()`, no `Math.random()` without a seed (`rng(seed)` in engine).
  - No network, no DOM access, no state kept between frames.
- **Deterministic:** the same `(t, d, v, img)` always gives the same pixels. You can render frames in any order, in parallel, or out of order.
- **Self-clearing:** it paints the whole frame every time. The adapter clips drawing to the frame box.
- **Missing media:** without a clip it draws moving out-of-focus light (`footage()`), and without a logo it draws the business name. Nothing breaks.
- **Field types:** `text`, `longtext`, `color` (hex), `select`, `image`, `video`. Every clip `clipN` has a `clipNStart` (seconds) and the template has one `sound` select.

## 2. Values

- Values are strings keyed by field key.
- The adapter keeps the chosen length in `instance.duration` and passes it to the template as `__duration`. The template reads it with `durationOf`.
- `longtext` lists are one item per line. `"Name — detail"` lines split on an em dash, en dash, colon or " - ".
- Figures in templates such as *Impact in Numbers* are animated exactly as typed (`countUp`). Nothing is calculated or invented.

## 3. Adapter API (`src/editorAdapter.ts`)

| Function | Returns | Use |
|---|---|---|
| `listTemplates()` | `TemplateSummary[]` | Template browser. |
| `describeTemplate(tpl)` | `{ id, name, description, deliverableId, usesVideo, slots, sizes, durations, defaultDuration, fps, loop, posterTime, fields }` | Inspector schema. `fields` excludes media and clip start points, which belong to `slots`. |
| `mediaSlots(tpl)` | `{ key, kind, label, help?, startKey? }[]` | Asset pickers. |
| `createInstance(id, { size?, duration? })` | `TemplateInstance` | New item with every default. |
| `validateInstance(inst)` | `{ field?, level, message }[]` | Inline warnings; block export on `error`. |
| `outputOf(inst)` | `{ width, height, fps, duration, specId, loop }` | Export settings. |
| `clipSourceTime(inst, key, t, sourceDuration?)` | `number \| null` | Where slot `key` should be in its source file at template time `t`. Includes the start point and loops a short clip. `null` means it hasn't started: hold its first frame and keep it silent. |
| `audioSlot(inst)` | `string \| null` | The slot whose sound plays, or `null` for silent. |
| `renderInstance(ctx, inst, t, media, target?)` | `void` | Draws at (0,0) of the current transform, scaled to `target` (defaults to the template's own pixels). |
| `serializeInstance` / `parseInstance` | `string` / `TemplateInstance` | Project save and load. Load fills in fields added later. |

```ts
interface TemplateInstance {
  v: 1;
  templateId: string;
  size: 'vertical' | 'portrait' | 'square' | 'landscape';
  duration: number;
  values: Record<string, string>;   // includes clipNStart
  media: Record<string, string | null>;  // slot key → editor asset ID
}
```

## 4. Timing

- Template time `t` runs from 0 to `duration`. On the timeline, `t = T - item.start`.
- Single-clip templates play the clip from its start point, looping if the clip is shorter than the template.
- Multi-clip templates have `timedClips: true` in the manifest:
  - Templates that cut between clips (montage, company profile, how it works) start each clip when its turn comes.
  - Always use `clipSourceTime`. Don't assume clips start at 0.
- Drawing a `<video>` that is still seeking keeps its last frame, so scrubbing doesn't flash. For export, wait for `seeked` before drawing (see `examples/timeline-clip.ts` `prepareFrame`).

## 5. Export paths

| Path | How | Notes |
|---|---|---|
| Frame by frame (recommended for an editor) | `examples/render-frames.ts`: seek, draw and yield a WebCodecs `VideoFrame` per frame. | Exact frames at any speed. Muxing and audio go through Create's own pipeline. |
| Real time in the browser | `player.ts` `recordVideo(...)`: canvas `captureStream` plus MediaRecorder, with clip sound through Web Audio. | What Template Studio uses. Takes as long as the video. The tab must stay visible. |
| Still image | `player.ts` `stillImage(...)` at `posterTime` or any `t`. | PNG. |

`player.ts` `videoFormat()` tries these in order:
1. MP4 H.264 + AAC
2. MP4 H.264 + Opus
3. MP4 H.264
4. WebM VP9/VP8

It returns the first one the browser can record. **Only list formats Create's export really produces.**

## 6. Specs

- `manifest/specs.json` lists each size's spec: pixel size, fps options, length range, loop rule, audio rule and source.
- `source` says whether a spec is an industry standard, a platform guideline or a typical starting point:
  - Platform guidelines change, so show them as "recommended".
  - Don't invent stricter rules.
- `npm run motion:build` in nowopenafrica checks every size and length of every template against its spec and fails on a mismatch.
- A spec with audio `not_allowed` never gets a video template, because clip sound could slip into the output.

## 7. Database (Supabase)

`motion_templates` (in the NowOpen Africa Supabase project):

| Column | Meaning |
|---|---|
| `slug` | The template's `id`. |
| `status` | `draft` → `in_review` → `approved` → `published` (or `archived`). |
| `preview_url`, `thumbnail_url`, `quality_score` | All required to publish; the score must be ≥ 85. A database check enforces this. |
| `source_document` | Sizes, lengths and fields (v2). |
| `licence` | Fonts are system fonts; footage and images are supplied by the customer; no music is added. |

RLS:
- The public can `SELECT` rows with `status = 'published'`.
- Only `is_admin()` users can write.
- Read with the signed-in user's client. Admin review happens in the NowOpen Africa admin (Motion → Templates).
