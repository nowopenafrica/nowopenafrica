# NowOpen Spotlight Studio — design

Date: 2026-11-20 · Status: draft for founder approval
Code base: `Latest Web UI Updates\nowopen-live` (production = `5d41892`, branch `release/2026-11-18-video`).

## 1. Intent

NowOpen makes branded "business spotlight" features by hand today. Spotlight Studio lets an admin type an Instagram handle and get, in minutes, an accurate, on-brand, editable feature in every format. The admin reviews it and sends it to the existing Brand Social approval queue.

Why: the manual process can't make hundreds of these. Each spotlight drives traffic to a business's NowOpen profile and gives unclaimed businesses a reason to claim. It is an acquisition loop as much as a design tool.

## 2. Goals, non-goals, anti-goals

**Goals (v1)**
- Handle (or profile URL) in → facts gathered with a source for each → AI copy written from those facts only → a laid-out Brand Spotlight in 6 outputs.
- The 6 outputs: PNG portrait 1080×1350, PNG square 1080×1080, PNG story 1080×1920, PNG landscape 1920×1080, PDF A4, MP4 (10 / 15 / 30 s, matching the chosen format's size).
- Uses the business's own photos and video, and they can be replaced at any time.
- Every field can be edited, and every copy section can be regenerated on its own.
- Saved projects with status, history, search and duplicate detection.
- A quality score before approval.
- "Send to Brand Social" creates an in-review post. Nothing publishes without the existing approval.

**Non-goals (v1, later phases)**: the other 9 templates, CSV batch generation, performance analytics, 60 s video, background music, a user-built template editor.

**Anti-goals (a failure even if it works)**
- An invented fact: an address, phone, service, price or claim with no source.
- One business's details or media showing up in another's spotlight.
- Downloading or re-hosting Instagram post or Reel media (Meta Platform Terms; the URLs also expire in days).
- Publishing anything automatically.
- Touching production while building: no deploy and no live migration without the founder's word.

## 3. Constraints (measured, not assumed)

- **Instagram** (`_shared/discovery/instagram.ts`, `business_discovery`, working System User token): lookup by username only. It returns name, bio, website, followers, media count, profile picture and 12 posts (captions and permalinks). It returns **no phone, address or hours**; those come from the website or from the admin. The profile picture can become the logo only through the existing `instagram-logo` function, which copies the bytes. Post media is never copied.
- **Website**: `extract-page` reads one page (JSON-LD and meta), honours robots.txt, refuses social hosts and has an SSRF guard. Reuse its parser through `_shared`; don't write a crawler.
- **AI**: `_shared/llm.ts` → `runAgent`. The default is Groq's free tier (reasoning model: use maxTokens ≥ 2,400; about 3–4 calls a minute, shared with the chatbot). Anthropic has no credit. The tool must still work when AI is unavailable (see §6).
- **Export**: `html-to-image` + `jsPDF` (Studio's `downloadNodePng` / `exportDesign.ts`, capped at 4096 px), and `videoExport.ts` (mp4-muxer, WebCodecs) for MP4. `qrcode` is installed.
- **Auth**: staff-only. The functions resolve the user with `auth.getUser()` and check `is_staff()`, because `verify_jwt` also accepts the anon key. RLS uses `is_staff()`.
- **DB**: one shared Supabase project for dev and production. Migrations are applied by hand and recorded in the ledger. Run `npm run check:drift` before and after.
- **Repo rules** that apply: dates via `src/lib/dates.ts`; supabase calls must not drop `error` (build guard `query-errors`); no `.select()` after an anon insert; no `fetch()` of `blob:` URLs; page through results with `.range()`.

## 4. Approaches

- **A. A template inside the existing Studio editor.** Least new code, but each format becomes a separate free-form design. Regenerating one section, quality checks and batches all break down, and the formats drift apart.
- **B. A dedicated Spotlight workspace (chosen by the founder, 2026-11-20).** Structured fields are the source of truth. Each format is a purpose-built layout drawn from those fields, so a headline change updates all six outputs. "Open in Studio" turns one format into an ordinary design project for one-off free-form edits; after that it is a separate copy.
- **C. A new standalone design tool.** It would duplicate the editor, the exporters and the storage. Rejected.

## 5. Data model (new migration, staff-only RLS)

`spotlight_projects`
- `id`, `business_id` (→ `businesses`, nullable), `instagram_handle` (normalised with `normalizeHandle`), `website_url`
- `status`: `researching | draft | needs_review | approved | exported | sent | archived`
- `template_key` (v1: `brand_spotlight`)
- `facts jsonb`: map of fact key → `{ value, source: 'instagram'|'website'|'listing'|'admin', source_url, confirmed: bool }`. Keys: name, category, city, address, phone, email, whatsapp, website, instagram, hours, services[], products[], bio.
- `copy jsonb`: per section `{ options: string[], chosen: int, edited?: string, generated_by: 'ai'|'rules'|'admin' }`. Sections: headline (5 options), dek, intro (3), about, offer (list), question, cta.
- `media jsonb`: list of `{ id, role: 'hero'|'gallery'|'video'|'logo', storage_path | url, kind, width, height, duration_ms, focal_x, focal_y, provenance: 'listing'|'business_supplied'|'direct_url'|'instagram_logo_copy', note, added_by, added_at }`, plus `reel_url` (link only).
- `design jsonb`: accent override, headline face, issue number, show_claim_cta, per-format overrides.
- `quality jsonb` (last score and its failures), `version int` (optimistic concurrency, same pattern as `save_design_project`), `created_by`, `created_at`, `updated_at`.

`spotlight_exports`: `project_id`, `format`, `storage_path`, `bytes`, `created_by`, `created_at`.
`spotlight_events`: audit (project_id, actor, action, detail jsonb, at).

Storage: the `business-images` bucket under `spotlight/<project_id>/…`.

## 6. Pipeline

1. **Research**: edge function `spotlight-research` (staff). It runs the Instagram lookup, reads the bio website if there is one (via the shared extract-page parser), reads captions with the existing `readCaptions` (phones, emails, wa.me links, marked service lists) and matches an existing business by `social_links->>instagram` and website domain. It returns facts with sources. Facts from captions start **unconfirmed**, the same rule as the extractor. If a business is matched, its listing fields come in as `source: 'listing'`. It shows a duplicate warning when another spotlight exists for the same business or handle.
2. **Verify**: the admin sees each fact with its source badge, ticks or edits it and adds missing details. Only **confirmed** facts go to the writer.
3. **Write**: edge function `spotlight-write` (staff), `runAgent` with JSON output. The input is this project's confirmed facts only; the call is stateless, so nothing carries over from other projects. It takes `section` to regenerate one section. After generation, server-side guards check that:
   - every service or offer named is in the facts (otherwise it is dropped)
   - any phone, email, URL or handle in the copy matches a fact exactly (otherwise it is stripped)
   - the business name appears in the headline or intro
   - no sentence repeats across sections

   **Without AI**, a deterministic rules writer builds plain copy from the facts (e.g. "{name} — {category} in {city}"), marked `generated_by: 'rules'`, so the tool never dead-ends.
4. **Media**: the hero image is picked automatically from the listing's own stored gallery photos (not embed rows) when there are any. The admin can upload images or video, paste a direct MP4/WebM link (imported through the existing `video-studio-import` path so export isn't blocked by CORS) or paste a Reel URL (stored as a link, shown as a QR code and "Watch on Instagram"). Uploading requires ticking "This is the business's own media and we have their OK", and a provenance note is kept. Replace, reorder, set a focal point, pick the video's poster frame.
5. **Lay out**: the live preview renders all formats from the fields (§7).
6. **Check**: quality score (§8).
7. **Approve → export → send**: the exports are stored. "Send to Brand Social" creates `brand_social_content` (in_review) with FB and IG variants carrying the exported media and a caption written in the house voice (nowopen-style). Approval and publishing stay in Brand Social.

Status moves: researching → draft (copy exists) → needs_review (quality has failures or unconfirmed facts are used) / approved (by a person) → exported → sent. Archive and duplicate are available from any status. Approving with quality failures requires a written override note.

## 7. Design: Brand Spotlight

Look: white page, NowOpen blue `#2563eb` as the single accent, navy `#172554` text, generous margins, an editorial hierarchy. Faces come from the self-hosted set: **DM Serif Display** for the headline, **Outfit** for the body, **Space Mono** for small kicker labels. A per-business accent is optional and only tints thin rules and the question block; NowOpen blue stays primary.

Portrait 1080×1350 (master):
```
┌───────────────────────────────────────────┐
│ NOWOPEN SPOTLIGHT · Nº 014   FOOD · LAGOS │  kicker (mono) + category chip
│                                           │
│ More Than Meat.                           │  headline (serif, auto-fit)
│ It's a Feeling.                           │
│ MeatClub NG — premium cuts, delivered     │  dek
│ ┌───────────────────────────────────────┐ │
│ │                                       │ │  hero photo/video still,
│ │           HERO MEDIA (focal)       ▶  │ │  focal-point crop, play badge
│ └───────────────────────────────────────┘ │  if video
│ ABOUT                │ WHAT THEY OFFER    │  two columns
│ 2–3 sentence intro   │ • item  • item     │
│                      │ • item             │
│ ┌──────────────────────────────────────┐  │
│ │ "What's your go-to weekend grill?"   │  │  audience question block
│ └──────────────────────────────────────┘  │
│ @meatclubng · 0803… · meatclub.ng   [QR]  │  verified contact only
│ ───────────────────────────────────────── │
│ [NowOpen logo] Open for business          │  footer: tagline,
│ Discover Business. Create Media. Promote  │  @nowopenafrica,
│ Adverts. Grow with AI.  @nowopenafrica    │  "Claim this business" if
└───────────────────────────────────────────┘  unclaimed
```
- **Square 1080×1080**: headline, hero (smaller), three offers, a contact line, the QR footer. About is dropped.
- **Story 1080×1920**: stacked, with safe areas (top 250 px and bottom 300 px clear of text); a large hero; the question as a sticker-style block; a CTA arrow to the profile link.
- **Landscape 1920×1080**: hero on the left (55 %), editorial column on the right, footer across the bottom.
- **PDF A4**: two pages at 300 dpi. Page 1 is the cover (headline, hero, intro). Page 2 has About, What they offer, a gallery of up to 4 photos, contact, QR and the footer. It is an image PDF like Studio's, and the button says so.
- **MP4**: generated as a `VideoDocument` (Video Studio's model) at the chosen format's size. Scene sequence: brand logo reveal → headline type-on → hero video, or a slow pan over the photos → 3 offers in sequence → question → contact + QR → NowOpen outro. Presets of 10, 15 and 30 s. Exported with `videoExport.ts`. "Open in Video Studio" allows free editing. No music in v1.

Text fitting: every text box has a size range and shrinks to fit down to a minimum. Below that minimum it is reported as overflow, never clipped silently. Missing facts hide their row; they never show a placeholder.

## 8. Quality checks (score 0–100, listed failures)

Blocking:
- business name missing
- a contact detail not matching a confirmed fact
- a required section empty (headline, intro, hero media)
- text overflow in any format
- media failing to load
- the hero below 80 % of the format's pixel size
- QR or profile link not resolving to a live NowOpen profile (when a business is linked)

Warnings:
- unconfirmed facts used
- duplicate sentences
- the logo cropped by its box
- copy words that clash with the category (a simple keyword check against the business category; the builder chooses the list)
- a video shorter than its scene

## 9. Admin UI

A new tab **Spotlight Studio** in `AdminDashboard` (staff only).
- **List**: search; filter by status; thumbnails; "New spotlight" (handle, optional website, optional link to an existing listing).
- **Workspace** (three columns on desktop, stacked on a phone):
  - left: Facts (source badges, confirm ticks) and Copy (option picker, edit, regenerate per section)
  - centre: live preview with a format switcher
  - right: Media, Design (accent, headline face, claim CTA toggle, issue number), Quality, Export (each format or "All formats" as a zip), Send to Brand Social
- Autosave with version conflict handling (the `autosave.ts` pattern), undo/redo on field edits, an event log in the drawer.

## 10. Phases

1. Migration, RLS, types, list and workspace shell, research function, facts verification.
2. Writer function, rules fallback, section regeneration, guards.
3. Layout renderer for 4 PNG formats + PDF, QR, text fitting, export and storage.
4. Media management (upload, listing photos, direct URL import, Reel link, focal point, replace) + MP4.
5. Quality score, Send to Brand Social, status workflow, audit.

Each phase: unit tests for the pure libs (`src/lib/spotlight/*`) and `npm run verify`, plus a browser check on localhost. Localhost writes to the production DB, so test on a test project and archive it.

Built in a new worktree from the live commit `5d41892` on branch `spotlight-studio` (LF line endings, node_modules junction, `.env*` and `.vercel` copied). No deploy and no live migration without the founder's go-ahead.

## 11. Calls made after the builder check (correct any)

- **Send to Brand Social** creates up to three posts from one spotlight, each with its own media set: a feed post (portrait PNG, FB + IG), a story (story PNG, FB + IG) and a reel (MP4, FB + IG), if an MP4 exists. `pillar`, `audience` and `objective` are free text: use `spotlight`, `customers`, `awareness`, unless existing rows use different values for the same idea (check them first).
- **Automatic hero from the listing**: only photos the owner uploaded qualify. Not stock placeholders (`isStockPlaceholder`), not imported or Wikidata imagery, not logos of unknown provenance. If no photo qualifies, the hero is empty and media is required.
- **Listing facts**: start confirmed only when the business is claimed (the owner wrote them). Otherwise they start unconfirmed, with a "confirm all from listing" button.
- **Approval**: any staff member, including the creator. An override note is required when there are blocking failures. Both are logged in `spotlight_events`.
- **Founder answers (2026-11-20, "yes to all three")**:
  1. One go-ahead now covers applying the migration and deploying the staff-only edge functions during the build. Frontend production deploy still needs the founder's word.
  2. When no listing exists, research files the business into the Review queue (`radar_candidates`, pending). A spotlight cannot be sent until a live, listable profile exists. The QR code and claim link always point at the NowOpen profile.
  3. There is no separate opt-in for unclaimed businesses. The spotlight uses confirmed facts plus media the business supplied, and the post invites them to claim.

## 12. Left to the builder

Exact type sizes and spacing; the scene timings inside each MP4 preset; the quality score weights; the category-clash keyword list; zip packaging; how the issue number is assigned (suggest a sequence per year); component structure.
