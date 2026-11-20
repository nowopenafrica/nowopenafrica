# Spotlight Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** an admin tab that turns an Instagram handle into an accurate, editable Brand Spotlight. It exports PNG in 4 sizes, a 2-page A4 PDF and an MP4, and sends to the Brand Social approval queue.

**Architecture:** structured fields (facts, copy, media, design) in `spotlight_projects` are the single source of truth. Research reuses the deployed `extract-instagram` and `extract-page` functions from the browser. Writing uses one new function, `spotlight-write` (`runAgent`), with a deterministic rules fallback. Pure libs under `src/lib/spotlight/` do the facts, guards, quality score, video build and Brand Social mapping. React layouts draw each format from the fields, and the existing exporters rasterise them.

**Tech stack:** React + TS strict, Tailwind, Supabase (Postgres + RLS + storage `business-images`), Deno edge functions, html-to-image, jsPDF, qrcode, `videoExport.ts` (mp4-muxer).

**Spec:** `docs/superpowers/specs/2026-11-20-spotlight-studio-design.md`

## Global constraints

- Admin only. RLS uses `is_admin()`, and the tab is admin only (not in `EDITOR_TABS`), because every `brand_social_*` table is `is_admin()`-gated and Send would fail for an editor. *(Builder call: the spec says staff, narrowed to admin for that reason.)*
- Never invent a fact. Contact details in the copy must equal a confirmed fact. Services and offers must come from confirmed facts.
- Never store Instagram media URLs or `profilePictureUrl`. The logo comes only through `instagram-logo`.
- Supabase calls always read `error`; no `.select()` after an insert on RLS tables (choose the id client-side); "today" via `src/lib/dates.ts`; relative imports; no `console.log`.
- Formats: portrait 1080×1350, square 1080×1080, story 1080×1920, landscape 1920×1080, A4 PDF 2 pages (2480×3508 px each), MP4 10/15/30 s at the chosen PNG format's size.
- Brand: accent `#2563eb`, ink `#172554`, white page. Faces: `editorial` (DM Serif Display) for headlines, `sans` (Outfit) for body, `mono` (Space Mono) for kickers. Footer tagline exactly: "Discover Business. Create Media. Promote Adverts. Grow with AI." plus "@nowopenafrica" and "Open for business".
- Brand Social rows: `pillar 'discovery'`, `audience 'consumers'`, `objective 'website_visits'`, `status 'in_review'`, `destination_url` = profile URL.
- Statuses: `researching | draft | needs_review | approved | exported | sent | archived`.
- `npm run verify` green before each commit; commits on branch `spotlight-studio`; no production frontend deploy without the founder's word.

## Review focus

1. A handle that belongs to a different business (the "Paystack Calhoun" case): the facts panel shows the IG name next to the matched listing name, and a name mismatch is a quality warning. Test in `quality.test.ts`.
2. The AI returns invalid JSON or prose: the parser falls back to the rules copy with a reason, never a crash. Test in `writer.test.ts`.
3. A very long business name or offer list: the layout shrinks text to its minimum, then reports overflow. The overflow report feeds quality. Test the fit helper.
4. A second tab editing the same project: a stale save is refused and autosave stops with a message. Test in `store.test.ts` (version predicate).
5. Media that can't be exported (cross-origin, or a Reel link only): the video build skips link-only media, and the MP4 still renders from the photos. Test in `video.test.ts`.

---

### Task 1: Migration and types

**Files:** create `supabase/migrations/20261120010000_spotlight_studio.sql`, `src/lib/spotlight/types.ts`; test `src/lib/spotlight/types.test.ts`.

**Produces:**
- `SpotlightStatus`, `FactKey`, `FactSource = 'instagram'|'website'|'listing'|'admin'|'caption'`
- `Fact<T> { value: T; source: FactSource; sourceUrl?: string|null; confirmed: boolean }`, `SpotlightFacts = Partial<Record<FactKey, Fact<string>>> & { services?: Fact<string[]>; products?: Fact<string[]> }`
- `CopySection { options: string[]; chosen: number; edited?: string|null; generatedBy: 'ai'|'rules'|'admin' }`, `SpotlightCopy = Partial<Record<CopyKey, CopySection>>` where `CopyKey = 'headline'|'dek'|'intro'|'about'|'offer'|'question'|'cta'`
- `MediaItem` exactly as spec §5; `SpotlightDesign { accent?: string; headlineFace?: 'editorial'|'serif'|'heavy'; issue?: number; showClaimCta: boolean }`
- `SpotlightProject` (row shape, camelCase), `readProject(row): SpotlightProject` (defaults for missing jsonb), `copyText(copy, key): string` (edited ?? options[chosen] ?? '')

