param([switch]$Quiet)

$ErrorActionPreference = 'Stop'
# Reload plugin only (no tests, no save mutation) + runtime health check.
# ASCII-only on purpose: avoids PowerShell 5.1 encoding issues with non-BOM files.

$root = Split-Path $PSScriptRoot -Parent
$api = 'http://127.0.0.1:3080/sharkpig-games'
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$patch = Join-Path $dshHome 'profiles\web\cordis.patch.yml'

if (Test-Path $patch) {
  $orig = [IO.File]::ReadAllText($patch, [Text.Encoding]::UTF8)
  $bak = "$patch.bak"
  [IO.File]::WriteAllText($bak, $orig, (New-Object System.Text.UTF8Encoding($false)))
  try {
    $tmp = "$patch.tmp"
    [IO.File]::WriteAllText($tmp, ($orig.TrimEnd() + "`r`n`r`n- id: dsh-pet-games`r`n  disabled: true`r`n"), (New-Object System.Text.UTF8Encoding($false)))
    Move-Item $tmp $patch -Force
    Start-Sleep -Seconds 5
  } finally {
    $tmp2 = "$patch.tmp2"
    [IO.File]::WriteAllText($tmp2, $orig, (New-Object System.Text.UTF8Encoding($false)))
    Move-Item $tmp2 $patch -Force
    Remove-Item $bak -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 8
  }
  if (-not $Quiet) { Write-Host '  plugin reloaded' -ForegroundColor DarkGray }
} else {
  if (-not $Quiet) { Write-Host '  skip reload: patch file not found' -ForegroundColor DarkGray }
}

$deadline = (Get-Date).AddSeconds(20)
$ready = $false
while ((Get-Date) -lt $deadline) {
  try {
    $r = Invoke-WebRequest "$api/state" -UseBasicParsing -TimeoutSec 4
    if ($r.StatusCode -eq 200) { $ready = $true; break }
  } catch { }
  Start-Sleep -Milliseconds 800
}
if (-not $ready) {
  Write-Host '  [FAIL] /state not reachable within 20s after reload' -ForegroundColor Red
  exit 1
}

Start-Sleep -Seconds 3
$bad = $null
try {
  $s = (Invoke-WebRequest "$api/state" -UseBasicParsing -TimeoutSec 6).Content | ConvertFrom-Json
  $e = $s.debug.moodAnim.lastTickError
  if ($e -and $e.message) {
    $ageMs = [double]$e.at
    $nowMs = ([datetime]::UtcNow - [datetime]'1970-01-01').TotalMilliseconds
    if (($nowMs - $ageMs) -lt 120000) { $bad = [string]$e.message }
  }
} catch { }

if ($bad) {
  Write-Host ('  [FAIL] runtime error in tick: ' + $bad) -ForegroundColor Red
  exit 1
}
if (-not $Quiet) { Write-Host '  runtime health OK (no tick errors)' -ForegroundColor DarkGray }
exit 0
