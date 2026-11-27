param(
  [switch]$Start,
  [switch]$Status,
  [switch]$Check,
  [switch]$Close,
  [string]$Objective = '',
  [string[]]$Files = @(),
  [string]$Spec = '',
  [int]$MaxHours = 8,
  [switch]$Force
)
# 任务闸门（SPEC-C1 的配套机制 #1 / #3 / #6）
#
# 一个任务 = 一个目标 + 一份"允许改动的文件"清单。
#   · 开工先 -Start，把目标和清单写进 .task/current.json
#   · 收尾前 -Check：改到清单外的文件一律判红
#   · 任务开了太久（默认 8 小时）会警告，超过 3 倍直接判红——不允许一个会话跑几天
#
# 目的：把"随手改"变成"先声明范围、再动手"。

$ErrorActionPreference = 'Stop'
# 允许两种写法：-Files a,b（用 powershell -File 调用时的常见形态，会被当成一个字符串）
# 以及 -Files a -Files b。统一拆开、去空白。
$Files = @($Files |
  ForEach-Object { ("$_").Split(',') } |
  ForEach-Object { $_.Trim() } |
  Where-Object { $_ })
$repo = Split-Path $PSScriptRoot -Parent
$taskDir = Join-Path $repo '.task'
$taskFile = Join-Path $taskDir 'current.json'

function Read-Task {
  if (-not (Test-Path $taskFile)) { return $null }
  try { return Get-Content $taskFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { return $null }
}

function Get-ChangedFiles {
  $out = @()
  $tracked = & git -C $repo diff --name-only HEAD 2>$null
  if ($LASTEXITCODE -eq 0) { $out += @($tracked) }
  $untracked = & git -C $repo ls-files --others --exclude-standard 2>$null
  if ($LASTEXITCODE -eq 0) { $out += @($untracked) }
  return @($out | Where-Object { $_ -and "$_".Trim() } |
    ForEach-Object { ("$_").Trim().Replace('\', '/') } |
    Sort-Object -Unique)
}

function Test-Allowed([string]$path, $allow) {
  $list = @($allow)
  if ($list.Count -eq 0) { return $false }
  foreach ($a in $list) {
    $n = ("$a").Replace('\', '/')
    if ($n.EndsWith('/')) { if ($path.StartsWith($n)) { return $true } }
    elseif ($path -eq $n) { return $true }
  }
  return $false
}

$task = Read-Task

if ($Start) {
  if ($task -and -not $Force) {
    Write-Host "已经有一个任务在跑：" -ForegroundColor Yellow
    Write-Host ("  目标：" + $task.objective) -ForegroundColor Yellow
    Write-Host ("  开始：" + $task.startedAt) -ForegroundColor Yellow
    Write-Host "先 -Check 并 -Close 收尾，或加 -Force 覆盖。" -ForegroundColor Yellow
    exit 1
  }
  if (-not $Objective) {
    Write-Host "必须写清目标：-Start -Objective '这一轮只做什么' [-Files lib/index.js,docs/SPEC.md] [-Spec SPEC-A1]" -ForegroundColor Red
    exit 1
  }
  if (@($Files).Count -eq 0) {
    Write-Host "必须声明允许改动的文件清单：-Files lib/index.js,docs/SPEC.md" -ForegroundColor Red
    Write-Host "（清单就是「这次只许动这些」，会让『顺手改别处』直接失败）" -ForegroundColor Red
    exit 1
  }
  New-Item -ItemType Directory -Force -Path $taskDir | Out-Null
  $commit = (& git -C $repo rev-parse --short HEAD 2>$null)
  if ($LASTEXITCODE -ne 0) { $commit = 'no-git' }
  $obj = [ordered]@{
    id          = (Get-Date).ToString('yyyyMMdd-HHmmss')
    objective   = $Objective
    spec        = $Spec
    files       = @($Files | ForEach-Object { ("$_").Replace('\', '/') })
    startedAt   = (Get-Date).ToString('o')
    baseline    = "$commit".Trim()
  }
  ($obj | ConvertTo-Json -Depth 5) | Set-Content -Path $taskFile -Encoding UTF8
  Write-Host ("任务已开启：" + $obj.id) -ForegroundColor Green
  Write-Host ("  目标：" + $Objective)
  Write-Host ("  允许改动：" + ($obj.files -join ', '))
  if ($Spec) { Write-Host ("  关联不变量：" + $Spec) }
  Write-Host ("  基线提交：" + $obj.baseline)
  Write-Host ""
  Write-Host "开工前先读 docs/SPEC.md（那一页才是对错标准），然后开始。" -ForegroundColor Cyan
  exit 0
}

if (-not $task) {
  Write-Host "当前没有任务。" -ForegroundColor Yellow
  Write-Host "开工前先跑：powershell -File scripts/task.ps1 -Start -Objective '...' -Files lib/index.js" -ForegroundColor Yellow
  if ($Check) { exit 1 }
  exit 0
}

$age = (Get-Date) - [datetime]::Parse($task.startedAt)
$changed = Get-ChangedFiles
$outside = @($changed | Where-Object { -not (Test-Allowed $_ $task.files) -and -not $_.StartsWith('.task/') })

Write-Host "当前任务：" -ForegroundColor Cyan
Write-Host ("  目标：" + $task.objective)
Write-Host ("  已开：" + [math]::Round($age.TotalHours, 1) + " 小时（基线 " + $task.baseline + "）")
Write-Host ("  允许改动：" + (@($task.files) -join ', '))
Write-Host ("  实际改动：" + $(if ($changed.Count) { $changed -join ', ' } else { '（无）' }))

if (-not $Check -and -not $Close) { exit 0 }

$problems = @()
if ($age.TotalHours -gt ($MaxHours * 3)) {
  $problems += ("任务已开了 " + [math]::Round($age.TotalHours, 1) + " 小时（上限 " + ($MaxHours * 3) + "h）。一个会话跑几天必然上下文崩坏——收尾、提交、开新会话。")
} elseif ($age.TotalHours -gt $MaxHours) {
  Write-Host ("  [!] 已开 " + [math]::Round($age.TotalHours, 1) + " 小时，超过建议的 " + $MaxHours + " 小时，考虑收尾。") -ForegroundColor Yellow
}
if ($outside.Count) {
  $problems += ("改到了清单外的文件：" + ($outside -join ', '))
}

if ($problems.Count) {
  Write-Host ""
  foreach ($p in $problems) { Write-Host ("  ✗ " + $p) -ForegroundColor Red }
  exit 1
}

Write-Host ""
Write-Host "  ✓ 改动都在声明范围内" -ForegroundColor Green
if ($Close) {
  Remove-Item $taskFile -Force
  Write-Host "  ✓ 任务已收尾" -ForegroundColor Green
}
exit 0
