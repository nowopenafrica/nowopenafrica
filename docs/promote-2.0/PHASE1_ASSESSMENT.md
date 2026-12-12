# Promote 2.0, Phase 1: audit and implementation assessment

Date: 2026-12-12. Branch `promote-2.0`, cut from production commit `ca8ac16`.
Brief: "Promote Intelligence & Inventory Network" (founder, 2026-12-12).
Status: **audit only. No migration, no data change and no deploy has been made.**

---

## 1. What the live inventory is today (measured on production, 12-12)

| Measure | Value |
|---|---|
| Placements in `advertisements` | **97** (89 `active`, 8 `pending`) |
| `provenance` | 97 `unverified_import` |
| `lifecycle` | 97 `imported` |
| Created | all 97 between 2026-08-24 and 2026-08-26, by a bulk insert |
| Linked to a media owner (`owner_id`) | **0** |
| Linked to a user or business | **0** |
| `rights_verified_at` set | **0** |
| `media_owners` rows | **0** |
| Availability confirmations (`placement_availability`) | **0** |
| Placement claims | **0** |
| Price source rows | 97, all `source_listed` / "published rate card", but **no rate card, URL or document is stored for any of them** |
| Photos | 97 of 97 are Pexels/Unsplash stock (already labelled "Stock photo — not this site") |
| Coordinates | **none**: the table has no latitude/longitude columns |
| Title names a different city from `location` | **16** (e.g. "Corner Screen, Plateau, Abidjan" filed as Windhoek; "Street Pole Network, Algiers" filed as an Airport in Marrakech; "Mall Screen Network, Gaborone" filed as Lusaka) |
| Countries | 21 (NG 53, ZA 8, GH 6, KE 6, EG 4, others 1–2) |
| `type` | free text, 13 values (Billboard 38, Digital Screen 13, Transit 10, Airport 9, Vehicle Wrap 9, …) |

**Verdict:** these 97 rows are exactly what the brief says it does not want. They have no source, no owner, stock photos, unconfirmed prices, and 16 of them have a mismatched location. They are already worded honestly on screen ("indicative", "not confirmed", stock-photo captions), but they are still presented as placements you can plan, enquire about and pay for. The label "published rate card" is itself an unsupported claim, because no rate card is on file.

Other money facts:
- `advertisements.pricing` is stored in **USD** and converted for display, but the `currency` column says `NGN` on every row. `rate_amount` and `rate_period` (the newer, correct fields) are empty on all 97.
- `promotion_orders`: 0 rows. `ad_campaigns` (media plans) can only reach `draft`, `enquiry_sent` or `archived`, so no "confirmed" state exists, which is correct.

## 2. What already exists and works (keep it, extend it)

The earlier Promote work (Oct–Nov 2026) already built a good part of the brief's foundations. None of it needs rebuilding.

| Brief section | Already built | Where |
|---|---|---|
| Trust and verification (§5, §6) | Append-only `placement_availability` with freshness by medium (outdoor/transit 30 days, digital 14, broadcast/print/online 7). "Available" shows only with an in-date confirmation covering today. Price basis per field (`placement_field_source`). Public view `placement_trust`. All wording in one file. | `20261109*_placement_trust*.sql`, `src/lib/promote/trust.ts` |
| Media owners (§3B, §8) | `media_owners` + `media_owner_contacts`, verification = company registration + one site proof, document storage, admin approve/reject RPC with audit | `20261111*_partner_portal*.sql`, `src/lib/promote/partner.ts`, `mediaOwners.ts` |
| Provider portal (§8) | Dashboard "Media owner" tab: verification, add/edit own placements, availability updates, claim an existing placement. Owner placements wait in `pending_review` until an admin approves. | `src/components/dashboard/MediaOwnerTab.tsx`, `OwnerPlacementForm/List`, `PlacementImport` |
| Bulk import (§3C) | CSV and XLSX with field mapping, validation and preview | `src/lib/promote/placementImport.ts` (725 lines, tested) |
| Admin (§12B) | `MediaOwnersPanel` with 3 queues (owners, placements, claims); lifecycle changes only through `set_placement_lifecycle` | `src/components/admin/MediaOwnersPanel.tsx` |
| Public listing rule | One rule hides `pending_review`, `rejected`, `archived` everywhere public, including the sitemap and chatbot | `src/lib/promote/listing.ts` |
| Campaign planning (§10) | Media plans (`ad_campaigns`), plan tray, never sums prices of different bases, a line with no duration costs null, not 0 | `src/lib/promote/campaigns.ts`, `campaignPlan.ts`, `/advertise/plan` |
| Advertiser hub (§9) | `/adverts`: request bar, 6 goals, budget mix, medium browser, artwork preview sized to the placement | `src/components/promote/*` |
| AI and agents (§11) | Chatbot reads inventory; the public MCP server exposes `search_advertising_placements` and `prepare_placement_enquiry`, which already describe prices as estimates and never claim availability | `supabase/functions/chatbot`, `api/mcp.ts` |
| Background jobs (§14) | 25 pg_cron jobs calling edge functions (discovery, enrichment, publishing, expiry sweeps). This is the proven pattern for sync. | `cron.job` |
| Payments | Paystack `placement_booking` checkout | `supabase/functions/_shared/payments/checkout.ts` |

