# Disaster recovery

A backup counts only once a restore from it has been tested.

## Current state (2026-12-07)

| Layer | Mechanism | Last verified | Status |
|-------|-----------|---------------|--------|
| Database, local encrypted dumps | Windows task "NowOpen nightly backup" (02:30), `scripts/backup/run-nightly.ps1` in the `nowopen-resilience` worktree, to `D:\NowOpen Backups` | Restore tested 2026-11-29 (counts matched live) | ❌ **D: isn't mounted. The task still reported 0 on 12-06. No dump since then can be confirmed.** |
| Database, Supabase | Pro plan daily backups. PITR unknown. | Never | 🛠 Check the dashboard |
| Off-site copy | rclone to cloud storage | — | ❌ Not configured |
| Encryption key | `%USERPROFILE%\.nowopen-backup\backup.key` | Present | ⚠ The founder must keep a copy in a password manager. Without it the dumps can't be read. |
| Storage buckets | none | — | ❌ No copy of uploaded files |
| Site | Vercel deployments (instant rollback); git worktrees | Ongoing | ✅ |
| Read-only fallback | `/snapshot/` plus limited mode | 2026-11-29 | ✅ (rebuild before each deploy: `npm run snapshot:build`) |
| Secondary host | Truehost cPanel | Partial | 🟠 |

## Objectives (proposed. The founder confirms them.)

- **RPO** (maximum data loss): 24 hours now. 5 minutes once PITR is enabled.
- **RTO** (time to restore service): 4 hours for the database, 15 minutes for a site
  rollback.

## Actions

1. Reconnect the backup drive. Change `run-nightly.ps1` to exit non-zero when the target
   path is missing, so the task shows a failure instead of 0.
2. Set up the off-site copy (rclone to OneDrive or Google Drive, encrypted) and a weekly
   bucket sync for `verification-docs`, `business-images` and `plan-artwork`.
3. Enable PITR in Supabase, if the plan allows.
4. Restore drill, monthly: restore the newest dump into a scratch database (Docker),
   compare row counts on the key tables, and record the result in
   `SECURITY-CHANGELOG.md`.
5. Database rollback, from deploy order: Vercel → Deployments → Promote the previous one.
   For a bad migration, apply its documented rollback SQL. Every security migration
   carries one.
