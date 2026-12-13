# Media Engine Phases 1–2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden NowOpen's cloud publisher (attempt log, missed posts, uncertain lookups, alerts, heartbeat, emergency stop), then add a per-channel slot calendar with an automatic planner, recycling and coverage.

**Architecture:** Everything stays in the existing Brand Social system. Pure rules live in `src/lib/*.ts` (import-free) and are copied to `supabase/functions/_shared/` by `npm run sync:brand-social`. Edge functions run on Supabase pg_cron, and the admin UI lives in `BrandSocialPanel` tabs. Per-channel times come from a new `variants.planned_at` that overrides `content.planned_at`.

**Tech Stack:** React + TS + Vite, Vitest, Supabase (Postgres, pg_cron, Deno edge functions), Resend via `_shared/notify.ts`.

**Spec:** `docs/autonomous-media-engine/DESIGN.md` (same folder as this plan). Audit: `AUDIT-2026-12-13.md`.

## Global Constraints

- Work in a new worktree `nowopen-media-engine` on branch `media-engine`, cut from `0e011e3` (current production). Never deploy without `0e011e3` in history.
- One Supabase project is both dev and production. Every migration is applied by hand with `npx supabase db query --linked -f <file>` and recorded in the migration ledger. Never use `db push`.
- Edit `src/lib/brandSocial.ts`, `brandPublish.ts` and new pure files, then run `npm run sync:brand-social`. Add each new pure file to `FILES` in `scripts/sync-brand-social.mjs`.
- Pure rule files import nothing.
- Deploy edge functions without `--no-verify-jwt`; `config.toml` governs. Cron-called functions check `x-automation-key` against `AUTOMATION_SECRET` and fail closed.
- When `_shared/brandPublish.ts` or `_shared/brandSocial.ts` changes, redeploy every importer: brand-social-dispatch, brand-social-generate, brand-social-publish, plus the new functions.
- Timezone `Africa/Lagos` (UTC+1, no DST). Use the `lagosDay` / `lagosLocalToUtc` helpers and never UTC dates for days.
- Supabase calls check `{ data, error }`. PostgREST caps reads at 1000 rows.
- Publishing never calls AI. Nothing is auto-approved.
- The planner only plans channels whose `publish_route` is `meta_direct` or `direct`. Postiz lanes keep their own times until a channel moves.
- Copy follows the NowOpen voice: plain, no emoji, no hype. Touch targets are at least 44px.
- Checks before every commit: `npm run typecheck`, `npx vitest run <touched tests>`, `npm run check:all`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **The tick dies mid-publish** (edge timeout after the network accepted the post). The variant stays `sending`. The next tick must route it through the uncertain lookup and must never re-publish blindly. Task 3 adds the test `stale sending becomes UNCERTAIN, not pending`.
2. **The emergency stop is pressed while a tick is running.** That tick may finish its current variant, but no new claim may start after the stop. Task 3 re-reads the flag before each claim and tests `stop between claims halts the batch`.
3. **Supabase is down for 6 hours.** On return, evergreen posts are re-planned, dated posts go to `missed`, and nothing floods out at once. Task 1 `missedAction` tests plus the planner's per-slot assignment.
4. **The same unit lands on one channel twice within 30 days through recycling plus manual scheduling.** Task 6 `planSlots` tests a manually scheduled copy inside the window.
5. **The Lagos day boundary.** A 00:30 Lagos slot is 23:30 UTC the day before. Slot expansion and the daily conversion cap must use the Lagos day. Task 5 test `slot at 00:30 Lagos belongs to that Lagos day`.

---

## Phase 1: Engine hardening

### Task 1: Missed-post and stale-claim rules (pure)

**Files:**
- Modify: `src/lib/brandPublish.ts`
- Test: `src/lib/brandPublish.test.ts`

**Interfaces:**
- Produces:
  - `export function missedAction(i: { evergreen: boolean; expiresAt: string | null; now: Date }): 'replan' | 'missed'`
  - `export const STALE_SENDING_MINUTES = 15`
  - `export function isStaleSending(updatedAt: string, now: Date): boolean`
  - `DueInput.plannedAt` is now the effective time, `variant.planned_at ?? content.planned_at`; the caller passes it.

