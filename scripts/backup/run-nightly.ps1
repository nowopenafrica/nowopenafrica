# Nightly NowOpen resilience run (Windows Task Scheduler, this PC).
#
#   1. Encrypted database backup        (npm run backup:db)
#   2. Incremental storage file copy    (npm run backup:storage)
#   3. Checksum verify of the new run   (npm run backup:verify; full restore test on Sundays)
#   4. Fresh public snapshot            (npm run snapshot:build)
#   5. Truehost backup copy             (npm run build, truehost:build, truehost:deploy)
#
# Step 4 refreshes public/snapshot/ in this folder only. It reaches www at the
# next production deploy; nothing here deploys.
#
# Needs: Docker Desktop running (pg_dump runs in a container) and the Supabase
# CLI logged in. Each step runs even if an earlier one failed, and the log says
# which failed. Logs: D:\NowOpen Backups\logs\<date>.log

$ErrorActionPreference = 'Continue'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$logDir = if ($env:NOWOPEN_BACKUP_LOG_DIR) { $env:NOWOPEN_BACKUP_LOG_DIR } else { 'D:\NowOpen Backups\logs' }
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir ((Get-Date -Format 'yyyy-MM-dd') + '.log')
Set-Location $repo

function Invoke-Step($name, $command) {
  Add-Content $log "== $(Get-Date -Format s) $name"
  $output = cmd /c "$command 2>&1"
  $code = $LASTEXITCODE
  Add-Content $log $output
  Add-Content $log "== $name exit $code"
  return $code
}

# Docker Desktop is not always running at 02:30 (it was found stopped on
# 2026-11-29 and the database dump failed). Start it and wait up to 4 minutes.
cmd /c "docker info >NUL 2>&1"
if ($LASTEXITCODE -ne 0) {
  $dockerExe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path $dockerExe) {
    Add-Content $log "== $(Get-Date -Format s) Docker not running; starting Docker Desktop"
    Start-Process -FilePath $dockerExe
    for ($i = 0; $i -lt 48; $i++) {
      Start-Sleep -Seconds 5
      cmd /c "docker info >NUL 2>&1"
      if ($LASTEXITCODE -eq 0) { Add-Content $log "== $(Get-Date -Format s) Docker is up"; break }
    }
  }
  cmd /c "docker info >NUL 2>&1"
}
if ($LASTEXITCODE -ne 0) { Add-Content $log "== $(Get-Date -Format s) Docker is not running: database backup and restore test will fail" }

$results = [ordered]@{}
$results.database = Invoke-Step 'database backup' 'npm run backup:db --silent'
$results.storage = Invoke-Step 'storage backup' 'npm run backup:storage --silent'
$verifyArgs = if ((Get-Date).DayOfWeek -eq 'Sunday') { ' -- --restore' } else { '' }
$results.verify = Invoke-Step 'verify' ("npm run backup:verify --silent" + $verifyArgs)
$results.snapshot = Invoke-Step 'snapshot' 'npm run snapshot:build --silent'
# Truehost backup copy: rebuild with tonight's snapshot and upload, so the
# backup host's saved listings are never more than a day old. Skipped if the
# snapshot step failed (it would only re-upload yesterday's).
if ($results.snapshot -eq 0) {
  $results.build = Invoke-Step 'build' 'npm run build --silent'
  if ($results.build -eq 0) {
    $results.truehost = Invoke-Step 'truehost build+deploy' 'npm run truehost:build --silent && npm run truehost:deploy --silent'
  }
}

$summary = ($results.GetEnumerator() | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ' '
Add-Content $log "== $(Get-Date -Format s) done: $summary"
