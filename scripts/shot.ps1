param(
  [string]$Panel = 'canteen',
  [string]$Theme = 'rich',
  [string]$Out = '',
  [int]$W = 560,
  [int]$H = 820,
  [int]$Tokens = -1,
  [switch]$Wheel,
  [int]$Tries = 3
)
# 可靠截图：清残留 → 唯一 profile → 缓存破坏参数 → 校验文件确实更新
$ErrorActionPreference = 'Continue'
$root = Split-Path $PSScriptRoot -Parent
$chrome = $env:CHROME_PATH
if (-not $chrome -or -not (Test-Path $chrome)) {
  foreach ($p in @(
      'C:\Program Files\Google\Chrome\Application\chrome.exe',
      'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
      "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe")) {
    if (Test-Path $p) { $chrome = $p; break }
  }
}
if (-not $chrome) { Write-Host '找不到 Chrome'; exit 1 }

if (-not $Out) { $Out = Join-Path $root ("test\out\{0}-{1}.png" -f $Panel, $Theme) }
$outDir = Split-Path $Out -Parent
New-Item -ItemType Directory -Path $outDir -Force | Out-Null

# 每次都把仓库里的 client.js 同步给 harness，避免“截图用的是旧代码”
Copy-Item (Join-Path $root 'lib\client.js') (Join-Path $root 'test\harness\client.js') -Force

$harness = Join-Path $root 'test\harness\shot.html'
$url = ('file:///' + ($harness -replace '\\', '/')) + "?panel=$Panel&theme=$Theme&tokens=$Tokens&wheel=$([int]$Wheel.IsPresent)&cb=" + [DateTimeOffset]::Now.ToUnixTimeMilliseconds()

for ($i = 1; $i -le $Tries; $i++) {
  # 清掉无头 Chrome，避免 profile 锁 / 进程堆积
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*--headless*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 400

  $ud = Join-Path $env:TEMP ('spgshot-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  Remove-Item $Out -Force -ErrorAction SilentlyContinue
  $before = $null
  if (Test-Path $Out) { $before = (Get-FileHash $Out).Hash }

  $errFile = Join-Path $env:TEMP ("shot-" + [guid]::NewGuid().ToString("N").Substring(0,6) + ".err")
  $proc = Start-Process -FilePath $chrome -PassThru -WindowStyle Hidden -RedirectStandardError $errFile -ArgumentList @(
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--user-data-dir=$ud", "--hide-scrollbars", "--force-device-scale-factor=1",
    "--window-size=$W,$H", "--virtual-time-budget=9000", "--screenshot=$Out", $url
  )
  $null = $proc.WaitForExit(45000)
  Remove-Item $errFile -Force -ErrorAction SilentlyContinue

  Start-Sleep -Milliseconds 300
  if (Test-Path $Out) {
    $size = (Get-Item $Out).Length
    $hash = (Get-FileHash $Out).Hash
    if ($size -gt 5000 -and $hash -ne $before) {
      Write-Host ("截图 OK: {0} ({1} KB)" -f $Out, [math]::Round($size / 1KB)) -ForegroundColor Green
      Remove-Item $ud -Recurse -Force -ErrorAction SilentlyContinue
      exit 0
    }
    Write-Host ("第 $i 次截图无效（size=$size，可能与上次相同）") -ForegroundColor Yellow
  } else {
    Write-Host "第 $i 次没生成文件" -ForegroundColor Yellow
  }
  Remove-Item $ud -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host '截图失败' -ForegroundColor Red
exit 1
