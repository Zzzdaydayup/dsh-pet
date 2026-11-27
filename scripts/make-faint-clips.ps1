# 【已废弃 2026-11-27】用 crf 32 切段且不出 alpha，成品会掉画质；改用 scripts\rekey-faint-from-master.ps1
param(
  [Parameter(Mandatory = $true)][string]$In,
  [int]$Version = 7,
  [double]$EnterFrom = 0.0,
  [double]$EnterLen = 4.0,
  [double]$LoopFrom = 4.2,
  [double]$LoopLen = 4.0,
  [double]$ExitFrom = 8.2,
  [double]$ExitLen = 1.8
)

# Split one locked-camera 10s "faint" take into the three state clips dsh-pet uses.
# Output: 640x360 vp9 webm (same shape as the other clips in the pet folder).
$ErrorActionPreference = 'Stop'
$ff = 'D:\pet\_tools\npm-ffmpeg\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe'
$dir = Join-Path $env:USERPROFILE '.dsh\dsh-pet\pet\鲨猪-animation'
if (-not (Test-Path $In)) { throw "input not found: $In" }
if (-not (Test-Path $dir)) { throw "pet animation dir not found: $dir" }

function Cut([string]$name, [double]$ss, [double]$t) {
  $out = Join-Path $dir "$name.webm"
  & $ff -y -hide_banner -loglevel error -ss $ss -t $t -i $In -vf "scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2" -c:v libvpx-vp9 -b:v 0 -crf 32 -an $out
  if (-not (Test-Path $out)) { throw "ffmpeg failed: $name" }
  $kb = [math]::Round((Get-Item $out).Length / 1kb)
  Write-Host ("  {0,-16} {1,5:N2}s  {2,6} KB" -f $name, $t, $kb)
}

Write-Host "source: $In"
Cut '状态-昏迷-进入' $EnterFrom $EnterLen
Cut '状态-昏迷-循环' $LoopFrom  $LoopLen
Cut '状态-昏迷-退出' $ExitFrom  $ExitLen

# measure first-frame bbox of each output so we can compare with 待机 (198x265)
$py = 'D:\pet\audit\bb3_size.py'
Write-Host ""
Write-Host "done. next steps:"
Write-Host ("  1) bump the state-clip version in lib/index.js (?v={0})" -f $Version)
Write-Host "  2) deploy: powershell -File D:\pet\dsh-pet-games\scripts\deploy.ps1"
Write-Host "  3) re-measure sizes (待机 should still be 198x265):"
Write-Host ("     python $py")
