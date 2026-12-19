# NowOpen Intelligent Importer: design

Founder brief pasted 2026-12-19 ("NowOpen Intelligent Importer", universal URL-to-listing engine).
Status: approved by the founder 12-19 ("lets continue to completion"); building.

## 1. Intent

An admin pastes one link or a whole website. NowOpen finds the listings on it, structures them,
works out where each belongs (Promote, Business, Media services), applies commission where it can,
and holds everything for review. The point is to grow inventory without waiting for each vendor
to upload, then take what was found to the vendor and agree terms. One engine for every vendor;
no per-vendor code.

Founder decisions in this conversation:

- **Treat every vendor as agreed and build through to publishing** (founder, 12-19, superseding
  "not yet, build pipeline"). The Source Library has a one-click **Record agreement** per vendor
  that creates the media owner, the provider agreement (reseller, default 7.5%) and an active
  Promote source. Imports from that vendor are then priced and can be published. NowOpen does not
  invent partner records on its own: the click is the admin's statement that terms exist, it is
  audited, and partner status is shown publicly only after it.
- **Whole-site discovery is wanted** (sitemap and pagination within one domain), with the limits
  in section 5.
- Products wait until there is a product marketplace (none exists today).

## 2. Goals, non-goals, anti-goals

Goals
1. One admin page, **Admin -> Intelligent Importer**, with one obvious URL box. It accepts one
   URL, several URLs, or a site to discover.
2. Site discovery: sitemap(s), then listing and pagination pages on the same domain, bounded.
3. Per page: AI extraction with evidence per field, then routing to the right existing module.
4. **Source Library**: every domain is a source with its vendor, relationship status, crawl
   settings, sync schedule and import history.
5. Pricing extensions to the existing Promote pricing function: margin mode, fixed fee,
   minimum, cap. "Request a quote" when no price is published.
6. Review queue: approve / edit / reject / skip / apply selected, bulk category and commission
   changes, old-vs-new comparison for updates.
7. Scheduled re-checks per source that feed changes into the same review queue.
8. Analytics: sources, pages, listings by status/module/country, potential commission kept
   apart from commission actually earned.

Non-goals (this build)
- Product marketplace routing (no destination exists). Products found on a vendor site are
  listed in the job report only.
