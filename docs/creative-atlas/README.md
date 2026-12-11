# NowOpen Creative Atlas

The classification and request-intelligence system for NowOpen Create: every creative request is placed at
**family → category → subcategory → creative type → variation**, and each type carries its specifications,
request form, design intelligence, applications, synonyms, examples and routes to fulfilment.

Founder brief: "NowOpen Create — Master Creative Taxonomy & Intelligence Architecture" (2026-12-11).
Branch `creative-atlas` (worktree `Latest Web UI Updates/nowopen-atlas`), cut from production `370acb4`.

**Status 2026-12-11: Phases 1–4 built and tested; migration and seed live (ledger recorded). Phase 6 customer screens at `/media/atlas` deployed 2026-12-11. Phase 7 admin at `/admin/atlas` built, not yet deployed.**

---

## 1. Phase 1 audit: what Create already had

Create already classified work in **five separate systems** plus two size registries. None was a customer's full mental model, and they disagree with each other:

| System | File | What it is | Size |
|---|---|---|---|
| Deliverable categories | `src/lib/design/deliverables.ts` | Which layout belongs to which deliverable (7 categories, hand-written map) | 130 layouts |
| Catalogue taxonomy A–H | `src/lib/create/catalogueTaxonomy.ts` | Founder categories A–H and 40 subcategories; says it "retires in Phase 5" of the CI programme | 8 / 40 |
| Customer cards | `src/lib/create/createCategories.ts` | "What are you creating today?" 13 cards mapping to templates + services | 13 |
| Needs | `src/lib/create/needs.ts` | Nine need tiles | 9 |
| Service catalogue | `public.service_categories` / `public.services` | Priced services (9 categories) | live DB |
| Design formats | `src/lib/design/formats.ts` | Canvas + physical size + bleed per format (`verifiedAt` empty everywhere) | 31 |
| Studio presets | `src/lib/studio/formats.ts` | Editor page-size presets | 41 |

Other relevant facts found:
- `create/intent.ts` is a deterministic sentence reader (no LLM) that routes to templates; the CI spec of 2026-11-15 showed it loses industry and context ("launch" read as an event, "label" read as product label).
- `design_templates` (uploaded templates) is invisible in the gallery unless classified; classification is the hand-written DELIVERABLES map.
- Outdoor, packaging, video, photography, UI/UX and audio had **no** structured classification at all; `createCategories` says so honestly ("no outdoor layouts exist").
- No dimensions in the existing registries are verified against a source.
- RLS pattern: `is_admin()` for staff writes; the service catalogue uses `is_orderable` to decide what can be bought.

**Conclusion:** the Atlas must not be a sixth list. It is the spine: each type links back to the existing keys (`legacy.catalogueSubcategory`, `legacy.createCategory`, spec `designFormat`, spec `studioPreset`), so the existing catalogue keeps resolving while the older systems retire one by one.

## 2. What was built (this branch)

| Piece | Where | Brief § |
|---|---|---|
| Data model | `src/lib/atlas/types.ts` | 4 |
| Master data, 15 families A–O | `src/lib/atlas/data/*.ts` | 2, 7, 17 |
| Assembly + inheritance + indexes | `src/lib/atlas/atlas.ts` | 1 |
| Request field library + 19 packs | `src/lib/atlas/fields.ts` | 9 |
| Dynamic form + validation | `src/lib/atlas/form.ts` | 9 |
| Industries (context, not types) | `src/lib/atlas/industries.ts` | 7 |
| Classifier, ambiguity, packages, search | `src/lib/atlas/classify.ts` | 6, 11, 14 |
| Deliverable ↔ service pairs | `src/lib/atlas/services.ts` | founder rec. 2 |
| Quality rules + health report | `src/lib/atlas/validate.ts` | 15, founder rec. 5 |
| Exports: JSON, CSV, seed SQL | `src/lib/atlas/exportData.ts`, `scripts/atlas/export-atlas.ts` → `docs/creative-atlas/data/`, `supabase/seed/creative_atlas_seed.sql` | 20 |
| Database schema + RLS | `supabase/migrations/20261211100000_creative_atlas.sql` | 12, 13 |
| Tests (43) | `src/lib/atlas/*.test.ts` | 18 |

### Size of the catalogue

| Families | Categories | Subcategories | Creative types | Variations | Spec presets | Request examples |
|---|---|---|---|---|---|---|
| 15 | 68 | 100 | 424 | 200 | 536 | 611 |

Every published type passes the minimum standard (description, application, synonyms, examples, request fields, specification or an explicit spec rule, creation route). Nothing was padded: variations exist only where the spec, production or use really differs.

## 3. Decisions worth knowing