**Migration:** the three tables from spec §5 (`spotlight_projects`, `spotlight_exports`, `spotlight_events`), with check constraints on status, format and `jsonb_typeof`. A `version` bump trigger on update (`new.version = old.version + 1; new.updated_at = now()`). Indexes on `(status, updated_at desc)`, `lower(instagram_handle)` and `business_id`. RLS enabled; `is_admin()` for all operations on all three tables. Comments must not contain `*/` inside block comments.

- [ ] Write tests: `readProject({...minimal row})` gives `facts {}`, `copy {}`, `media []`, `design.showClaimCta true`; `copyText` prefers `edited`, falls back to `options[chosen]`, returns `''` when empty.
- [ ] Implement, `npx vitest run src/lib/spotlight` → PASS.
- [ ] Apply the migration live: `npx supabase db query --linked -f <file>`. Verify that the tables and policies exist, then record the ledger (`npx supabase migration repair --status applied 20261120010000`) and run `npm run check:drift`.
- [ ] Commit.

### Task 2: Facts from research

**Files:** create `src/lib/spotlight/facts.ts`; test `facts.test.ts`.

**Consumes:** `CaptionFindings` / `readCaptions` from `src/lib/instagramCaptions.ts`; the `extract-instagram` response (`profile`, `url`, `duplicate`); the `extract-page` response (`candidate`, `details`).

**Produces:**
- `factsFromResearch(input: { instagram?: IgResult|null; website?: PageResult|null; listing?: ListingRow|null; claimed: boolean }): SpotlightFacts`
- `confirmedFacts(f): SpotlightFacts`
- `LISTING_SELECT` (column string) and the `ListingRow` type
- `profileUrlFor(listing): string|null` (via `profileUrl` in `src/lib/studio.ts`; null unless `is_listable` and status is not removed)

**Precedence:** admin > listing (claimed) > website > instagram > caption. Listing facts are `confirmed = claimed`. Instagram name, bio, website and handle are `confirmed: true` (the account says it of itself). Caption phones, emails, WhatsApp and offerings are `confirmed: false`. Website candidate fields are `confirmed: false`, except `website` itself.

- [ ] Tests:
  - an IG-only input yields name/bio/instagram confirmed and a caption phone unconfirmed
  - a claimed listing overrides the IG name and is confirmed
  - an unclaimed listing is unconfirmed
  - `confirmedFacts` drops unconfirmed entries
  - `profileUrlFor` returns null for `is_listable=false`
- [ ] Implement → PASS → commit.

### Task 3: Rules copy, AI parsing, guards

**Files:** create `src/lib/spotlight/writer.ts`; test `writer.test.ts`.

**Produces:**
- `rulesCopy(facts): SpotlightCopy`: deterministic.
  - headline options from name and category, e.g. `"Meet {name}"`, `"{name}: {category} in {city}"`
  - intro from bio
  - offer from services/products (max 6)
  - question `"Have you tried {name} yet?"`
  - cta `"Find {name} on NowOpen"`
