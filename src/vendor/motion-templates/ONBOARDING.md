# Onboarding the templates into NowOpen Create

This is a plan for a developer, or a Claude Code session, working in the NowOpen Create repository. It assumes nothing about Create's internals, so step 1 is to find them.

## 0. Bring the kit in

Copy this folder into the Create repo, for example as `packages/motion-templates/` or `src/vendor/motion-templates/`. Two ways to get it:

- From GitHub: in `nowopenafrica/nowopenafrica`, the kit is at `exports/nowopen-create-kit/` on the branch named in `VERSION.json`.
- From the zip: `nowopen-create-kit.zip`.

Then check it compiles inside Create:

```bash
npx tsc -p packages/motion-templates/tsconfig.json
```

Create's bundler must accept `.ts` import extensions. Vite and esbuild do; for `tsc` use `allowImportingTsExtensions`. If it doesn't, add a path alias or enable the option. Don't rewrite the imports by hand.

## 1. Map Create's editor (read before writing code)

Find these and write a short note, `docs/motion-templates-integration.md`, before changing anything:

| Question | Why it matters |
|---|---|
| How is the project or timeline stored (types, JSON shape)? | A placed template is stored as a `TemplateInstance` inside a timeline item. |
| What item types exist (video, image, text, audio)? How is a new type added? | You add one more: `motion-template`. |
| How does the preview render: Canvas 2D, WebGL, DOM, or a library? | `renderInstance` needs a Canvas 2D context. With WebGL, draw to an OffscreenCanvas and upload it as a texture. |
| How does export work: real time, frame by frame, server side? Which formats? | Pick the path in `INTEGRATION.md` §5, and only offer formats that pipeline produces. |
| How does the media library identify and load assets? | Media slots store asset IDs and resolve them to `HTMLVideoElement` or image objects. |
| How does Create read Supabase, and with which auth? | Read `motion_templates` status with the user's session and RLS. Never use a service key in the client. |
| Is there an inspector or properties panel, and a template or asset browser? | The manifest drives both. |

## 2. Add the template item type

Add a timeline item, for example:

```ts
{ kind: 'motion-template', id, start, instance: TemplateInstance }
```

- **Length:** `instance.duration`, one of the template's lengths. Trimming the item should snap to the allowed lengths, or stay locked. Don't stretch time.
- **Size:**
  - Pick the template size that matches the project's aspect (`sizes[].key`). If none matches, place it letterboxed, or don't offer the template for that project. Don't stretch it.
  - The `size` filter in the browser should hide templates with no size for the project's aspect.
- **Rendering:** at playhead `T`, seek video slots with `clipSourceTime(instance, key, T - start, el.duration)`. When it returns `null`, hold the clip on its first frame. Then call `renderInstance(ctx, instance, T - start, media, box)`. See `examples/timeline-clip.ts`.
- **Live playback:** play the slot videos natively and correct them only when they drift more than about 0.3 s, as `player.ts` `syncClips` does. Seek exactly when paused or scrubbing.
- **Audio:**
  - `audioSlot(instance)` names the one slot whose sound plays, or `null` for silent.
  - Feed that asset into Create's audio mixer at `sourceTimeAt(t)`. See `audioFor()` in `examples/timeline-clip.ts`.

## 3. Template browser

- Build cards from `manifest/templates.json`, or from `listTemplates()` at runtime.
- For each card show:
  - the thumbnail for the current project size (`thumbs/<id>--<size>.jpg`)
  - name, lengths and the clip count
  - the group: Launch campaigns: <industry> (one group per industry: Drinks & beverages, Phones & electronics, Sportswear & sneakers, Supermarkets & groceries, Banks & finance, Telecoms & mobile networks, Fast food & restaurants, Beauty & cosmetics, Cars & automotive, Fashion & accessories, Pharmacies & health stores, Electronics stores, Airlines, Hospitals & clinics, Insurance, Real estate developers, Jewellery, Furniture & home, Home appliances), Product showcase: <layout> (Product Spotlight, Detail Close-up, Colours & Options, Shop Card, Side-by-side Compare; each covers every launch-campaign industry), Product showcase & e-commerce, Photo & clip collages, Weddings & birthdays, Hotels & hospitality, Travel & tourism, Logistics & transport, Restaurants & food, Events & celebrations, Church & faith, Real estate, Schools & education, Salons & beauty, Fashion, Services, Healthcare, Gyms & fitness, Animated, Industry advertising, Business & brand, Multi-clip, Social video
