# Supabase audit

Production project `wvayqqfqqocwjripugnb`, 2026-12-07. Read-only catalogue queries.
Re-run any time with `scripts/security/db-posture.sql`.

## Numbers

| Item | Value | Verdict |
|------|-------|---------|
| Tables in `public` | 211 | |
| Tables without RLS | 0 | ✅ |
| Tables with RLS and no policies (deny-all) | 9 | ✅ intentional (for example `private_config`) |
| SECURITY DEFINER functions | 253 | |
| …without a pinned `search_path` | 0 | ✅ |
| …executable by `anon` | 139 | ⚠ most are guarded or are triggers |
| …executable by `anon` with no caller check | 13 | ❌ S-01, fix drafted |
| Views readable by `anon` that are not `security_invoker` | 5 (2 intended) | ⚠ S-07 |
| Extensions in `public` | `pg_net`, `pg_trgm` | Low. Move to `extensions` when convenient (the Supabase advisor flags it). |
| pg_cron jobs | 25 | Run as `postgres` |
| Users by role | admin 3, business 17, editor 1, personal 1 | |
| Admins with verified MFA | 0 / 3 | ❌ S-02 |
| Unconfirmed auth emails | 6 | Info |
| `users.role` CHECK | allowlist, `NOT VALID` | Run `VALIDATE CONSTRAINT` once the existing rows are confirmed clean |

## Policies worth knowing

- **Anonymous INSERT with `WITH CHECK (true)`:** `business_bookings`,
  `business_enquiries`, `business_registrations`, `business_reports`,
  `device_push_tokens`, `os_form_applications`, `platform_enquiries`,
  `stream_followers`, `waitlist`. Seven of these have IP rate-limit triggers;
  `device_push_tokens` and `stream_followers` do not.
- **UPDATE without `WITH CHECK`:** `users`, `businesses`, `media_services`,
  `business_reviews`, `advertisements` ×2. Column-freezing triggers cover `users.role`,
  the plan columns and `businesses` verification. The `advertisements` columns
  (`status`, `rights_verified_*`, `provenance`) still need review: `placement_trust_guard`
  may cover them, so confirm.
- **`business_change_proposals`** is publicly readable for listable businesses. That's
  intended for transparency, but combined with S-01 it lets anyone list proposal IDs.

## Storage

| Bucket | Public | MIME limit | Size limit | Write policy | Verdict |
|--------|--------|-----------|-----------|--------------|---------|
| verification-docs | no | none | none | Own folder (`<uid>/`) or media-owner folder access | ✅ (add limits) |
| plan-artwork | no | images | 25 MB | Own folder | ✅ |
| create-artwork | no | pdf + images | 25 MB | `create_order_can_upload` (path tied to an order under 1 h old) | ✅ |
| business-updates | no | images + video | 50 MB | `update_storage_writable` | ✅ |
| design-assets-intake | no | images + svg | 25 MB | staff | ✅ |
| design-assets | yes | images + **svg** | 25 MB | staff | ⚠ S-13 |
| social-media | yes | none | none | admin, path-regex | ✅ (add limits) |
| business-images | yes | **none** | **none** | **any authenticated user, any path** | ❌ S-06 |
| hero-videos | yes | **none** | **none** | **any authenticated user, upload and delete** | ❌ S-03, fix drafted |

## Not inspected (dashboard only) 🛠

These can't be read through SQL. Check them in the Supabase dashboard and record the
results here:

- Auth:
  - Leaked-password protection (HaveIBeenPwned).
  - Minimum password length.
  - Email OTP expiry.
  - Auth rate limits.
  - "Confirm email" required.
  - Redirect URL allowlist (it should contain only `https://www.nowopenafrica.com/**`
    and local development hosts).
  - Session timebox and inactivity timeout.
- Security Advisor: run it and paste the counts here.
- Network restrictions on direct database connections.
- Backups: daily retention and whether PITR is enabled.
- Dashboard team members, with 2FA on every Supabase account.
