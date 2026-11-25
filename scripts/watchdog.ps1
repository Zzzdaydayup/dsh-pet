param(
  [int]$IntervalSec = 5,
  [int]$FailThreshold = 3,
  [string]$GoodDir = '',
  [switch]$Once,
  [switch]$DryRun,
  [switch]$NoRestartDsh
)

$ErrorActionPreference = 'Continue'
# External watchdog for dsh-pet-games. Survives plugin crashes because it runs outside DSH.
#  - health: GET /sharkpig-games/state, plus debug.moodAnim.lastTickError freshness
#  - on N consecutive failures: restore last known-good lib copy + reload plugin
#  - if the HTTP port itself is down: restore files so the next DSH start is healthy,
#    and say so loudly in the log (we do NOT kill/restart the user's dsh process)
# ASCII-only on purpose (PowerShell 5.1 + non-BOM UTF-8 mangles CJK quotes).

$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$profileLib = Join-Path $dshHome 'profiles\web\node_modules\dsh-pet-games\lib'
$patch = Join-Path $dshHome 'profiles\web\cordis.patch.yml'
if (-not $GoodDir) { $GoodDir = Join-Path $dshHome 'dsh-pet\plugin-good' }
$logFile = Join-Path $dshHome 'dsh-pet\watchdog.log'
$api = 'http://127.0.0.1:3080/sharkpig-games/state'

function Log([string]$msg) {
  $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + '  ' + $msg
  try { Add-Content -Path $logFile -Value $line -Encoding UTF8 } catch { }
  Write-Host $line
}

function Test-Port {
  try {
    $c = Get-NetTCPConnection -LocalPort 3080 -State Listen -ErrorAction Stop
    return [bool]$c
  } catch { return $false }
}

function Test-Plugin {
  try {
    $r = Invoke-WebRequest $api -UseBasicParsing -TimeoutSec 4
    if ($r.StatusCode -ne 200) { return @{ ok = $false; why = 'status ' + $r.StatusCode } }
    $j = $r.Content | ConvertFrom-Json
    $err = $j.debug.moodAnim.lastTickError
    if ($err -and $err.message) {
      $age = ([datetime]::UtcNow - [datetime]'1970-01-01').TotalMilliseconds - [double]$err.at
      if ($age -lt 120000) { return @{ ok = $false; why = 'tick error: ' + $err.message } }
    }
    return @{ ok = $true; why = '' }
  } catch { return @{ ok = $false; why = 'unreachable' } }
}

function Get-NewestGood {
  if (-not (Test-Path $GoodDir)) { return $null }
  $dirs = Get-ChildItem $GoodDir -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
  if (-not $dirs) { return $null }
  return $dirs[0].FullName
}

function Restore-GoodFiles {
  $good = Get-NewestGood
  if (-not $good) { Log 'no good snapshot available'; return $false }
  if ($DryRun) { Log ('[dry-run] would restore from ' + $good); return $true }
  Log ('restoring lib from ' + $good)
  $restored = $false
  foreach ($f in @('index.js', 'client.js')) {
    $src = Join-Path $good $f
    if (Test-Path $src) { Copy-Item $src (Join-Path $profileLib $f) -Force; $restored = $true }
  }
  return $restored
}

function Invoke-Reload {
  if (-not (Test-Path $patch)) { Log 'reload skipped: patch not found'; return }
  $orig = [IO.File]::ReadAllText($patch, [Text.Encoding]::UTF8)
  try {
    $tmp = "$patch.wtmp"
    [IO.File]::WriteAllText($tmp, ($orig.TrimEnd() + "`r`n`r`n- id: dsh-pet-games`r`n  disabled: true`r`n"), (New-Object System.Text.UTF8Encoding($false)))
    Move-Item $tmp $patch -Force
    Start-Sleep -Seconds 5
  } finally {
    $tmp2 = "$patch.wtmp2"
    [IO.File]::WriteAllText($tmp2, $orig, (New-Object System.Text.UTF8Encoding($false)))
    Move-Item $tmp2 $patch -Force
    Start-Sleep -Seconds 8
  }
}

function Start-DshWeb {
  if ($DryRun) { Log "[dry-run] would start: dsh web"; return $true }
  $running = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and $_.CommandLine -like '*dsh*web*' }
  if ($running) {
    Log "dsh web process already present - waiting for port instead of spawning another"
    $waitUntil = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $waitUntil) { Start-Sleep -Seconds 3; if (Test-Port) { Log "dsh web came up"; return $true } }
    return $false
  }
  $dsh = Get-Command dsh -ErrorAction SilentlyContinue
  if (-not $dsh) { Log "cannot restart: dsh not found in PATH"; return $false }
  Log "starting dsh web (hidden)"
  try {
    Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile","-ExecutionPolicy","Bypass","-Command","dsh web") -WindowStyle Hidden | Out-Null
  } catch { Log ("spawn failed: " + $_.Exception.Message); return $false }
  $deadline = (Get-Date).AddSeconds(90)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    if (Test-Port) { Log "dsh web is back (port 3080 listening)"; return $true }
  }
  Log "dsh web did not come back within 90s"
  return $false
}
function Invoke-Recovery {
  $port = Test-Port
  if (-not $port) {
    Log 'PORT 3080 IS DOWN - restoring good files, then trying to start dsh web'
    [void](Restore-GoodFiles)
    if (-not $NoRestartDsh) { [void](Start-DshWeb) } else { Log "restart disabled by -NoRestartDsh" }
    return
  }
  if (Restore-GoodFiles) {
    Invoke-Reload
    $r = Test-Plugin
    if ($r.ok) { Log 'recovered: rollback succeeded, plugin healthy' } else { Log ('rollback done but still unhealthy: ' + $r.why) }
  }
}

Log ('watchdog started (interval=' + $IntervalSec + 's, threshold=' + $FailThreshold + ', good=' + $GoodDir + ')')
$fails = 0
while ($true) {
  $r = Test-Plugin
  if ($r.ok) {
    if ($fails -gt 0) { Log 'plugin healthy again (self-recovered)' }
    $fails = 0
  } else {
    $fails++
    Log ('health fail ' + $fails + '/' + $FailThreshold + ' (' + $r.why + ')')
    if ($fails -ge $FailThreshold) {
      Invoke-Recovery
      $fails = 0
    }
  }
  if ($Once) { break }
  Start-Sleep -Seconds $IntervalSec
}
