# NowOpen Intelligent Discovery Engine (NIDE) — Phase 1 assessment

Written 2026-12-12 from worktree `nowopen-homepage` (branch `homepage-2.0`, 6b21003, three commits ahead of promote-2.0 696362e, not deployed). Live figures come from read-only queries against production on the same day.

## 1. What exists today

| Piece | Where | State |
| --- | --- | --- |
| Homepage hero | `src/pages/Home.tsx` (section at ~L350) | Fixed headline and CTAs (Visual Editor slots `home.hero.*`) over a background video. The text never changes with the slide. |
| Slider | `src/components/HeroSlider.tsx` (297 lines) | Background playlist: up to 10 files listed from the `hero-videos` bucket plus `urlSlides`. Crossfade, prev/next, text-fade sync, embed timer of 12 s. No per-slide headline, CTA, logo, analytics, schedule, pause-when-hidden or reduced-motion support. |
| Slide URL parser | `src/lib/heroSlides.ts` (+ tests) | Detects YouTube/Vimeo/direct files and builds muted, looping embed URLs. Its CSP comment is **stale**: `vercel.json` media-src now includes bare `https:`, so any https MP4 plays. frame-src already allows YouTube, Vimeo, TikTok, Instagram and Facebook. |
| Hero settings | `src/lib/heroSettings.ts` → `site_settings` key `hero_banner` | Live value: `{bannerColor:#010033, videoEnabled:true, textSyncWithVideo:false}`, no URL slides. |
| Admin control | `src/pages/AdminDashboard.tsx` ~L196, L621 | Upload or remove bucket videos, add URL slides, colour, on/off. No preview, scheduling, approval or analytics. |
| Safe brand fetch | `supabase/functions/extract-page` + `_shared/discovery/safeUrl.ts` | One page per call, robots.txt honoured (unreadable counts as refused), SSRF guard (scheme, port allowlist, private/metadata hosts, manual redirect re-check), size and time caps, social platforms refused, staff only, audit-logged. **This is "Promote a brand from URL", steps 2–4, already built.** Known gap, documented in that code: no DNS re-resolution. |
| AI layer | `supabase/functions/_shared/llm.ts` | Multi-provider (groq, openrouter, anthropic, openai, zen) with retry and usage tracking. Reuse it for draft copy. |
| Scheduling | pg_cron (27 jobs) + edge functions | The proven pattern (Promote sync and discovery). Vercel is at **11 of 12** functions, so new server work goes into Supabase. |
| Analytics | `analytics_events` + `track()` | **Forgeable**: anon INSERT `WITH CHECK (true)`, no rate limit. 319 events in the last 7 days (191 client_error, 88 business_viewed). Nothing may rank content on this table as it stands. |
| Promote inventory | `advertisements`, `promote_quotes`, agreements, settlements | Quote-first booking works end to end. **0 public placements** (the legacy 97 were archived). Paystack is still on test keys. |

## 2. What the engine could draw on today (live, 2026-12-12)

| Source | Rows | Usable as an honest slide |
| --- | --- | --- |
| businesses | 14,842 | **12,919 images are Pexels stock** and 878 are Wikimedia. 9 claimed, 2 verified (platinum). |
| business_products | 3,092 | 7 have an image. |
| business_services | 23,011 | Text only. |
| business_projects / updates / update media | 0 / 0 / 0 | Empty. |
| Ad placements (public) | 0 | Empty until owners list inventory. |
| Create Template Bank | 760 designs | Real NowOpen work. Usable for "Create anything" slides. |
| Hero videos | bucket | Founder-curated, real. |

**The central fact:** an engine left to choose on its own today would fill the homepage with stock photos of listings their owners have never confirmed. Under the house rules (stock covers must be labelled, unclaimed listings are compiled from public sources) that is exactly the "fake-alive" homepage the brief forbids. Six of the seven content families in the suggested mix are empty or near-empty.

So NIDE has to be built to **degrade honestly**:
- A family with nothing eligible gives its share to the families that do have content. It is never padded.
- Business slides need authentic media: an owner upload, a claimed listing, or admin approval. Stock covers are never eligible as hero media.
- The pool grows by itself as owners claim, upload, post updates and list placements. That growth is the real "autonomous" part.

