# Resilience runbook: backups, saved listings, health

Written 2026-11-29, during the Supabase egress restriction (REST, Auth, Storage
and Functions all answering 402 since 2026-11-28).

## What exists

| Piece | Where | What it does |
|---|---|---|
| Database backup | `npm run backup:db` → `D:\NowOpen Backups\database\<run>\` | roles + schema + data via `supabase db dump --linked` (needs Docker). gzip + AES-256-GCM. `manifest.json` has sizes/SHA-256 only. Keeps 14 daily, 8 weekly, 12 monthly. |
| Backup key | `%USERPROFILE%\.nowopen-backup\backup.key` | 32 random bytes. **Without it no backup can be read. Keep a copy in the password manager, not beside the backups.** |
| Verify / restore test | `npm run backup:verify [-- <run>] [--restore]` | Decrypts and checks every SHA-256; counts rows in the dump; `--restore` loads the run into a throwaway `supabase/postgres` container and counts rows. Writes `last-verify.json`. |
| Storage copy | `npm run backup:storage [-- --include-social] [--max-mb=300]` → `D:\NowOpen Backups\storage\` | Incremental, public buckets only, 300 MB per run, stops at the first 402. Social-media reels skipped unless asked. |
| Saved listings (snapshot) | `npm run snapshot:build` → `public/snapshot/` (gitignored, ships in `dist/`) | All listable businesses, selected **as the `anon` role**, so only what a visitor can see. Live claims (open status, 24h confirmation) left out. |
| Limited mode | `src/lib/serviceStatus.ts`, `LimitedModeBanner.tsx` | The Supabase client's fetch is observed. One 402, or two 502/503/504 in a minute, switches on the banner; the next good answer switches it off. Profiles and the directory fall back to the snapshot and say how old it is. Sign-in and sign-up say they are unavailable. |
| Health | `GET /health` (middleware.ts; not api/, which is at the Hobby 12-function cap) | Probes REST, Auth, Storage, Functions with the anon key. 200 only when all answer; 503 with `SUPABASE_RESTRICTED` / `DATABASE_UNAVAILABLE` / … otherwise. Cached 30 s at the edge. No secrets in the body. |
| Nightly run | `scripts/backup/run-nightly.ps1` (Task Scheduler, 02:30) | backup:db → backup:storage → backup:verify (full restore on Sundays) → snapshot:build. Log: `D:\NowOpen Backups\logs\<date>.log`. |

## Before every production deploy

1. `npm run snapshot:build` in the deploy folder, so the release carries
   current saved listings. A deploy without it ships no `/snapshot/`, and
   limited mode then falls back to the plain "could not load" screens.
2. After deploy: `https://www.nowopenafrica.com/snapshot/meta.json` must be
   JSON (not HTML), and `/health` must show `snapshot.generated_at`.

## When Supabase fails

1. `/health` names the failure. `SUPABASE_RESTRICTED` = billing/quota
   (dashboard → Usage); anything else = check status.supabase.com.
2. The site switches to limited mode by itself. Nothing to deploy.
3. Do not run `backup:storage` while restricted: it stops at once anyway.

## Restoring the database (disaster only, founder decision)

1. `npm run backup:verify -- <run>` to pick a run that verifies.
2. Create a new Supabase project. Decrypt the three files (see
   `verify-backup.mjs` → `decryptFile`), then restore in order with psql
   against the new project's connection string: `roles.sql`, `schema.sql`,
   `data.sql` (with `SET session_replication_role = replica`).
3. Re-deploy Edge Functions (`supabase functions deploy`) and set their
   secrets; re-create Storage buckets and upload `D:\NowOpen Backups\storage`.
4. Point `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in Vercel at the new
   project and redeploy.

The restore test cannot check `auth.*` by restoring (the bare image has no
GoTrue tables), so it counts `auth.users` rows inside the dump instead.

## Known limits

- Backups live on D: (same PC) until off-site is configured: install rclone,
  `rclone config` a Google Drive remote (the founder signs in), then set
  `NOWOPEN_BACKUP_OFFSITE` (for example `gdrive:NowOpen Backups/database`).
- The private bucket `design-assets-intake` is not copied (needs the
  service-role key, which is not kept on this PC).
- Snapshot freshness = the last deploy, not the last nightly run.
- The nightly task needs this PC on, signed in, with Docker Desktop running.
- Tests on this machine need `NODE_OPTIONS=--no-experimental-webstorage`
  (Node 26's built-in localStorage shadows jsdom's); CI on Node 20 does not.
