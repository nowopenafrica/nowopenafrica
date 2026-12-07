# Risk register

Audit date: 2026-12-07. Code: branch `ai-connect-mcp` at `cdd9cee`, which is what
production serves (live bundle `index-brvcUkvg.js`). Database: production project
`wvayqqfqqocwjripugnb`, read-only catalogue queries through the linked Supabase CLI.

Nothing in this register was exploited against production. Each finding names its
evidence. "Proven" means the catalogue or code shows the path. "Not proven" means a
step was inferred and still needs a test.

Severity combines exploitability (who can do it, with what), impact, and exposure today.

| ID | Severity | Finding | Status |
|----|----------|---------|--------|
| S-01 | **High** | Anonymous callers can run 13 internal SECURITY DEFINER functions that have no caller check | ✅ Fixed (applied and verified on the live DB, 2026-12-07) |
| S-02 | **High** | None of the 3 admin accounts has MFA, and `is_admin()` does not require it | Needs founder action |
| S-03 | **High** | Any signed-in user can upload to or delete from the `hero-videos` bucket | ✅ Fixed (applied and verified on the live DB, 2026-12-07) |
| S-04 | **High** | No backup can be confirmed: the nightly backup target drive `D:` is absent, and the task still reports success | Needs founder action |
| S-05 | **High** | Development and production share one database, and there is no staging | Founder decision (cost) |
| S-06 | Medium | Any signed-in user can upload any file type, of any size, to any path in the public `business-images` bucket | 🟠 Partly fixed 12-07: file-type allowlist (no SVG, HTML or executables) and a 100 MB cap. Limiting uploads to the uploader's own folder is still open. |
| S-07 | Medium | 3 internal views run as their owner and anyone can read them (internal data leaks past RLS) | ✅ Fixed 12-07: 2 views use caller rights; discovery status returns rows only to staff |
| S-08 | Medium | 2 dormant admin accounts: one never signed in, one last signed in 2026-07-15 | Needs founder review |
| S-09 | Medium | Live captions on NowOpen Live are spoofable (a known gap, recorded 2026-08-26) | Open |
| S-10 | Medium | Production still takes Paystack TEST payments; plan grants are refused for them in code | Founder decision |
| S-11 | Medium | 3 high-severity advisories in production dependencies (dompurify, react-router, ws) | Open |
| S-12 | Low | 4 UPDATE policies have no `WITH CHECK` (owners can rewrite any unguarded column) | ✅ Fixed 12-07: guard triggers on `media_services` and `advertisements`. Adverts now need admin approval to go live: `20261207090000`, founder decision 12-07. |
| S-13 | Low | Public `design-assets` bucket accepts SVG (scripts run when the file is opened directly) | Open |
| S-14 | Low | `device_push_tokens` and `stream_followers` take anonymous inserts with no rate-limit trigger | ✅ Fixed 12-07 (120 per hour per IP). Still to review: `create_orders`, `instagram_handle_checks`, `users`. |
| S-15 | Low | Supabase default privileges give every new public function EXECUTE for `anon` | Open |
| S-16 | Low | The Pexels API key ships in the browser bundle (`VITE_PEXELS_API_KEY`) | Accepted? Quota abuse only |
| R-01 | Medium (reliability) | Edge functions called from cron fail at about 6 per 30 min (`WORKER_RESOURCE_LIMIT` 546 or 5 s timeouts) | Open. Investigate in the function logs. |
| S-17 | Info | CI runs build and `verify`, but has no secret scanning, dependency audit or database posture gate | Partly addressed (see test plan) |

---

## S-01: anonymous callers can run internal privileged functions (High)

**Evidence.** 139 of the 253 SECURITY DEFINER functions in `public` can be executed by
`anon`. Most check the caller internally (`is_admin()`, `auth.uid()` and similar) or are
trigger functions, which can't be called over RPC. The 13 below have no check at all, and
PostgREST exposes all of them at `/rest/v1/rpc/<name>` to anyone holding the anon key,
which ships in the public bundle.

