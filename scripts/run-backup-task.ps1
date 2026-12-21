$ErrorActionPreference = "Stop"
$project = Split-Path -Parent $PSScriptRoot
Set-Location $project

# Load .env (simple KEY=VALUE lines)
if (Test-Path ".env") {
  Get-Content ".env" | ForEach-Object {
    $line = $_.Trim()
    if (-not $line -or $line.StartsWith("#")) { return }
    $idx = $line.IndexOf("=")
    if ($idx -lt 1) { return }
    $key = $line.Substring(0,$idx).Trim()
    $val = $line.Substring($idx+1).Trim()
    if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
      $val = $val.Substring(1, $val.Length-2)
    }
    if (-not [Environment]::GetEnvironmentVariable($key, "Process")) {
      [Environment]::SetEnvironmentVariable($key, $val, "Process")
    }
  }
}

if (-not $env:BACKUP_OFFSITE_DIR) {
  if ($env:OneDrive) { $env:BACKUP_OFFSITE_DIR = Join-Path $env:OneDrive "RMS-Backups" }
}
if (-not $env:BACKUP_RETENTION_DAYS) { $env:BACKUP_RETENTION_DAYS = "30" }

$logDir = Join-Path $project "backups"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir "backup-task.log"
"==== $(Get-Date -Format o) BACKUP START ====" | Out-File -Append -FilePath $log -Encoding utf8

try {
  & node scripts/backup-db.mjs 2>&1 | Tee-Object -FilePath $log -Append
  if ($LASTEXITCODE -ne 0) { throw "backup failed with exit code $LASTEXITCODE" }
  "==== $(Get-Date -Format o) BACKUP OK ====" | Out-File -Append -FilePath $log -Encoding utf8
} catch {
  "==== $(Get-Date -Format o) BACKUP FAILED: $($_.Exception.Message) ====" | Out-File -Append -FilePath $log -Encoding utf8
  throw
}
