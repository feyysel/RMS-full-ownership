param(
  [string]$TaskName = "RMS-DB-Backup-Daily",
  [string]$Time = "02:00"
)

$ErrorActionPreference = "Stop"
$project = Split-Path -Parent $PSScriptRoot
$runner = Join-Path $project "scripts\run-backup-task.ps1"
if (-not (Test-Path $runner)) { throw "Runner not found: $runner" }

$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$runner`""
$trigger = New-ScheduledTaskTrigger -Daily -At $Time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 1)
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null

Write-Host "Task registered: $TaskName at $Time daily (current user, when logged on)."
Write-Host "Run now: schtasks /Run /TN `"$TaskName`""
Write-Host "Logs: $(Join-Path $project 'backups\backup-task.log')"