- [ ] **Step 1: Write failing tests**
  - `missedAction({evergreen:true, expiresAt:null})` → `'replan'`
  - `evergreen:true, expiresAt` in the past → `'missed'`
  - `evergreen:false` → `'missed'`
  - `isStaleSending(now-16min)` → true
  - `isStaleSending(now-5min)` → false
- [ ] **Step 2:** `npx vitest run src/lib/brandPublish.test.ts`. Expected: FAIL, missedAction not exported.
- [ ] **Step 3:** Implement. Run `npm run sync:brand-social`.
- [ ] **Step 4:** Tests pass; `npm run check:all` passes.
- [ ] **Step 5:** Commit `media-engine: missed and stale-claim rules`.

### Task 2: Migration: attempts, missed state, per-variant time, evergreen, stop audit, alerts

**Files:**
- Create: `supabase/migrations/20261213100000_media_engine_phase1.sql`
- Create: `supabase/tests/media_engine_phase1.test.sql` (rolled-back checks)

**Interfaces:**
- Produces (DB):
  - `brand_social_variants.planned_at timestamptz null`.
  - `dispatch_status` check adds `'missed'`.
  - `brand_social_content`: `evergreen boolean not null default false`, `expires_at timestamptz`, `recycled_from uuid references brand_social_content(id)`, `no_recycle boolean not null default false`.
  - Table `brand_social_attempts`: `id bigserial pk, variant_id uuid not null references brand_social_variants on delete cascade, channel text not null, route text not null, started_at timestamptz not null default now(), finished_at timestamptz, outcome text not null check (outcome in ('sent','failed','retry','processing','uncertain','auth','blocked','skipped')), error text, external_post_id text, trigger text`. Index on `(started_at desc)` and `(variant_id)`.
  - Table `brand_social_alerts`: `key text pk, last_sent_at timestamptz not null, payload jsonb`.
  - `brand_social_settings`: `stopped_at timestamptz, stopped_by uuid, stop_reason text, daily_unit_target int not null default 12 check (daily_unit_target between 1 and 30), pillar_mix jsonb not null default '{"business":35,"advertise":20,"create":20,"africa":15,"community":10}', recycle_after_days int not null default 30 check (recycle_after_days between 7 and 365), reserve_alert_days int not null default 14`.
  - RPC `brand_social_emergency_stop(p_stop boolean, p_reason text)`, security definer, guarded with `is_admin()`. It sets `direct_publish_enabled = not p_stop`, `stopped_at`, `stopped_by = auth.uid()` and `stop_reason`.
  - RPC `brand_social_due_candidates(p_now timestamptz, p_grace_minutes int, p_channels text[], p_limit int)`, security definer, callable by service_role only. It returns variant rows joined to content with `effective_planned_at = coalesce(v.planned_at, c.planned_at)` between `p_now - grace` and `p_now`, status in pending/failed, and content approved/sent with `approved_by` not null.
  - RLS: both new tables are admin select only; writes come from service role.

- [ ] **Step 1: Write the rolled-back test SQL.** As non-admin: select on attempts → 0 rows, and emergency_stop raises. As admin: emergency_stop(true,'test') sets `direct_publish_enabled` false. A variant with `planned_at` = now-5min and content planned tomorrow is returned by `due_candidates`. Everything ends in `rollback`.
- [ ] **Step 2:** Write the migration. Use `drop constraint if exists` then re-add the status check.
- [ ] **Step 3:** Apply to production: `npx supabase db query --linked -f supabase/migrations/20261213100000_media_engine_phase1.sql`. Record it in the ledger (`supabase_migrations.schema_migrations`), following the house pattern. Run the test file. Expected: every assert passes and it ends in ROLLBACK.
- [ ] **Step 4:** `npm run check:drift` shows no new drift.
- [ ] **Step 5:** Commit `media-engine: phase 1 migration`.

### Task 3: Publisher: candidates RPC, attempt log, missed sweep, stale claims, stop re-check, IG/Threads lookups, heartbeat

**Files:**
- Modify: `supabase/functions/brand-social-publish/index.ts`
- Modify: `src/lib/brandPublish.ts` (pure `lookupMatch` helper if needed) + test