## 3. What is missing (gap against the brief)

| Brief need | State | Notes |
|---|---|---|
| Structured taxonomy, 7 families → subcategory → format (§4) | **Missing** | `type` is free text. The Creative Atlas (5 levels, tables + seed + admin) is a working model to copy. |
| Coordinates, map discovery (§9) | **Missing** | No lat/lng columns. A map can only show placements that have real coordinates, so it would start empty. |
| Price history (§6, acceptance 5) | **Missing** | A price edit overwrites the old one. |
| Commission engine (§7) | **Missing** | No commission table, no single pricing function, no reseller/referral flag. |
| Multi-currency, done properly (§7) | **Partial / inconsistent** | Legacy `pricing` (USD) vs `rate_amount` + `currency`. No exchange-rate snapshots. |
| Sources, connectors, sync runs, sync log (§6, §12C) | **Missing** | No `source_id` + `external_id`, so a re-import cannot update a row or avoid duplicating it. |
| JSON / XML / feed imports (§3C) | **Missing** | Only CSV/XLSX, only from the browser, only create. No update or archive of existing rows. |
| Duplicate detection (acceptance 6) | **Missing** | |
| Quotation → booking state machine (§10) | **Partial** | Plans reach `enquiry_sent`; Paystack can take money; there is no quote, no provider confirmation step, no proof of deployment. **Open founder decision 1** (Nov): a visitor can currently pay "to reserve these dates" before any owner has confirmed. The brief says a booking must never be confirmed by a request alone. |
| Provider team members, enquiry inbox, statements (§8) | **Missing** | |
| Settlements, transaction accounting (§7, §12E) | **Missing** | |
| Sync dashboard, integration centre (§6, §12C–D) | **Missing** | |
| AI media-plan builder (§11) | **Partial** | Chatbot search exists; no budget optimiser or plan generator. |

## 4. External sources: what is true today

No provider in the brief (VacantBoards, Alternative Adverts, LASAA, OHMSA, OOH Central, JCDecaux) has a partnership, feed, API key or data licence with NowOpen. Earlier work already recorded these as **partnership targets, never scraping sources**. The rule stays:

- Build the connector architecture now, with one connector type per access method (authorised JSON/XML feed, partner CSV/XLSX upload, partner API, manual entry).
- Each named provider gets a source record marked **"awaiting provider access"**, listing exactly what we need from them (feed URL or API key, redistribution permission, commission terms).
- LASAA and OHMSA directories are **verification references** (is this practitioner/structure approved?), not inventory and not permission to resell.
- Outreach to providers is a human, commercial step. The system can draft invitations; it does not send them unasked.

## 5. Decisions the founder needs to make before Phase 2

1. **The 97 legacy placements.** Recommended: take them off public surfaces (lifecycle `archived` with reason "no verified source", reversible, nothing deleted). Keep them in the database as a prospect list: each names a site and a likely owner to approach. Promote then shows an honest empty state, "Inventory is being onboarded from verified media owners", plus "List your inventory". The alternative is to keep them public under a new "Market reference — not bookable" label, with enquiry but no payment.
2. **Payment before provider confirmation** (the open decision from November). Recommended: quote first. The advertiser requests, the provider confirms dates and price, NowOpen issues the quote, the advertiser accepts and pays, then the booking is confirmed. Turn off "Pay to reserve these dates" until the provider confirms.
3. **Default commission and model.** Recommended: 7.5% default, stored per agreement, effective-dated; every provider agreement records `reseller` or `referral`. No commission shows on a placement whose owner has not agreed to it.
4. **Commission disclosure.** The brief asks to show provider price, NowOpen fee and total separately. Confirm that the provider's own rate may be shown publicly, per provider (some will not allow it).
5. **First market.** The brief says Lagos and Abuja first. Confirm, so taxonomy defaults, currency (NGN), and LASAA verification fields are built for it first.

