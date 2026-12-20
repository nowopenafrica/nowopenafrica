# First message for a Claude Code session in NowOpen Create

Copy the text below into Claude Code, opened in the NowOpen Create repository, after copying this kit into it. Change the path if you put the kit somewhere else.

---

I've copied NowOpen's motion template kit into `packages/motion-templates/`. Please onboard these templates into our video editor.

1. Read `packages/motion-templates/CLAUDE.md`, then `README.md`, `ONBOARDING.md` and `INTEGRATION.md` in that folder. Follow the ground rules in `CLAUDE.md`:
   - Supabase RLS, and no service credentials in client code.
   - Real counts, never estimates.
   - Only export formats our pipeline actually supports.
   - No invented categories, templates or outdoor specs.
   - Static print is not motion.
2. Do step 1 of `ONBOARDING.md` first:
   - Map how our editor stores timelines, renders the preview, exports, loads media and talks to Supabase.
   - Write the findings to `docs/motion-templates-integration.md`, with a proposed design for the `motion-template` timeline item.
   - Show me that before changing code.
3. Then work through the suggested order in `ONBOARDING.md`, starting with one single-clip template (`video-promo-ad`) end to end: preview, inspector, export.
4. Add on-canvas selection and layer tracks from the scene files (`SCENES.md`, `ONBOARDING.md` §4b). The pixels still come from the template code.
5. Check your work against `QA.md`, and tell me what passed, what failed and what you couldn't test.

Don't edit the kit's generated files. If a template needs a fix, write it down in `packages/motion-templates/KIT_CHANGES.md` so it can be made at the source.

---

## Updating the kit later

1. In the nowopenafrica repo, run `npm run motion:kit -- --zip`.
2. Copy `exports/nowopen-create-kit/` over the old folder.
3. Ask Claude Code to:
   - compare `manifest/templates.json` with the previous version
   - list added, removed and changed templates, fields and sizes
   - update any saved-project migrations (`parseInstance` already fills in new fields)
   - rerun `QA.md` for the changed templates.
