# 一键安装 dsh-pet-games 到 DSH profile
# 用法:
#   powershell -File scripts/install.ps1                          # 默认从 GitHub（需 -Repo）
#   powershell -File scripts/install.ps1 -Source file             # 用当前仓库本地路径
#   powershell -File scripts/install.ps1 -Source github -Repo owner/dsh-pet-games
param(
  [ValidateSet('github', 'file')] [string]$Source = 'file',
  [string]$Repo = '',
  [string]$Profile = 'web',
  [switch]$SkipPet
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path $PSScriptRoot -Parent

function Step($m) { Write-Host "`n=== $m ===" -ForegroundColor Cyan }
function Ok($m) { Write-Host "  OK   $m" -ForegroundColor Green }
function Warn($m) { Write-Host "  !    $m" -ForegroundColor Yellow }

Step '环境检查'
if (-not (Get-Command dsh -ErrorAction SilentlyContinue)) {
  Write-Host '  找不到 dsh，请先安装 DeepSeek Harness' -ForegroundColor Red
  exit 1
}
$nodeV = (node -v) -replace 'v', ''
Ok ("node " + $nodeV + " / dsh 可用")

Step '检查 dsh-pet（桌宠本体）'
$hasPet = $false
try {
  $dump = dsh --profile $Profile --dump-config 2>&1 | Out-String
  $hasPet = $dump -match 'dsh-pet'
} catch { Warn ("读取 profile 失败：" + $_.Exception.Message) }
if ($hasPet) { Ok 'dsh-pet 已安装' }
elseif ($SkipPet) { Warn '跳过 dsh-pet（-SkipPet）' }
else {
  Write-Host '  安装 dsh-pet ...' -ForegroundColor DarkGray
  dsh plugin --profile $Profile add dsh-pet
  Ok 'dsh-pet 安装完成'
}

Step '安装 dsh-pet-games'
if ($Source -eq 'github') {
  if (-not $Repo) { Write-Host '  -Source github 需要 -Repo <owner/name>' -ForegroundColor Red; exit 1 }
  $spec = 'github:' + $Repo
} else {
  $spec = 'file:' + ($repoRoot -replace '\\', '/')
}
Write-Host ("  spec = " + $spec) -ForegroundColor DarkGray
dsh plugin --profile $Profile add $spec
Ok '安装命令已执行'

Step '验证配置'
$dump2 = dsh --profile $Profile --dump-config 2>&1 | Out-String
if ($dump2 -match 'dsh-pet-games') { Ok '配置树里已有 dsh-pet-games' }
else { Write-Host '  配置树里没找到 dsh-pet-games，安装可能失败' -ForegroundColor Red; exit 1 }

Step '安装 git 钩子（提交前门禁）'
# .git/hooks 不进版本库：clone 之后必须装一次，否则「提交前必跑门禁」会静默失效
try {
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'install-hooks.ps1') -Repo $repoRoot
  if ($LASTEXITCODE -ne 0) { Write-Host '  钩子安装失败（不影响插件运行，但提交前门禁不会生效）' -ForegroundColor Yellow }
} catch {
  Write-Host ('  钩子安装异常：' + $_.Exception.Message.Split("`n")[0]) -ForegroundColor Yellow
}

Step '下一步（要你手动做）'
Write-Host '  1. 重启 dsh web（Ctrl+C 后重新运行）' -ForegroundColor Yellow
Write-Host '  2. 验证接口：' -ForegroundColor Yellow
Write-Host '     curl.exe -s http://127.0.0.1:3080/sharkpig-games/state' -ForegroundColor DarkGray
Write-Host '  3. 刷新页面，右键点小猪，应看到 🍅 番茄钟 / 🍖 猪猪食堂 / 🔔 勿扰' -ForegroundColor Yellow
Write-Host ''
