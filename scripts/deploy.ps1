param(
  [string]$Profile = 'web',
  [switch]$NoReload
)
# 部署：把仓库里的 lib/ 同步到 DSH profile 的 node_modules，再安全重载插件
# 为什么需要这步：profile 用 file: 依赖，pnpm 装的是拷贝，不是软链接
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$pauseFile = Join-Path $dshHome 'dsh-pet\watchdog.pause'
New-Item -ItemType Directory -Force -Path (Split-Path $pauseFile) | Out-Null
Set-Content -Path $pauseFile -Value 'deploying' -Encoding ASCII

$target = Join-Path $dshHome "profiles\$Profile\node_modules\dsh-pet-games\lib"

if (-not (Test-Path $target)) {
  Write-Host "找不到目标目录：$target" -ForegroundColor Red
  Write-Host "先安装一次：dsh plugin --profile $Profile add file:$($root -replace '\\','/')" -ForegroundColor Yellow
  exit 1
}

Write-Host "部署 lib/ → $target" -ForegroundColor Cyan
# snapshot the currently-running (last known good) build before overwriting
$goodRoot = Join-Path $dshHome 'dsh-pet\plugin-good'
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
foreach ($f in @('index.js', 'client.js')) {
  Copy-Item (Join-Path $root "lib\$f") (Join-Path $target $f) -Force
  $ok = (Get-FileHash (Join-Path $root "lib\$f")).Hash -eq (Get-FileHash (Join-Path $target $f)).Hash
  Write-Host ("  " + $f + "  " + $(if ($ok) { 'OK' } else { '失败' })) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}

if (-not $NoReload) {
  Write-Host "重载插件（约 13 秒）…" -ForegroundColor Cyan
  & (Join-Path $root 'scripts\reload.ps1')  # 只重载 + 健康检查，不跑测试、不动存档
}

Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
Write-Host ""
Write-Host "完成。请在浏览器里按 Ctrl+Shift+R 强制刷新页面（客户端脚本有缓存）。" -ForegroundColor Yellow
