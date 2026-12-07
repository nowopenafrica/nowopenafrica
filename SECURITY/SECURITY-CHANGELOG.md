# Security changelog

Newest first. Record each security-relevant change with its evidence.

## 2026-12-07: release deployed (founder: "Yes, deploy it")

- Production is `security-release` (`f32c75b`, bundle `index-BFYRPyol.js`). It is
  `enrichment-engine` 3a966fe (the previous live build, `index-Djapd61u`) merged with
  `security-programme`.
- Verified live:
  - the advert review note is in the JS
  - `/snapshot/directory.json` returns 200; it was 404 on the previous build, so the
    outage fallback was missing until this release
  - `/mcp` lists 10 tools
  - `/health` returns 200
  - the homepage has no console errors
- Ledger fix: `20261207040000` was taken by `enrichment_engine_v2`, so the views
  migration was renamed `20261207040500_security_views_invoker` and recorded.
- The hero-videos migration now drops each policy before creating it, so a re-run
  doesn't fail (the build's migration guard requires this).
- **Later deploys must include branch `security-release`** (or merge `security-programme`),
  or they drop the advert form change.

## 2026-12-07: adverts require review (founder: "Yes, require review")

- `20261207090000_advert_status_requires_review` applied, verified and recorded in the
  ledger. The trigger is enabled, client roles can't execute its function, and the
  existing rows are unchanged (89 active, 8 pending; 0 owner-created adverts exist).
  Rules for a non-admin web caller:
  - An "active" on insert is stored as pending.
  - A move into active is ignored.
  - A change to the public-facing content of an active advert sends it back to pending.
  - Partner-portal placements, the service role and nested triggers are unaffected.
- `AdvertForm`: owners no longer see "Active" unless the campaign is already approved.
  Owners see "Pending review" and a note that NowOpen reviews new and changed campaigns.
  Admins are unchanged. Test: `src/test/advertOwnerReview.test.tsx` (4 tests passing).
  **The UI change is not deployed yet.** Until it is, the database still enforces the
  rule, but an owner who picks "Active" sees it saved as pending, with no explanation.

## 2026-12-07: five more migrations applied (founder: "apply necessary migrations as best possible")

Each was applied, verified live and recorded in the ledger.
- `20261207040500_security_views_invoker` (S-07). The anonymous public API now returns
  `[]` for `enrichment_token_usage`. `business_field_conflicts` now follows
  `business_evidence` RLS, which is public for listable businesses by design.
- `20261207080000_security_discovery_status_staff_only` (S-07 follow-up). With caller
  rights, `discovery_campaign_status` hit `private_config` and would have refused the
  admin Discovery panel too. It is back to owner rights, with
  `WHERE is_staff() OR service_role`. Anonymous callers get `[]`, verified through the
  REST API.
- `20261207050000_security_storage_limits` (S-06, partial). `business-images` accepts
  images, video and PDF up to 100 MB. `verification-docs` accepts PDF and images up to
  15 MB. Both lists are built from the existing objects and every uploader.
  `social-media` was left unlimited on purpose: only admins and the service role write
  to it, and the brand-social sync may upload types not yet seen.
- `20261207060000_security_rate_limit_push_follow` (S-14). 120 inserts per hour per IP on
  `device_push_tokens` and `stream_followers`.
- `20261207070000_security_column_guards` (S-12). Freezes `media_services` rating,
  review_count and is_sample, and `advertisements` rights_verified_at,
  rights_verified_by and provenance, for non-admin web callers. Validates the
  `users.role` CHECK.
- `db-posture.sql` now records the accepted exceptions. Remaining output:
  admins_without_mfa 3; anonymous writes with no rate limit on create_orders,
  instagram_handle_checks and users (to review); social-media has no file-type limit
  (accepted); business-images uploads are not yet limited to the uploader's own folder.
- Not tested as a signed-in admin: the Discovery panel, the Conflicts tab, and owner
  edits of media services and adverts. All are expected to work from the policy and
  trigger logic.

## 2026-12-06 23:0x UTC (12-07 local): A1 and A2 applied to production, with founder approval

- `20261207020000_security_revoke_internal_functions` applied and recorded in the
  ledger. Verified: `anon` and `authenticated` can execute 0 of the 13 functions,
  `service_role` can execute all 13, and posture `unguarded_anon_definer = []`.
  Enrichment jobs completed after the change (23:10 UTC), so `claim_next_enrichment_job`
  and `finish_enrichment_job` still work through the service role.
- `20261207030000_security_hero_videos_storage` applied and recorded. Verified: the
  `hero-videos` policies are now public read plus staff upload, update and delete, and
  the MIME allowlist is set. The posture `storage_bucket_open_write` list no longer
  contains the hero policies.
- Seen while verifying, not caused by the change: pg_net calls to edge functions fail at
  about 6 per 30 minutes with `WORKER_RESOURCE_LIMIT` (546) or 5 s timeouts. The same
  rate held in the 3 hours before. Recorded as R-01 (reliability) in the risk register.

## 2026-12-07: programme started, first audit

- Read-only audit of production `cdd9cee` and the live database. Findings S-01 to S-17
  are in `RISK-REGISTER.md`.
- Added `scripts/security/db-posture.sql` (read-only gate). It reproduces S-01, S-02,
  S-03, S-06, S-07, S-12 and S-14 against live.
- Drafted, **not applied**:
  - `20261207020000_security_revoke_internal_functions.sql` (S-01). All 13 signatures
    resolved on live.
  - `20261207030000_security_hero_videos_storage.sql` (S-03).

## Earlier controls (from project history)

- 2026-12-04: payment engine. Server-priced checkout, plan grants refused for test
  charges, Paystack-Signature webhook.
- 2026-11-15: `payment_intents` lockdown. NOC ledger v2 with double entry and
  idempotency.
- 2026-09-14: hashed-IP rate limits on 9 anonymous-write tables.
- 2026-09-01: automation endpoints fail closed on `AUTOMATION_SECRET`.
- 2026-08-18: `users.role` escalation guard (signup metadata and self-update).
- 2026-07-29: RBAC (`business_members`), MFA/TOTP UI, `login_events`, `audit_log`.
