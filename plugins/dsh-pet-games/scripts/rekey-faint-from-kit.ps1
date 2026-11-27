param(
  [string]$KitDir = 'D:\pet\dsh-pet-kit\video',
  [string]$Dir = "$env:USERPROFILE\.dsh\dsh-pet\pet\鲨猪-animation",
  [int]$Crf = 18,
  [switch]$DryRun
)
# 从 11-22 的原始母片重做「昏迷」三段（晕倒冒星星那版）。
#
# 背景：11-25 曾另生成过一版"安静睡觉"的昏迷（faint-10s-v2.mp4），画风偏软、描边发虚，
# 和别的状态对不上，而且"躺着睡"根本看不出晕倒。用户决定放弃那段素材（2026-11-27）。
#
# 11-22 这一版：1280x720 / 7.7~9.0 Mb/s，晕倒 + 头顶转星星 + 吐舌头，边缘锐利。
# 三段都是 4.04s。
#
# 与引擎时序的关系（lib/mood.js 的 MOOD_ANIM.faint）：
#   enterMs 3965 ≤ 4.04s ✓   loopMs 3965 ≤ 4.04s ✓   exitMs 4000 ≤ 4.04s ✓
#   exitMs 原来是 1835（老素材的退出段只有 1.8s），换成长片后必须改成 4000，
#   否则"醒来"只播一半就切回待机。
$ErrorActionPreference = 'Stop'
$ff = 'D:\pet\_tools\npm-ffmpeg\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe'
if (-not (Test-Path $ff)) { throw "ffmpeg not found: $ff" }
if (-not (Test-Path $Dir)) { throw "pet animation dir not found: $Dir" }

$KEY = "scale=640:360:flags=lanczos,chromakey=0x00FF00:0.28:0.04,despill=type=green:mix=1:expand=0.2,format=yuva420p"

foreach ($name in @('状态-昏迷-进入', '状态-昏迷-循环', '状态-昏迷-退出')) {
  $src = Join-Path $KitDir "$name.mp4"
  $out = Join-Path $Dir "$name.webm"
  if (-not (Test-Path $src)) { throw "original not found: $src" }
  if ($DryRun) { Write-Host ("  [dry] {0} → {1}" -f $src, $out); continue }
  & $ff -y -hide_banner -loglevel error -i $src `
    -filter_complex "[0:v]$KEY[v]" -map "[v]" `
    -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf $Crf -auto-alt-ref 0 -an -r 24 $out
  if (-not (Test-Path $out)) { throw "ffmpeg failed: $name" }
  $kb = [math]::Round((Get-Item $out).Length / 1kb)
  Write-Host ("  {0,-16} {1,6} KB" -f $name, $kb)
}
Write-Host ''
Write-Host '记得：lib/mood.js 的 MOOD_ANIM.faint.exitMs 要 = 4000（原 1835 是给 1.8s 老片用的）'
Write-Host '然后 bump ?v= → deploy → test\run.ps1'
