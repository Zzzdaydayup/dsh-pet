param(
  [string]$Profile = 'web',
  [switch]$NoReload
)
# 部署：把仓库里的 lib/**.js 同步到 DSH profile 的 node_modules，再安全重载插件。
#
# 两条硬门禁（SPEC-C2）：
#   1) 语法：每个 .js 都必须能被 ESM 解析，否则中止（线上不动）
#   2) 自证：重载后从 /state.debug.build 读回「线上正在跑的源码 hash」，
#      必须等于仓库文件的 hash。不相等就说明"跑的不是这版代码"，直接回滚。
# 任何一步失败都自动回滚到部署前的版本，绝不把坏插件留在线上。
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

# 需要同步的文件清单：lib/ 下所有 .js（模块拆分后不再只有 index/client 两个）
$files = @(Get-ChildItem (Join-Path $root 'lib') -File | Where-Object { $_.Extension -eq '.js' } | Sort-Object Name)
if ($files.Count -eq 0) {
  Write-Host "  ✗ lib/ 下没找到任何 .js" -ForegroundColor Red
  Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
  exit 1
}
$names = $files | ForEach-Object { $_.Name }

function Get-CodeHash([string]$path) {
  return (Get-FileHash -Path $path -Algorithm SHA256).Hash.ToLower().Substring(0, 16)
}

# ── 门禁 0：含中文的 .ps1 必须是 UTF-8 with BOM ──
# PowerShell 5.1 读无 BOM 的脚本会按 ANSI(GBK) 解码，中文变乱码后直接语法错误。
# 编辑工具保存时会静默丢 BOM，所以每次部署都查一遍。
$psFiles = @()
foreach ($d in @('scripts', 'test')) {
  $dir = Join-Path $root $d
  if (Test-Path $dir) { $psFiles += @(Get-ChildItem $dir -File -Filter *.ps1) }
}
$badBom = @()
foreach ($p in $psFiles) {
  $b = [System.IO.File]::ReadAllBytes($p.FullName)
  $hasBom = ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)
  if ($hasBom) { continue }
  $hasNonAscii = $false
  foreach ($byte in $b) { if ($byte -gt 0x7F) { $hasNonAscii = $true; break } }
  if ($hasNonAscii) { $badBom += $p.Name }
}
if ($badBom.Count) {
  Write-Host ("  ✗ 这些脚本有中文但没有 UTF-8 BOM，PowerShell 5.1 会解析失败：" + ($badBom -join ', ')) -ForegroundColor Red
  Write-Host "    修复：以 UTF-8 with BOM 重新保存。" -ForegroundColor Red
  Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
  exit 1
}
Write-Host "  ✓ BOM 检查通过" -ForegroundColor Green

# ── 门禁 0.5：客户端产物必须由 parts 生成 ──
# lib/client.js 是产物（lib/client/parts/*.js 按文件名序拼接），不是手写文件。
# 部署前重生成一遍：保证"线上跑的这份"永远等于 parts 里的源码，而不是某次手改后忘了重生成的旧产物。
# 生成脚本自己会用 vm.Script 把产物当脚本编译一遍，语法错在这里就停，线上不动。
$builder = Join-Path $root 'scripts\build-client.mjs'
Write-Host "生成客户端产物（lib/client/parts → lib/client.js）…" -ForegroundColor Cyan
if (-not (Test-Path -LiteralPath $builder)) {
  Write-Host "  ✗ 找不到 scripts\build-client.mjs，无法确认 lib/client.js 与 parts 一致" -ForegroundColor Red
  Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
  exit 1
}
& node $builder
if ($LASTEXITCODE -ne 0) {
  Write-Host "  ✗ parts → lib/client.js 生成失败，已中止部署（线上版本未改动）" -ForegroundColor Red
  Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
  exit 1
}

# ── 门禁 1：新代码必须能被 ESM 解析 ──
Write-Host "语法门禁（ESM 解析）… $($names -join ', ')" -ForegroundColor Cyan
foreach ($f in $files) {
  $checkFile = Join-Path $env:TEMP ("dsh-pet-games-check-" + [guid]::NewGuid().ToString('N') + ".mjs")
  Copy-Item $f.FullName $checkFile -Force
  $checkOk = $false
  try {
    & node --check $checkFile 2>&1 | Out-Null
    $checkOk = ($LASTEXITCODE -eq 0)
  } catch { $checkOk = $false }
  Remove-Item $checkFile -Force -ErrorAction SilentlyContinue
  if (-not $checkOk) {
    Write-Host ("  ✗ " + $f.Name + " 无法解析，已中止部署（线上版本未改动）") -ForegroundColor Red
    Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
    exit 1
  }
  Write-Host ("  " + $f.Name + "  语法 OK") -ForegroundColor Green
}

