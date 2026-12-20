# Editable scenes: the layer map of every template

Templates are code: `render()` paints every frame. An editor still needs to know **what is where** to offer the editing customers expect from design tools:

- Click a word on the canvas and get its field.
- See one timeline track per element, with its in and out points.
- Get selection boxes and snapping guides that follow the animation.

The kit ships this as **scene files**, one per template per size:

```
scenes/index.json                         every template → size → file, layer count, size, length
scenes/<templateId>/<size>.scene.json     the layer map (format in manifest/scene.schema.json)
```

Scenes are **generated**: `traceScene()` (`src/sceneTrace.ts`) renders the template through a recording canvas and writes down every text and media draw. No one maintains them by hand. When a template changes, `npm run motion:kit` traces it again.

## What a scene holds

| Key | What it is |
|---|---|
| `templateId`, `size`, `width`, `height`, `fps`, `duration`, `loop`, `specId` | The output, as `outputOf()` gives it. |
| `plate` | Always `{ renderer: "template" }`: the pixels come from the template's code, never from the scene. |
| `fields` | The inspector fields (text, longtext, select, colour) with their **current values**. |
| `media` | The media slots (clips, photos, logo), with labels and clip start keys. |
| `layers` | Every text and media element: what it is bound to, when it shows, and where it is. |
| `instance` | The `TemplateInstance` that was traced. Load it into the editor as is. |

A layer:

```json
{
  "id": "text:headline:care for every member of your#0",
  "kind": "text",
  "bind": { "key": "headline", "match": "part" },
  "label": "Headline",
  "text": "Care for every member of your",
  "style": { "font": "800 54px \"Inter\", …", "color": "#111111", "align": "center" },
  "spans": [[0.8, 11.9]],
  "keys": [{ "t": 0.8, "x": 98.4, "y": 571.2, "w": 883.6, "h": 51.1, "r": 0, "o": 0.42 }, …]
}
```

- **`bind`:** the field key (or media slot key) the layer shows.
  - `match: "value"` means the whole value.
  - `match: "part"` means one line, list item, `—` part or wrapped line of it.
  - `match: "within"` means text that contains the value among other words, such as "John 3:16 · NIV" or a scrolling ticker.
  - `null` means fixed words the template draws itself ("TO OUR", step numbers). They have nothing to edit.
- **`spans`:** time ranges in which the layer is visible.
- **`keys`:** linear keyframes of the layer's on-screen box in template pixels, plus rotation `r` in degrees and opacity `o`. Between keys, interpolate linearly (`keyAt()` does it). Keys are sampled every `sampleStep` seconds (0.1 s, or 0.2 s past 30 s) and thinned to those needed within 1.5 px.
- **`when`:** the layer is shown only if a media slot is filled or empty. For example, the brand name gives way to the logo: `{ "media": "logo", "set": false }` on the name, `set: true` on the logo layer.
- **Media boxes** are the visible frame of the clip or photo after the template's clipping. They are bounding boxes, so a circle or arch is reported as its square.

## Using scenes in NowOpen Create

**1. On-canvas selection.**

```ts
import { layersAt } from './src/sceneTrace.ts';
const hits = layersAt(scene, playhead).filter(({ key }) => inside(pointer, key)); // top-most last
const target = hits.at(-1)?.layer;
if (target?.bind) inspector.focus(target.bind.key);   // text → its field, media → its slot picker
```

Draw the selection rectangle from the same `key`. Fixed text (`bind: null`) selects the whole template item.

**2. Layer tracks on the timeline.** Under a template item, show one row per bound layer, with a bar for each span. Group rows by `bind.key`, because a list field has one layer per item. Rows are for orientation and navigation only. Dragging a bar does not retime the template: timing belongs to the template code.

**3. Snapping and guides.** Layer boxes at the playhead give edges and centres to snap other timeline items to (stickers, captions, the editor's own text).

**4. Your own values.** The shipped scenes are traced with the template defaults. After the customer edits text, positions can change (longer text wraps, lists grow). Re-trace the instance in the editor, debounced (about 0.4 s for a template, all sizes), in a worker with `OffscreenCanvas`:

```ts
import { traceScene } from './src/sceneTrace.ts';
const scene = traceScene(instance, { step: 0.2 });         // coarser while typing
```

Pass `media` with the customer's real assets to get exact frames for unusual photo shapes. Otherwise grey stand-ins are used: 16:9 clips, 4:3 photos and a 3:1 logo.

**5. Project files.** `scene.instance` is a normal instance. A project stores the instance, never the scene: scenes can always be traced again.

## What scenes are not

- **Not a second renderer.** Do not rebuild a template from its layers with the editor's own text and shape tools: easing, masks, particles and every shape that is not a layer live in the code. Render with `renderInstance()`.
- **Not free-form editing.** Moving a layer's box does not move it in the output. Layout changes belong in the template, by adding a field or a size, or a new template (see `ADDING_TEMPLATES.md`).
- **Not a format for other tools.** These are JSON files for NowOpen Create. They are not After Effects, Lottie or Premiere projects. Do not offer them to customers as one of those.

## Checking scenes

- `manifest/scene.schema.json` validates every file.
- `QA.md` has a scene check: the boxes drawn over the demo player must sit on the text and media they name.
- Scene counts in the UI come from `scenes/index.json` or the manifest, never estimates.
