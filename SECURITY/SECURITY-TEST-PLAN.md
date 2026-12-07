# Security test plan

Rule: every fixed vulnerability gets a regression check. Checks that can't produce
actionable evidence don't block CI.

## Run now (no staging needed)

| Check | How | Gate |
|-------|-----|------|
| DB posture | `scripts/security/db-posture.sql` through the linked CLI, read-only | After every migration. Every non-`info_` key must be empty or 0, or listed as accepted in the risk register. |
| Bundle secrets | Fetch the live `index-*.js` and its chunks, then grep for `sk_live_`, `sk_test_`, `whsec_`, `gsk_`, `sk-ant-`, `AIza`, and JWTs whose role isn't `anon` | After every deploy |
| Dependency audit | `npm audit --omit=dev --audit-level=high` | CI. Warn first, then fail once S-11 is cleared. |
| Secret scan | gitleaks (GitHub Action or local) over the working tree **and full history** | CI. Fail on any hit. The history scan has not been run yet, so run it once now. |
| Headers / CSP | `curl -sI https://www.nowopenafrica.com/`, then assert HSTS, CSP `frame-ancestors 'none'`, `object-src 'none'` and nosniff | After every deploy |
| Typecheck, lint, unit | `npm run verify` (already in CI) | CI |

## Regression tests to add (vitest, static)

These read migration and function source files, so they need no database:

1. **No new unguarded definer RPC.** Parse migrations for `SECURITY DEFINER` functions
   created after 2026-12-07. Each one must contain a caller check or a `REVOKE EXECUTE …
   FROM anon`, or appear in the `public_rpc` allowlist in `db-posture.sql`.
2. **No fail-open secret check.** No `if (X_SECRET && …)` in `supabase/functions/**` or
   `api/**`. The memory rule from 2026-09-01 becomes a test.
3. **verify_jwt=false functions authenticate.** Every function listed under
   `verify_jwt = false` in `config.toml` must reference an HMAC, the automation key, or
   `getUser(`.
4. **No secrets in `VITE_*`.** The allowlist of `VITE_` names matches the current 8.
   Adding one fails the test until it's reviewed.

## Needs staging (blocked on S-05)

Run these against a second Supabase project seeded with synthetic users and businesses:

- RLS matrix: for each table × {anon, user A, user B, owner, member, editor, admin} ×
  {select, insert, update, delete}, assert the expected allow or deny. This covers IDOR,
  horizontal and vertical escalation, and tenant isolation.
- Storage matrix: the same actors × each bucket × path tricks (`../`, another user's uid,
  a business id they don't own).
- Payments: duplicate webhook, bad signature, amount or currency mismatch, replayed
  reference, concurrent `credit_apply` (`npm run check:noc:concurrency` exists), and a
  test-mode charge against a plan grant (must be refused).
- Rate limits: burst the anonymous inserts and confirm throttling engages.
- Auth: account enumeration on signup and reset, reset-token reuse, session revocation
  after a password change.
- DAST: OWASP ZAP baseline against the staging URL.

No destructive or load tests run against production. No tests touch third-party systems.

## External

A professional penetration test before scaling, covering authentication, business
isolation, payments and admin access. Book it once A1 to A5 in `README.md` are closed.