Write-Host "部署 lib/ → $target" -ForegroundColor Cyan
# 覆盖前先给"当前线上（最后已知可用）"打快照，失败时按它整体回滚
$goodRoot = Join-Path $dshHome 'dsh-pet\plugin-good'
$goodDir = $null
if (Test-Path $target) {
  $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
  $goodDir = Join-Path $goodRoot $stamp
  New-Item -ItemType Directory -Force -Path $goodDir | Out-Null
  foreach ($n in $names) {
    $src = Join-Path $target $n
    if (Test-Path $src) { Copy-Item $src (Join-Path $goodDir $n) -Force }
  }
  $all = Get-ChildItem $goodRoot -Directory | Sort-Object Name -Descending
  if ($all.Count -gt 5) { $all | Select-Object -Skip 5 | ForEach-Object { Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue } }
}

function Restore-Previous {
  if (-not $goodDir) { Write-Host "  没有可用回滚快照" -ForegroundColor Red; return }
  Write-Host "  回滚到部署前版本…" -ForegroundColor Yellow
  foreach ($f in (Get-ChildItem $goodDir -File -Filter *.js)) {
    Copy-Item $f.FullName (Join-Path $target $f.Name) -Force
  }
  try { & (Join-Path $root 'scripts\reload.ps1') | Out-Null } catch { }
  Write-Host "  已回滚（线上恢复为部署前版本）" -ForegroundColor Yellow
}

$localHash = @{}
foreach ($f in $files) {
  Copy-Item $f.FullName (Join-Path $target $f.Name) -Force
  $want = Get-CodeHash $f.FullName
  $got = Get-CodeHash (Join-Path $target $f.Name)
  $ok = ($want -eq $got)
  $localHash[$f.Name] = $want
  Write-Host ("  " + $f.Name + "  " + $(if ($ok) { 'OK' } else { '失败' })) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
  if (-not $ok) { Restore-Previous; Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue; exit 1 }
}

if (-not $NoReload) {
  Write-Host "重载插件（约 13 秒）…" -ForegroundColor Cyan
  $reloadOk = $true
  try { & (Join-Path $root 'scripts\reload.ps1') } catch { $reloadOk = $false }
  if ($LASTEXITCODE -ne 0) { $reloadOk = $false }

  # ── 门禁 2a：重载后接口必须活着 ──
  $alive = $false
  $body = $null
  for ($i = 0; $i -lt 10; $i++) {
    try {
      $r = Invoke-WebRequest $api -UseBasicParsing -TimeoutSec 4
      if ($r.StatusCode -eq 200) { $alive = $true; $body = $r.Content | ConvertFrom-Json; break }
    } catch { }
    Start-Sleep -Seconds 2
  }
  # ── 门禁 2b：线上自报的源码 hash 必须等于仓库 hash（SPEC-C2） ──
  $sameBuild = $false
  if ($alive -and $body.debug -and $body.debug.build) {
    $bIndex = $body.debug.build.index.hash
    $bClient = $body.debug.build.client.hash
    $sameBuild = ($bIndex -eq $localHash['index.js']) -and ($bClient -eq $localHash['client.js'])
    Write-Host ("  线上 hash: index=" + $bIndex + " client=" + $bClient) -ForegroundColor DarkGray
    Write-Host ("  仓库 hash: index=" + $localHash['index.js'] + " client=" + $localHash['client.js']) -ForegroundColor DarkGray
  }
  # ── 门禁 2c：拆分出去的宿主模块也必须一致（否则"改了 pet.js 却没换上去"查不出来）──
  $modBad = @()
  if ($alive -and $body.debug -and $body.debug.build -and $body.debug.build.modules) {
    foreach ($prop in $body.debug.build.modules.PSObject.Properties) {
      $localWant = $localHash[$prop.Name]
      if ($localWant -and $prop.Value -ne $localWant) { $modBad += ($prop.Name + " live=" + $prop.Value + " repo=" + $localWant) }
    }
  } else {
    $modBad += '线上没有 debug.build.modules（老版本？）'
  }
  if ($modBad.Count -gt 0) {
    foreach ($m in $modBad) { Write-Host ("  ✗ 模块不一致：" + $m) -ForegroundColor Red }
    $sameBuild = $false
  }
  if (-not $reloadOk -or -not $alive -or -not $sameBuild) {
    Write-Host "  ✗ 部署后校验失败，自动回滚" -ForegroundColor Red
    if (-not $alive) { Write-Host "    原因：重载后 /state 不可达" -ForegroundColor Red }
    elseif (-not $sameBuild) { Write-Host "    原因：线上跑的不是仓库这版（hash 不一致）" -ForegroundColor Red }
    Restore-Previous
    Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
    exit 1
  }
  Write-Host "  ✓ 接口健康 + 构建 hash 一致" -ForegroundColor Green
}

Remove-Item $pauseFile -Force -ErrorAction SilentlyContinue
Write-Host ""
Write-Host "完成。请在浏览器里按 Ctrl+Shift+R 强制刷新页面（客户端脚本有缓存）。" -ForegroundColor Yellow
