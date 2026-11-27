param(
  [string]$KitDir = 'D:\pet\dsh-pet-kit\video',
  [string]$Dir = "$env:USERPROFILE\.dsh\dsh-pet\pet\鲨猪-animation",
  [int]$Crf = 18,
  [double]$Scale = 0.742,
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
#
# 缩放（-Scale，默认 0.742）：
#   11-22 这组原片的取景更近，整帧等比缩到 640x360 后内容框是 411x222，
#   而好饱（同样是躺姿）是 294x171、待机是 198x268 —— 面积大了 82%，肉眼就是"猪变大了"。
#   按面积等效：sqrt((294*171)/(411*222)) = 0.742，所以先把整帧缩到 74.2% 再补绿边到 640x360。
$ErrorActionPreference = 'Stop'
$ff = 'D:\pet\_tools\npm-ffmpeg\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe'
if (-not (Test-Path $ff)) { throw "ffmpeg not found: $ff" }
if (-not (Test-Path $Dir)) { throw "pet animation dir not found: $Dir" }

# 把 640x360 画布里的内容缩到 $Scale，再用纯绿补边回到 640x360。
# 注意：这里全部算成整数字面量传给 ffmpeg —— 写 (ow-iw)/2 这类表达式会被 filtergraph 解析吃掉，
# 报 "Invalid argument" 而且不会覆盖旧文件（排查时踩过一次）。
$sw = ([int][math]::Floor(640 * $Scale / 2)) * 2
$sh = ([int][math]::Floor(360 * $Scale / 2)) * 2
$px = [int]([math]::Floor((640 - $sw) / 2))
$py = [int]([math]::Floor((360 - $sh) / 2))
$KEY = ("scale={0}:{1}:flags=lanczos,pad=640:360:{2}:{3}:color=0x00FF00,chromakey=0x00FF00:0.28:0.04,despill=type=green:mix=1:expand=0.2,format=yuva420p" -f $sw, $sh, $px, $py)
Write-Host ("缩放：640x360 → {0}x{1}（补边 {2},{3}） scale={4}" -f $sw, $sh, $px, $py, $Scale)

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
