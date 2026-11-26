param(
  [string]$Issue = '',
  [string]$Hypothesis = '',
  [string]$File = '',
  [switch]$Verify,
  [switch]$Pass,
  [switch]$Abort,
  [switch]$SkipTests
)
# 修 bug 纪律（SPEC-C3 / SPEC-C4）
#
# 一条规则换一条证据：
#   开修  → 必须写清「假设」。没有假设就没有修复，只有瞎改。
#   范围  → 一次只允许改一个文件。想改第二个 = 你有两个假设，拆开做。
#   验证  → -Verify 跑部署（语法+hash+健康）和回归（run.ps1）。
#   失败  → 自动把文件还原到开修前的字节，不留在坏掉的基础上继续打补丁。
#   收尾  → -Pass 提交；-Abort 放弃并还原。
#
# 这一条直接针对历史上的"修一个炸一个"：那时没有"假设"，只有"再试一次"。

$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$taskDir = Join-Path $repo '.task'
$fixFile = Join-Path $taskDir 'fix.json'

function Read-Fix {
  if (-not (Test-Path $fixFile)) { return $null }
  try { return Get-Content $fixFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { return $null }
}

function Get-Sha([string]$p) {
  if (-not (Test-Path $p)) { return '' }
  return (Get-FileHash $p -Algorithm SHA256).Hash.ToLower().Substring(0, 16)
}

$fix = Read-Fix
$relFile = if ($File) { $File.Replace('\', '/') } else { '' }
$absFile = if ($relFile) { Join-Path $repo $relFile } else { '' }

# ── 放弃 ────────────────────────────────────────────────────────────
if ($Abort) {
  if (-not $fix) { Write-Host "没有在修的 bug。" -ForegroundColor Yellow; exit 1 }
  if (Test-Path $fix.baselineCopy) {
    Copy-Item $fix.baselineCopy (Join-Path $repo $fix.file) -Force
    Write-Host ("已还原 " + $fix.file + " 到开修前的字节（" + $fix.baselineHash + "）") -ForegroundColor Yellow
  }
  Remove-Item $fixFile -Force
  exit 0
}

# ── 通过并提交 ──────────────────────────────────────────────────────
if ($Pass) {
  if (-not $fix) { Write-Host "没有在修的 bug。" -ForegroundColor Yellow; exit 1 }
  # 提交前门禁：BOM / doc-gate / ESM 语法 / 任务范围。失败就拒绝提交（不许 --no-verify）。
  Write-Host "提交前门禁（scripts\precommit.ps1）…" -ForegroundColor Cyan
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo 'scripts\precommit.ps1')
  if ($LASTEXITCODE -ne 0) {
    Write-Host "  ✗ 提交前门禁未通过，拒绝提交。先修好上面报的项；不要用 --no-verify 绕过。" -ForegroundColor Red
    exit 1
  }
  & git -C $repo add -- $fix.file
  if ($LASTEXITCODE -ne 0) { Write-Host "git add 失败" -ForegroundColor Red; exit 1 }
  $msg = "fix(" + $fix.issue + "): " + $fix.hypothesis
  & git -C $repo commit -m $msg
  if ($LASTEXITCODE -ne 0) { Write-Host "git commit 失败（没有改动？）" -ForegroundColor Red; exit 1 }
  Remove-Item $fixFile -Force
  Remove-Item $fix.baselineCopy -Force -ErrorAction SilentlyContinue
  Write-Host ("已提交：" + $msg) -ForegroundColor Green
  exit 0
}

# ── 验证 ────────────────────────────────────────────────────────────
if ($Verify) {
  if (-not $fix) { Write-Host "先开修：-Issue N1 -Hypothesis '...' -File lib/index.js" -ForegroundColor Yellow; exit 1 }
  Write-Host ("验证 " + $fix.issue + "：" + $fix.file) -ForegroundColor Cyan
  $deployOk = $false
  Write-Host "  [1/2] 部署（语法 + 构建 hash + 健康）…" -ForegroundColor DarkGray
  & powershell -NoProfile -File (Join-Path $repo 'scripts\deploy.ps1')
  $deployOk = ($LASTEXITCODE -eq 0)
  $testOk = $true
  if ($deployOk -and -not $SkipTests) {
    Write-Host "  [2/2] 回归（test\run.ps1）…" -ForegroundColor DarkGray
    & powershell -NoProfile -File (Join-Path $repo 'test\run.ps1')
    $testOk = ($LASTEXITCODE -eq 0)
  }
  if ($deployOk -and $testOk) {
    Write-Host ""
    Write-Host "  ✓ 验证通过。确认无误后：scripts\fix.ps1 -Pass" -ForegroundColor Green
    Write-Host ("    （改了 " + $fix.file + "：" + $fix.baselineHash + " → " + (Get-Sha $absFile) + "）") -ForegroundColor DarkGray
    exit 0
  }
  Write-Host ""
  Write-Host "  ✗ 验证失败 —— 自动回退，不在坏的基础上继续加补丁（SPEC-C4）" -ForegroundColor Red
  if (Test-Path $fix.baselineCopy) {
    Copy-Item $fix.baselineCopy $absFile -Force
    Write-Host ("  已还原 " + $fix.file + " 到 " + $fix.baselineHash) -ForegroundColor Yellow
    & powershell -NoProfile -File (Join-Path $repo 'scripts\deploy.ps1') | Out-Null
  }
  Write-Host "  下一步：换个假设重新 -Issue 开修，或写清楚为什么原假设不成立。" -ForegroundColor Yellow
  Write-Host "  严禁：在旁边再实现一个新机制绕过它（那正是历史事故的做法）。" -ForegroundColor Yellow
  Remove-Item $fixFile -Force
  exit 1
}

# ── 开修 / 查看 ──────────────────────────────────────────────────────
if ($fix) {
  Write-Host "当前在修：" -ForegroundColor Cyan
  Write-Host ("  问题：" + $fix.issue)
  Write-Host ("  假设：" + $fix.hypothesis)
  Write-Host ("  文件：" + $fix.file + "（基线 " + $fix.baselineHash + "，现在 " + (Get-Sha (Join-Path $repo $fix.file)) + "）")
  Write-Host ""
  Write-Host "改完执行：scripts\fix.ps1 -Verify ；通过后 -Pass ；放弃 -Abort" -ForegroundColor Yellow
  exit 0
}

if (-not $Issue -or -not $Hypothesis -or -not $relFile) {
  Write-Host "开修必须三件事齐全：" -ForegroundColor Red
  Write-Host "  -Issue N38 -Hypothesis '旧实例抢鼠标，导致点击被吞' -File lib/index.js" -ForegroundColor Red
  Write-Host ""
  Write-Host "「假设」是必填的：它必须能被这次验证证伪。写不出假设，说明还没定位，别改代码。" -ForegroundColor Yellow
  exit 1
}

$allowed = $true
$taskPath = Join-Path $taskDir 'current.json'
if (Test-Path $taskPath) {
  try {
    $task = Get-Content $taskPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $list = @($task.files | ForEach-Object { ("$_").Replace('\', '/') })
    $hit = $false
    foreach ($a in $list) {
      if ($a -eq $relFile) { $hit = $true }
      elseif ($a.EndsWith('/') -and $relFile.StartsWith($a)) { $hit = $true }
    }
    if (-not $hit) {
      Write-Host ("这个文件不在当前任务的允许清单里：" + $relFile) -ForegroundColor Red
      Write-Host ("  清单：" + ($list -join ', ')) -ForegroundColor Red
      Write-Host "  要么先改任务范围（task.ps1 -Start -Force），要么这就不该在本次做。" -ForegroundColor Red
      $allowed = $false
    }
  } catch { }
} else {
  Write-Host "[!] 没有开启任务（scripts\task.ps1 -Start）。建议先开任务再修。" -ForegroundColor Yellow
}
if (-not $allowed) { exit 1 }

New-Item -ItemType Directory -Force -Path $taskDir | Out-Null
$stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
$baseCopy = Join-Path $taskDir ("fix-baseline-" + $stamp + "-" + (Split-Path $relFile -Leaf))
if (Test-Path $absFile) { Copy-Item $absFile $baseCopy -Force }
$rec = [ordered]@{
  issue          = $Issue
  hypothesis     = $Hypothesis
  file           = $relFile
  startedAt      = (Get-Date).ToString('o')
  baselineHash   = (Get-Sha $absFile)
  baselineCopy   = $baseCopy
}
($rec | ConvertTo-Json -Depth 4) | Set-Content -Path $fixFile -Encoding UTF8
Write-Host ("开修 " + $Issue + "：" + $Hypothesis) -ForegroundColor Green
Write-Host ("  只许改：" + $relFile + "（基线 " + $rec.baselineHash + "）")
Write-Host "  改完 → scripts\fix.ps1 -Verify" -ForegroundColor Yellow
exit 0
