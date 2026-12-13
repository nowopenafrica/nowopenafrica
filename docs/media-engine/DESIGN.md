# NowOpen Autonomous Media Engine: design

Status: draft for founder approval, 13 Dec 2026. Audit: [AUDIT-2026-12-13.md](AUDIT-2026-12-13.md).

## Intent

NowOpen Africa prepares 60 to 90 days of real content, schedules it ahead, and keeps publishing every day on every
channel it is allowed to post to, with the founder's PC off, Claude closed and nobody watching. The founder sees and
controls everything from NowOpen Admin.

## Goals

1. One cloud engine publishes to every connected channel. No step depends on this PC.
2. 10 to 15 original content units a day (default 12), each adapted per channel, for 60 to 90 days.
3. Coverage is visible: days filled per channel, plus a 14-day evergreen reserve.
4. Failures surface, retry safely and never post twice.
5. One emergency stop; pause per channel.

## Non-goals

- Temporal, Redis/BullMQ, a VPS, Buffer, Publer, Metricool, Mixpost. Supabase pg_cron plus row claiming in Postgres is
  already a durable, restart-safe queue. The free tiers of those services lack API access or cap queue size.
  They appear in the integration registry as "evaluated, not used".
- Browser automation or unofficial endpoints for any network.

## Anti-goals (a failure even if it "works")

- Invented businesses, quotes, stats, partnerships or ad availability.
- 15 adverts for NowOpen a day.
- Posting depends on AI being available.
- A post sent twice, or through two routes.
- A green dashboard that hides a dead channel.

## Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Extend NowOpen's own cloud publisher (Supabase cron + `brand-social-publish`) to every network | No new infra or monthly cost. Native code for X/LinkedIn/TikTok/YouTube/Threads exists but is unproven; each network needs its own app access | **Chosen by founder, 13 Dec** |
| B | Postiz on a rented server, fed by NowOpen's database | Reuses existing connections; about $8–25/month for a server with 4 GB+ of memory, plus upkeep, and a second system to keep in sync | Not chosen |
| C | Keep Postiz on the PC | Fails the core rule | Rejected |

## How it works

### 1. Engine (exists; hardened)
- pg_cron every 5 minutes calls `brand-social-publish`. It claims due variants with a conditional update, so two runs
  can't take the same row. It publishes, then records `external_post_id` and `published_url` only after the platform confirms.
- **Route ownership:** each channel has exactly one `publish_route`. A variant is claimed only by its channel's route.
  While a channel is still on Postiz, the PC script marks its variants `sent` (as today), so the cloud never touches them.
- **Missed window (new):** today a post more than 120 minutes late is silently never sent. New rule:
  - evergreen posts move to that channel's next free slot;
  - dated posts become `missed` and appear under Failed.
- **Uncertain results (extend):** after a timeout, the engine looks the post up on the network before retrying. Facebook already does this.
  Add the lookup for Instagram, Threads, YouTube and X. Where a network has no lookup, the post waits for a human and is never retried blind.
- **Attempt log (new table `brand_social_attempts`):** every try is recorded with variant, route, time, outcome, error class and
  response id. It is the auditable history.
- **Token health (extend):** refresh before expiry (exists for OAuth providers). Add Threads long-lived token refresh
  (60 days). Show expiry dates; alert 7 days ahead.

### 2. Channels
| Channel | Route | Needs |
|---|---|---|
| Facebook, Instagram | native (live) | nothing |
| Threads | native | Threads token with `threads_content_publish` from the existing Threads app; then move off Postiz |
| YouTube Shorts | native | Add Supabase redirect to the existing Google OAuth client; founder connects once; verify channel to lift 3/day |
| TikTok | native | App review approval; then production keys; until then stays a Postiz inbox draft |
| X | native | Founder sets a monthly budget (10/day without links ≈ $4.50/month) and funds the account |
| LinkedIn company | native | A real company page; LinkedIn app with Community Management access |
| Pinterest | native | Trial approval, then a board |
| Telegram channel | native (new, free) | Founder creates channel + bot, adds bot as admin |
| WhatsApp Channel | **manual** | No official API. Admin shows a daily "copy and post" card, labelled manual |

A channel moves from Postiz to native after 3 confirmed native posts. Then its lane is removed from `postiz-network.py`.
When the last lane moves, the PC tasks and Postiz are switched off.

### 3. Calendar and coverage
- **Slot grid per channel** (new `brand_social_slots`): Lagos times, days of week, format allowed. It is seeded from the
  Q1 network plan (IG feed 6, FB 12, Threads 14, TikTok 3, YouTube 3, X 10 when funded). Editable in Admin.
- **Planner (new cron, hourly):** fills empty slots up to 90 days ahead from approved, unscheduled stock, by these rules:
  - Pillar mix (default Business 35%, Advertise 20%, Create 20%, Africa is NowOpen 15%, Community and conversion 10%).
  - No same content on the same channel within 30 days.
  - At most 2 conversion asks a day.
  - Dated items only on their date; expired items never.
  It only sets `planned_at`. It never approves anything.