| Function | What an anonymous caller can do |
|----------|---------------------------------|
| `_apply_proposal_write(uuid)` | Writes any proposal's value onto a listing. It ignores the proposal's status, the confidence bar and owner preferences. Proposals are publicly readable (`business_change_proposals_public_read`), so IDs can be listed. |
| `auto_apply_due_proposals(uuid)` | Forces the auto-apply pass for any business, outside its schedule |
| `claim_next_enrichment_job()` | Takes the next queued enrichment job and marks it running, which starves the real worker |
| `finish_enrichment_job(uuid,text,jsonb,text)` | Marks any job done or failed, with an arbitrary `result` |
| `record_publish_evidence(uuid, radar_candidates, text)` | Writes evidence rows for any business from a caller-built candidate |
| `record_scheduled_run(...)` | Inserts fake workforce runs. Critical findings notify admins, so this spoofs admin alerts. |
| `activate_referral(uuid,text)` | Activates any user's referral (user ids are readable through `businesses.user_id`) |
| `_workforce_facts_base(text)`, `workforce_facts_for(text)`, `workforce_due(timestamptz)` | Read internal platform metrics |
| `sweep_rate_limit_buckets()`, `prune_social_auth_pending()` | Housekeeping deletes. Harmless today. |
| `credit_admin_adjust(...)` | Retired: it raises an error. Revoke anyway. |

**Exposure today.** `guard_claimed_profile_edits` refuses `anon` and `authenticated` writes
to claimed listings, so the listing-write path only reaches unclaimed listings. At audit
time that meant 6 pending proposals. A rolled-back proof was not run, because production
writes are refused even inside a rolled-back transaction. The path is proven from the
function bodies, the grants and the trigger bodies.

**Fix.** `supabase/migrations/20261207020000_security_revoke_internal_functions.sql`
revokes EXECUTE from `PUBLIC`, `anon` and `authenticated`, and keeps `service_role`.
Every caller was checked: `enrich-business`, `run-workforce` and `social-auth` call these
functions with the service-role key, and pg_cron runs as `postgres`. The other callers are
SECURITY DEFINER functions, which run as the owner. No browser code calls them
(`EnrichmentSyncPanel` mentions `auto_apply_due_proposals` only in a comment).
**Rollback:** re-`GRANT EXECUTE ... TO anon, authenticated`.
**Verify:** `scripts/security/db-posture.sql` check `unguarded_anon_definer` returns 0 rows.

## S-02: admin accounts have no MFA (High)

**Evidence.** `auth.mfa_factors` has 0 verified factors for each of the 3 `role='admin'`
users. Every admin policy is `USING (is_admin())`, and `is_admin()` reads `users.role`
only. A single phished or reused password gives full control of the platform: users,
payments, credits, listings and the audit log.

**Fix, in two steps (needs approval, because step 2 can lock admins out):**
1. Each admin enrols TOTP at `/security`. The page already exists.
2. Then change `is_admin()` to require `(auth.jwt()->>'aal') = 'aal2'`, so admin power
   needs a second factor. Ship this only after step 1 is confirmed for every active admin.
   Keep the service-role path for recovery.

## S-03: any signed-in user can change `hero-videos` (High)

**Evidence.** Policies `Allow authenticated uploads` (INSERT) and `Allow authenticated
deletes` (DELETE) on `storage.objects` check only `bucket_id = 'hero-videos'`. Signup is
open, so anyone can create an account, delete the homepage banner videos, or upload
content that the homepage slider plays. The bucket has no MIME or size limit. Four further
policies (`Give anon users access to JPG images in folder 2zqbnv_*`) apply to
`authenticated` but require `auth.role() = 'anon'`, so they can never match. They are dead.

**Fix.** `supabase/migrations/20261207030000_security_hero_videos_storage.sql` limits
upload, update and delete to `is_admin() OR is_editor()`, which matches `EDITOR_TABS` in
`src/lib/permissions.ts`. It drops the 4 dead policies and sets a MIME allowlist.
**Rollback** is in the file's header.

## S-04: no backup can be confirmed (High)

**Evidence.** The Windows task "NowOpen nightly backup" last ran on 2026-12-06 at 02:30
with result 0. `D:\NowOpen Backups` does not exist at audit time, because no D: drive is
mounted. The script writes its log and dumps to D:, and the task's exit code doesn't show
whether those steps succeeded. Off-site copy (rclone) was never set up. The only restore
test was on 2026-11-29.

**Action (founder):** reconnect the backup drive or point `NOWOPEN_BACKUP_*` at a mounted
path. Confirm the newest dump's date. Set up the off-site copy. Make the task fail loudly
when the target is missing. Confirm the Supabase Pro plan's daily backups and
point-in-time recovery status in the dashboard.

## S-05: one database for development and production (High)

Recorded since 2026-09-07. Every `npm run dev` writes to production. `supabase db reset`
would wipe production. Safe DAST, RLS fuzzing and destructive tests (Phase 16) can't be run
without a second project. This is the single change that unlocks the rest of the test
programme.

## S-06: open writes to `business-images` (Medium)

