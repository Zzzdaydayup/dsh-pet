# 【已废弃 2026-11-27】chromakey crf 30 无 despill，会产出红边/毛刺（透明区 RGB 被写成黑色，色度渗出）；改用 scripts\rekey-faint-from-master.ps1
param(
  [string]$Dir = "$env:USERPROFILE\.dsh\dsh-pet\pet\鲨猪-animation",
  [string[]]$Names = @('状态-昏迷-进入','状态-昏迷-循环','状态-昏迷-退出')
)
# 给绿幕片补 VP9 alpha：chromakey 抠绿 → yuva420p → libvpx-vp9 带 alpha
$ErrorActionPreference = 'Stop'
$ff = 'D:\pet\_tools\npm-ffmpeg\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe'
foreach ($n in $Names) {
  $src = Join-Path $Dir "$n.webm"
  if (-not (Test-Path $src)) { Write-Host "  skip $n"; continue }
  $tmp = Join-Path $Dir "$n.alpha.webm"
  & $ff -y -hide_banner -loglevel error -i $src `
    -vf "chromakey=0x00FF00:0.28:0.04,format=yuva420p" `
    -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 30 -auto-alt-ref 0 -an $tmp
  if (-not (Test-Path $tmp)) { throw "ffmpeg failed: $n" }
  Move-Item $tmp $src -Force
  $kb = [math]::Round((Get-Item $src).Length / 1kb)
  Write-Host ("  {0,-16} {1,6} KB" -f $n, $kb)
}