## 3. Proposed architecture (reuses what exists, nothing parallel)

```
SOURCES (businesses, products, Template Bank, advertisements, promote campaigns,
         announcements, admin/URL promotions)
   │  pg_cron every 30 min → homepage_refresh() (SQL, SECURITY DEFINER, idempotent)
   ▼
homepage_items       one row per candidate slide: source_kind, source_id, template,
                     media (kind/url/poster/aspect), headline, body, cta, sponsored,
                     status (draft|pending|approved|paused|expired|archived|rejected),
                     starts_at/ends_at, pinned_position, score, score_reasons jsonb
homepage_rules       site_settings key 'homepage_engine': mix %, caps, refresh interval,
                     minimum quality, auto-select on/off, fallback list
homepage_selection   the precomputed playlist (one current row + history): ordered item
                     ids + why each was chosen. The homepage reads ONLY this, so it stays
                     fast and works when the engine is down (falls back to today's hero).
homepage_audit       reuse audit_log: selected / published / paused / expired, by whom or by cron
homepage_stats       server-counted impressions/clicks via a rate-limited RPC, not analytics_events
   ▲
edge fn homepage-ingest   (one function, several actions)
   • media: provider detection, YouTube/Vimeo oEmbed poster + dimensions, HEAD check of
     direct files (type, size), all through safeUrl
   • brand-from-url: calls extract-page logic → llm.ts drafts headline/body/CTA from the
     extracted facts only (prompt forbids prices, offers, stats not in the source) → pending item
```

Scoring (in SQL, explainable, stored in `score_reasons`): media authenticity and quality, claimed/verified, profile completeness, freshness, campaign priority, editorial weight, exposure decay (frequency cap), category/country diversity penalty. Engagement joins in only once the stats are trustworthy. Sponsored items get a priority boost but must already pass eligibility, and they always carry a "Sponsored" label.

## 4. Phase plan

| Phase | Deliverable | Depends on |
| --- | --- | --- |
| 2 | Migration: homepage_items, selection, rules, RPCs, RLS (public reads the selection only; staff manage items), eligibility + scoring fn, check script | — |
| 3 | `homepage-ingest` media action; heroSlides parser extended (TikTok/IG embeds, stale CSP note fixed); upload to bucket | 2 |
| 4 | Brand-from-URL: extract-page reuse + llm draft, editable, always pending | 2, 3 |
| 5 | pg_cron `homepage_refresh`, expiry sweep, mix redistribution, caps, audit | 2 |
| 6 | New slider: per-slide templates (A–H), poster-first, lazy, pause on hidden/hover, swipe, keyboard, reduced motion, mute, progress | 2 |
| 7 | `/admin/homepage`: overview, library, add promotion, automation settings, editorial actions, device preview | 2–6 |
| 8 | Rate-limited impression/click RPC, per-slide stats, CTR. Learning loop off until there is enough real data | 6 |
| 9 | verify, build, RLS checks, Browser checks at 375/768/1440 | all |
| 10 | Bring the branch level with production, deploy, verify bundle | founder go |

Later: businesses submit homepage promotions through Promote (a homepage slot becomes an `advertisements` row with `promote_quotes`), once Paystack goes live.

## 5. Decisions for the founder

1. **Stock photos.** Recommended: stock covers are never hero media. That leaves claimed or owner-uploaded listings, admin-approved promotions, the Template Bank and hero videos.
2. **Autonomy line.** Recommended: the engine may choose, rotate and expire among approved items and verified owners' own media without asking. Anything from an external URL or written by AI is always pending until an admin approves it.
3. **Empty mix families.** Recommended: their share goes to families that have content. The admin sees the target mix next to the actual mix.
4. **Analytics.** Recommended: a separate rate-limited, server-counted homepage stats RPC. Close the `analytics_events` anon-insert hole before anything learns from it.
5. **Branch.** Recommended: build on `homepage-2.0`, which already carries the redesigned page below the hero.

## 6. Phase 2 — done 2026-12-12 (applied live, not committed)

