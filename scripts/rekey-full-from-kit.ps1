param(
  [string]$KitDir = 'D:\pet\dsh-pet-kit\video',
  [string]$Dir = "$env:USERPROFILE\.dsh\dsh-pet\pet\鲨猪-animation",
  [int]$Crf = 18,
  [switch]$DryRun
)
# 从 11-22 的原始母片（1280x720，2.5~7.7 Mb/s）重做「好饱」三段。
#
# 为什么：线上成品边缘发虚、轮廓外有一圈浅灰晕，而**同机位原片抠出来的边缘是锐的**。
# 也就是说问题不在抠像，而在成品是从更低质量的中间产物（多次再编码）做出来的。
# 注意：原「循环」段被刻意放慢到 2 倍时长（3.58s → 7.13s，呼吸更慢），这里必须保留，
#      否则 MOOD_ANIM.full.loopMs=7135 会和片段长度对不上（播完停在末帧）。
$ErrorActionPreference = 'Stop'
$ff = 'D:\pet\_tools\npm-ffmpeg\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe'
if (-not (Test-Path $ff)) { throw "ffmpeg not found: $ff" }
if (-not (Test-Path $Dir)) { throw "pet animation dir not found: $Dir" }

$KEY = "scale=640:360:flags=lanczos,chromakey=0x00FF00:0.28:0.04,despill=type=green:mix=1:expand=0.2"

function Gen([string]$name, [double]$slow = 1.0) {
  $src = Join-Path $KitDir "$name.mp4"
  $out = Join-Path $Dir "$name.webm"
  if (-not (Test-Path $src)) { throw "original not found: $src" }
  $pts = ''
  if ($slow -ne 1.0) { $pts = ",setpts=$slow*PTS" }
  if ($DryRun) { Write-Host ("  [dry] {0,-16} slow={1} → {2}" -f $name, $slow, $out); return }
  & $ff -y -hide_banner -loglevel error -i $src `
    -filter_complex "[0:v]$KEY$pts,format=yuva420p[v]" -map "[v]" `
    -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf $Crf -auto-alt-ref 0 -an -r 24 $out
  if (-not (Test-Path $out)) { throw "ffmpeg failed: $name" }
  $kb = [math]::Round((Get-Item $out).Length / 1kb)
  Write-Host ("  {0,-16} {1,6} KB" -f $name, $kb)
}

Write-Host "originals: $KitDir"
Write-Host "crf=$Crf"
Gen '状态-好饱-进入' 1.0
Gen '状态-好饱-循环' 2.0    # 原片 3.58s → 7.13s，保留原有的放慢
Gen '状态-好饱-退出' 1.0
Write-Host ''
Write-Host '下一步：bump ?v= → deploy → test\run.ps1'