**Interfaces:**
- Consumes: Task 1 functions; Task 2 RPC and tables.
- Produces: every publish try writes one `brand_social_attempts` row. `run()` result adds `missed: number, stale: number`.

- [ ] **Step 1: Write failing pure tests.**
  - `isDue` with an effective plannedAt taken from the variant.
  - `stale sending becomes UNCERTAIN, not pending`: a pure `settleStale({dispatchStatus:'sending', updatedAt: now-20m})` returns `{lastError: startsWith('UNCERTAIN')}`.
- [ ] **Step 2:** Implement in `run()`, in this order:
  1. Read settings. Exit if stopped (existing).
  2. Stale sweep: variants `sending` with `updated_at` older than 15 min → `failed`, `last_error='UNCERTAIN: tick ended mid-publish'`.
  3. `settleUncertain`, extended to Instagram (`GET /{ig-id}/media?fields=id,caption,permalink,timestamp`) and Threads (`GET /me/threads?fields=id,text,permalink,timestamp`). Both use `looksLikeOurPost`. YouTube and X wait for Phase 3.
  4. Missed sweep: variants pending/failed with `nextAttemptAt` null or past and effective planned time older than grace. `replan` → `planned_at=null` on the variant, `last_error='MISSED: waiting for the planner'`. `missed` → `dispatch_status='missed'`. Limit 100 per tick.
  5. Candidates come from the `brand_social_due_candidates` RPC.
  6. Before each claim, re-read `direct_publish_enabled`. If it is off, stop the batch.
  7. Insert an attempt row at claim and update it with the outcome.
  8. At the end, if `HEARTBEAT_URL` is set, `fetch(HEARTBEAT_URL)` with a 5 s timeout. Errors are ignored.
- [ ] **Step 3:** `npm run typecheck` (includes edge). Pure tests pass.
- [ ] **Step 4:** Deploy `brand-social-publish` (and the other `_shared` importers if the shared files changed). Call `?action=status` as admin. A live tick writes `direct_publish_last_result` with `missed` and `stale` keys. Wait for the next real FB/IG post and confirm one attempt row with outcome `sent`.
- [ ] **Step 5:** Commit `media-engine: publisher hardening`.

### Task 4: Monitor and daily summary

**Files:**
- Create: `src/lib/brandMonitor.ts` + `src/lib/brandMonitor.test.ts` (add to the sync `FILES`)
- Create: `supabase/functions/brand-social-monitor/index.ts`
- Create: `supabase/migrations/20261213110000_media_engine_monitor_cron.sql` (pg_cron `nowopen-brand-social-monitor` `*/15 * * * *`, same pg_net + automation-key pattern as `nowopen-brand-social-publish`)

**Interfaces:**
- Produces:
  - `export interface MonitorSnapshot { now: Date; channels: { id: string; label: string; active: boolean; reconnect: string | null; failuresLastHour: number; coverageDays: number | null; tokenExpiresAt: string | null }[]; lastTickAt: string | null; stopped: boolean; reserveAlertDays: number }`
  - `export interface Alert { key: string; severity: 'urgent' | 'warn'; text: string }`
  - `export function alertsFor(s: MonitorSnapshot): Alert[]`
  - `export function shouldSend(key: string, lastSentAt: string | null, now: Date): boolean` (at most once per 24 h)
  - `export function isSummaryTime(now: Date, lastSummaryAt: string | null): boolean` (true once per Lagos day at or after 07:00)
- Alert rules: reconnect → urgent `reconnect:<ch>`. At least 3 failures in the last hour → urgent `failures:<ch>`. `coverageDays < reserveAlertDays` → warn `coverage:<ch>`. Token expiring within 7 days → warn `token:<ch>`. Last tick older than 20 min and not stopped → urgent `tick-late`.
- `coverageDays` is null until Task 7 lands. Treat null as no alert.

