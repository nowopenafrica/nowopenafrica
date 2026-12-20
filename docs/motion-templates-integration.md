# Motion templates in NowOpen Create

Written 2026-12-20 on branch `motion-templates` (off production `0d2be0a`).

## Where it came from

The templates are the NowOpen motion template kit, built from `nowopenafrica/nowopenafrica` branch `claude/motion-graphics-bible`, commit `d3c61b5` (see `src/vendor/motion-templates/VERSION.json`). Counted from the kit: 401 motion templates in 45 groups, 54 of them use the customer's video.

That branch was started from the repository's first commit, not from production, so it is never merged here. Only the kit comes across.

## What is in this repo

| Path | What |
|---|---|
| `src/vendor/motion-templates/src/` | The kit's template code, unchanged. Generated: fix templates at the source and regenerate the kit. |
| `src/vendor/motion-templates/*.md`, `VERSION.json` | The kit's docs and version. |
| `src/vendor/motion-templates/manifest/catalogue.json` | Slim list for the Create page (id, name, group, sizes, lengths). Written by `scripts/motion-kit-catalogue.mjs`. |
| `src/vendor/motion-templates/manifest/specs.json` | The kit's output spec presets. |
| `src/lib/create/motionTemplates.ts` | Catalogue loading, groups, filters, and who may see what. |
| `src/lib/create/motionKit.ts` | Loads the template code on demand. Nothing imports it statically. |
| `src/components/create/MotionTemplatesSection.tsx` | The "Video templates" section on `/media`. |
| `src/components/create/MotionTemplatePreview.tsx` | Plays one template live, with its words, colours, size and length editable. |
| `supabase/migrations/20261220120000_motion_templates.sql` | The `motion_templates` table and its RLS. |
| `supabase/migrations/20261220130000_seed_motion_templates.sql` | One draft row per template (generated). |

Left out on purpose: `thumbs/` (44 MB), `scenes/` (18 MB), `sheets/`, `demo/`, `examples/` and the full manifest. Cards are drawn by the template code at each template's poster moment, so there are no screenshots to keep in step. Scenes come in with click-to-edit (kit ONBOARDING §6).

The kit's generated files are excluded from ESLint (two style warnings in `sceneTrace.ts`); they pass `tsc` under the app's strict settings. No kit file has been edited, so there is no `KIT_CHANGES.md` yet.

## Who sees what

- Customers see a template only when its `motion_templates` row is `published`. The page reads with the visitor's own session; RLS returns published rows to everyone and all rows to `is_admin()`.
- Admins see every non-archived row, with its status on the card, and a note saying how many customers cannot see.
- If the table is missing, production shows nothing. A development build shows the whole catalogue, each card marked "Not in the database yet".
- Publishing is blocked by a database check until a row has `preview_url`, `thumbnail_url`, `source_document` and `quality_score >= 85` (kept from the kit's schema).
- Counts on the page are counted from the rows returned, never written down.

## The video editor today (`/media/video`)

- Storage: a `VideoDocument` (`src/lib/studio/videoDocument.ts`) in `design_projects` (`kind = 'video'`), version-checked saves.
- Clip types: `media`, `text`, `audio`, `motion-scene` (the older Motion Studio storyboard). Tracks: video, overlay, text, audio.
- Preview: Canvas 2D (`videoCompositor.ts`).
- Export: in the browser (`videoExport.ts`): MP4 and WebM (WebCodecs or MediaRecorder), GIF and PNG. Nothing is uploaded.
- Media: Supabase storage bucket `STUDIO_BUCKET`, referenced by path.

## A template on the timeline (built 2026-12-20)

- **Clip type** `motion-template` (`src/lib/studio/videoDocument.ts`): `{ instance: TemplateInstance, inMs, volume? }`, video tracks only. `instance.media` maps slots to asset ids in `doc.assets`; reading a project refuses a slot pointing at a missing asset or a sound file, and a clip running past its template's length.
- **Time** is `inMs + local`: trimming the start and splitting move `inMs`, as for footage, so the animation carries on rather than restarting. The end can never be dragged past the template's length (it is never stretched). The inspector's "Template length" picks one of the template's own lengths.
- **Drawing** (`src/lib/studio/motionTemplateClip.ts`, called from `videoCompositor.ts`): `renderInstance`, letterboxed when the project's shape differs from the template's. The same painter serves the preview and the export. The template code loads on demand (`ensureMotionKit`); until then a clip draws "Loading template…".
- **Footage** in slots is seeked with `clipSourceTime` (held at its start point while a montage waits for its turn); only the slot named by the template's `sound` field is heard, at the clip's volume, in preview and in the export mix.
- **Inspector**: Template tab (length, every field from `describeTemplate`, with the kit's own warnings), Photos & clips tab (each slot picks a photo or clip already in the project; start point; sound volume), Transitions.
- **Entry**: "Use this template" in the Create page preview stores the template, size, length and typed words in sessionStorage (`nowopen_motion_template_start`, 30 minutes) and opens `/media/video?template=<id>&size=<key>`. Video Studio makes a project of the template's own size and frame rate with the template as one clip, and saves it straight away for a signed-in user. Files picked in the Create preview are not carried over (they never left the device).
- **Export**: the existing `videoExport.ts` (MP4, WebM, GIF, PNG, PNG frames). Checked 2026-12-20: a 2-second MP4 cut from 4 s into `video-promo-ad` matched the editor's frame exactly.

Not done: click-to-edit and layer tracks from `scenes/` (ONBOARDING §6); template sound that loops a clip shorter than its part (the export mix plays the source once).
