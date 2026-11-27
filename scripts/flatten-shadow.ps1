# 【已废弃 2026-11-27】二次 key + 再编码会再掉一代画质；改用 scripts\rekey-faint-from-master.ps1
param(
  [string]$Dir = "$env:USERPROFILE\.dsh\dsh-pet\pet\鲨猪-animation",
  [string[]]$Names = @('状态-昏迷-进入','状态-昏迷-循环','状态-昏迷-退出'),
  [string]$OutDir = 'D:\pet\来料\keyed'
)
# 把绿幕片里的"阴影/暗绿"统一压成纯绿，避免宠物端抠像后留下黑块。
$ErrorActionPreference = 'Stop'
$ff = 'D:\pet\_tools\npm-ffmpeg\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

foreach ($n in $Names) {
  $src = Join-Path $Dir "$n.webm"
  if (-not (Test-Path $src)) { Write-Host "  skip $n"; continue }
  $out = Join-Path $OutDir "$n.webm"
  # 1) 用色键抠掉绿（含暗绿/阴影）→ 叠到纯绿底 → 统一压成 yuv420p vp9
  & $ff -y -hide_banner -loglevel error -i $src -filter_complex `
    "[0:v]chromakey=0x00FF00:0.30:0.02,format=rgba[keyed]; color=c=0x00FF00:s=640x360:r=24[bg]; [bg][keyed]overlay=shortest=1,format=yuv420p" `
    -c:v libvpx-vp9 -b:v 0 -crf 30 -an $out
  $kb = [math]::Round((Get-Item $out).Length / 1kb)
  Write-Host ("  {0,-16} {1,6} KB" -f $n, $kb)
}
Write-Host "输出目录: $OutDir"