- [ ] **Step 1: Write failing tests.** One test per rule. Also `shouldSend` 23h → false, 25h → true. `isSummaryTime` 06:59 Lagos → false, 07:00 → true, a second call the same day → false.
- [ ] **Step 2:** Implement the pure file. Sync.
- [ ] **Step 3:** Implement the function. Build the snapshot with service role, filter alerts through `brand_social_alerts`, and send with `sendEmail` from `_shared/notify.ts`. Recipient: `BRAND_ALERT_EMAIL` env, else every admin profile's email. One email per run, bundling all new alerts. The daily summary covers yesterday's published/failed/missed counts per channel and coverage. Also write each alert as an admin notification row, using the existing notifications pattern.
- [ ] **Step 4:** Deploy. Apply the cron migration and record it in the ledger. Do one manual call with the automation key and confirm a JSON list of alerts (today: probably none, or `coverage` once Task 7 is done).
- [ ] **Step 5:** Commit `media-engine: monitor and daily summary`.

### Task 5: Admin Overview tab: health, emergency stop, failed/missed, activity log

**Files:**
- Create: `src/components/admin/MediaEngineOverview.tsx`
- Create: `src/components/admin/MediaEngineFailed.tsx`
- Modify: `src/components/admin/BrandSocialPanel.tsx` (add tabs `overview`, made the default, and `failed`)

**Interfaces:**
- Consumes: Task 2 RPC and tables; `brand_social_settings.direct_publish_last_result`.
- Overview shows:
  - **Status line:** "Publishing is on/stopped", plus who stopped it, when and why.
  - **Last tick:** the time, red when older than 20 min.
  - **Per channel:** route, active, published today and in the last 7 days, failures, reconnect needed.
  - **Next 10 posts.**
  - **Pending approvals count.**
  - **Emergency stop:** a red button that confirms first ("Stop all publishing? Nothing is deleted; posts wait until you resume."), asks for a reason, and calls `brand_social_emergency_stop`.
- Failed tab lists `failed` (no retry left), `missed`, and `UNCERTAIN` items.
  - Actions: **Retry now** (pending, attempts kept, `next_attempt_at=now`; UNCERTAIN asks "Check the channel first: did it post?"), **Reschedule** (Lagos datetime → `variants.planned_at`, pending), **Cancel** (variant `failed`, `last_error='Cancelled by <admin>'`).
  - **Activity log:** the last 200 attempt rows, plus a CSV download.

- [ ] **Step 1: Write a failing component test** (`MediaEngineFailed.test.tsx`, existing RTL setup). A row with `last_error` 'UNCERTAIN…' shows the warning before retry. Reschedule converts `2026-12-20T08:30` Lagos to `2026-12-20T07:30:00.000Z` (via `lagosLocalToUtc`).
- [ ] **Step 2:** Implement both components.
- [ ] **Step 3:** Run `npm run typecheck`, the tests and `npm run check:all`. Start the dev server for this worktree and open Admin > Brand Social > Overview in the browser pane. Screenshot it. **Do not press the stop live without the founder's yes.** Test it in the rolled-back SQL only.
- [ ] **Step 4:** Commit `media-engine: overview and failed tabs`.
- [ ] **Step 5: Deploy Phase 1.** Merge-check that `0e011e3` is an ancestor. Run `npx vercel --prod --yes`, confirm the bundle hash changed, and open the live admin Overview.

---

## Phase 2: Calendar, planner, coverage, recycling

### Task 6: Slot grid and planner rules (pure)

**Files:**
- Create: `src/lib/brandPlanner.ts` + `src/lib/brandPlanner.test.ts` (add to sync `FILES`)

**Interfaces:**
- Produces:
  - `export type EnginePillar = 'business' | 'advertise' | 'create' | 'africa' | 'community'`
  - `export const PILLAR_GROUP: Record<string, EnginePillar>` = `{ spotlights:'business', discovery:'business', industries:'business', advertise:'advertise', promote:'advertise', creative:'create', create:'create', topics:'africa', africa:'africa', community:'community', education:'community', conversion:'community' }`. Unknown values map to `'community'`.
  - `export interface Slot { channel: string; time: string /* 'HH:MM' Lagos */; weekdays: number[] /* 1=Mon..7 */; formats: string[] }`
  - `export function expandSlots(slots: Slot[], fromIso: string, days: number): { channel: string; at: string /* UTC iso */; lagosDay: string; formats: string[] }[]`
  - `export interface StockItem { contentId: string; variantId: string; channel: string; format: string; pillar: string; conversion: boolean; datedFor: string | null /* lagos day */; expiresAt: string | null; lastRunOnChannel: string | null; approvedAt: string }`
  - `export interface Taken { channel: string; at: string; contentId: string; pillar: string; conversion: boolean }`
  - `export interface PlanRules { mix: Record<EnginePillar, number>; sameChannelGapDays: number /* 30 */; maxConversionPerDay: number /* 2 */ }`
  - `export function planSlots(open: ReturnType<typeof expandSlots>, stock: StockItem[], taken: Taken[], rules: PlanRules, now: Date): { variantId: string; at: string }[]`
