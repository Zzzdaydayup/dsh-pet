param(
  [int]$DelaySec = 5
)
# Restart dsh web OUTSIDE the DSH process tree (no admin rights needed).
# dsh web runs inside a Windows job object, so any process started from inside DSH is
# killed together with it -- the previous attempt died right after "killing pid ...".
# A process created through WMI is parented to WmiPrvSE.exe instead, so it survives.
$ErrorActionPreference = 'Continue'
$restarter = Join-Path $PSScriptRoot 'restart-dsh.ps1'
$log = "$env:USERPROFILE\.dsh\dsh-pet\restart.log"

function Log([string]$m) {
  $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + '  ' + $m
  try { Add-Content -Path $log -Value $line -Encoding UTF8 } catch { }
}

if (-not (Test-Path $restarter)) { Log "restarter missing: $restarter"; exit 1 }
Log "spawning detached restarter via WMI (delay ${DelaySec}s)"

$cmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $restarter + '" -DelaySec ' + $DelaySec
$res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }
Log ('WMI Create ReturnValue=' + $res.ReturnValue + ' pid=' + $res.ProcessId)

if ($res.ReturnValue -ne 0) {
  Write-Host "WMI spawn failed: $($res.ReturnValue)"
  exit 1
}
Write-Host "detached restarter started (pid $($res.ProcessId)); dsh web will bounce in ${DelaySec}s"