- `parseWriterOutput(text: string): { ok: true; copy: SpotlightCopy } | { ok: false; reason: string }`: accepts JSON optionally inside a ```json fence. Keys `headlines[5]`, `dek`, `intros[3]`, `about`, `offer[]`, `question`, `cta`.
- `guardCopy(copy, facts): { copy: SpotlightCopy; removed: string[] }`
  - strips sentences containing a phone, email, URL or @handle that is not in confirmed facts (digits compared on the last 9 digits)
  - drops offer items not in confirmed services/products (case-insensitive, token match)
  - removes a sentence that repeats an earlier section
- `mergeSection(copy, key, incoming): SpotlightCopy`, for regenerating a single section.

- [ ] Tests:
  - fenced JSON parses
  - prose → `ok:false`
  - an invented `0803 000 0000` is removed and named in `removed`
  - a confirmed `+234 803 000 0000` survives when the copy says `0803 000 0000`
  - an offer "Airline tickets" is dropped for a butcher whose services are ["Beef","Goat"]
  - a duplicated sentence is removed
  - `rulesCopy` on name-only facts gives a non-empty headline and no `undefined` text
- [ ] Implement → PASS → commit.

### Task 4: Edge function `spotlight-write`

**Files:** create `supabase/functions/spotlight-write/index.ts`; modify `supabase/config.toml` (`[functions.spotlight-write] verify_jwt = true`).

**Contract:**
- `POST { facts: SpotlightFacts (confirmed only), section?: CopyKey, tone?: string }`
- Returns `{ ok: true, text, provider, model }` or `{ ok: false, reason: 'no_provider'|'rate_limited'|'auth'|'error', detail? }`.
- Auth: `auth.getUser()` then `rpc('is_admin')`, the same as `brand-social-generate` `caller()`. CORS headers copied from that function (they include `x-application-name`).
- System prompt: the NowOpen voice (plain, warm, no hype, no emoji). Use only the facts given and never add contact details. JSON only. The facts are passed as JSON in the user turn.
- `runAgent(system, [{role:'user', content}], [], undefined, { maxTokens: 2400 })`.
- Writes one `audit_log` row (`action 'spotlight_copy_generated'`).

- [ ] `npm run typecheck:edge` (or the `verify` edge step) passes.
- [ ] Deploy: `npx supabase functions deploy spotlight-write --project-ref <ref>`; verify a 401 without a token via curl.
- [ ] Commit.

### Task 5: Store (CRUD, versioned save, events, exports)

**Files:** create `src/lib/spotlight/store.ts`; test `store.test.ts` (pure helpers only).

**Produces:**
- `listProjects({ status?, q?, from, to }): Promise<{ rows; error }>`, paged with `.range()` ordered by `updated_at desc, id`
- `createProject(init): Promise<{ id; error }>` (client uuid, no select)
- `loadProject(id)`
- `saveProject(id, expectedVersion, patch): Promise<{ version: number|null; error }>`: `update(patch).eq('id',id).eq('version',expectedVersion).select('version')`. Zero rows → `version null` (conflict).
- `logEvent(projectId, action, detail)`
- `recordExport(projectId, format, path, bytes)`
- `findDuplicates(handle, businessId): Promise<{ rows; error }>`
- `uploadSpotlightFile(projectId, blob, name): Promise<{ path; url; error }>` to `spotlight/<projectId>/<name>`
- Pure: `toRowPatch(project)` (camel→snake), `isConflict(result)`

- [ ] Tests: `toRowPatch` maps every editable field; `isConflict({version:null, error:null})` is true.
- [ ] Implement → PASS → commit.

### Task 6: Tab, list and Facts workspace

**Files:**
- modify `src/lib/permissions.ts` (`'spotlight'` in `AdminTabId`, admin only) and `src/pages/AdminDashboard.tsx` (tab after Brand Social, icon `Sparkles`, lazy import)
- create `src/components/admin/spotlight/SpotlightStudio.tsx` (list + New form + selected project via `?spotlight=<id>`), `SpotlightWorkspace.tsx` (three-column shell, autosave 1.5 s debounce, conflict stops autosave, undo/redo over field edits), `FactsPanel.tsx`
- test `src/test/spotlightStudio.test.tsx` (smoke)

**Research flow (in `SpotlightStudio`):**
1. Invoke `extract-instagram`.
2. If the profile has a website, invoke `extract-page`.
3. Match the listing: `businesses` by `social_links->>instagram ilike %handle%`, else by website host, selecting `LISTING_SELECT`.
4. Run `factsFromResearch`.
5. Create the project with status `draft`.
6. If there is no listable listing, file a Review-queue candidate with `buildInstagramCandidate` (facts only, `authoredConfirmed:false`) unless one already exists (same `source_record_id` check as `InstagramExtract`), and note it on the project (`design.candidateFiled = true`).
7. Show the duplicate warning when `findDuplicates` returns rows.

Every failure is shown with its stage (Instagram / website / listing) and research continues where it can.

**FactsPanel:** a row per fact with value (editable), source badge and confirm tick; add a missing fact (source `admin`, confirmed); a "Confirm all from listing" button; a name-mismatch banner when the IG name differs from the listing name (token-set compare via `src/lib/nameMatch` if exported client-side, else lowercase token sets).

- [ ] Smoke test: renders the list with an empty state and the New form; the tab id is in `AdminTabId` and not in `EDITOR_TABS`.
- [ ] `npm run verify:quick` → commit.

### Task 7: Copy panel

**Files:** create `src/components/admin/spotlight/CopyPanel.tsx`.

- "Write with AI" invokes `spotlight-write` with `confirmedFacts`, then `parseWriterOutput`, then `guardCopy`; the removed items are shown.
- On failure, or when the parse fails: `rulesCopy` + a toast with the reason (an honest fallback).
- Per section: option chooser (headline 5, intro 3), a textarea edit (sets `edited`, `generatedBy 'admin'`) and Regenerate (`section` param, `mergeSection`).
- "Use plain copy" runs `rulesCopy` directly.

- [ ] `verify:quick` → commit.

### Task 8: Layout renderer + fit

**Files:** create `src/lib/spotlight/formats.ts`, `src/lib/spotlight/fit.ts` (+ tests), `src/components/admin/spotlight/SpotlightCanvas.tsx`.

**Produces:**
- `SPOTLIGHT_FORMATS: Record<FormatKey, { label; width; height; kind: 'png'|'pdf' }>` with `FormatKey = 'portrait'|'square'|'story'|'landscape'|'pdf'`
- `shrinkToFit(measure: (px:number)=>boolean, max:number, min:number): { px:number; overflow:boolean }` (binary search over integers)
- `<SpotlightCanvas project format page?={0|1} qrDataUrl onOverflow(keys: string[])>`, rendered at its true pixel size with `data-export-width`, absolutely laid out per spec §7
- `<SpotlightPreview>`, which scales the canvas to fit its column with CSS `transform: scale` on a wrapper (the export node itself is never transformed)

**Rendering rules:** missing facts hide their row; the hero uses `object-position` from the focal point; the video hero shows a poster image plus a play badge; the claim CTA appears only when the listing is unclaimed and `showClaimCta` is on; QR via `generateQr(profileUrl, { dark: '#172554' })`; the NowOpen mark is `/brand/nowopen-mark.png`.

- [ ] fit tests: max fits → max, no overflow; nothing fits → min + overflow; finds the largest fitting size.
- [ ] Commit.

### Task 9: PNG / PDF export

**Files:** create `src/components/admin/spotlight/ExportPanel.tsx`, `src/lib/spotlight/exportPlan.ts` (+ test).

- Off-screen render (`position:fixed; left:-20000px`) of the chosen format.
- `exportNodeToPng(node, { pixelRatio: 1, designWidth: width })` → blob → download, plus `uploadSpotlightFile` + `recordExport` + status `exported` when the project was `approved`.
- PDF: render 2 pages at 2480×3508, `jsPDF({ unit:'px', format:[2480,3508], compress:true })`, one image per page.
- "All formats" downloads each file in turn (no zip dependency; *builder call*).
- `exportFileName(project, format): string` → `nowopen-spotlight-<slug>-<format>.<ext>`.

- [ ] Test `exportFileName` → commit.

### Task 10: Media panel

**Files:** create `src/components/admin/spotlight/MediaPanel.tsx`, `src/lib/spotlight/media.ts` (+ test).

**Produces:**
- `pickListingHero(gallery, listing): MediaItem|null`. It takes only `business_gallery` rows with `content_status='owner_confirmed'` whose `image_url` is not `instagram.com` and not `isStockPlaceholder`, else `businesses.image_url` when `image_source='owner'`.
- `addMedia`, `replaceMedia`, `moveMedia`, `setFocal`
- `reelLink(url): string|null` (accepts instagram `/reel/` or `/p/` links only)

**UI:**
- Upload image/video. Checked with `checkMediaFile`; requires the "business's own media, we have their OK" tick plus an optional provenance note. Stored at `spotlight/<id>/…`.
- Direct link import via `video-studio-import`.
- Reel URL field.
- Focal point: click on the thumbnail.
- Replace / remove / set as hero.
- For video: pick the poster frame (seek a `<video>`, capture via canvas → upload as an image item `role:'hero'`, `kind:'image'`, linked `posterOf`).
- Copy the logo via `instagram-logo` (admin tick).

- [ ] Tests:
  - instagram and stock rows are rejected by `pickListingHero`
  - `owner_confirmed` is accepted
  - `reelLink` rejects a profile URL
- [ ] Commit.

### Task 11: MP4

**Files:** create `src/lib/spotlight/video.ts` (+ test); extend `ExportPanel`.

**Produces:** `spotlightToVideo(project, format: Exclude<FormatKey,'pdf'>, seconds: 10|15|30, stills: { cover: string; contact: string }): VideoDocument`.
- `stills` are storage paths of two rendered PNGs: the cover scene (the headline area blank) and the contact/QR end card.
- Tracks: a video track with the cover still (zoom-in keyframes), then the hero video or the photos (each ≥ 1.5 s, crossfade), then the end card; a text track with the headline (`letters-rise`), up to 3 offers (`rise`, staggered) and the question (`fade`).
- Scene shares: 10 s = 2/5/3, 15 s = 3/8/4, 30 s = 4/18/8 (cover / media / end, seconds).
- Link-only media is skipped. Fonts `editorial` / `sans`. Size = format size, fps 30.

**Export:** `exportVideo(doc, { format:'mp4', shortSide:0, fps:30, quality:'standard', includeAudio: hasVideoAudio }, { urlFor: publicUrl })`, with progress shown and cancel available.

- [ ] Tests:
  - the total duration equals `seconds*1000`
  - an embed-only reel is not referenced by any clip
  - no photos and no video → the cover and end card fill the time
  - text clips sit on a `text` track
- [ ] Commit.

### Task 12: Quality score

**Files:** create `src/lib/spotlight/quality.ts` (+ test), `QualityPanel.tsx`.

**Produces:** `scoreSpotlight(project, ctx: { overflow: string[]; mediaErrors: string[]; profileLive: boolean; heroPx?: {w,h}; format: FormatKey; nameMismatch: boolean }): { score: number; blocking: Issue[]; warnings: Issue[] }`.
- Blocking list exactly as spec §8: no name; contact mismatch; empty headline/intro/hero; overflow; media error; hero < 80% of the format size; profile not live.
- Warnings per spec §8: unconfirmed facts used, duplicates, name mismatch.
- Score: 100 − 25 per blocking issue − 5 per warning, clamped to 0..100.

- [ ] Tests:
  - a perfect project scores 100
  - a missing hero blocks
  - a 500 px hero for a 1080 format blocks
  - `profileLive=false` blocks
  - the score is clamped
- [ ] Commit.

### Task 13: Workflow + Send to Brand Social

**Files:** create `src/lib/spotlight/brandSocial.ts` (+ test); add workflow buttons to `SpotlightWorkspace`.

**Produces:** `buildBrandSocialPosts(project, exports: { portrait?: string; story?: string; reel?: string }, caption: string): Array<{ content: Row; variants: Array<{ channel; format; caption }> }>`.
- feed: `media_url` = portrait, variants facebook/instagram `post`
- story: facebook/instagram `story`
- reel: facebook/instagram `reel`
- caption ≤ 2,000 characters, no brackets, ends with the profile URL

`spotlightCaption(project): string` is in the house voice (nowopen-style): name, one line on what they offer, the question, "See them on NowOpen: <url>".

**Workflow:**
- Approve (admin; blocking issues need an override note, logged).
- Send is disabled unless the profile is live and the project is approved or exported. It uploads any missing exports, inserts content with a client id, inserts the variants, then runs `checkVariant` / `formatProblem` from `src/lib/brandSocial.ts` before inserting. Status becomes `sent` and an event is logged.
- Archive / Duplicate (copy facts, copy and media into a new draft).

- [ ] Tests:
  - three posts when all three exports exist
  - only feed when there is only a portrait
  - the caption contains the profile URL and no `[`
- [ ] Commit.

### Task 14: Verify, browser test, review

- [ ] `npm run verify` (full) and `npm run build` pass.
- [ ] Browser on a localhost server for this worktree (port 5176, temporary entry not added to launch.json):
  - sign-in is required (the founder signs in)
  - research `@nowopenafrica`
  - write copy, check every format renders with no overflow, export PNG/PDF/MP4
  - quality panel
  - do NOT send to Brand Social without the founder (it creates real queue rows); archive the test project
- [ ] A fresh reviewer subagent checks the whole branch diff; fix the findings.
- [ ] Update memory + the handover note; report.
