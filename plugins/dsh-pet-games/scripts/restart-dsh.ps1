param(
  [int]$DelaySec = 4,
  [string]$Log = "$env:USERPROFILE\.dsh\dsh-pet\restart.log"
)
# Reliable delayed restart of dsh web.
# Root cause of the earlier failure: `dsh` resolves to dsh.ps1, so `cmd /c dsh web`
# never started anything, and the hidden powershell variant died silently with no log.
# This version launches the SAME command line the running instance uses:
#   node "<npm>\node_modules\@deepseek-ai\dsh\lib\bin.js" web
$ErrorActionPreference = 'Continue'
$pause  = "$env:USERPROFILE\.dsh\dsh-pet\watchdog.pause"
$webLog = "$env:USERPROFILE\.dsh\dsh-pet\dsh-web.log"
$webErr = "$env:USERPROFILE\.dsh\dsh-pet\dsh-web.err.log"
$bin    = "$env:APPDATA\npm\node_modules\@deepseek-ai\dsh\lib\bin.js"

function Log([string]$m) {
  $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + '  ' + $m
  try { Add-Content -Path $Log -Value $line -Encoding UTF8 } catch { }
}
function Port-Up {
  return [bool](Get-NetTCPConnection -LocalPort 3080 -State Listen -ErrorAction SilentlyContinue)
}

if (-not (Test-Path $bin)) { Log "bin.js not found: $bin"; exit 1 }

Log "restart scheduled, delay ${DelaySec}s"
Set-Content -Path $pause -Value 'restarting' -Encoding ASCII -ErrorAction SilentlyContinue
Start-Sleep -Seconds $DelaySec

if (Port-Up) {
  $conn = Get-NetTCPConnection -LocalPort 3080 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  $target = $conn.OwningProcess
  Log "killing pid $target"
  Stop-Process -Id $target -Force -ErrorAction SilentlyContinue
}

$until = (Get-Date).AddSeconds(30)
while ((Get-Date) -lt $until -and (Port-Up)) { Start-Sleep -Milliseconds 500 }
Log $(if (Port-Up) { 'port still busy' } else { 'port released' })

for ($attempt = 1; $attempt -le 3; $attempt++) {
  Log "start attempt $attempt (node bin.js web)"
  try {
    # Redirect stdout/stderr directly (cmd /c "..." redirection silently failed before,
    # which is why dsh-web.log never existed and failures were invisible).
    # --no-open: don't pop a browser on restart.
    Start-Process -FilePath 'node.exe' `
      -ArgumentList @($bin, 'web', '--no-open') `
      -RedirectStandardOutput $webLog `
      -RedirectStandardError $webErr `
      -WindowStyle Hidden | Out-Null
  } catch { Log ('spawn failed: ' + $_.Exception.Message) }

  $until2 = (Get-Date).AddSeconds(50)
  while ((Get-Date) -lt $until2) {
    Start-Sleep -Seconds 2
    if (Port-Up) { break }
  }
  if (Port-Up) {
    Log 'port is up'
    $ok = $false
    for ($i = 0; $i -lt 20; $i++) {
      try {
        $r = Invoke-WebRequest 'http://127.0.0.1:3080/sharkpig-games/state' -UseBasicParsing -TimeoutSec 4
        if ($r.StatusCode -eq 200) { $ok = $true; break }
      } catch { }
      Start-Sleep -Seconds 2
    }
    Log $(if ($ok) { 'plugin /state OK' } else { 'plugin /state not reachable yet' })
    Remove-Item $pause -Force -ErrorAction SilentlyContinue
    exit 0
  }
  Log "attempt $attempt failed; log tail:"
  try { Get-Content $webLog -Tail 10 -ErrorAction SilentlyContinue | ForEach-Object { Log ('  | ' + $_) } } catch { }
  Start-Sleep -Seconds 2
}

Log 'all attempts failed'
Remove-Item $pause -Force -ErrorAction SilentlyContinue
exit 1
