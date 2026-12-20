# Acceptance checklist

Run this before templates reach customers in NowOpen Create. Record results in the PR: pass, fail with a note, or not applicable with the reason.

## Per template

Work through `CATALOGUE.md`; every template, every size.

- [ ] It appears in the browser with the right thumbnail for the project size.
- [ ] It drops onto the timeline at the right length; the length select offers exactly the manifest's `durations`.
- [ ] **Preview with no media:** moving light appears where footage goes, and the business name appears where the logo goes. No errors in the console.
- [ ] **Preview with media:** clips play in their slots. Multi-clip templates start each clip when its turn comes (`clip-montage`, `company-profile-video`, `how-it-works-video`).
- [ ] **Scrubbing:** frames match playback, with no flashes of the placeholder.
- [ ] **Longest text:** fill each text field to its `maxLength`. Nothing overflows the frame or overlaps other text.
- [ ] **Colours:** a very light and a very dark brand colour both keep text readable.
- [ ] **Vertical sizes:** nothing important sits in the bottom ~420 px or the right ~120 px.
- [ ] **Export:**
  - It has the size, fps and length from `outputOf()`.
  - It looks the same as the preview at 3 points: start, middle, end.
- [ ] **Sound:**
  - "Keep clip sound" or "Sound from clip N" exports that clip's sound only.
  - "Silent" exports no audio track, or a silent one.
- [ ] **Scene:** with the scene boxes drawn over the preview (`layersAt`), at the poster time and the end, each box sits on the text or media it names. Clicking it focuses the right field or slot.
- [ ] **Save and reopen** the project: identical values, media and timing.

## Platform

- [ ] **Visibility:**
  - Customers see only templates with `motion_templates.status = 'published'`, read through RLS with the user's session.
  - Admins see all of them.
- [ ] **No privileged credentials:** search the client bundle for the service role key and any other privileged secret.
- [ ] **Counts** shown to users come from the database or the manifest, not hard-coded numbers.
- [ ] **Export formats** offered are exactly those the pipeline produces. Try each one.
- [ ] **Catalogue honesty:**
  - No template, category or deliverable is shown that isn't in the kit or catalogue.
  - Static print deliverables aren't offered as motion.
- [ ] **Media stays private:** customer media isn't uploaded anywhere new, beyond what Create already does with the user's consent.
- [ ] **Browsers:** the Chromium, Firefox and Safari versions Create supports. MP4 (H.264) clips play in all of them; WebM and MOV depend on the browser.
- [ ] **Performance:** a 1080p template previews smoothly on a mid-range laptop. On a phone, preview at reduced resolution, for example a quarter-size canvas, as the inspector example does.

## Regression

- [ ] `npx tsc -p <kit>/tsconfig.json` passes.
- [ ] `demo/index.html` plays every template with no console errors.
