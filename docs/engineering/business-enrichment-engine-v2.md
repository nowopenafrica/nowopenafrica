# Business enrichment engine v2 (2026-12-07)

The brief asked for an MCP-powered enrichment engine. Most of it already existed
(evidence, jobs, proposals, content provenance, owner sync preferences, admin
workspace, claim guard). Measuring the live database showed why profiles were
still empty, and v2 fixes that rather than building a second system.

## What was measured

| | |
|---|---|
| Public listings | 14,841 (14,832 unclaimed) |
| Description under 80 characters | 14,276 |
| No About | 14,811 |
| Have a website | 2,492 (2,080 with a thin description) |
| Website facts extracted, ever | 377 descriptions, ~1,900 other fields |
| Text proposals ever created from them | **0** |
| Failed jobs: "Invalid gzip header" | 1,647 |
| Failed jobs: duplicate evidence | 673 |
| Jobs released as hung | 400 |

## Causes and fixes

1. **The auto-apply bar was used as the proposal floor.** The executor passed
   `business_sync_preferences.approval_threshold` (default 80) as the floor for
   *proposing*; every website fact scored a flat 30. Now the engine's own floor
   applies; the 80 bar stays where it belongs, in `auto_apply_due_proposals`.
2. **Confidence came from nowhere.** `supported_by` was accepted if three
   characters long. `_shared/enrichment/grounding.ts` now checks every fact
   against the page we fetched: the quote must be on the page, the value's words
   must be covered by it, the page must name the business, and the value must be
   a sensible length. Official site passing all checks = 75; verified but weak =
   40; unverifiable = 0 (marked made-up). This is also the prompt-injection
   defence: text a page plants for a model cannot pass as a quote it never had.
3. **Page fetching crashed jobs and was open to SSRF.** `safeFetch.ts`: never
   throws, 12 s timeout, 1.5 MB cap, http(s) on public hosts only (private,
   loopback, link-local, metadata, mapped-IPv6, integer-IP hosts refused, every
   redirect re-checked), honours a blanket `Disallow: /` in robots.txt.
4. **Evidence dedupe never matched** (`.eq("superseded_at", null)` is never true
   in SQL) and the unique index allowed one value per field per source for ever.
   Fixed with `.is()`, a value hash in `evidence_hash`, and a link-to-existing
   fallback on conflict.
5. **The queue spent its runs on businesses with nothing to read.** Websites with
   thin profiles now go first (priority 30), every website gets one engine-v2
   catch-up pass, everything else waits `refresh_days` (30).

## Policy (migration 20261207040000)

`business_enrichment_settings`, one row, admin-only (RLS on `is_admin()`),
edited in Admin → Oversight → Enrichment Engine Ops → Profile enrichment policy.

- **Auto-publish ships OFF.** Until switched on, every grounded fact waits in
  Change proposals, where the reviewer now sees the source's verbatim quote.
- When on, it applies only to **unclaimed** listings, only fields in
  `auto_publish_fields` (description/tagline/about by default; contact and
  identity fields are refused by a CHECK), only from `official_website`, only at
  confidence >= 70, only when the **live** field is empty or shorter than
  `stub_length`, and at most `max_auto_publish_per_day`. Claimed and
  claim-pending listings are never touched; they follow their owner.
- `paused` stops queueing and execution. `ai_daily_call_cap` stops model calls.

Verified on production in rolled-back transactions: off → nothing applied; on →
stub filled with the note "Auto-published by platform enrichment policy
(unclaimed listing)"; a listing with real text untouched; a claimed listing's
proposal stays pending. The migration would lift 555 queued jobs to the front.

## Deliberately not built

- **Write-capable MCP tools.** AI Connect stays public and read-only with draft
  links (founder decision 2026-12-06: Supabase OAuth tokens are full user JWTs).
  Admin enrichment runs from the admin console, not from external agents.
- **Google Places / scraped directories** as sources: licence terms forbid it.
- **Generated vision/mission/portfolio.** Nothing is invented; only facts a
  business published about itself are proposed.

## Deploy order

1. Apply the migration (`supabase db query --linked -f ...`), record it in
   `supabase_migrations.schema_migrations`.
2. Deploy `enrich-business` (it writes `evidence_excerpt`, which needs step 1).
3. Deploy the site (`npx vercel --prod --yes`) from this branch (built on
   cdd9cee, so /mcp is kept).

## Deployed 2026-12-07

- Migration applied to production and recorded in the ledger; objects verified
  (settings row, evidence_excerpt, enrichment_overview, v2 auto-apply and queue).
  551 queued website jobs lifted to priority 30.
- `enrich-business` deployed (f84ab8f, then 887f973: the first live run showed
  the reasoning model spent its whole 1,200-token budget and returned no JSON,
  so the budget is now 3,500 and every empty outcome leaves a note).
- Site deployed from this branch; live bundle `index-Djapd61u.js`; the policy
  card renders in /admin-creator?section=enrichment-ops with real counts; /mcp
  still answers.
- Auto-publish remains OFF.