1. **Product vs application (founder rec. 1).** A banner is not one product: website hero banner, YouTube channel art, flex banner, roll-up, lamppost banner, event backdrop and step-and-repeat are separate types with separate specs. The classifier asks "screen or printed/installed?" for a bare "banner".
2. **Industry is context, never a type (§7, §19.2).** "Restaurant flyer" = Flyer + industry `hospitality`. 19 industries with trigger words.
3. **One home per product.** Where the brief listed a thing twice (e.g. annual reports under Print and Publishing, clothing tags under Packaging and Merch, product mock-ups under Packaging and 3D, event recap under two video categories), it lives once and the other place links via `related`. Digital documents (decks, profiles, proposals) live in L. Publishing; vehicle and keke branding in E. Spaces.
4. **Deliverable vs service (founder rec. 2).** `modes` separates template / design editor / video editor / custom / production; `SERVICE_PAIRS` names the 20 core pairs (card artwork ↔ printing, billboard artwork ↔ production and installation, logo ↔ brand identity, social graphics ↔ monthly management…).
5. **Honest specifications (§5).** Every preset has a status: `iso-standard` (ISO 216/269/7810, named), `platform-common`, `industry-common`, `market-common` or `supplier`. Outdoor sizes (Lagos 40×20 ft, lamppost, unipole, LED) are `market-common` + `confirmWithSupplier`, and the database refuses a market size without that flag. `verifiedAt` is empty everywhere: **no size has been checked against its source yet**, and the database refuses a verified date without a source.
6. **Never mix print and digital specs (§19.3).** The validator and a CHECK constraint refuse pixels with CMYK and physical units on screen products.
7. **Inheritance.** Family → category → type; nearest value wins, but notes, fields and required fields accumulate. Keeps the data compact without filling irrelevant fields with fake defaults.
8. **Spec rule instead of fake sizes.** Kits and systems (`per-component`: social media kit, broadcast package, campaign adaptations) and brief-sized work (`per-brief`: illustration, UX) declare why they have no size.
9. **The classifier can only answer with a real type.** Deterministic (like `intent.ts`): names, synonyms, examples, industry context, "animated" modifier, purpose clause after "for" counts half. It returns `matched`, `ambiguous` (with one question and up to 8 options, one per subcategory), `package` (a suggested set, never an order: "restaurant opening on the streets and online" → opening campaign with post, flyer, banner, reel) or `unmatched` (to be logged as a search miss, never guessed).
10. **AI governance (§11, §12).** AI may only write to `creative_atlas_suggestions`; admins approve. The seed only inserts missing rows (`ON CONFLICT DO NOTHING`), so re-seeding never overwrites an admin edit.
11. **Database shape (§13).** One adjacency table for all five levels instead of five near-identical tables; specs, examples, relations, fields, packs, service pairs, suggestions, search misses, versions and audit around it. `design_templates.atlas_type_key` is nullable, so existing templates are untouched.

## 4. Verification done

- `npx vitest run src/lib/atlas`: 43 tests, all pass. They cover integrity (unique slugs, every related/industry/field/pack/service key resolves), completeness, every legacy key exists in the real registries and every one of the 40 existing catalogue subcategories maps onto an Atlas type, the brief's nine example requests plus ten new phrasings, ambiguity, packages, unmatched, search, forms, service pairs, and that the committed export files match the data.
- `tsc` app typecheck clean; eslint clean on `src/lib/atlas`; `check-all` 14 guards pass (incl. migrations re-runnable).
- **Migration and seed executed in a throwaway local Postgres 17 container** (with stubs for `auth.uid()`, `users`, `is_admin()`, `design_templates`): both run twice with no error and no change on the second run; row counts equal the master data. RLS tested as real `anon` / user / admin roles: anon sees only published rows and their specs; anon and users cannot write; spoofed and anonymous search-miss writes refused; admin edits are audited; level guard, spec CHECKs and the template FK refuse bad data. This was not the Supabase stack: it shows the SQL is valid and the policies behave, not that the live project matches.

## 5. Not done, and why

| Item | Status |
|---|---|
| Apply migration + seed to Supabase | Done 2026-12-11 with founder approval: 1,107 nodes, 536 specs, 611 examples live; anon reads published rows, all anon writes refused (checked over REST); ledger `20261211100000`. |
| Phase 5: template mapping | Code layouts: mapped through `legacy.catalogueSubcategory` plus a canvas check (`routes.ts`). Uploaded templates: linked one by one in the admin Templates tab (`design_templates.atlas_type_key`), with types that fit the canvas suggested first. None of the 71 uploads is linked yet. |
| Phase 6: discovery UI | Built 2026-12-11 at `/media/atlas` (`src/pages/CreativeAtlas.tsx`, `src/lib/atlas/routes.ts`): search with autocomplete, request reading (matched / one question / suggested set / unmatched), family → category → type, and steps 4–7 on the type page. The tree, specs, questions and classifier ship in code; publishing state and wording (name, description, synonyms) are read from the tables on each page load and applied on top (`src/lib/atlas/live.ts`), falling back to the bundle if the read fails. The request ends as a brief to copy; nothing is sent or stored. Templates are matched by subcategory AND canvas (a template whose canvas is not one of the type's sizes is left out). Unmatched requests from signed-in people are written to `creative_atlas_search_misses`. |
| Phase 7: admin manager | Built at `/admin/atlas` (admins only; `src/pages/AdminAtlas.tsx`, `src/lib/atlas/admin.ts`, `health.ts`). Health from the live tables (levels, statuses, types below standard, duplicate names, unlinked templates, unplaced searches, waiting suggestions; request and popularity counts shown as "Not measured" because nothing records them). Edit name, description, synonyms and status; CSV export, and CSV import that previews then updates existing rows only. Review suggestions (approval records the decision; it does not create a type). Link uploaded templates. **Not built:** adding, moving or deleting nodes, and editing specs or questions in the admin: those still change in `src/lib/atlas/data` and reach the tables via the seed. |
| Submitting an Atlas request | Not built: no table holds requests yet. Today the brief is copied and taken to `/media/services`. |
| Verifying platform sizes against official pages | Not done; every `verifiedAt` is empty on purpose. |
| AI ranking layer | Not built. If added, it must choose from `classify().candidates` and write new ideas only to suggestions. |

## 6. Working with the data

```
# after editing anything in src/lib/atlas
npx vite-node scripts/atlas/export-atlas.ts
npx vitest run src/lib/atlas
```

Add a type: put a `t(...)` in the right subcategory file with name, aka, description, uses, industries, examples, specs (or a spec rule) and related slugs; the tests tell you what is missing.