## 6. Implementation plan (each phase ends with a report and a founder check)

**Phase 2 — Inventory foundation (database + admin).** Additive migrations only; existing columns stay.
- `promote_taxonomy` (family → subcategory → format, with pricing models and spec templates), seeded from the brief's 7 families; `advertisements.format_id`.
- Location: `latitude`, `longitude`, `geo_precision` (`exact` / `street` / `city`), `region`, `district`, `landmark`. A map pin only for `exact`.
- Money: make `rate_amount` + `currency` + `rate_period` authoritative; one-off backfill from legacy `pricing`; `promote_price_history` (append-only, written by trigger).
- Sources: `promote_sources` (provider, connector type, schedule, freshness, status, "awaiting access" requirements), `promote_sync_runs`, `promote_sync_events`, `promote_import_records` with `UNIQUE (source_id, external_id)` so re-imports update rather than duplicate.
- Commission: `promote_commission_rules` (default / provider / category / placement, effective dates) and **one** SQL function `promote_price(advert, period, units)` that returns provider price, commission, taxes, total. The frontend, chatbot and MCP all call it. Commission is never stored back into the provider price, so it cannot be applied twice.
- Checks: rolled-back SQL test file in the same style as `check-placement-trust.sql` (RLS isolation between two providers, price history, commission once, dedupe).

**Phase 3 — Sync engine.** Edge function `promote-sync` scheduled by pg_cron (no new Vercel function: the 12-function cap is reached). Connectors: `partner_upload` (CSV/XLSX/JSON/XML, staged then applied), `json_feed`, `xml_feed`, `partner_api` (interface only until a partner gives access). Idempotent runs, backoff, dead-letter status, per-source rate limits, stale-inventory sweep that downgrades availability once freshness passes. Admin Integration Centre.

**Phase 4 — Commercial and booking.** Quote requests → provider response → NowOpen quote (priced by `promote_price`) → advertiser accepts → Paystack → booking confirmed → proof of deployment → completed. Provider enquiry inbox. Settlements ledger. Exchange-rate snapshots stored per quote.

**Phase 5 — Marketplace experience.** Search by country, city, medium, budget and duration; map with exact-coordinate pins only; placement page with freshness, fee disclosure and creative specs; provider profile pages.

**Phase 6 — AI.** Natural-language brief → structured filters → only real rows from the database → media plan priced by `promote_price`, with every unknown marked "needs confirmation". No invented audience figures.

**Phase 7 — Testing and release.** RLS and isolation tests, pricing tests, duplicate ingestion tests, booking flow, deploy with `npx vercel --prod`, verify on the live bundle.

## 7. What will not happen without explicit approval

- No migration is applied to production (dev and production share one database).
- No row in `advertisements` is archived or changed.
- No provider is contacted, and no external site is scraped.
- No commission is shown on any placement until an agreement row exists for its provider.

---

## 8. Decision log

**2026-12-12 — Decision 1 answered: archive the 97 from public.** Done the same day on production:
- Snapshot of all 97 rows before the change: `docs/promote-2.0/legacy-97-snapshot-2026-12-12.json`.
- Each row moved `imported` → `archived` through `set_placement_lifecycle` (guarded: aborts unless exactly 97 unsourced, ownerless, imported rows match). 97 `audit_log` rows carry the reason. Nothing deleted; `status`, prices and every other column untouched.
- Result: anonymous REST read of listed placements returns `[]`; `placement_trust` public rows 0; no saved media-plan lines referenced them (`ad_campaign_placements` = 0). Direct links to an old placement show "No longer offered" and are not indexed (existing `AdvertDetail` rule).
- To reverse one: `select set_placement_lifecycle('<id>', 'imported', '<reason>');` as admin.
- Copy fix on branch `promote-2.0` (not deployed): `MediumBrowser.tsx` no longer shows "Rates are derived from published Nigerian OOH rate cards" (shown only when placements exist, with no blanket rate-card claim), and the empty state invites media owners to list their sites. Typecheck clean, 338 Promote tests pass, checked in the browser on localhost:5192.

Decisions 2–5 are still open.

