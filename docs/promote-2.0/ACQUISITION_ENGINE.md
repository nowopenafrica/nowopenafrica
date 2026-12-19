# Promote: Inventory Acquisition Engine (URL import, bulk review, pricing preview)

Founder brief 2026-12-13. Audit and plan first, then build. Branch `promote-2.0`,
fast-forwarded to production `0e011e3` before this work.

## 1. What already exists (reused, not rebuilt)

| Brief asks for | Already live (Promote 2.0 phases 2-4) |
| --- | --- |
| Bulk import CSV / XLSX / JSON / XML | Integration Centre upload, parsed in the browser by `_shared/promoteFeed.ts` (same parser as scheduled feeds), column aliases, per-row validation |
| Validate, dedupe, idempotent, resumable | `promote_begin_run` (idempotency key) → `promote_stage_records` (create / update / unchanged / hold / reject, duplicate detection by 30 m radius or same name+city) → `promote_apply_run`; `promote_fail_run` backoff and dead letters; `promote_retry_run` |
| Never publish straight from a source | Applied rows are always `pending_review`; an admin lists them with `admin_review_placement`. Apply needs an active source linked to a media owner that is not rejected |
| Commission engine | `promote_commission_rules` (default 7.5 %, family, subcategory, placement, promotion), `promote_provider_agreements` (reseller / referral, per supplier), `promote_price()` is the one pricing function; provider rate is never overwritten; all term changes audited |
| Price history, supplier price changes | `promote_price_history` trigger; >50 % price moves held for a person |
| Sources dashboard, kill switch, rate limits | `promote_sources` (kind, status, schedule, freshness, rate limit, PROMOTE_FEED_* secrets only), Integration Centre Sources tab |
| Feeds and sync | `promote-sync` edge function on pg_cron, stale sweep |
| Status ladder | `advertisements.lifecycle`, `placement_availability` (confirmed, expiring), owner verification, agreements |
| Discovery | `promote-discover` (OSM, awaiting a paid Overpass endpoint), Discovered sites tab |

## 2. Gaps this work closes

1. **Import by URL** (new): paste 1-25 links, server-side extraction, AI structuring, evidence and confidence per field, admin edit, then into the same staging pipeline.
2. **Select and apply part of a run** (new): review 500 rows, apply 300, keep 200 staged.
3. **Edit a staged row** (new): fix a field and have it re-validated and re-planned.
4. **Pricing preview** (new): provider price, commission %, where the % comes from, commission, customer price, before anything is applied.
5. **Acquisition overview** (new): counts across sources, imports, runs and placement lifecycle.

## 3. Design decisions

- **One pipeline.** A URL import ends as records staged in a normal sync run. No parallel placement table.
- **A public page is not permission.** Extraction never sets availability, verification or bookability. Drafts can only be sent to a source that is linked to a media owner; with no supplier relationship the draft waits as evidence. Applying still needs an active source and creates `pending_review` rows.
- **Nothing invented.** Every AI-extracted value must be found in the page (text, JSON-LD or meta tags). Values that are not found are dropped and listed. Audience, traffic and impression figures are not extracted at all. Classification (subcategory, rate period) is marked *inferred*.
- **Prompt injection.** Page text is passed as quoted data; the model's output is parsed as JSON, filtered to a whitelist of keys, length-capped and grounded. Nothing in the output can call a tool or change a setting.
- **Polite fetching.** https/http public hosts only (private and metadata addresses refused), robots.txt path rules honoured for our user agent, 12 s timeout, size cap, one request at a time per domain with a gap. Blocked pages are reported as blocked; no workaround is attempted.
- **Asynchronous.** The edge function records each URL as `queued`, answers at once, and processes in the background; the page polls. Failed imports can be retried; a URL imported in the last 24 h is reused, not fetched again.

## 4. Not in this build (honest list)

- Country-scoped commission rules and fixed-fee commission (agreements are per supplier; platform rules are default / family / subcategory / placement).
- Image similarity in duplicate detection; merge UI (duplicates are held for a person, as before).
- Interactive placement map, automatic mockups, supplier self-claim of imported inventory, Africa coverage index page.
- Any named directory (VacantBoards, Alternative Adverts, LASAA, OHMSA, OOH Central) as a live integration: they remain partnership targets.
