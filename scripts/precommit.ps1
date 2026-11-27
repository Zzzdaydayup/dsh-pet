# precommit.ps1 —— 提交前门禁（由 .git/hooks/pre-commit 自动调用）
#
# 依次跑：
#   ① BOM：scripts/、test/ 下含非 ASCII 的 .ps1 必须是 UTF-8 with BOM
#   ② doc-gate：AGENTS.md / docs/*.md 的机械校验（尺寸 / 相对时间 / 路径 / 反膨胀 / 脱敏）
#   ③ node --check：lib/*.js 必须能被 ESM 解析
#   ④ task.ps1 -Check：改动必须在当前任务允许的文件清单内（没有 .task/current.json 则跳过）
#
# 任一失败：exit 1，git commit 被拒绝。
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$failed = @()

function Get-Rel([string]$abs) { return $abs.Substring($root.Length + 1).Replace('\', '/') }

# ── ① BOM 门禁 ───────────────────────────────────────────────────────
$psFiles = @()
foreach ($d in @('scripts', 'test')) {
  $dir = Join-Path $root $d
  if (Test-Path -LiteralPath $dir) {
    $psFiles += @(Get-ChildItem -LiteralPath $dir -Recurse -File -Filter *.ps1)
  }
}
$badBom = @()
foreach ($p in $psFiles) {
  $bytes = [IO.File]::ReadAllBytes($p.FullName)
  $hasBom = ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)
  if ($hasBom) { continue }
  $hasNonAscii = $false
  foreach ($b in $bytes) {
    if ($b -gt 0x7F) { $hasNonAscii = $true; break }
  }
  if ($hasNonAscii) { $badBom += (Get-Rel $p.FullName) }
}
if ($badBom.Count -gt 0) {
  Write-Host '✗ BOM：这些脚本含中文却没有 UTF-8 BOM（PowerShell 5.1 会解析失败）：' -ForegroundColor Red
  foreach ($p in $badBom) { Write-Host ('    ' + $p) -ForegroundColor Red }
  Write-Host '    修复：以 UTF-8 with BOM 重新保存。' -ForegroundColor Red
  $failed += 'BOM'
} else {
  Write-Host ('✓ BOM：{0} 个 .ps1 通过' -f $psFiles.Count) -ForegroundColor Green
}

# ── ② doc-gate ───────────────────────────────────────────────────────
Write-Host 'doc-gate（AGENTS.md / docs）…' -ForegroundColor Cyan
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'scripts\doc-gate.ps1')
if ($LASTEXITCODE -ne 0) { $failed += 'doc-gate' }

# ── ③ ESM 语法门禁 ───────────────────────────────────────────────────
$libDir = Join-Path $root 'lib'
$jsFiles = @()
if (Test-Path -LiteralPath $libDir) {
  $jsFiles = @(Get-ChildItem -LiteralPath $libDir -File -Filter *.js)
}
$badSyntax = @()
foreach ($f in $jsFiles) {
  $code = 1
  try {
    & node --check $f.FullName
    $code = $LASTEXITCODE
  } catch {
    Write-Host ('✗ 跑不了 node --check（' + $_.Exception.Message + '）') -ForegroundColor Red
    $code = 127
  }
  if ($code -ne 0) { $badSyntax += $f.Name }
}
if ($badSyntax.Count -gt 0) {
  foreach ($n in $badSyntax) { Write-Host ('✗ 语法：lib/' + $n + ' 无法被 ESM 解析') -ForegroundColor Red }
  $failed += '语法'
} else {
  Write-Host ('✓ node --check：{0} 个 lib/*.js 通过' -f $jsFiles.Count) -ForegroundColor Green
}

# ── ③a 客户端产物一致性（lib/client.js 是产物，源码在 lib/client/parts/）──
# 只检查不生成：产物与 parts 不一致就判红，逼你跑 node scripts/build-client.mjs。
$builder = Join-Path $root 'scripts\build-client.mjs'
if (Test-Path -LiteralPath $builder) {
  & node $builder --check
  if ($LASTEXITCODE -ne 0) { $failed += '客户端产物' }
} else {
  Write-Host '· 没有 scripts/build-client.mjs，跳过产物一致性检查（建议补上）' -ForegroundColor DarkGray
}

# ── ③b 模块加载自检（node --check 验不出的引用错误在这里暴露）─────────
# 2026-11-27 事故：一次批量改 import 的正则跨块吞掉了 node:fs / fileURLToPath / Lifecycle，
# 语法全绿但插件激活不了（/state 404）。load-plugin.mjs 用桩 ctx 真跑一次 apply()。
$loader = Join-Path $root 'test\load-plugin.mjs'
if (Test-Path -LiteralPath $loader) {
  & node $loader
  if ($LASTEXITCODE -ne 0) { $failed += '模块加载' }
} else {
  Write-Host '· 没有 test/load-plugin.mjs，跳过模块加载自检（建议补上）' -ForegroundColor DarkGray
}

# ── ④ 任务范围门禁 ───────────────────────────────────────────────────
$taskFile = Join-Path $root '.task\current.json'
if (Test-Path -LiteralPath $taskFile) {
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'scripts\task.ps1') -Check
  if ($LASTEXITCODE -ne 0) { $failed += '任务范围' }
} else {
  Write-Host '· 没有 .task/current.json，跳过任务范围检查' -ForegroundColor DarkGray
}

# ── 结论 ─────────────────────────────────────────────────────────────
if ($failed.Count -gt 0) {
  Write-Host ''
  Write-Host ('✗ precommit 失败：' + ($failed -join ' / ')) -ForegroundColor Red
  exit 1
}
Write-Host ''
Write-Host '✓ precommit 通过' -ForegroundColor Green
exit 0
