# Motion templates

Customers use templates in **Template Studio** (`/motion/templates`):

1. Pick a template.
2. Change the words, colours and photo or logo.
3. Watch it play.
4. Download a video or a still image.

Everything runs in the browser and nothing is uploaded.

![The 15 templates](templates-contact-sheet.png)

## How it works

| Part | File |
|---|---|
| Drawing helpers: easing, text fitting, images, colours | `src/motion/engine.ts` |
| One file per template | `src/motion/templates/*.ts` |
| The template bank, and `templatesFor(deliverableId)` | `src/motion/templates/index.ts` |
| Playback, video recording, PNG still, download | `src/motion/player.ts` |
| Gallery and editor | `src/pages/MotionStudio.tsx` |

**Templates are pure drawing functions.** `render({ ctx, w, h, t, d, v, img })` paints one moment `t` (in seconds) using the field values `v`.
- The same function drives the gallery thumbnail, the live preview, the timeline scrubber and the export.
- Every frame can be reproduced exactly.
- Randomness must use `rng(seed)`.

**Export:**
- Export uses `canvas.captureStream()` with `MediaRecorder`. It runs in real time: a 10-second template takes about 10 seconds, and the tab must stay visible.
- Format: MP4 (H.264) where the browser can record it (recent Chrome, Edge, Safari), otherwise WebM (Firefox).
- No audio.
- No transparent video. The name strap renders on green for keying, or on black.

## Adding a template

1. Copy a template file of the same shape from `src/motion/templates/`.
2. Give it a new `id`, a `deliverableId` (and optional `alsoFits`) from the catalogue, and a `specId` whose size it matches.
3. Write the fields:
   - Every field except images needs a `default`.
   - Keep text inside the safe zone: for 9:16, leave about 250 px clear at the top and bottom.
   - Fit text with `fitSize` / `fitWrapped` so long words never overflow.
4. Register it in `src/motion/templates/index.ts`.
5. Render the thumbnails: `npm run motion:thumbs` (needs Playwright).
6. Validate it and regenerate the seed and docs: `npm run motion:build`.
   - The build fails if the deliverable or spec doesn't exist, the size doesn't match the spec, the length is outside the spec's range, or a loop is required but missing.
7. Apply the regenerated seed migration.

## Review and publishing

The seed adds every template to `motion_templates` as `in_review`, with:
- its live preview (`/motion/templates/<id>`)
- its thumbnail (`/motion/thumbs/<id>.jpg`)

In **Admin → Motion Bible → Templates**, a reviewer opens the template, works through the checklist and enters a quality score.

`Publish` needs a score of 85 or more. The database enforces this (`motion_templates_publishable`).

Re-running the seed refreshes the metadata from code, but never changes `status` or `quality_score`.

Templates are usable in Template Studio whatever their review status. The status records the quality check for the template bank and the coverage report.

## What it is not

Template Studio is fill-in-the-blanks. It has no timeline, keyframes, multiple scenes, audio or server rendering. Those belong to a full video editor, which this codebase does not contain.