Founder approved the five defaults above.

- Migration `supabase/migrations/20261212200000_homepage_engine.sql` APPLIED to production and recorded in the ledger (295 files = 295 rows). Additive only: tables `homepage_items`, `homepage_selections`; rules in `site_settings` key `homepage_engine` (defaults in `homepage_default_rules()`); 17 `homepage_*` functions.
- Public read: `homepage_current()` (anon). It re-filters at read time, so a paused or ended item disappears without a rebuild. Internal fields (score, notes) are not returned.
- Admin-only (raises 42501 for others, cron allowed): `homepage_save_item`, `homepage_set_status` (approve, reject, pause, resume, expire, archive; approve refuses ineligible items with the reason), `homepage_pin`, `homepage_save_rules` (mix must add up to 100), `homepage_discover`, `homepage_rescore`, `homepage_expire`, `homepage_build_selection`, `homepage_refresh(p_force)`.
- Engine-created items are only claimed businesses, their published products, and owner-listed placements, all with non-stock https images. They are approved without review (decision 2). An admin edit sets `auto_managed=false`, after which the engine never overwrites the copy.
- Selection: pinned items first, then each family up to its share, then the remaining slots by score, under caps on items per business, per category and sponsored share. Unchanged ids → no new selection (idempotent). Every published selection goes to `audit_log` (entity_type `homepage`).
- Checks: `node scripts/check-homepage-engine.mjs [--dry-run]`, 8 groups (stock, guard, rules, items, discover, select, current, rls), all rolled back. Proved by three mutations (stock list, business cap, claimed rule), each caught by the right assertion.
- Client: `src/lib/homepageEngine.ts` (+ tests), with `fetchHomepagePlaylist()`, which never throws and returns an empty playlist meaning "keep the existing hero", plus admin wrappers with plain-language errors.
- Rolled-back preview on live data: 10 candidates (3 claimed businesses, 7 of their products) → a 3-slide playlist, because each business may appear once. Nothing was kept, and there are no rows live yet.
- Not scheduled yet. Phase 5 adds pg_cron. `npm run verify`: 1 failure already on this branch (fetchAllBusinesses guard flags `last_verified_at` in the AI model registry, 221f2d3), not from this work.

## 7. Phase 6 — slider built 2026-12-12 (not committed, not deployed)

