param(
  [switch]$Force
)
# 存档守卫（SPEC-B2）
#
# 用途：怀疑测试/审计/自测把用户真实存档改了，跑这一条就能判定并修回去。
#
# 判据：
#   · test/out/_usersave-before-test.json  = run.ps1 开测前的硬备份
#   · test/out/_test-in-progress.txt        = run.ps1 的「测试进行中」标记（正常结束会删掉）
#
# 行为：
#   存档指纹 == 硬备份                 → 干净，什么都不做
#   存档指纹 != 硬备份，且有进行中标记   → 判定为"测试被打断留下的污染"，还原 + reload + 复核
#   存档指纹 != 硬备份，且没有标记       → 只报告，不动手（可能是你正常玩出来的数据）
#   -Force                              → 强制用硬备份覆盖（你确认要回到测试前）

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$stateFile = Join-Path $dshHome 'dsh-pet\sharkpig-games.json'
$hardBak = Join-Path $PSScriptRoot 'out\_usersave-before-test.json'
$marker = Join-Path $PSScriptRoot 'out\_test-in-progress.txt'
$api = 'http://127.0.0.1:3080/sharkpig-games'

function Get-Fp([string]$p) {
  if (-not (Test-Path $p)) { return '' }
  try {
    return (Get-FileHash $p -Algorithm SHA256).Hash.ToLower().Substring(0, 16)
  } catch { return '' }
}

if (-not (Test-Path $stateFile)) { Write-Host "存档不存在：$stateFile" -ForegroundColor Yellow; exit 0 }
if (-not (Test-Path $hardBak)) {
  Write-Host "没有硬备份（$hardBak）——没有可比的基准，先跑一次 test\run.ps1 才会生成。" -ForegroundColor Yellow
  exit 0
}

$fpNow = Get-Fp $stateFile
$fpBak = Get-Fp $hardBak
$inProgress = Test-Path $marker

Write-Host ("当前存档：" + $fpNow + "  " + $stateFile)
Write-Host ("开测前  ：" + $fpBak + "  " + $hardBak)

if ($fpNow -eq $fpBak -and -not $Force) {
  Write-Host "  ✓ 一致：存档没有被测试污染" -ForegroundColor Green
  exit 0
}

if (-not $inProgress -and -not $Force) {
  Write-Host "  [!] 不一致，但没有「测试进行中」标记。" -ForegroundColor Yellow
  Write-Host "      可能只是你正常玩出来的数据，不动。确认要回到测试前请加 -Force。" -ForegroundColor Yellow
  exit 0
}

Write-Host "  → 还原开测前的存档…" -ForegroundColor Cyan
Copy-Item $hardBak $stateFile -Force
# 内存里还是被污染的那份，必须让插件重新加载
try {
  Invoke-WebRequest "$api/reload" -Method Post -Headers @{ 'x-dsh-games-dev' = '1' } -Body ([Text.Encoding]::UTF8.GetBytes('{}')) -ContentType 'application/json' -UseBasicParsing -TimeoutSec 10 | Out-Null
} catch {
  Write-Host "      reload 失败（接口没起？）：" + $_.Exception.Message.Split("`n")[0] -ForegroundColor Yellow
}
Start-Sleep -Milliseconds 900
$fpAfter = Get-Fp $stateFile
if ($fpAfter -eq $fpBak) {
  Write-Host ("  ✓ 已还原并复核通过（" + $fpAfter + "）") -ForegroundColor Green
  Remove-Item $marker -Force -ErrorAction SilentlyContinue
  exit 0
}
Write-Host ("  ✗ 还原后仍不一致：" + $fpAfter + " ≠ " + $fpBak) -ForegroundColor Red
Write-Host "     手工处理：Copy-Item `"$hardBak`" `"$stateFile`" -Force" -ForegroundColor Red
exit 1
