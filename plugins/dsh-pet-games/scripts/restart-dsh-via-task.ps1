param(
  [int]$DelaySec = 5,
  [string]$TaskName = 'DshPetGamesRestart'
)
# Restart dsh web OUTSIDE the DSH process tree.
# Why: dsh web owns a Windows job object; killing it also kills any script started
# from inside DSH (our previous attempt died right after "killing pid ..." and never
# reached the start step). A scheduled task runs under Task Scheduler instead.
# ASCII-only on purpose: PS 5.1 mis-parses non-BOM UTF-8 with CJK quotes.
$ErrorActionPreference = 'Continue'
$script = Join-Path $PSScriptRoot 'restart-dsh.ps1'
$log = "$env:USERPROFILE\.dsh\dsh-pet\restart.log"

function Log([string]$m) {
  $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + '  ' + $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
}

Log "launching restart via scheduled task '$TaskName' (delay ${DelaySec}s)"

& schtasks /delete /tn $TaskName /f 2>&1 | Out-Null

$tr = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $script + '" -DelaySec ' + $DelaySec
$st = (Get-Date).AddMinutes(5).ToString('HH:mm')
$out = & schtasks /create /tn $TaskName /tr $tr /sc once /st $st /f 2>&1
Log ('create: ' + ($out -join ' '))

$out2 = & schtasks /run /tn $TaskName 2>&1
Log ('run: ' + ($out2 -join ' '))

Start-Sleep -Seconds 2
$q = & schtasks /query /tn $TaskName /fo LIST 2>&1
foreach ($line in $q) {
  if ($line -match 'Status|Ready|Running|Could not|ERROR') { Log ('query: ' + $line.Trim()) }
}
Write-Host 'restart task scheduled; dsh web will bounce in a few seconds'
