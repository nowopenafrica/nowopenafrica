# Working with the NowOpen motion template kit

You are adding NowOpen's motion and video templates to **NowOpen Create**, a video editor. This folder is the kit. Read these files in this order:

1. `README.md`
2. `ONBOARDING.md`
3. `INTEGRATION.md`

Use `CATALOGUE.md` and `manifest/templates.json` for template details.

## Ground rules

These rules come from the product owner. They apply to every change.

**Data and security:**
- Use Supabase RLS and the editor's existing access-control patterns. Never expose privileged service credentials, such as the service role key, to client-side code.
- Use real database counts, never estimates. If you show how many templates exist or are published, count rows. Do not hard-code a number.

**Catalogue honesty:**
- Do not invent creative categories, deliverables or templates that are not in the kit or the catalogue.
- Only expose output formats that the editor's rendering and export pipeline actually supports. Check what it can encode before offering MP4, WebM, GIF, MOV or anything else.
- Do not invent universal outdoor advertising (billboard) specifications. Screen owners set those per job.
- Do not automatically classify a static print deliverable as motion content.

## How the kit works

- **The kit is generated:**
  - Do not hand-edit `src/`, `manifest/`, `thumbs/` or `demo/` in place if you can avoid it. Fix the template in `nowopenafrica/src/motion` and run `npm run motion:kit`.
  - If you must patch inside NowOpen Create, record the change in a `KIT_CHANGES.md` file so it can be ported back.
- **Templates are code, not layer documents:**
  - Each template is a pure `render()` function. Don't try to "convert" one into the editor's own text and shape layers.
  - Treat a placed template as one timeline item with an inspector. `INTEGRATION.md` describes it.
- **Template status lives in the database:**
  - Templates are customer-visible only when their row in `motion_templates` has `status = 'published'`.
  - The public RLS policy already limits reads to published rows. Admins see everything through `is_admin()`.
  - Gate the customer-facing template browser on that status, read with the user's session, not with a service key. The code in the kit is the same for every status.
- **Customer media stays the customer's:**
  - Clips and photos come from the editor's media library, referenced by asset ID.
  - Templates add no stock footage and no music. The only sound is the customer's own clip sound, chosen by the template's `sound` field.
- **Keep the safe zones:**
  - Vertical 9:16 layouts keep text out of the bottom ~420 px and the right ~120 px, where Reels and TikTok draw their buttons.
  - Do not move template text into those areas.

## Checks to run after any change

```bash
npx tsc -p tsconfig.json
```

Then:
- Open `demo/index.html` and check every template plays with no console errors.
- Work through `QA.md` for anything that reaches customers.