- Image-similarity duplicate detection; merge UI.
- Copying vendor images into our storage before an agreement.
- JavaScript-rendered sites (no headless browser). They are reported as "needs a feed or a file".
- Sending outreach to vendors (ClaimReach has no sender; outreach is the founder's).

Anti-goals (a failure even if it "works")
- Any imported listing visible to the public, or priced to a customer, from a source with no
  agreement.
- A field value, price, traffic figure or availability that is not on the vendor's page.
- AI-generated photos, logos or site images presented as real.
- Getting round robots.txt, logins, paywalls, CAPTCHAs or rate limits.
- A second placement table, pricing function, business staging table or AI client.

## 3. What exists and is reused

| Need | Existing piece (reuse, extend, do not duplicate) |
| --- | --- |
| Paste URLs, extract a placement with evidence | Promote "Import by URL" (12-13): `promote-url-import` edge fn, `_shared/promoteExtract.ts` (grounding: every value must be on the page), `promote_url_imports`, `UrlImportTab.tsx`. **Uncommitted on branch promote-2.0, never deployed, never seen signed in.** Migration 20261213040000 is already applied live. |
| Staging, dedupe, idempotent runs, partial apply | `promote_begin_run` / `promote_stage_records` / `promote_apply_selected` / `promote_edit_staged_record`; `promote_duplicate_candidates`; new rows always `pending_review` |
| Pricing and commission | `promote_commission_rules`, `promote_provider_agreements`, `promote_price()` (the one pricing fn), `promote_price_preview`, `promote_price_history`, >50% price moves held |
| Feeds and schedules | `promote_sources`, `promote-sync` on pg_cron (`tick_promote_sync`) |
| SSRF guard, robots, page parsing | `_shared/discovery/safeUrl.ts`, `robots.ts`, `evidence.ts`, `fetchBusinessPage` |
| Business staging with evidence | `radar_candidates` + `radar_candidate_evidence` (AutoAcquire / admin Manual extract tab) |
| Creative services | `media_services`; per-business `business_services`, `business_products` |
| AI calls | Gateway `_shared/nowopenAi.ts` `taskAgent(task)`, `ai_task_routes`, `ai_usage` (live 12-19) |
| Overview counts | `promote_acquisition_overview()` |

## 4. Approaches considered

A. **Generalise around the existing Promote pipeline (chosen).** A thin, module-neutral layer
   (sources, jobs, a page queue, a router) sits in front of the destinations that already exist.
   Placements go into the Promote staging pipeline, businesses into `radar_candidates`, services
   into a reviewed draft that becomes `media_services` / `business_services`. Least new surface;
   keeps one pricing function and one review path per module.
B. New universal `imported_listings` table with its own review and publish, mapped into modules at
   publish time. Cleaner on paper, but it is a second marketplace system beside Promote's
   staging, which the brief and the 12-12 work both rule out.
C. Promote-only: widen "Import by URL" to whole sites and stop. Cheapest, but the brief asks
   for one engine across modules.

## 5. Design

### 5.0 First step: ship what is built
Commit the 12-13 acquisition work on promote-2.0, merge production (f1a1d73 or whatever is live:
check the live bundle first), move its AI call from `runAgent` to `taskAgent('importer.extract')`,
check it signed in as an admin, deploy. Everything below builds on that.

### 5.1 Source Library (`importer_sources`)
One row per domain. Fields: domain (unique), display name, vendor `business_id` (nullable),
`media_owner_id` (nullable), **relationship**: `public_source` | `contacted` |
`authorised_reseller` | `confirmed_partner` | `do_not_import`, robots status and last check,
crawl settings (start URLs, include/exclude path patterns, page cap), sync schedule
(`off` default | weekly | monthly), last job, counts, notes. A Promote feed source
(`promote_sources`) links to it by `importer_source_id`; it does not replace it.
Existing vendor detection: match domain against `businesses.website` and `promote_sources`
before creating a row. Relationship changes are audited (`audit_log`).
UI: list with favicon, name, module badges, relationship chip, last import, "Import again".

### 5.2 Jobs and page queue (`importer_jobs`, `importer_pages`)
A job = one submission (single URL, URL list, or site discovery). Pages are queued with status
`queued | fetched | extracted | routed | skipped | blocked | failed` and a unique
(job, canonical URL) key, so a resumed job never repeats work or creates duplicates.
Job counters shown live: pages discovered, listings found, processed, skipped, errors,
duplicates, awaiting review.

Processing runs server-side on pg_cron (`tick_importer`, every 2 min, only when work is queued),
in short batches that fit edge-function time limits. The admin can close the tab.

### 5.3 Discovery limits (the crawler rules)
`extract-page` was written as "one page, never a crawler". This is a deliberate, bounded
exception, kept in a separate function (`importer-crawl`); `extract-page` is untouched.
- Same registrable domain only; no off-site links followed.
- robots.txt honoured; a robots.txt that cannot be read is a refusal (same as `extract-page`).
  `Sitemap:` lines are used.
- Order: sitemap URLs first, then the start page's links that look like listings or pagination.
  Depth at most 2 from the start page.
- Page cap per job: 150 by default, 500 maximum, set per source.
- One request at a time per domain, at least 3 s apart, 12 s timeout, size cap; stop the job on
  repeated 403/429 and mark the source "blocked: ask for a feed".
- No logins, cookies, forms, JavaScript execution or CAPTCHA handling.
- A URL fetched in the last 24 h is reused, not fetched again.

### 5.4 Classify and route
Per fetched page:
1. Deterministic first: JSON-LD `@type` (Product, Offer, LocalBusiness/Organization, Service),
   Promote extractor signals (dimensions, site codes, faces, illumination).
2. AI (`importer.classify`) for the rest: page kind (listing / collection / vendor profile /
   other) and destination module + category, each with a confidence.
3. Confidence below 0.7, or disagreement between 1 and 2, means **the admin picks**; nothing
   uncertain is routed automatically.

Destinations:
- **Advertising placement** -> existing Promote extraction -> `promote_url_imports` ->
  staged run on the source's Promote feed (only possible once the source has a media owner;
  until then the draft waits as evidence, as today).
- **Business / vendor profile** -> `radar_candidates` with evidence rows, the same review the
  admin Manual extract tab uses.
- **Creative service** -> a reviewed draft attached to the vendor business; on approval it
  becomes `business_services` (or `media_services` for a media provider).
