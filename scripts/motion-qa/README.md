# Motion templates QA

Scores every motion template against the parts of the kit's acceptance list
(`src/vendor/motion-templates/QA.md`) that a machine can measure. The
database will not publish a template scoring under 85.

| Check | Points | What fails it |
|---|---|---|
| renders | 30, and gates | an exception at any frame (at the template fps), or a blank poster frame (score 0) |
| determ | 10 | the poster frame changes after other frames are drawn |
| valid | 10 | the defaults fail `validateInstance` |
| inFrame | 15 | default text outside the frame at the poster moment |
| longest | 15 | text filled to `maxLength` leaves the frame or overlaps other text |
| safeZone | 10 | vertical sizes: field text in the bottom ~420 px or right ~120 px (platform buttons) |
| colours | 10 | a very light (#F7F7F7) or very dark (#111111) brand colour makes text hard to read (contrast < 2) |

A template's score is its lowest size's score. Layout checks use only scene
boxes that have visible text in the rendered frame. Taste, real footage,
sound and browser support are not scored here; they are for people.

Run (needs playwright-core and Chrome; set PLAYWRIGHT_CORE to its path if not installed here):

    npx esbuild scripts/motion-qa/harness.ts --bundle --format=iife --target=chrome120 --outfile=<dir>/harness.js
    cp scripts/motion-qa/run.cjs scripts/motion-qa/media.cjs <dir>/
    node <dir>/run.cjs src/vendor/motion-templates/manifest/catalogue.json <dir>   # writes <dir>/qa.json
    node <dir>/media.cjs   # thumbnails (WebP) and previews (MP4) of passing templates, into <dir>/out

`look.ts` is a debug view: one template with the scene boxes and safe zone drawn on.