**2026-12-12 — Decisions 2–5 approved by the founder ("approve all"), as recommended:**
2. Quote first: no payment before the media owner confirms and the advertiser accepts a quote.
3. Default commission 7.5%; each provider agreement records `reseller` or `referral` and its rate.
4. Provider's own rate shown only where its agreement says `disclose_provider_rate`.
5. First market: Lagos and Abuja (NGN, LASAA verification reference).

## 9. Phase 2 foundation — done 2026-12-12

- Migration `20261212120000_promote_inventory_foundation.sql` APPLIED to production and recorded in the ledger (291). Additive only; no existing row changed.
  - Taxonomy: 7 families, 102 subcategories from the brief; formats table empty (no invented specs).
  - `advertisements` + subcategory, format, latitude/longitude with `geo_precision` (a map pin needs `exact` + coordinates), region/city/district/landmark, production and installation costs; `rate_period` also allows spot / insertion / campaign.
  - `promote_price_history` (append-only, trigger on every rate change), `promote_currencies` (12), `promote_fx_snapshots`.
  - `promote_provider_agreements` + `promote_commission_rules` (default 7.5% seeded), both audited to `audit_log`.
  - `promote_price(advert, units, on)`: the one pricing function. No agreement → `priced=false, reason=no_agreement`. Reseller: customer pays provider + fee. Referral: customer pays provider price, provider owes fee. Commission on media only, never stored back into the rate. Undisclosed provider rates are null for the public.
  - `promote_sources` / `promote_sync_runs` / `promote_sync_events` / `promote_source_records` (UNIQUE source + external id). Named providers seeded as `awaiting_access` (VacantBoards, Alternative Adverts, JCDecaux Africa) or `directory_reference` (LASAA, OHMSA, OOH Central); a reference can never be made an active connector.
  - `promote_duplicate_candidates` view (same subcategory within 30 m, or same title in the same city).
- Checks: `node scripts/check-promote-foundation.mjs` (12 rolled-back checks, also `--dry-run`) all pass live; trust (updated for the archived legacy rows) and partner-portal suites pass. Logged-out REST: taxonomy readable; agreements, sources, price history, duplicates refused; commission rules return nothing.
- Quote first in code: placement page's main action is "Request a quote" (opens the enquiry with the dates filled in) and says nothing is paid until the owner confirms; the `placement_booking` checkout on the server returns 409 for every request until Phase 4 adds accepted quotes.
- `src/lib/promote/pricing.ts`: typed reader for `promote_price` (adds nothing itself).

**Next (Phase 3):** `promote-sync` edge function on pg_cron with upload / JSON / XML connectors, stale sweep, admin Integration Centre; owner form fields for taxonomy, coordinates and structured rates; admin agreement editor.

## 10. Phase 3 sync engine and Integration Centre — done 2026-12-12

- Migration `20261212140000_promote_sync_engine.sql` APPLIED to production and recorded in the ledger (292). Additive; no existing row changed.
  - One path for every import: `promote_begin_run` (one run per idempotency key) → `promote_stage_records` (each record validated and planned: create / update / unchanged / hold / reject, with reasons; nothing touches placements) → `promote_apply_run`. Uploads stop at staged for an admin to review.
  - Applying never lists a placement: new rows are `pending_review`, linked to the source's media owner, provenance `partner_rate_card`, pricing source "feed: <source>", price history attributed to the run, availability recorded with method `feed`.
  - Held for a person, not applied: a price moving more than 50%, and a record that looks like a placement already on NowOpen (same site within 30 m or same name in the city).
  - Full-inventory runs mark records the provider no longer lists as removed and unavailable; nothing is archived or deleted.
  - Refused: prospects and directory references (no connector), sources that are not active, sources with no media owner or a rejected one.
  - Failures back off 5, 10, 20, 40 min (capped at 6 h); the 5th failure is dead and kept; 3 in a row mark the source failing. A daily sweep (`nowopen-promote-stale-sweep`, 04:40) marks active sources with no success inside their freshness window as failing.
  - `tick_promote_sync` on pg_cron every 15 min calls the edge function only when a feed is due. Today no source is active, so it calls nothing.
  - A source can name only a `PROMOTE_FEED_*` secret (never the service key) and only an https feed.