- **Filters:** size or aspect, and "uses your video" or "animated only". The demo page shows these working.
- **Visibility:**
  - Customers see only templates whose `motion_templates.status = 'published'`. Read it with the user's session; the public RLS policy already returns only published rows.
  - Admins can preview all of them.
  - Join on `motion_templates.slug = template.id`.
- **Counts:** any count shown ("31 templates") must come from those rows or the manifest length. Never estimate.
- **Adding a template:** a click or drag adds a `motion-template` item with `createInstance(id, { size })`.

## 4. Inspector

Use `describeTemplate(tpl)`. `examples/TemplateInspector.tsx` shows a working version.

| Summary item | Control |
|---|---|
| `sizes` | Size switcher. Only when the project allows a size change, otherwise read-only. |
| `durations` | Length select. |
| `slots` (video) | Create's asset picker filtered to video, plus a "start at" seconds input (`slot.startKey`). |
| `slots` (image) | Asset picker filtered to images. Logos are optional; templates fall back to the business name. |
| `fields` text / longtext | Input or textarea with `maxLength`. `longtext` fields that list items use one item per line, as the field label says. |
| `fields` color | Colour picker, stored as `#RRGGBB`. |
| `fields` select | Select with `options`. |

Show `validateInstance(instance)` issues inline, and block export on any issue with level `error`.

## 4b. On-canvas editing and layer tracks

Use the scene files (`scenes/<id>/<size>.scene.json`, see `SCENES.md`):

- **Click to edit:** `layersAt(scene, t)` gives the layers under the playhead. A click on a bound layer focuses its field or media slot in the inspector. Draw the selection box from the layer's keyframe.
- **Layer tracks:** under a template item, show one read-only row per bound layer, with its `spans`.
- **After edits:** re-trace the instance with `traceScene()` in a worker, debounced, so boxes follow the customer's own text.
- **Do not** turn layers into Create's own text or shape items, and do not let a drag move a layer in the output. Pixels come from `renderInstance()`.

## 5. Export

Follow `INTEGRATION.md` §5:

- **Frame by frame (preferred in an editor):** `examples/render-frames.ts` yields WebCodecs `VideoFrame`s into Create's encoder.
- **Real time:** `player.ts` `recordVideo` records the canvas with MediaRecorder.

Either way:
- Use `outputOf(instance)` for width, height, fps and length.
- Offer only the containers and codecs Create's pipeline really produces.
- Clip sound needs a format with audio. `player.ts` `videoFormat(true)` shows how to detect support in the browser.

## 6. Saving projects

- Store `serializeInstance(instance)`, or the instance object itself, in the project.
- Load it with `parseInstance`. It fills in defaults for fields added to a template since the project was saved.
- `instance.media` holds asset IDs only. Never store blob URLs or file paths.

## 7. Done when

Everything in `QA.md` passes. In short:
- every template renders in every size and length in Create's preview, with no console errors
- export matches the preview
- clip sound follows the `sound` field
- saved projects reopen identically
- customers only see published templates

## 8. Print designs (optional, separate)

The kit also has static print designs (count them from `manifest/print-designs.json`). Read `PRINT.md`. They are print deliverables, not motion content: give them their own browser and export (PNG, PDF), or leave them out. Never mix them into the motion template list or counts.

## Suggested order of work

1. §1 notes (no code).
2. Item type plus preview rendering for one single-clip template (`video-promo-ad`).
3. Media slots and inspector.
4. Multi-clip timing (`clip-montage`, `company-profile-video`).
5. Template browser with published gating.
5b. On-canvas selection and layer tracks from the scene files (§4b).
6. Export.
7. Save and load.
8. Full QA across all templates.