`Authenticated can upload business images` checks only the bucket, and the bucket is
public with no MIME or size limit. Any account can host arbitrary files (HTML, SVG,
executables, large video) under `*.supabase.co/storage/v1/object/public/business-images/`.
Updates and deletes are owner-scoped, which is good. **Fix:** set a MIME allowlist and a
size cap on the bucket, then scope INSERT paths to `<auth.uid()>/...` or a business the
caller owns. Before that, review the 8 upload sites
(`BusinessForm`, `BusinessContentManager`, `BusReelCapture`, `OpenReelCapture`,
`MediaSourceInput`, `useBroadcastStream`, `liveShare`, `projectMediaUpload`) for their
path conventions.

## S-07: views that skip RLS (Medium)

`business_field_conflicts`, `discovery_campaign_status` and `enrichment_token_usage` are
not `security_invoker`, and `anon` can SELECT them. They expose conflicting candidate
values for listings (which can include contact details), discovery campaign internals,
and AI spend by provider and model. `media_owners_public` and `placement_trust` look
intentionally public. **Fix:** `ALTER VIEW ... SET (security_invoker = on)`, after
confirming that the underlying tables have admin read policies so the admin screens keep
working.

## S-08: dormant admin accounts (Medium)

One admin has never signed in. Another last signed in on 2026-07-15. Unused privileged
accounts are takeover targets. **Action (founder):** confirm who each account belongs to.
Demote the ones not in use with the Admin → Users role editor, which is audit-logged.

## S-09 to S-17

- **S-09** `caption` broadcast events render wire text directly. Fix with the
  `parsePinPayload` pattern (send an id, resolve it under RLS).
- **S-10** Live mode needs live Paystack keys and the founder's go-ahead. Code already
  refuses plan grants for test charges (`rules.ts planGrantRefusal`).
- **S-11** `npm audit --omit=dev`: dompurify (SMIL href), react-router (SSR route-manifest
  DoS; the site is client-rendered, so exposure is low), ws (pong DoS). Upgrade within the
  current majors.
- **S-12** `advertisements` (2 policies), `business_reviews`, `businesses`,
  `media_services` and `users` have UPDATE policies without `WITH CHECK`. `users.role` and
  the plan columns are frozen by triggers, and business verification columns by
  `guard_business_verification_columns`. Review each remaining column for anything an
  owner shouldn't set, such as `advertisements.status` and `rights_verified_*`.
- **S-13** Drop `svg+xml` from `design-assets`, or serve SVGs only through an `<img>` tag.
- **S-14** The posture check lists 8 tables whose INSERT policy admits `anon` or
  `public` without a rate-limit trigger: `analytics_events`, `create_orders`,
  `device_push_tokens`, `instagram_handle_checks`, `payment_intents`,
  `stream_chat_messages`, `stream_followers` and `users`. `payment_intents`,
  `analytics_events` and stream chat were excluded on purpose (2026-09-14). Some of the
  others are limited by their policy condition. Review each one, then add the
  `check_rate_limit()` trigger where no other limit applies.
- **S-15** `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM
  anon, PUBLIC;`, then grant explicitly per public RPC. This is a broad change: inventory
  first.
- **S-16** Move Pexels calls behind an edge function if quota abuse appears.
- **S-17** See `SECURITY-TEST-PLAN.md`.

## Verified controls (passing)

- RLS is enabled on all 211 `public` tables. 9 have RLS and no policies, which is
  deliberate lockdown (for example `private_config`).
- All 253 SECURITY DEFINER functions pin `search_path`.
- The live JS (main bundle plus 235 chunks, about 5.7 MB) holds one JWT, with role
  `anon`. No service-role, Paystack secret, webhook, Groq, Anthropic or Google keys were
  found.
- No `.env`, key or credential files are tracked in git.
- All 14 functions with `verify_jwt = false` do their own authentication: an HMAC
  signature (Paystack, WhatsApp), a fail-closed `AUTOMATION_SECRET`, or `getUser()` plus
  `is_admin()`.
- Security headers on www: HSTS preload, a strict CSP (`script-src 'self'` plus Paystack,
  `frame-ancestors 'none'`, `object-src 'none'`), nosniff, `X-Frame-Options: DENY`,
  Referrer-Policy and Permissions-Policy.
- `users.role` escalation is guarded (trigger plus CHECK, 2026-08-18).
- `payment_intents` is locked down, plans are priced server-side, and the NOC ledger uses
  double entry with idempotency (2026-11-15 and 2026-12-04).
- `verification-docs` is private and owner-folder-scoped.
- 9 anonymous-write tables are throttled by hashed IP.
