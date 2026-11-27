param(
  [string]$Repo = ''
)
# 安装 git 钩子。
#
# 为什么需要这个脚本：`.git/hooks/` **不进版本库**，所以 git clone 之后钩子是空的——
# 也就是说"提交前必跑 neat-freak 门禁"这件事，如果只靠手工装一次，换台机器就静默失效。
# 权威副本放在 `scripts/hooks/pre-commit`（进版本库），本脚本负责把它装到 `.git/hooks/`。
#
# 用法：
#   powershell -File scripts/install-hooks.ps1
#   powershell -File scripts/install-hooks.ps1 -Repo D:\pet\dsh-pet-games
#
# 幂等：重复运行只会覆盖成同一内容。

$ErrorActionPreference = 'Stop'
if (-not $Repo) { $Repo = Split-Path $PSScriptRoot -Parent }
$hookSrc = Join-Path $PSScriptRoot 'hooks\pre-commit'
$hookDst = Join-Path $Repo '.git\hooks\pre-commit'

if (-not (Test-Path (Join-Path $Repo '.git'))) {
  Write-Host "不是 git 仓库（找不到 .git）：$Repo" -ForegroundColor Red
  exit 1
}
if (-not (Test-Path $hookSrc)) {
  Write-Host "找不到钩子源文件：$hookSrc" -ForegroundColor Red
  exit 1
}

$dir = Split-Path $hookDst -Parent
New-Item -ItemType Directory -Force -Path $dir | Out-Null
# 必须是没有 BOM、LF 结尾的纯文本：/bin/sh 会把 BOM 当成命令的一部分
$text = [System.IO.File]::ReadAllText($hookSrc, [System.Text.Encoding]::UTF8)
$text = $text -replace "`r`n", "`n"
[System.IO.File]::WriteAllText($hookDst, $text, (New-Object System.Text.UTF8Encoding($false)))

if (-not (Test-Path $hookDst)) {
  Write-Host "写入失败：$hookDst" -ForegroundColor Red
  exit 1
}
$hash = (Get-FileHash $hookDst -Algorithm SHA256).Hash.Substring(0, 12)
Write-Host ("✓ pre-commit 钩子已安装：" + $hookDst + "（sha256 " + $hash + "）") -ForegroundColor Green
Write-Host "  验证：scripts\precommit.ps1 应能独立跑通；下次 git commit 会自动触发它。" -ForegroundColor DarkGray
exit 0