- **Evergreen recycling:** content flagged `evergreen` without an expiry can run again on a channel after 30 days
  (configurable), using an alternative approved caption when one exists. It is marked `recycled_from`. Admin can blacklist items.
- **Coverage:** for each channel, the days ahead that are fully filled, plus reserve depth. Alert when any channel drops under 14 days.

### 4. Content supply (only real sources; everything lands in review)
| Source | Generator | Exists? |
|---|---|---|
| Business spotlights (listed businesses, reels + stills) | Spotlight autopilot + reel renderer | Yes. The renderer runs on the PC: move it to the cloud or accept it as supply-only (publishing never waits on it) |
| New and claimed businesses, city and category collections | New template generator from `businesses` (verified fields only) | New |
| Advertise: real placements with availability marked available | New generator from Promote inventory | New |
| Create / Atlas services and creative types | New generator | New |
| Drive media library (849 unposted) | Drive sync (live) + caption step | Partial |
| Evergreen explainers (claim, list, Promote, Create how-tos) | Hand-written library, about 60 units, rendered with the card renderer | New |
| AI drafting | `brand-social-generate`, off until a monthly token ceiling is set | Exists, off |

Generators write template copy from verified fields; the house-voice rules (nowopen-style) are encoded in the templates.
AI can rewrite, but publishing never calls AI.

### 5. Media
- Stored permanently in the Supabase `social-media` bucket (public).
- Probed once at import: dimensions, ratio, duration, size, codec. Checked against per-channel rules before approval and again before publish.
- Variants are made by crop/pad, never stretched. Platform containers (IG/Threads/TikTok) are created only at publish time.

### 6. Admin: Social Command Centre (extends Admin > Brand Social)
- **Overview:** coverage per channel (bar to 90 days), today's progress, next 10 posts, failures, pending approvals, channel health.
- **Calendar:** month/week by channel; drag to reschedule; open, edit, duplicate, cancel.
- **Review:** bulk approve by filter (never bulk-approves sensitive items); art contact sheet before approval (art can contain placeholders).
- **Queue / Failed:** retry, reschedule, cancel; missed and uncertain items with reasons.
- **Channels & integrations:** connect buttons, token expiry, route, pause per channel, registry of evaluated services.
- **Settings:** daily target, pillar mix, slot grid, recycle interval, and a big **Emergency stop** (stops new publishing, keeps the queue; logged with who and when).
- **Activity log:** the attempt table, exportable CSV.
- Admin-only through existing RLS and admin checks; tokens are encrypted server-side (`SOCIAL_TOKEN_KEY`) and never sent to the browser.

### 7. Alerts and reports
- **In-DB monitor (cron, 15 min):** reconnect needed, 3+ failures in an hour on a channel, coverage under 14 days, token expiring in 7 days.
  It sends email through existing email sending plus an admin notification, and repeats an alert at most once a day.
- **Outside watchdog:** each tick pings a free heartbeat monitor (healthchecks.io). If Supabase or cron dies, it emails the founder.
  This is the only thing that can catch "the whole cloud stopped".
- **Reports:** daily summary 07:00 Lagos (published, failed, coverage); weekly performance Monday (from insights).

## Phases
1. **Harden the engine:** attempt log, missed window, uncertain lookups, monitor + heartbeat, emergency stop UI. Deploy.
2. **Calendar:** slots, planner, coverage, recycling, Overview + Calendar UI. Deploy.
3. **Channels:** Threads, then YouTube native, then TikTok/X/LinkedIn/Pinterest/Telegram as each founder action lands. Pilot = 3 posts per channel.
4. **Supply:** evergreen library, business/Promote/Create generators, Drive captioning. Fill 60 days, then 90.
5. **Retire the PC:** remove Postiz lanes as channels move; switch off tasks; write the deployment report.

## Testing
- Unit tests for due/missed/recycle/planner rules and Lagos-time slots.
- Rolled-back SQL tests for RLS and claims, run as admin and as non-admin.
- Live pilots: 3 posts per channel.
- Emergency stop test on the live tick.
- Uncertain-result test: force a timeout and confirm no double post.

## Founder actions (none block Phases 1–2)
Threads token scope · YouTube connect + verify · TikTok review status · X budget · LinkedIn company page · Pinterest
approval · Telegram channel + bot · heartbeat account (email only) · `SOCIAL_TOKEN_KEY` secret.

## Calls I made (check these)
- Default 12 units a day, and the pillar mix above.
- Evergreen posts move forward when missed; dated posts don't.
- 30-day recycle interval.
- 14-day reserve alert.
- Telegram added as a free channel.
- Nothing is ever auto-approved: the founder (or a delegated admin) bulk-approves in review.