- `src/components/home/DiscoverySlides.tsx` layers the engine's playlist over the existing hero. Slide 1 is always NowOpen's own brand hero (headline, CTAs, background videos). Engine slides follow. With an empty playlist the component is not mounted, so the page is exactly the old hero.
- Templates: split discovery (blurred backdrop plus a framed picture on the right from sm up), product showcase, full-bleed image, cinematic video (direct file, muted, plays to its end, capped at 20 s), YouTube/Vimeo embeds rebuilt as muted official embeds (12 s turn), and announcements on the brand gradient. Each slide carries a family label, logo, location, a "Sponsored · label" badge when paid, and one CTA (external links open in a new tab, `rel=sponsored` when paid).
- Behaviour: the brand slide gets 12 s and images 7 s. Pauses on hover, keyboard focus, hidden tab and the pause button. Reduced motion means no autoplay until the visitor presses play. Arrow keys, swipe, 44px controls, dots with a progress fill (a counter above 7 slides), and a mute toggle on video slides. Screen-reader announcements only while paused. Only the active slide's media is mounted; images stay warm once shown; navy base while loading.
- `HeroSlider` gained `paused` (no hidden video download while an engine slide shows) and `hideControls`.
- `src/lib/homepageRotation.ts` (+ tests) holds the durations, swipe, wrap and media resolution. A video file stored as an "image" plays as video.
- Bug found on real data and fixed: a product kept an .mp4 in image_url and showed as a broken picture. Migration `20261212210000_homepage_discover_video.sql` (function only) APPLIED, ledger 296, so discovery labels video files video/cinematic_video. The check script now dry-runs both migrations, and the new assertion failed against the unfixed live function before the fix.
- Live data: one real `homepage_refresh(true)` was run (claimed owners only, as approved), and the playlist currently holds 3 slides. Production does not read it until deploy.
- Verified in the Browser at 1765 px desktop, 768 tablet and 375 mobile: autoplay, hover pause, dot jump, arrow keys. Phone overlay darkened after a white-image contrast problem. A video slide was not seen playing (not in today's rotation).
- `npm run verify`: only the existing fetchAllBusinesses failure. `npm run build` passes (its css-syntax-error warning was already there before this work).

## 8. Phase 7: Homepage Intelligence admin (built 2026-12-12, uncommitted)

`/admin/homepage` (admins only; linked from the Admin dashboard). Four tabs:

- **On the homepage now**: the current playlist in order (slide 1 is always the NowOpen hero), each slide's score and why it was picked (pinned, family share, filled by score), a preview drawn by the homepage's own `SlideView`, mix aimed for vs got, and Rebuild now (`homepage_refresh(true)`).
- **Library**: every item, filtered by waiting for review / approved / approved but blocked / paused / ended, with plain-words ineligibility, the score breakdown, approve / reject (note goes to the audit log) / pause / resume / archive, pin to a place, and edit.
- **Add a slide**: kind, layout, optional linked business (search), headline, supporting line, media by link or upload (YouTube / Vimeo recognised; direct image or video files; pages and stock refused), poster, logo, button, location, category, dates, priority, editorial weight, sponsored + label. Save for review, or save and approve. Live preview.
- **Rules**: auto-select, playlist size, rebuild interval, minimum score, per-business / per-category caps, sponsored share, mix (must total 100).

Uploads go to the public `hero-videos` bucket under `homepage/` (staff-only writes by existing storage policy). The hero background lists only the bucket's top level and filters by extension, so these never play as background video. Limits: images 5 MB, video 40 MB.

No database change in this phase: every write uses the Phase 2 functions, which check `is_admin()`, refuse ineligible slides and write `audit_log`.

Not verified in a browser as an admin (the dev browser was not signed in, and the page showed the admin refusal correctly). Covered instead by `src/pages/AdminHomepage.test.tsx` (8 render tests with fixture rows) and `src/lib/homepageAdmin.test.ts` (7).

## 9. Phase 5: scheduled refresh (2026-12-12, migration APPLIED live, ledger 297)

`20261212220000_homepage_schedule.sql`: pg_cron job `nowopen-homepage-refresh` every 5 minutes runs `tick_homepage()`. The tick refuses signed-in callers, never overlaps (advisory lock), and does work only when `homepage_refresh_due()`: no current selection, or the current one last checked more than `refresh_minutes` ago (minimum 5). It then calls `homepage_refresh(false)`, which rebuilds only if `auto_select` is on. Each tick that does work, or fails, writes a row to `homepage_engine_runs` (staff read only; newest 500 kept). A failed refresh is rolled back and logged, never half-applied.

The admin page shows where the schedule stands: last run, a failed run, or a stalled job (no run for longer than the interval plus 10 minutes).

Checks: `check-homepage-engine` now has 10 groups (adds schedule, schedule-rls). Mutating the due rule to always-true made `schedule: ran before it was due` fail, as it should. First live run 16:10 UTC: ok, 265 ms, 3 slides; the 16:15 tick was correctly skipped as not due.

## 10. Phase 3: media link reading (2026-12-12, edge function DEPLOYED)

`homepage-ingest` edge function (admins only, reads only, saves nothing), logic in `supabase/functions/_shared/homepageIngest.ts` (new file: no other function imports it, so the _shared redeploy trap does not apply yet).

- YouTube: public oEmbed gives title and channel; the poster is the full-HD `maxresdefault` when a HEAD finds it, else `hqdefault` with a note. 401/403 = owner turned embedding off; 400/404 = private or gone. Aspect 16:9 unless oEmbed is portrait (Shorts).
- Vimeo: oEmbed (`width=1280`) gives title, author, 1280px poster, size and duration.
- Files: HEAD (one-byte ranged GET if HEAD is refused) for type and size; only JPEG/PNG/WebP/GIF/AVIF and MP4/WebM/MOV/OGG. Web pages are refused (Phase 4 handles brand pages). Notes for heavy files and .mov.
- Safety: every hop re-checked with `checkFetchUrl` (redirects followed by hand, max 3), https only, DNS answers checked through `Deno.resolveDns` when available, 8s timeout per request, JSON capped at 200 KB.

Admin "Add a slide": **Read link** fills the canonical media URL, poster (replacing only a poster it filled in itself), aspect, and `media_meta` (credit, source title, size, duration, source_url); "Use its title" copies the title into the headline only when pressed. **Capture a frame as the poster** grabs a frame about 1s in, in the browser, for video files whose server allows it (our storage does), and uploads it.

Checks: 15 tests for the reader (shapes, refusals, SSRF, redirects, DNS, HEAD fallback); breaking the redirect re-check made the redirect test fail. Live: no auth = 401, non-admin = 403 "Admins only.", preflight 200. Real YouTube and Vimeo oEmbed answers were checked against the expected fields. Not tried end to end as an admin (no admin session in the dev browser).

## 11. Phase 8: slide views and clicks (2026-12-12, migration APPLIED live, ledger 298; front end not yet deployed)

`20261212230000_homepage_stats.sql`:
- `homepage_item_stats` (slide, day, views, clicks; staff read only) and `homepage_stat_seen` (no policies; who was counted today, pruned nightly by cron `nowopen-homepage-stat-prune`, kept 2 days).
- `homepage_record_stats(events, visitor)` for anon: max 20 events a call; counts each visitor once per slide per kind per day (visitor = salted sha256 of x-forwarded-for + browser token + day; nothing raw stored); clicks only after a view; only approved slides; crawlers, staff and callers without an address count nothing; one address at most 300 counts a day.
- Score gains `engagement` (weight 10): 14-day click-through, full at 5%, nothing below 50 views (the reason says "not enough views yet (n of 50)").

Front end: the slider reports a view after 1.5s on screen with the tab visible, and a click (with its view first) when the button is pressed; batches of up to 20, sent after 8s or when the tab is hidden; failures are silent. The admin preview counts nothing. Admin page shows "views · clicks · rate" (14 days) on the playlist and library, rate only from 50 views.

Checks: 12 groups in check-homepage-engine (adds stats, stats-rls); removing the click-needs-view rule failed `stats: click counted without a view`. Live: anon call with an unknown id returned 0; anon cannot read the stats table. The admin stats read pages at 1000 rows (the repo's row-cap guard caught a 5000 limit).

## 12. Phase 4: a slide from a brand's website (2026-12-12; homepage-ingest redeployed; front end not yet deployed)

`_shared/homepageBrand.ts` (`action: "brand"` on homepage-ingest, admins only): reads robots.txt first (a rule against `NowOpenAfricaHomepage` stops it), fetches the page through safeFetch, reads at most 1.5 MB, and takes only what the page declares about itself: name (organisation structured data, then og:site_name, then title), description (og, meta, structured data; 280 chars), share images (og, X card, structured data; https only; stock hosts and svg dropped), logo (structured data, else an icon of 96px or more), city/country (structured data address). No AI, nothing written for the brand; every field says where it came from; missing parts are named, not filled.

Admin: "Start from a brand's website" on Add a slide fills the draft (all fields editable, choice of the page's images). Saving needs a box confirming the brand agreed and its images may be used (stored as media_meta.rights_confirmed_at); it saves as origin/source `external_url`, review only ("Save and approve" is hidden), with a reminder to check claims such as "#1".

Fix found while testing against real sites: Phase 3's address check refused every IPv6 DNS answer (it reused the typed-URL classifier, which rejects all IPv6 literals by design), so most Cloudflare/Google-hosted sites, YouTube included, were refused in production. `addressRefused` now allows global unicast IPv6 (2000::/3) and refuses loopback, link-local, unique local, multicast, mapped, documentation, Teredo, and 6to4/NAT64 forms carrying a refused IPv4. Typed IPv6 hosts are still refused. Checked locally against Jumia, Flutterwave, Dangote and YouTube (read) and Paystack (refuses bots with 403, reported as such).

Checks: 9 reader tests, 3 address tests, 2 page tests; removing the robots rule or the rights check each fails a test.
