# Design Studio 2.0: audit, what changed, what is left (2026-12-26)

Branch `design-studio-2`, cut from `817b7a4`, merged with `d78898c` and LIVE at `99bc01e` (index-fUZlJXbm) on 2026-12-26. No migration, no server change, no new dependency.

## Kept, and why

The engine stays: a `DesignDocument` in `design_projects`, drawn by one component (`DesignSurface`) on screen and in every export. It already stored separate objects; what was missing was the editor round it. `SCHEMA_VERSION` is still 2 and every new field is optional, so old designs open unchanged.

## Faults found in the old editor

| Fault | Now |
|---|---|
| Hiding or locking a group did nothing; its members could not be reached | Groups nest, open with a double-click, and pass on hide, lock and opacity |
| One drag of a slider made about 10 undo steps | One change, one step |
| "Saved" was shown even when something changed during the save | Stays "unsaved" until that change is saved too |
| Two saves at once could look like a conflict with another tab | Saves queue |
| An imported file could save over the design that was open | An import is a new design |
| SVG import lost curves and paths | Paths, groups, transforms and gradients come in as editable vectors |
| No list of saved designs, no version history, only PNG and picture PDF | All added |

## Map

- `src/pages/StudioEditor.tsx`: the open document (load, history, save, recovery, imports, commands).
- `src/components/studio/editor/`: `Stage` (zoom, pan, rulers), `LayersPanel`, `Inspector`, `Panels`, `WorkPanels` (assistant, brand, designs), `Dialogs`, `runExport`, `Menu`, `PagesBar`, `Preview`, `pieces`.
- `src/lib/studio/`: `hierarchy` and `groups` (the tree), `vectors` and `vectorPath`, `paint`, `appearance` (masks, filters), `assistant` (rules, no AI model), `designVersions` (IndexedDB), `exportSvg`, `copyObjects`.
- A selection is always leaf ids plus an open group (`scope`); `unitsOf` says it as whole things. Every edit goes through `mutate`, which records one undo step.
- `AppearancePanel` and `PromptComposer` were replaced by the inspector and assistant, and removed.

## Tested

Browser, signed out: typing, groups, masks, icons, drawing, SVG import, assistant, versions, two pages, recovery after a refresh, PNG / JPG / WebP / PDF / see-through PNG at 2x / SVG, desktop, tablet, phone. 800 objects on a page: 0.1 to 0.2 s for a change.
Automated: `src/test/designStudioSave.smoke.test.tsx` runs the whole page against a stand-in database (save, reopen, edit one member of a group, save again).
Browser, signed in, against the real database: save, autosave, reopen, photo upload, background removal (a free one), restore the original, replace a photo with its mask and filter kept, align, even gaps, copy a design, delete the copy. PNG and PDF of the reopened design match the page.
Not tested: Safari; Firefox; a real phone; a paid background removal; PDF import in this preview (the linked `node_modules` stops the dev server giving the worker's address; the production build does give it).

## Not built

- Version history is kept in the browser it was made in, not in the account. Needs a table and a migration.
- AI picture work (generate, extend, erase). Needs a provider with credit, a price, and server-side charging.
- NOC prices inside the editor and their admin screen. Only the existing Premium download is charged, through the same gate as before.
- An illustrations library, and admin uploads for one. Needs licensed artwork.
- A public link to a design. Sharing hands over a file.
- Feathered or inverted masks combined with rotation, and curved or highlighted words, are not written to SVG; the dialog says so and offers PNG or PDF.
- PDF pages are pictures at true print size, not live text.