- Edge function `promote-sync` DEPLOYED: fetches JSON / XML feeds (https only, no private addresses, 10 MB, 30 s, redirects checked), parses, stages, and applies only when the source has `auto_apply` on. Automation key or an admin's JWT; fails closed. Live: no key → refused; automation "due" → nothing due.
- One parser, `supabase/functions/_shared/promoteFeed.ts`, for scheduled feeds and admin uploads alike: CSV, XLSX (first sheet), JSON, XML; common provider column names; a per-source field map and admin-set defaults; never invents a value (no guessed city, coordinates or precision); an unreadable price is rejected, never 0. 18 tests.
- `/admin/promote/integrations` (admins only, linked from the admin dashboard): every source with its status, connector, owner, last success, errors and what NowOpen still needs; edit and add sources; upload a file, see its problems, stage it, review every row, apply or discard; every run with counts, retries and events.
- Checks: `node scripts/check-promote-sync.mjs` (14 rolled-back checks, also `--dry-run`) pass live, with the foundation (12), trust and partner-portal suites. Logged-out REST: staged records, runs, sources and every sync function refused.
- Awaiting provider access (unchanged, nothing faked): VacantBoards, Alternative Adverts, JCDecaux Africa need an agreement, a feed or export, and permission to list. When one agrees: add its media owner, link it, choose the connector, set the feed URL and `PROMOTE_FEED_*` secret (or upload its file), review the first run, then switch on the schedule.

**Not in Phase 3 (moved):** owner form fields for taxonomy, coordinates and structured rates, and the admin agreement editor go with Phase 4 (quotes), where the provider portal is reworked.

## 11. Phase 4 report (2026-12-12): quotes, booking, proof, settlements

Live: migration 20261212160000_promote_quotes (ledger 293), commit 2ef5256, bundle index-DjNtGvzo.

**Flow:** the advertiser (signed in) requests exact dates. The media owner confirms them with their price for those dates (media only, then printing and installation, and whether tax is included), or declines with a reason. NowOpen issues the quote under the owner's agreement in force: reseller adds the fee for the advertiser; referral charges the owner's price and deducts the fee from the payout. The quote is valid for 7 days, never past the day before the start date. The advertiser accepts and pays; the owner adds their own photos as proof (stock images are refused); then the booking completes.

**Money:**
- Figures are frozen when the quote is issued (trigger), and status only moves forward.
- payment-checkout charges the accepted quote's own currency and amount exactly, and only for its signed-in requester.
- initialize-transaction (which takes its userId from the request body) refuses quotes.
- The webhook and verify-payment call promote_quote_mark_paid. It requires a server-priced paid intent whose amount and currency match the quote, and live money unless PAYMENTS_GRANT_TEST_CHARGES=1. Test charges are recorded as test only.
- Each paid booking gets one settlement row (collected, commission, owed to provider). Payouts are recorded by an admin with a transfer reference.

**Screens:**
- "Request a quote" on owned placements; ownerless placements still send an enquiry.
- /promote/quotes for the advertiser: accept, pay, cancel, see proof.
- A quote inbox in the dashboard's Media owner tab.
- "Type, map and costs" per owner placement (owner_set_placement_details).
- Integration Centre tabs: Agreements and Quotes & settlements.

**Other:**
- Notifications go to both sides and to the admins when a confirmed quote has no agreement.
- The daily expiry cron is nowopen-promote-expire-quotes.

**Checks:** check-promote-quotes 11/11 (dry run and live). Sync 14/14, foundation 12/12, drift OK, typecheck clean. Vitest: 9653 run, 1 failure, the existing fetchAllBusinesses column test, which is unrelated.

**Not done / needs the founder:**
- No media owner has an agreement yet, so no quote can be issued until one is added in Agreements.
- Production Paystack keys are still test keys, so no quote can actually become paid until live keys are set.
- Payouts are manual.

## 12. Hidden discovery (2026-12-12, commit 1483eea, live)
- Founder chose "Build both, hidden". Nothing discovered is public or offered for sale.
- Directory prospects: a weekly sweep (and a "Find prospects now" button) adds businesses in advertising and billboard categories to Sources as awaiting_access. The first run matched 0: the only candidates are categorised elsewhere or owned by admins.
- OpenStreetMap sites: an admin-only table, refreshed weekly, credited "© OpenStreetMap contributors (ODbL)". An admin lists a site as an ownerless placement (enquiries and claims only) or dismisses it.
- **Awaiting provider access:** the public Overpass server (overpass-api.de) permanently bans calls from Supabase's shared cloud addresses and asks automated users to run their own Overpass or use a commercial service. The connector is built; it needs the secret OVERPASS_URL pointing at one of those. Until then each run returns "awaiting_endpoint" and records nothing. Expected yield once connected: about 13 billboards (11 Lagos, 2 FCT) with almost no tags.
