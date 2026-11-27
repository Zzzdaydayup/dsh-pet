# 【已废弃 2026-11-27】它依赖 faint-10s-v2.mp4（11-25 另生成的「安静睡觉」版）——那段画风偏软、
#   描边发虚，且看不出晕倒，已决定放弃。改用 scripts\rekey-faint-from-kit.ps1（11-22 星星晕倒原片）。
param(
  [string]$In = 'D:\pet\来料\faint-10s-v2.mp4',
  [string]$Dir = "$env:USERPROFILE\.dsh\dsh-pet\pet\鲨猪-animation",
  [double]$EnterFrom = 0.0,
  [double]$EnterLen = 4.0,
  [double]$LoopFrom = 4.2,
  [double]$LoopLen = 4.0,
  [double]$ExitFrom = 8.2,
  [double]$ExitLen = 1.8,
  [int]$Crf = 18,
  [switch]$DryRun
)
# 从 720p 绿幕母片**一次成型**生成三个「昏迷」状态片段（带 VP9 alpha）。
#
# 为什么重写：旧管线是三代有损 ——
#   母片(5455kb/s) → make-faint-clips 切段 scale 640x360 **crf 32**（还没 alpha）
#   → （可选）flatten-shadow 再压一遍 **crf 30**
#   → add-alpha 里 chromakey **crf 30** 出 alpha（最终只有 66kb/s）。
# 结果：1~2px 的深色描边被糊成"重影"，alpha 平面被量化成阶梯，肉眼就是"红边 + 毛刺"。
# 而且 chromakey 会把透明区 RGB 写成黑色，4:2:0 色度一渗就成脏边（旧片实测透明区 RGB=0,0,0）。
#
# 现在：一次缩放 + 一次 key + 一次编码，crf 18（约 110KB/4s，原来 33KB），
# 并加 despill 去绿：把半透明过渡像素里的绿色成分压掉，避免合成到浅色桌面上发灰发绿。
# 实测对比（同机位、同帧、5 倍放大）：旧片有重影+灰麻边；新版轮廓干净、无灰边。
$ErrorActionPreference = 'Stop'
$ff = 'D:\pet\_tools\npm-ffmpeg\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe'
if (-not (Test-Path $ff)) { throw "ffmpeg not found: $ff" }
if (-not (Test-Path $In)) { throw "master not found: $In" }
if (-not (Test-Path $Dir)) { throw "pet animation dir not found: $Dir" }

$VF = "scale=640:360:flags=lanczos,chromakey=0x00FF00:0.28:0.04,despill=type=green:mix=1:expand=0.2,format=yuva420p"

function Cut([string]$name, [double]$ss, [double]$t) {
  $out = Join-Path $Dir "$name.webm"
  if ($DryRun) {
    Write-Host ("  [dry] {0,-16} {1,4:N2}s+{2,4:N2}s → {3}" -f $name, $ss, $t, $out)
    return
  }
  & $ff -y -hide_banner -loglevel error -ss $ss -t $t -i $In `
    -filter_complex "[0:v]$VF[v]" -map "[v]" `
    -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf $Crf -auto-alt-ref 0 -an $out
  if (-not (Test-Path $out)) { throw "ffmpeg failed: $name" }
  $kb = [math]::Round((Get-Item $out).Length / 1kb)
  Write-Host ("  {0,-16} {1,5:N2}s  {2,6} KB" -f $name, $t, $kb)
}

Write-Host "master: $In"
Write-Host "crf=$Crf  filter=$VF"
Cut '状态-昏迷-进入' $EnterFrom $EnterLen
Cut '状态-昏迷-循环' $LoopFrom  $LoopLen
Cut '状态-昏迷-退出' $ExitFrom  $ExitLen

Write-Host ''
Write-Host '下一步：'
Write-Host '  1) lib/index.js 里 moodAnimUrl 的 ?v= 加 1（否则浏览器用缓存）'
Write-Host '  2) powershell -File scripts/deploy.ps1'
Write-Host '  3) powershell -File test\run.ps1'
