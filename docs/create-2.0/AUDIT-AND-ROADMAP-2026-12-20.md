# NowOpen Create 2.0: audit and roadmap

Date: 2026-12-20. Code read: worktree `nowopen-create2`, branch `create-studio-2`, cut from `7a9beb0` (template-bank-promo, the code production serves as bundle `index-D_Flq8Dj`).
Brief: the founder's "Create 2.0 — Complete Creative Studio Transformation" directive (Design Studio + Motion Studio, layers, AI, assets, NOC, admin).
Earlier audit this builds on: `docs/create-studio-upgrade/STAGE-0-AUDIT-2026-12-07.md` (in the Documents\Claude folder).

## 1. The short answer

Most of the brief's foundation already exists and works in production. The two studios the brief asks for are already two separate engines that share projects, uploads, brand kit and export, which is exactly the brief's own "strongest technical recommendation":

| Brief | Already in production | Where |
|---|---|---|
| Design Studio | DOM object editor (chosen over Fabric/Konva on purpose in Oct: real text, screen-readable, one renderer for screen and export). Select, drag, 8-handle resize, rotate, multi-select, groups, align/distribute, smart snapping guides, zoom, layers (rename, hide, lock, reorder), multi-page, undo/redo, arrow nudge, brand kit, text styles, shapes, page backgrounds and patterns, PNG/PDF/GIF export, SVG/PPTX/PDF/EPS import | `src/pages/StudioEditor.tsx`, `components/studio/DesignCanvas.tsx`, `DesignSurface.tsx`, `lib/studio/*` |
| Motion Studio | Multi-track timeline (video/overlay/text/audio), trim, split, duplicate, snap, mute/lock/hide, speed 0.25-4x, transitions, per-clip effects, keyframes with easing, text animations, motion templates (401), **MP4 export through WebCodecs** + WebM/GIF/PNG | `src/pages/VideoStudio.tsx`, `lib/studio/video*.ts` |
| Projects | `design_projects` (jsonb document, schema version, optimistic `version`, owner-only RLS), autosave that stops on a version conflict | migrations `20261106010000`, `20261118040000`, `lib/studio/autosave.ts` |
| Templates | 866 structured, editable designs in the Template Bank + 66 original layouts x 11 styles; review gate; tier prices seeded but off | `lib/designTemplates.ts`, template bank |
| Assets | Licensed asset library with provenance and licence rows; Pexels footage proxy; Freepik search/preview (insert off, licence) | `design_assets`, `stock-footage`, `creative-assets` |
| AI | Gateway with provider fallback (Claude then Groq), daily caps, job queue | `supabase/functions/_shared/aiGateway.ts`, `ai-jobs` |
| NOC | Ledger v2, idempotent server-side `credit_apply` | credits migrations |

So this is not a rebuild. Rebuilding would throw away a tested engine that 866 templates, the exporter and the motion renderer depend on.

## 2. Real gaps, measured in the code

Design Studio objects (`DesignObject` in `lib/studio/designDocument.ts`):

1. **No blend modes.** `blend` appears 0 times in the editor, canvas or surface.
2. **No flip** (0 occurrences).
3. **No shadow or outline on pictures and text.** Only shapes have an outline.
4. **No image adjustments** (brightness, contrast, saturation, blur, black and white). The only filter is the page duotone.
5. **No crop.** The editor says so itself: "Cropping is not in this release yet." A picture is cover or contain, centred, nothing else.
6. **No masks.** A picture can only have rounded corners; no circle, arch, hexagon or other shape frame.
7. **Smart replace keeps the frame already** (position, size, rotation, rounding), but the crop it would need to keep does not exist yet (see 5).
8. **Keyboard:** only undo/redo, delete and arrows. No copy/paste, duplicate, select all, group, layer order or deselect shortcuts.
9. **No crash recovery.** A new design that has not been saved yet lives only in memory; a refresh loses it. Autosave deliberately never creates a project row, so nothing catches it.
10. **Layers panel** reorders with up/down buttons only: no drag and drop.
11. **No copy/paste of style** between objects.
12. **No background removal** anywhere in the repo.

Motion Studio, assets, AI, marketplace: gaps as listed in the 12-07 audit (sound library, effects catalogue, admin Creative Control Centre, entitlements so NOC prices can switch on), plus AI image operations (background removal, inpainting, outpainting, upscale) which need a model provider decision.

## 3. Roadmap

| Stage | Scope | Depends on | Status |
|---|---|---|---|
| 1 Editor foundation | Object appearance (blend, flip, shadow, outline on any object), image adjustments, crop (zoom + position inside the frame), shape masks, replace keeps crop/mask/effects, full keyboard shortcuts, copy/paste style, local crash recovery, drag-to-reorder layers | none | **this branch** |
| 2 Design capabilities | Background removal (in-browser segmentation model, no per-use cost; licence-checked library), transparent PNG export, icon/illustration bank from licensed or original SVG, favourites and recently used | model licence check | next |
| 3 Motion capabilities | Sound effects + music library from a licensed source, effects/transition catalogue browser, waveform display, audio fades and ducking, motion presets panel | audio source choice | |
| 4 AI production | Object removal, generative fill, outpaint, upscale, AI assistant that edits document objects; each through the existing gateway with fallback, progress and a NOC price shown before use | provider + price decisions | |
| 5 Creative marketplace | Admin Creative Control Centre (upload, categorise, price, publish, usage), template/asset entitlements so tier prices turn on, refunds for failed paid operations | NOC entitlements | |
| 6 Performance and launch | Chunk budgets, cross-browser checks, onboarding tips, release | all | |

