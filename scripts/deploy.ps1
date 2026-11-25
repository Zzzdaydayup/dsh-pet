param(
  [string]$Profile = 'web',
  [switch]$NoReload
)
# 部署：把仓库里的 lib/ 同步到 DSH profile 的 node_modules，再安全重载插件
# 加固（2026-11-25）：任何一步失败都自动回滚到部署前的版本，绝不把坏插件留在线上。
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$pauseFile = Join-Path $dshHome 'dsh-pet\watchdog.pause'
$api = 'http://127.0.0.1:3080/sharkpig-games/state'
New-Item -ItemType Directory -Force -Path (Split-Path $pauseFile) | Out-Null
Set-Content -Path $pauseFile -Value 'deploying' -Encoding ASCII

$target = Join-Path $dshHome "profiles\$Profile\node_modules\dsh-pet-games\lib"

if (-not (Test-Path $target)) {
  Write-Host "找不到目标目录：$target" -ForegroundColor Red
  Write-Host "先安装一次：dsh plugin --profile $Profile add file:$($root -replace '\\','/')" -ForegroundColor Yellow
  Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
  exit 1
}

# ── 门禁 1：新代码必须能被 ESM 解析（曾把括号写坏导致插件 404） ──
Write-Host "语法门禁（ESM 解析）…" -ForegroundColor Cyan
$checkFile = Join-Path $env:TEMP ("dsh-pet-games-check-" + [guid]::NewGuid().ToString('N') + ".mjs")
Copy-Item (Join-Path $root 'lib\index.js') $checkFile -Force
$checkOk = $false
try {
  & node --check $checkFile 2>&1 | Out-Null
  $checkOk = ($LASTEXITCODE -eq 0)
} catch { $checkOk = $false }
Remove-Item $checkFile -Force -ErrorAction SilentlyContinue
if (-not $checkOk) {
  Write-Host "  ✗ 新 index.js 无法解析，已中止部署（线上版本未改动）" -ForegroundColor Red
  Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
  exit 1
}
Write-Host "  ✓ 解析通过" -ForegroundColor Green

Write-Host "部署 lib/ → $target" -ForegroundColor Cyan
# snapshot the currently-running (last known good) build before overwriting
$goodRoot = Join-Path $dshHome 'dsh-pet\plugin-good'
$goodDir = $null
if (Test-Path $target) {
  $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
  $goodDir = Join-Path $goodRoot $stamp
  New-Item -ItemType Directory -Force -Path $goodDir | Out-Null
  foreach ($f in @('index.js', 'client.js')) {
    $src = Join-Path $target $f
    if (Test-Path $src) { Copy-Item $src (Join-Path $goodDir $f) -Force }
  }
  $all = Get-ChildItem $goodRoot -Directory | Sort-Object Name -Descending
  if ($all.Count -gt 5) { $all | Select-Object -Skip 5 | ForEach-Object { Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue } }
}

function Restore-Previous {
  if (-not $goodDir) { Write-Host "  没有可用回滚快照" -ForegroundColor Red; return }
  Write-Host "  回滚到部署前版本…" -ForegroundColor Yellow
  foreach ($f in @('index.js', 'client.js')) {
    $src = Join-Path $goodDir $f
    if (Test-Path $src) { Copy-Item $src (Join-Path $target $f) -Force }
  }
  try { & (Join-Path $root 'scripts\reload.ps1') | Out-Null } catch { }
  Write-Host "  已回滚（线上恢复为部署前版本）" -ForegroundColor Yellow
}

foreach ($f in @('index.js', 'client.js')) {
  Copy-Item (Join-Path $root "lib\$f") (Join-Path $target $f) -Force
  $ok = (Get-FileHash (Join-Path $root "lib\$f")).Hash -eq (Get-FileHash (Join-Path $target $f)).Hash
  Write-Host ("  " + $f + "  " + $(if ($ok) { 'OK' } else { '失败' })) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
  if (-not $ok) { Restore-Previous; Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue; exit 1 }
}

if (-not $NoReload) {
  Write-Host "重载插件（约 13 秒）…" -ForegroundColor Cyan
  $reloadOk = $true
  try { & (Join-Path $root 'scripts\reload.ps1') } catch { $reloadOk = $false }
  if ($LASTEXITCODE -ne 0) { $reloadOk = $false }

  # ── 门禁 2：重载后接口必须活着，否则自动回滚 ──
  $alive = $false
  for ($i = 0; $i -lt 10; $i++) {
    try {
      $r = Invoke-WebRequest $api -UseBasicParsing -TimeoutSec 4
      if ($r.StatusCode -eq 200) { $alive = $true; break }
    } catch { }
    Start-Sleep -Seconds 2
  }
  if (-not $reloadOk -or -not $alive) {
    Write-Host "  ✗ 部署后健康检查失败，自动回滚" -ForegroundColor Red
    Restore-Previous
    Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
    exit 1
  }
  Write-Host "  ✓ 接口健康" -ForegroundColor Green
}

Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
Write-Host ""
Write-Host "完成。请在浏览器里按 Ctrl+Shift+R 强制刷新页面（客户端脚本有缓存）。" -ForegroundColor Yellow
