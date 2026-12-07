# NowOpen Africa: Security & Resilience Programme

Security is a permanent engineering function. This folder is its record. Start with
`RISK-REGISTER.md`. Every claim in it cites the evidence behind it.

**First audit:** 2026-12-07, read-only, against production code `cdd9cee` and the
production database. No production data was changed.

## Executive summary

The fundamentals are stronger than most platforms at this stage:

- RLS is on for every table.
- Every privileged function pins `search_path`.
- The browser bundle holds no secrets.
- Webhooks are signature-checked.
- Automation endpoints fail closed.
- Payments are priced server-side, and credits use a double-entry, idempotent ledger.
- The CSP is strict and HSTS is preloaded.

The weaknesses are in four places:

1. **Privileged functions left callable by the public** (S-01). Thirteen internal
   functions run with owner rights and have no caller check. One of them writes to
   listings. A one-file fix is drafted.
2. **Admin accounts protected by a password alone** (S-02, S-08). Three admins, none with
   2FA, two of them dormant.
3. **Storage write policies** (S-03, S-06). Any account can delete the homepage hero
   videos, and can host arbitrary files in a public bucket.
4. **Recovery** (S-04, S-05). The nightly backup drive is missing while its task reports
   success. Development writes straight to production, and there is no staging.

No sign of exploitation was looked for in logs. That is a separate check (see
`INCIDENT-RESPONSE-PLAN.md`, "Was it used?").

## Approvals needed

| # | Change | Risk | Reversible |
|---|--------|------|------------|
| A1 | ✅ Applied 2026-12-07: `20261207020000_security_revoke_internal_functions.sql` (S-01) | Low. Every caller verified as service_role, postgres or owner. | Yes, by re-granting |
| A2 | ✅ Applied 2026-12-07: `20261207030000_security_hero_videos_storage.sql` (S-03) | Low. Admins and editors keep access. | Yes, rollback SQL in the header |
| A1b | ✅ Applied 2026-12-07: views, storage limits, rate limits, column guards (S-06 partial, S-07, S-12, S-14) | Low | Yes, rollback SQL in each file |
| A3 | Admins enrol TOTP, then `is_admin()` requires `aal2` (S-02) | Medium. It can lock out an admin who hasn't enrolled. | Yes |
| A4 | Demote dormant admins (S-08) | Low | Yes |
| A5 | Reconnect the backup drive and add an off-site copy (S-04) | None | n/a |
| A6 | Second Supabase project for staging (S-05) | Cost | n/a |

## Scorecard

Statuses: ✅ verified and passing · 🟡 implemented, not independently verified ·
🟠 partial · ❌ missing · 🛠 manual dashboard configuration · 🔍 needs an external
professional assessment.

| Area | Status | Basis |
|------|--------|-------|
| Authentication | 🟠 | MFA exists, but admins haven't enrolled. Leaked-password protection, OTP expiry and auth rate limits 🛠, not inspected. |
| Authorization (RBAC/RLS) | 🟠 | RLS on 211/211 tables ✅. Role escalation guarded ✅. 13 public privileged functions ❌ (S-01). |
| Database | 🟠 | search_path 253/253 ✅. 3 views skip RLS (S-07). |
| Storage | 🟠 | verification-docs private ✅. hero-videos and business-images writes open (S-03, S-06). |
| APIs / edge functions | ✅ / 🟡 | 14 no-JWT functions all self-authenticate ✅. Input validation per function 🟡. |
| Payments / NOC | 🟡 | Server pricing, idempotent ledger and webhook HMAC are in code and earlier checks. Live mode is off (TEST keys). No real-money test has run. |
| Infrastructure (Vercel) | 🟠 🛠 | Headers ✅. WAF, bot rules and deployment protection not inspected (Hobby plan). Preview deploys share the production DB. |
| AI / MCP | 🟡 | /mcp is read-only and public. Phase 3 uses draft links, with no OAuth, by design. Prompt-injection handling is documented in the server instructions. |
| Secrets | ✅ | Bundle scan clean. No secret files tracked in git. Git history not scanned (see the test plan). |
| Supply chain | 🟠 | 3 high advisories (S-11). No audit or secret scan in CI. |
| Monitoring | 🟠 | `audit_log`, `login_events` and workforce alerts exist. No alert routing for auth anomalies. |
| Backup & recovery | ❌ | No backup can be confirmed since D: went missing (S-04). Supabase PITR 🛠. |
| Incident response | 🟡 | Plan written 2026-12-07 (`INCIDENT-RESPONSE-PLAN.md`). Not yet rehearsed. |

Overall: **not yet ready for an external penetration test**. Close A1 to A5 first, so a
paid test finds what automated review can't, rather than these.

## Files

| File | Purpose |
|------|---------|
| `RISK-REGISTER.md` | Findings, evidence, fixes and verified controls |
| `ASSET-INVENTORY.md` | Attack surface and trust boundaries |
| `THREAT-MODEL.md` | STRIDE by actor and asset |
| `SUPABASE-AUDIT.md` | Database and storage detail |
| `SECURITY-TEST-PLAN.md` | Checks, CI gates and regression tests |
| `INCIDENT-RESPONSE-PLAN.md` | What to do when something goes wrong |
| `DISASTER-RECOVERY.md` | Backups, restore, RTO and RPO |
| `SECURITY-CHANGELOG.md` | Every security change, dated |
| `../scripts/security/db-posture.sql` | Read-only live posture check |

## Security-first directive (applies to every change)

For each new feature, API, migration, integration, AI tool, payment flow or admin
capability:

1. Name its attack surface before building it.
2. Define who may call it, and enforce that on the server, deny by default.
3. Make any SECURITY DEFINER function check its caller, or revoke `anon` and
   `authenticated`, and re-run `db-posture.sql`.
4. Validate untrusted input on the server. Treat AI output, webhooks, uploads and
   third-party data as untrusted.
5. Keep secrets out of `VITE_*`, out of git and out of logs.
6. Add rate limiting to anything anonymous.
7. Add a regression test for every security fix.
8. Never weaken an existing control for convenience. If a feature needs that, stop and
   propose a secure alternative.
