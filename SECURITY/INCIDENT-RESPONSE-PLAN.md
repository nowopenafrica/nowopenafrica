# Incident response plan

The founder is the incident lead until a security owner is named. Keep a timeline in a
dated file `SECURITY/incidents/YYYY-MM-DD-<name>.md`. Never paste secrets or customer
data into it.

## Universal steps

1. **Contain.** Stop the bleeding before you investigate.
2. **Preserve.** Export the relevant logs before anything is rotated or deleted:
   - Supabase logs (auth, API, edge).
   - Vercel logs.
   - `audit_log`, `login_events` and `payment_webhook_events`.
3. **Investigate.** Answer what was reached, by whom, since when, and whether it was used.
4. **Recover.** Fix the root cause, restore data, and re-enable features.
5. **Communicate.** Tell affected users and businesses. Nigeria's NDPA requires notifying
   the NDPC within 72 hours of a personal-data breach, so take legal advice on wording.
6. **Review.** Within 7 days, write what happened, why, and the regression test added.

## Playbooks

| Scenario | Contain | Investigate |
|----------|---------|-------------|
| **Admin account takeover** | Run in SQL: `update users set role='business' where id=…` (service role). Revoke the user's sessions: Admin → Users → sign out, or `auth.admin.signOut`. Reset the password. | Check `audit_log` for that actor. Look for role changes, payment and credit adjustments, and deletions since their last legitimate sign-in. |
| **Ordinary account takeover** | `/security` → sign out of all devices. Reset the password. Lock the user if needed. | `login_events`. Business ownership changes. |
| **Leaked credential** (service-role, Paystack, Meta, LLM) | Rotate at the provider. Update `supabase secrets set` and the Vercel env. Redeploy the functions that use it (`_shared` importers too). | Provider usage logs. Git history for when the leak happened. |
| **Database exposure** (bad policy or grant) | Revoke the grant, or `ALTER TABLE … ENABLE RLS` with the correct policy. Re-run `db-posture.sql`. | API logs for requests to that table or RPC since the change was deployed. |
| **Payment fraud** | Set `noc_markets.purchase_mode='off'` and disable checkout (feature flag). | Compare `payment_intents` with the Paystack dashboard. Look for `plan grants without price_source='server'`. Reverse ledger entries with mirrored entries, never deletes. |
| **Malicious upload** | Delete the object. Tighten the bucket policy. | Uploader `owner` in `storage.objects`. Other objects from that owner. |
| **Outage** | `/health`. Limited mode and the snapshot fallback serve listings (`docs/engineering/resilience-runbook.md`). | Supabase status, Vercel status, egress or quota (402s on 11-25). |
| **Data corruption or destructive attack** | Pause cron jobs (`select cron.unschedule(...)` or disable the workforce). Stop writes if needed. | Choose the restore point, following `DISASTER-RECOVERY.md`. |
| **Third-party compromise** (Meta, Postiz, OneUp, Paystack) | Disconnect the integration. Revoke its tokens. | What it could post or read. Scheduled posts. |

## Emergency lockdown capabilities

| Capability | Exists | How |
|-----------|--------|-----|
| Revoke a user's sessions | ✅ | Admin user support, or Supabase dashboard → Users |
| Demote or suspend an account | ✅ | Role editor (audit-logged) |
| Kill switches for features | ✅ | `set_feature_flag` (admin) |
| Turn off purchases | ✅ | `noc_markets.purchase_mode` |
| Stop all automation | ✅ | `cron.unschedule` / `workforce_schedule.enabled=false` |
| Rotate secrets quickly | 🟠 | Manual per provider. Keep a list of where each secret lives (names only) in the vault. |
| Security alerting to a phone | ❌ | To build: route critical `audit_log` events and admin sign-ins to WhatsApp or email |

## "Was it used?" check for the 2026-12-07 findings

Before closing S-01 and S-03, look in Supabase API logs (last 7 days, or the plan's
retention) for:

- `POST /rest/v1/rpc/_apply_proposal_write`, `finish_enrichment_job`,
  `record_scheduled_run`, `activate_referral` and the other S-01 functions from a client
  other than the edge runtime.
- `DELETE` on `/storage/v1/object/hero-videos/`.