Smart Create (one brief -> flyer, post, story, banner, video, all editable) sits on top of stages 2-4: the template bank and brand kit already give it the editable starting compositions.

## 4. Stage 1 design decisions

- **Every new field is optional and additive.** No schema version bump: a document saved with them still opens in the current production build (the fields are carried through untouched and simply not drawn), and a document without them draws exactly as before.
- **All effects are CSS on the same DOM node the exporter rasterises**, so the screen and the downloaded PNG/PDF cannot disagree. No second renderer.
- **Crop is zoom + focal point inside the frame** (`object-position` + scale), not a destructive pixel crop: the original upload is untouched and the crop can be changed later.
- **Masks are clip-paths** in the object's own box, the same mechanism the polygon shape already uses.
- **Recovery is local only** (this browser), keyed per project or per new design, offered not forced, and cleared after a successful save. It never writes to the database, so it cannot create projects nobody asked for.

## Progress

- 2026-12-20: audit written.
- 2026-12-20: **Stage 1 built** on `create-studio-2` (not deployed, no migration needed):
  - `lib/studio/appearance.ts` (+16 tests): blend modes, flip, shadow, outline, picture adjustments, non-destructive crop (zoom + focal point), 8 frame shapes with soft edge on circle/oval, copy/paste style, smart replace (keeps frame, shape and effects; resets only the crop). Hex-only colours so no CSS can be smuggled in from jsonb.
  - `DesignSurface` draws all of it as CSS on the node the exporter rasterises; page is `isolation: isolate` so blends mix with the page only.
  - `components/studio/AppearancePanel.tsx`: the controls, in the properties panel for every object (pictures get Crop, Frame shape, Adjust).
  - `lib/studio/shortcuts.ts` (+8 tests) + `ShortcutsSheet` (press ?): copy, cut, paste, duplicate, select all, deselect, group/ungroup, layer order, copy/paste style, lock, hide. One table drives both the keys and the help.
  - `lib/studio/recovery.ts` (+6 tests): local safety copy per project / per new design, offered on open ("Bring them back" / "Discard"), cleared after save, never touches the database.
  - `moveLayerTo` (+5 tests): drag and drop in the layers list; a group moves as a block.
  - Checks: app typecheck clean; studio, components and pages suites 57 files / 776+ tests pass; lint 0 errors.
  - Seen working in the browser (localhost:5211, signed out, nothing saved): text shadow; Ctrl+D, Ctrl+A, Ctrl+G, Ctrl+Shift+G, undo/redo; recovery banner after reload restores the design; four pictures with circle+shadow+outline, zoomed black-and-white hexagon, flipped star, feathered multiply oval; the exported PNG (540x540) matches the screen; frame shape and adjust controls write through; layer drag reorders; shortcuts sheet lists 21 rows.
  - Not checked: Replace picture with a real upload (needs sign-in and writes to production storage; covered by a unit test), phone layout of the new panel, Safari/Firefox.

### Stage 2 (12-20): built, committed, NOT deployed

- **Background removal**: the `remove-background` edge function uses fal.ai BiRefNet v2 (MIT weights) and the existing FAL_KEY. It only accepts the signed-in user's own uploads or Pexels pictures. It has rate limits and an idempotency key for each attempt. Each request is recorded in `studio_ai_operations` (migration 20261220210000). There are 3 free removals per rolling 24 hours (`BG_REMOVE_FREE_PER_DAY`). After that it uses the NOC action `create.ai.remove-background`, at a proposed price of 1 NOC and **disabled**, so paid removals are refused. The charge is made only after the result is stored. A failed removal charges nothing.
- **Editor**: choose "Product or object" or "Person", see progress, stop waiting, then preview before and after on a checkerboard and choose "Use it" or "Discard". The original picture is kept on the object, so "Restore the original picture" always works, and Undo works too.
- **Transparent PNG**: an export button that draws the page with the same renderer but leaves out the page colour, background picture, pattern and duotone.
- **Icon bank**: 1,435 Lucide icons (ISC licence, free to use commercially). The icon library loads only when the Icons panel opens. Search matches every typed word, 8 curated shelves show icons before you search, and Favourites and Recently used are kept in this browser. Each inserted icon is a new `icon` object that carries its own whitelisted vector shapes, with colour, line weight, solid fill, shadow, blend and flip.
- **Not live until**: the migration is applied by hand and recorded in the ledger, `remove-background` is deployed, and the site is deployed. Turning on paid removals is the founder's call (price, and the fal bill of roughly $0.01–0.02 per image).
- **Not checked**: a real background removal end to end (needs the function deployed and a signed-in upload); downloading a transparent PNG in the browser (the rendering is unit-tested; the download was not clicked).

### Background removal provider (12-20, after launch)

- On launch day the fal account ran out of balance ("User is locked. Exhausted balance"), so every removal failed.
- **Cloudflare Images is now the first choice.** The function calls the Worker `nowopen-bg-segment` (in `cloudflare/bg-segment`, deployed to the founder's Cloudflare account, at https://nowopen-bg-segment.bg-segment.workers.dev). The Worker runs Cloudflare Images `segment: "foreground"`, which is BiRefNet (MIT).
  - **Cost:** free for 5,000 unique transformations a month. Past that Cloudflare refuses with err 9422 and bills nothing.
  - **Locked down:** the Worker only works with the `x-segment-key` secret (Worker `SEGMENT_KEY` = Supabase `BG_SEGMENT_KEY`; the address is in `BG_SEGMENT_URL`), and only fetches from our storage host and images.pexels.com.
- **fal is the fallback**, used only when Cloudflare reports it is paused.
