# NowOpen motion templates: kit for NowOpen Create

This kit contains every NowOpen motion and video template in a form a timeline video editor can use: source code, a manifest, thumbnails and a demo. It is generated from the NowOpen Africa app (`nowopenafrica/nowopenafrica`, `src/motion`) by `scripts/motion/export-create-kit.mjs`.

Open `demo/index.html` in a browser to see every template playing. It needs no server, and you can add your own clips.

## What's inside

| Path | What it is |
|---|---|
| `src/engine.ts` | The template contract (`MotionTemplate`, fields, sizes) and the drawing helpers. |
| `src/templates/*.ts` | One file per template. Each one is a pure `render()` function of time, values and media. |
| `src/editorAdapter.ts` | **The API an editor uses.** It covers listing templates, creating, checking and saving instances, timing clips, routing audio and drawing frames. |
| `src/sceneTrace.ts` | Traces an instance into an **editable scene**: every text and media layer, bound to its field or slot, with keyframed boxes. See `SCENES.md`. |
| `src/ads/` | Launch-campaign layouts for every industry in `src/ads/industries.ts`, with drawn placeholder products (cans, phones, shoes, TVs, planes, rings, sofas, washing machines…). Used by the "Launch campaigns" and "Product showcase" templates (`showcase.ts`, `showcaseCopy.ts`) and by the print designs. |
| `src/print/` | **Print designs** (static, not motion): sizes, rendering, PNG with dpi and a one-page PDF with bleed. See `PRINT.md`. |
| `src/player.ts` | The browser player that Template Studio uses: loading media, keeping clips in step, and real-time MP4/WebM export. |
| `src/index.ts` | Re-exports all of the above. |
| `manifest/templates.json` | A machine-readable list of every template with its fields, media slots, sizes, lengths, deliverable and thumbnails. The format is in `manifest/templates.schema.json`. |
| `manifest/print-designs.json` | The print designs, each with its catalogue static product and deliverable. These are separate from motion templates. |
| `manifest/templates.csv` | The same list as a spreadsheet, for review and bulk import. |
| `manifest/scene.schema.json` | The format of scene files. |
| `scenes/` | One editable scene per template per size (`scenes/<id>/<size>.scene.json`), plus `scenes/index.json`. |
| `manifest/specs.json` | The output spec presets the templates are sized for, with size, fps, length range, loop and audio rules. |
| `thumbs/` | One JPEG per template per size, named `<id>--<size>.jpg`. |
| `sheets/` | One contact sheet per template group (generated), for reviewing a whole group at a glance. |
| `demo/index.html` | A standalone gallery and player. |
| `examples/` | Integration examples: a timeline clip, frame-accurate rendering and a React inspector. |
| `START_HERE.md` | **The handoff page** (generated): what is in this build, counted from its files; reading order; groups with contact sheets; the phased onboarding plan; the sign-off checklist. |
| `CATALOGUE.md` | Every template with its sizes, lengths, media and purpose. |
| `PRINT_CATALOGUE.md` | Every print design with its static product, sizes and catalogue deliverable (generated). |
| `PRINT.md` | Print designs: what they are, sizes, bleed, PDF limits, and keeping them out of motion content. |
| `SCENES.md` | Editable scenes: on-canvas selection, layer tracks and snapping, and what scenes are not. |
| `ONBOARDING.md` | Step-by-step plan for adding the templates to NowOpen Create. |
| `INTEGRATION.md` | The rendering contract and the adapter API in detail. |
| `ADDING_TEMPLATES.md` | How to write a new template that fits the system. |
| `QA.md` | Acceptance checklist before templates go to customers. |
| `CLAUDE.md` | Rules for a Claude Code session working with this kit. |
| `PROMPT.md` | A ready-made first message for that session. |

## How templates work, in one paragraph

A template is a function `render({ ctx, w, h, t, d, shape, v, img })` that paints one frame onto a 2D canvas. The frame depends only on the time `t`, the length `d`, the customer's values `v` and the media `img`, so the same code drives the preview, the thumbnail and the export, and any frame can be reproduced exactly.

- **Sizes:** a template can offer several sizes, each with its own layout. The size is passed in as `shape`.
- **Lengths:** a template can offer a choice of lengths.
- **Video slots:** clips come from the customer.
- **Multi-clip timing:** templates that use several clips at different times say where each clip should be with `clipTime`.

## Using it

```ts
import { listTemplates, createInstance, renderInstance, clipSourceTime, audioSlot, outputOf } from './src/editorAdapter.ts';

const all = listTemplates();                       // browser cards and inspector schema
const inst = createInstance('company-profile-video', { size: 'landscape', duration: 45 });
inst.values.brand = 'Kijani Build & Design';
inst.media.clip1 = 'asset_123';                    // the editor's own asset IDs

// Per frame: seek each video to clipSourceTime(inst, key, t), then draw.
renderInstance(ctx, inst, t, { clip1: videoEl, logo: logoImg }, { width: 1920, height: 1080 });
```

Instances are plain JSON (`serializeInstance` / `parseInstance`), so they can be saved inside a project file.

## Requirements

- A browser, or a worker with `OffscreenCanvas`, that has a Canvas 2D context.
- TypeScript sources with `.ts` import extensions. Vite, esbuild and `tsc` with `allowImportingTsExtensions` all handle these, and Node 22+ can run them directly.
- No runtime dependencies.
- No network access: templates use system fonts (Inter/Helvetica/Arial, Georgia), and media comes from the customer.

## Regenerating

From the `nowopenafrica` repo, run the first command for the kit and the second to also make a zip:

```bash
npm run motion:kit
```

```bash
npm run motion:kit -- --zip
```

`VERSION.json` records the commit the kit was built from.