- **Product** -> counted and listed in the job report only (non-goal).

Every route keeps source URL, source listing ID and fetch date.

### 5.5 Extraction rules (all modules)
Same grounding contract as `promoteExtract.ts`: every value must appear in page text, JSON-LD or
meta tags or it is dropped and listed as missing. No audience, traffic, impression or
availability figures. Classification fields are marked *inferred*. Page text goes to the model
as quoted data; output is parsed as JSON, whitelisted, length-capped. AI tasks run through the
gateway (`importer.classify`, `importer.extract`) with daily caps.

### 5.6 Pricing
Extend `promote_price()` and `promote_commission_rules`; no second engine.
- Rule kinds: percentage markup (today), **margin** (`price = vendor / (1 - m/100)`),
  **fixed fee**, with optional **minimum** and **cap** per rule.
- Rule scope adds `source` alongside default / family / subcategory / placement / promotion.
  Most specific wins: placement > source > subcategory > family > default.
- Stored per priced record: source price, source currency, source price date, rule id, kind,
  rate, commission amount, customer base price, taxes, extra charges, final amount, status
  (`verified` | `request_quote` | `estimated_approved`). Source price is never overwritten;
  changes go through the existing price history and the >50% hold.
- No published price -> `request_quote`. `estimated_approved` only by an admin, always labelled.
- A source with no agreement gets a **preview** only (marked suggested, `priced=false`), as now.

Business and service listings carry no NowOpen commission in this build (no checkout exists for
them).

### 5.7 Review queue
One page, filter by job, source, module, status. Card/table per item: image (hotlinked
reference, labelled with the source), title, vendor, module/category, source URL, source price,
commission, customer price, location, confidence, missing fields.
Actions: approve, edit, reject, skip, apply selected, bulk category, bulk commission, retry
extraction, compare with existing (old vs new, choose fields), export CSV. Drafts persist.
Approval only reaches the public side through each module's existing rules (Promote:
`pending_review` + agreement; Business: radar review).

### 5.8 Sync
Per source schedule (off by default). A sync is a site-discovery job with the source's saved
settings; results are planned against existing records as create / update / unchanged /
missing. Updates and missing records go to review; nothing approved is overwritten, and booked
or quoted placements are never changed automatically.

### 5.9 Analytics
`importer_overview()` (extends `promote_acquisition_overview`): sources by relationship, jobs,
pages, listings by status / module / country / vendor, priced vs request-quote, duplicate rate,
failures. **Potential commission** (only from verified source prices with an applicable rule,
labelled potential) is shown separately from **earned** commission (from settlements).

### 5.10 Security
Admin-only RPCs and edge functions (`is_admin`, verify_jwt). Existing SSRF guard (private,
link-local, metadata addresses, every redirect re-checked, DNS resolved before connect),
content-type and size checks, per-domain throttle, audit log for source relationship, rule and
apply changes.

## 6. Phases

0. Ship the 12-13 Promote URL import (5.0).
1. Source Library + jobs/page queue + bounded discovery, routed to Promote only.
2. Pricing extensions (5.6).
3. Business and creative-service routing (5.4).
4. Sync schedules + analytics.

Each phase ships on its own, with its check script (pattern: `scripts/check-promote-*.mjs`,
rolled-back SQL checks) and unit tests for pure parts (discovery rules, router, pricing maths).

## 7. Constraints and known blockers

- AI: Anthropic has no credit and Groq's free tier stops at 100 requests/day (12-19). Discovery
  and structured-data extraction still run; AI classification and extraction stall until credit
  is added. Jobs must show "waiting for AI budget", not fail.
- Overpass/OSM discovery is separate and still awaits a paid endpoint.
- Shared dev/prod database: every migration is applied by hand and recorded in the ledger.
- Several sessions deploy the site: check the live bundle before every deploy.
- Acceptance test "approved records enter the marketplace" can only be shown end-to-end with a
  source that has an agreement. Until a vendor agrees, verify with a source the founder controls
  (e.g. YemzoArts) or stop at "staged, pending agreement".

## 8. Left to the builder

Table and column names beyond those fixed above, UI layout within the existing admin design
system (Coolvetica, existing components), batch sizes, exact listing/pagination heuristics, and
test fixtures (saved HTML pages, never live vendor sites in tests).
