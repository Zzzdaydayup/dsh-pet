param(
  [string]$Repo = 'git@github.com:Zzzdaydayup/dsh-pet.git',
  [string]$Prefix = 'plugins/dsh-pet-games',
  [string]$CloneDir = 'D:\pet\.publish\dsh-pet',
  [switch]$DryRun
)
# 发布：把本仓库（独立开发仓）同步到 dsh-pet 仓库的 plugins/dsh-pet-games 子目录。
#
# 为什么需要脚本而不是 `git push`：
#   本仓库是**独立历史**（192+ 提交），而目标仓库 main 上是**框架本体**（dsh-pet/、assets/ 等）。
#   直接 `git push origin main` 会被拒（非快进）；用 --force 会**抹掉框架代码**。
#   正确做法是 subtree 合并：在目标仓库里把它合进一个子目录，只新增文件、不删任何东西。
#
# 做的事：
#   1. 维护一个目标仓库的缓存克隆（默认 D:\pet\.publish\dsh-pet，可用 -CloneDir 改）
#   2. 把它复位到 origin/main，避免本地缓存漂移
#   3. `git subtree pull --prefix=<Prefix> <本仓库> main` → 生成一次 merge 提交
#   4. 有变化就 push；没变化就如实说"无变化"
#
# 用法：
#   powershell -File scripts/publish.ps1              # 真发布
#   powershell -File scripts/publish.ps1 -DryRun      # 只做合并，不 push（可先看 diff）

$ErrorActionPreference = 'Stop'
$source = Split-Path $PSScriptRoot -Parent

if (-not (Test-Path (Join-Path $source '.git'))) {
  Write-Host "当前目录不是 git 仓库：$source" -ForegroundColor Red
  exit 1
}

# 0) 本仓库必须干净：把未提交的改动发上去会让人困惑
$dirty = & git -C $source status --porcelain
if ($dirty) {
  Write-Host '本仓库有未提交的改动，先提交再发布：' -ForegroundColor Red
  $dirty | Select-Object -First 10 | ForEach-Object { Write-Host ('    ' + $_) -ForegroundColor Red }
  exit 1
}
$srcHead = (& git -C $source rev-parse --short HEAD).Trim()

# 1) 缓存克隆
if (-not (Test-Path (Join-Path $CloneDir '.git'))) {
  Write-Host ("缓存克隆不存在，正在克隆 " + $Repo + " → " + $CloneDir) -ForegroundColor Cyan
  New-Item -ItemType Directory -Force -Path (Split-Path $CloneDir) | Out-Null
  & git clone --filter=blob:none $Repo $CloneDir
  if ($LASTEXITCODE -ne 0) { Write-Host '克隆失败' -ForegroundColor Red; exit 1 }
}
& git -C $CloneDir config user.name 'dsh-agent'
& git -C $CloneDir config user.email 'noreply@users.noreply.github.com'

Write-Host '同步目标仓库缓存…' -ForegroundColor Cyan
& git -C $CloneDir fetch origin --prune
if ($LASTEXITCODE -ne 0) { Write-Host 'fetch 失败（网络/凭据？）' -ForegroundColor Red; exit 1 }
& git -C $CloneDir checkout main --quiet
& git -C $CloneDir reset --hard origin/main --quiet
$before = (& git -C $CloneDir rev-parse --short HEAD).Trim()

# 2) subtree 合并
Write-Host ("subtree pull " + $Prefix + " ← " + $source + " main (" + $srcHead + ")") -ForegroundColor Cyan
& git -C $CloneDir subtree pull --prefix $Prefix $source main -m ("chore(plugin): sync dsh-pet-games@$srcHead")
$subtreeOk = ($LASTEXITCODE -eq 0)
if (-not $subtreeOk) {
  Write-Host 'subtree pull 失败（可能有冲突），缓存目录已停在原处，未推送' -ForegroundColor Red
  exit 1
}

# 3) 判断有没有变化
$pending = & git -C $CloneDir log ("origin/main..HEAD") --oneline
if (-not $pending) {
  Write-Host ("无变化：远端 $Prefix 已是最新（仍在 " + $before + "）") -ForegroundColor Green
  exit 0
}

Write-Host '待推送：' -ForegroundColor Cyan
$pending | ForEach-Object { Write-Host ('    ' + $_) }

if ($DryRun) {
  Write-Host ''
  Write-Host '[-DryRun] 未推送。确认无误后去掉 -DryRun 重跑。' -ForegroundColor Yellow
  Write-Host ('    查看改动：git -C "' + $CloneDir + '" show --stat HEAD') -ForegroundColor DarkGray
  exit 0
}

# 4) 推送
Write-Host '推送到 origin main…' -ForegroundColor Cyan
& git -C $CloneDir push origin main
if ($LASTEXITCODE -ne 0) { Write-Host 'push 失败' -ForegroundColor Red; exit 1 }

$after = (& git -C $CloneDir rev-parse --short HEAD).Trim()
Write-Host ''
Write-Host ("✓ 已发布：" + $before + " → " + $after + "（" + $Repo + " main）") -ForegroundColor Green
Write-Host ("  插件目录：https://github.com/Zzzdaydayup/dsh-pet/tree/main/" + $Prefix) -ForegroundColor DarkGray
exit 0