- Algorithm (the tests don't fix it, so it's set here). For each open slot in time order:
  - Candidates are stock items for that channel whose format is in the slot's formats.
  - Drop items that are expired.
  - A dated item may go only in a slot on its own Lagos day; an undated item may take any slot.
  - Drop items whose content ran or is taken on this channel within the gap days.
  - Drop conversion items when the Lagos day already has the maximum conversion posts.
  - Prefer, in order: (1) dated items for this day; (2) the pillar furthest below its share of `taken` + assignments in a rolling 7-day window; (3) a content unit already used on another channel that Lagos day, so units spread across channels; (4) the oldest `approvedAt`.
  - No candidate leaves the slot empty.

- [ ] **Step 1: Write failing tests.**
  - `slot at 00:30 Lagos belongs to that Lagos day` (`expandSlots` gives 23:30Z the previous UTC date, `lagosDay` that day).
  - A dated item is only placed on its day.
  - An expired item is never placed.
  - Gap: the same content was manually scheduled on this channel 10 days earlier → not placed.
  - Conversion cap: a 3rd conversion item that day → skipped.
  - Mix: with stock in all pillars over 7 days × 10 slots, each pillar's share is within ±10 points of the mix.
  - Empty stock → no assignments.
- [ ] **Step 2:** Implement. Sync.
- [ ] **Step 3:** Tests and `check:all` pass.
- [ ] **Step 4:** Commit `media-engine: planner rules`.

### Task 7: Coverage (pure)

**Files:**
- Modify: `src/lib/brandPlanner.ts` + test

**Interfaces:**
- Produces: `export function coverageDays(open: ReturnType<typeof expandSlots>, filledAt: Set<string> /* `${channel}|${at}` */, channel: string): number`. It counts consecutive Lagos days from today on which every slot of that channel is filled. Today counts only for its remaining slots.

- [ ] **Step 1: Failing tests:**
  - All slots filled for 20 days and day 21 has one gap → 20.
  - Today's earlier slots don't count.
  - A channel with no slots → 0.
- [ ] **Step 2:** Implement, sync, pass.
- [ ] **Step 3:** Commit `media-engine: coverage`.

### Task 8: Migration + planner function + recycling + cron

**Files:**
- Create: `supabase/migrations/20261213120000_media_engine_slots.sql`
- Create: `supabase/functions/brand-social-planner/index.ts`
- Modify: `supabase/functions/brand-social-monitor/index.ts` (fill `coverageDays`)

**Interfaces:**
- Produces (DB):
  - Table `brand_social_slots (id uuid pk default gen_random_uuid(), channel text references brand_social_channels(id), time_lagos text check (time_lagos ~ '^[0-2][0-9]:[0-5][0-9]$'), weekdays int[] not null default '{1,2,3,4,5,6,7}', formats text[] not null, active boolean default true, unique(channel,time_lagos))`, admin RLS.
  - Seeded from the Q1 grid for the cloud-routed channels:
    - facebook (12/day): 01:00 03:00 06:30 08:30 11:00 13:00 14:00 16:00 17:30 19:00 21:00 22:30, formats post/reel/carousel.
    - instagram (6/day): 07:30 10:00 12:30 15:00 18:00 20:30, formats post/reel/carousel.
    - instagram stories: 09:00 11:30 14:00 16:30 19:30 22:00, formats story.
  - Other channels get rows with `active=false`. Phase 3 turns them on as each channel moves.
  - `brand_social_settings.planner_last_result jsonb`.
- Planner function (cron `nowopen-brand-social-planner`, hourly at :40, automation key):
  1. Exit if stopped.
  2. Expand active slots for 90 days.
  3. Load stock: approved variants on cloud routes with no effective time, or replan-missed. Paginate past 1000 rows.
  4. Load taken: scheduled and sent variants in the last 30 and next 90 days.
  5. Run `planSlots`. Write `variants.planned_at` in batches of 200.
  6. **Recycling:** when stock for a channel is lower than its open slots over the next 14 days, clone sent content with `evergreen=true`, `no_recycle=false`, not expired, last run on that channel at least `recycle_after_days` ago. The clone gets a new code `<code>-R<n>`, `recycled_from`, the original's `approved_by`/`approved_at`, and status approved. Clone only that channel's variant, as pending. At most 20 clones per run.
  7. Write `planner_last_result` with assigned count, recycled count and coverage per channel.
- Marking evergreen (in this migration): set `evergreen=true` for existing content with pillar in (`education`, `community`, `discovery`, `industries`, `creative`), no date words, and `planned_at` < now. Leave out spotlights, because business facts age. The founder can change any item in Task 9.

- [ ] **Step 1:** Write rolled-back SQL tests: the slots unique constraint; non-admin can't read slots.
- [ ] **Step 2:** Apply the migration and record it in the ledger. Deploy the planner. Call it with `?dry=1`, which returns assignments without writing. Check that the first 20 match the slot grid and pillar spread.
- [ ] **Step 3:** Run it for real. Expected: assigned > 0 and `coverageDays` reported for facebook and instagram. Check one assigned variant publishes at its slot (next tick), with an attempt row `sent`.
- [ ] **Step 4:** Deploy the monitor with coverage. Apply the cron and record it in the ledger.
- [ ] **Step 5:** Commit `media-engine: slots, planner, recycling`.

### Task 9: Calendar and settings UI

**Files:**
- Create: `src/components/admin/MediaEngineCalendar.tsx`
- Create: `src/components/admin/MediaEngineSettings.tsx`
- Modify: `MediaEngineOverview.tsx` (coverage bars to 90 days per channel, reserve line at 14)
- Modify: `BrandSocialPanel.tsx` (tabs `calendar`, `engine-settings`)

**Interfaces:**
- Calendar:
  - Views: week (default) and month. Rows are channels, columns are Lagos days; cells are post chips (code, format, pillar colour).
  - Drag a chip to another day or time: native HTML5 drag, then a time prompt, then `variants.planned_at` updated with `lagosLocalToUtc`.
  - Click a chip to open the existing editor (`editing` state in BrandSocialPanel). Its actions are Duplicate (existing copy flow), Cancel (variant failed with reason) and Toggle evergreen / no_recycle.
  - Export the visible range as CSV.
- Settings: daily unit target, pillar mix (5 numbers that must sum to 100), recycle interval, reserve alert days, and the slot grid editor (add/remove a time per channel, toggle active, formats). Saves go to `brand_social_settings` and `brand_social_slots`. Pause per channel uses the existing `brand_social_channels.active` toggle.

- [ ] **Step 1: Failing tests:**
  - The mix editor refuses a total that isn't 100 ("The mix must add up to 100").
  - Dropping a chip on Tue 15 Dec at 10:00 Lagos writes `2026-12-15T09:00:00.000Z`.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Typecheck, tests, `check:all`. Then check in the browser pane on the dev server: the calendar shows the planner's real assignments, and a drag reschedule round-trips. Use a test variant that is not approved, and reset it afterwards.
- [ ] **Step 4:** Commit `media-engine: calendar and settings`.
- [ ] **Step 5: Deploy Phase 2.** Confirm `0e011e3` is an ancestor. Run `npx vercel --prod --yes`, verify the bundle hash, and screenshot the live Overview with coverage. Update the memory and `docs/HANDOVER.md` with the new production commit.

---

## Not in this plan (later plans)
- Phase 3: per-channel native moves (Threads, YouTube, TikTok, X, LinkedIn, Pinterest, Telegram), YouTube/X uncertain lookups, the Threads token refresh, and removing the Postiz lanes.
- Phase 4: supply generators (evergreen library, business/Promote/Create templates, Drive captioning).
- Phase 5: PC retirement and the deployment report.
- Media probing and validation (design §5): Phase 4, where new media enters.
- Integration registry view and weekly performance report: Phase 3, once more channels report insights.
- The outside heartbeat needs the founder to create a free healthchecks.io check and set the `HEARTBEAT_URL` secret. Task 3 works without it.
