param([switch]$Reload)

# ── 自愈：如果上次重载被打断，cordis.patch.yml.bak 还在，先还原它（避免留下损坏/禁用的配置）
function Repair-PatchLeftover {
  $dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
  $patch = Join-Path $dshHome 'profiles\web\cordis.patch.yml'
  $bak = "$patch.bak"
  if (Test-Path $bak) {
    Copy-Item $bak $patch -Force
    Remove-Item $bak -Force -ErrorAction SilentlyContinue
    Write-Host "  检测到上次重载未完成，已还原 cordis.patch.yml" -ForegroundColor Yellow
  }
}

function Invoke-PluginReload {
  # 通过 cordis.patch.yml 里 disable/enable 触发宿主重载（约 13 秒）
  # 安全措施：先备份 → 写临时候选 → 原子替换 → finally 还原；被打断也能靠 .bak 自愈
  $dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
  $patch = Join-Path $dshHome 'profiles\web\cordis.patch.yml'
  if (-not (Test-Path $patch)) { Write-Host "  跳过重载：找不到 $patch" -ForegroundColor DarkGray; return }
  $bak = "$patch.bak"
  $orig = [IO.File]::ReadAllText($patch, [Text.Encoding]::UTF8)
  [IO.File]::WriteAllText($bak, $orig, (New-Object System.Text.UTF8Encoding($false)))
  try {
    $disabled = $orig.TrimEnd() + "`r`n`r`n- id: dsh-pet-games`r`n  disabled: true`r`n"
    $tmp = "$patch.tmp"
    [IO.File]::WriteAllText($tmp, $disabled, (New-Object System.Text.UTF8Encoding($false)))
    Move-Item $tmp $patch -Force
    Start-Sleep -Seconds 5
  } finally {
    # 无论成功失败都还原（用临时文件 + 原子替换，避免写一半）
    $tmp2 = "$patch.tmp2"
    [IO.File]::WriteAllText($tmp2, $orig, (New-Object System.Text.UTF8Encoding($false)))
    Move-Item $tmp2 $patch -Force
    Remove-Item $bak -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 8
  }
  Write-Host "  插件已重载" -ForegroundColor DarkGray
}

# 一键回归测试：前端面板（真机 harness） + 宿主 API 冒烟
# 用法: pwsh -File D:\pet\dsh-pet-games\test\run.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$harness = Join-Path $PSScriptRoot 'harness'
$harnessUrl = 'file:///' + ($harness -replace '\\', '/') + '/index.html'
$api = "http://127.0.0.1:3080/sharkpig-games"
$enc = [Text.Encoding]::UTF8
$fail = 0

function Section($t) { Write-Host "`n=== $t ===" -ForegroundColor Cyan }
function Ok($t) { Write-Host ("  PASS  " + $t) -ForegroundColor Green }
function Bad($t) { Write-Host ("  FAIL  " + $t) -ForegroundColor Red; $script:fail++ }

# ---------------- 1. 语法 ----------------
Repair-PatchLeftover
Section "语法检查"
foreach ($f in @("$root\lib\index.js", "$root\lib\client.js")) {
  node --check $f 2>$null
  if ($LASTEXITCODE -eq 0) { Ok ((Split-Path $f -Leaf) + " 语法") } else { Bad ((Split-Path $f -Leaf) + " 语法") }
}

# ---------------- 2. 前端真机 harness ----------------
Section "前端面板（无头 Chrome + 真 React）"
Copy-Item "$root\lib\client.js" "$harness\client.js" -Force
# Chrome 路径：优先环境变量，其次常见安装位置
$chrome = $env:CHROME_PATH
if (-not $chrome -or -not (Test-Path $chrome)) {
  foreach ($c in @(
      "C:\Program Files\Google\Chrome\Application\chrome.exe",
      "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
      "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    )) { if (Test-Path $c) { $chrome = $c; break } }
}
if (-not $chrome -or -not (Test-Path $chrome)) {
  Bad "找不到 Chrome（可用 CHROME_PATH 指定）"
} else {
$outFile = "$harness\_result.out"
Remove-Item $outFile -Force -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $chrome -ArgumentList @(
  '--headless=new', '--disable-gpu', '--virtual-time-budget=120000', '--dump-dom',
  $harnessUrl
) -NoNewWindow -PassThru -RedirectStandardOutput $outFile -RedirectStandardError "$harness\_result.err"
$null = $p.WaitForExit(150000)
Start-Sleep -Milliseconds 600
$html = Get-Content $outFile -Raw -Encoding UTF8
$m = [regex]::Match($html, '<pre id="results">([\s\S]*?)</pre>')
if (-not $m.Success) {
  Bad "harness 未产出结果"
} else {
  $text = $m.Groups[1].Value -replace '&lt;', '<' -replace '&gt;', '>' -replace '&amp;', '&' -replace '&quot;', '"'
  $lines = $text -split "`n"
  $passCount = ($lines | Where-Object { $_ -match '^PASS' }).Count
  $fails = $lines | Where-Object { $_ -match '^FAIL' }
  Write-Host ("  断言通过 " + $passCount + " 项")
  foreach ($line in $fails) { Bad $line }
  if ($passCount -lt 82) { Bad ("harness 断言数不足：" + $passCount + " / 82（可能被中断）") }
  elseif ($passCount -eq 0) { Bad "harness 没有产出断言（页面脚本可能报错）" }
  elseif (-not $fails) { Ok "全部断言通过" }
  $errLines = ($lines | Where-Object { $_ -match '^\[' })
  if ($errLines) { Write-Host "  控制台错误:" -ForegroundColor Yellow; $errLines | ForEach-Object { Write-Host ("    " + $_) -ForegroundColor Yellow } }
}
}

# ---------------- 3. 宿主 API 冒烟 ----------------
Section "宿主 API"
if ($Reload) { Invoke-PluginReload }

# 等插件路由真正就绪（重载后路由注册有延迟；不等就会 405，整段被 catch 吞掉）
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  try {
    $r = Invoke-WebRequest "$api/state" -UseBasicParsing -TimeoutSec 3
    if ($r.StatusCode -eq 200) { $ready = $true; break }
  } catch { }
  Start-Sleep -Seconds 1
}
if ($ready) { Write-Host "  插件已就绪" -ForegroundColor DarkGray } else { Bad "插件未就绪（/state 30 秒内没有返回 200）" }
# 备份真实存档，测试结束后恢复（否则会把库存/饱食/设置改成测试值）
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE ".dsh" }
$stateFile = Join-Path $dshHome "dsh-pet\sharkpig-games.json"
$stateBak = $stateFile + ".bak"
$hadState = Test-Path $stateFile
if ($hadState) { Copy-Item $stateFile $stateBak -Force }

function PostJson($path, $obj) {
  $b = if ($obj -is [string]) { $obj } else { $obj | ConvertTo-Json -Compress }
  try {
    (Invoke-WebRequest "$api/$path" -Method Post -Headers @{ 'x-dsh-games-dev' = '1' } -Body $enc.GetBytes($b) -ContentType "application/json; charset=utf-8" -UseBasicParsing -TimeoutSec 20).Content | ConvertFrom-Json
  } catch {
    throw ("POST /" + $path + " 失败: " + $_.Exception.Message.Split("`n")[0])
  }
}
function GetState { (Invoke-WebRequest "$api/state" -UseBasicParsing -TimeoutSec 10).Content | ConvertFrom-Json }
function PostRaw($path, $rawBody) {
  try {
    $r = Invoke-WebRequest "$api/$path" -Method Post -Headers @{ 'x-dsh-games-dev' = '1' } -Body $enc.GetBytes($rawBody) -ContentType "application/json; charset=utf-8" -UseBasicParsing -TimeoutSec 20
    return @{ status = [int]$r.StatusCode; content = ($r.Content | ConvertFrom-Json) }
  } catch {
    $code = 0
    try { $code = [int]$_.Exception.Response.StatusCode.value__ } catch { }
    $body = $null
    try { $body = (New-Object IO.StreamReader($_.Exception.Response.GetResponseStream())).ReadToEnd() | ConvertFrom-Json } catch { }
    return @{ status = $code; content = $body }
  }
}

try {
  PostJson 'abandon' '{}' | Out-Null
  Start-Sleep -Milliseconds 400
  if ((GetState).phase -eq 'idle') { Ok "归零到 idle" } else { Bad "归零到 idle" }

  $a = PostJson 'pause' '{}'
  if ($a.phase -eq 'idle') { Ok "idle 下 pause 无副作用" } else { Bad ("idle 下 pause → " + $a.phase) }

  $s1 = PostJson 'start' @{ focusSec = 60 }
  if ($s1.phase -eq 'focus') { Ok "start 进入 focus" } else { Bad ("start → " + $s1.phase) }

  Start-Sleep -Milliseconds 1200
  $s2 = PostJson 'start' @{ focusSec = 60 }
  if ($s2.ok -eq $false -and $s2.reason -eq 'busy') { Ok "重复 start 被拒绝" } else { Bad "重复 start 未拒绝" }

  $p1 = PostJson 'pause' '{}'
  if ($p1.phase -eq 'paused') { Ok "pause 进入 paused" } else { Bad ("pause → " + $p1.phase) }
  $r1 = PostJson 'resume' '{}'
  if ($r1.phase -eq 'focus') { Ok "resume 回到 focus" } else { Bad ("resume → " + $r1.phase) }

  $sk = PostJson 'skip' '{}'
  if ($sk.phase -eq 'focus') { Ok "focus 中 skip 无副作用" } else { Bad ("focus 中 skip → " + $sk.phase) }

  $ab = PostJson 'abandon' '{}'
  if ($ab.phase -eq 'idle') { Ok "abandon 回到 idle" } else { Bad ("abandon → " + $ab.phase) }

  # 喂食前确保 idle（专注中会走快速投喂分支，断言口径不同）
  PostJson 'abandon' '{}' | Out-Null
  Start-Sleep -Milliseconds 500
  $bad = PostJson 'feed' @{ key = 'snack.ghost'; mode = 'direct' }
  if ($bad.ok -eq $false -and $bad.reason -eq 'unknown-item') { Ok "非法食材被拒" } else { Bad "非法食材未拒绝" }

  PostJson 'clear' '{}' | Out-Null
  $g = PostJson 'grant' @{ key = 'snack.corn'; n = 2; satiety = 40; thirst = 40 }
  if ($g.inventory.'snack.corn' -eq 2) { Ok "发放库存" } else { Bad "发放库存" }

  $satiety0 = (GetState).canteen.satiety
  $fed = PostJson 'feed' @{ key = 'snack.corn'; mode = 'direct' }
  if ($fed.ok -and $fed.canteen.satiety -gt $satiety0) { Ok "喂食生效" } else { Bad "喂食未生效" }

  $rm = PostJson 'meal' '{}'
  $expectReason = if ((Get-Date).Hour -eq 12 -or (Get-Date).Hour -eq 18 -or ((Get-Date).Hour -eq 13 -and (Get-Date).Minute -lt 30) -or ((Get-Date).Hour -eq 19 -and (Get-Date).Minute -lt 30)) { 'claimed-or-ok' } else { 'not-meal-time' }
  $mealOk = $false
  if ($rm.ok -eq $true) { $mealOk = $true }
  elseif ($rm.reason -eq 'claimed') { $mealOk = $true }
  elseif ($rm.reason -eq 'not-meal-time' -and $expectReason -eq 'not-meal-time') { $mealOk = $true }
  if ($mealOk) { Ok ("领饭接口（" + ($(if ($rm.ok) { 'ok' } else { $rm.reason })) + "，预期 " + $expectReason + "）") } else { Bad ("领饭接口 → " + $rm.reason + "，预期 " + $expectReason) }

  $st = GetState
  $neg = ($st.inventory.PSObject.Properties | Where-Object { $_.Value -lt 0 }).Count
  if ($neg -eq 0) { Ok "无负库存" } else { Bad "存在负库存" }

  # ---------- 契约健壮性（第 10 轮 QA 报的 3 条）----------
  $n1 = PostRaw 'start' 'null'
  if ($n1.status -eq 400) { Ok "非法 body 被拒（/start null → 400）" } else { Bad ("非法 body 被拒 → " + $n1.status) }
  $n2 = PostRaw 'settings' 'null'
  if ($n2.status -eq 400) { Ok "非法 body 被拒（/settings null → 400）" } else { Bad ("/settings null → " + $n2.status) }
  $n3 = PostRaw 'undo' 'null'
  if ($n3.status -eq 400) { Ok "非法 body 被拒（/undo null → 400）" } else { Bad ("/undo null → " + $n3.status) }

  PostJson 'abandon' '{}' | Out-Null
  Start-Sleep -Milliseconds 300
  $p1 = PostJson 'pause' '{}'
  if ($p1.ok -eq $false -and $p1.reason -eq 'wrong-phase') { Ok "idle 下 pause 返回 wrong-phase" } else { Bad ("idle 下 pause → ok=" + $p1.ok + " reason=" + $p1.reason) }
  $r1 = PostJson 'resume' '{}'
  if ($r1.ok -eq $false -and $r1.reason -eq 'wrong-phase') { Ok "idle 下 resume 返回 wrong-phase" } else { Bad ("idle 下 resume → ok=" + $r1.ok + " reason=" + $r1.reason) }
  $s1 = PostJson 'skip' '{}'
  if ($s1.ok -eq $false -and $s1.reason -eq 'wrong-phase') { Ok "idle 下 skip 返回 wrong-phase" } else { Bad ("idle 下 skip → ok=" + $s1.ok + " reason=" + $s1.reason) }

  # 刚才 abandon 过，先撤销一次（应成功，且剩余时间用服务端记的，不信客户端传的 1 小时）
  $u0 = PostJson 'undo' @{ remainMs = 3600000 }
  $leftSec = [math]::Round(($u0.remainMs) / 1000)
  if ($u0.ok -eq $true -and $leftSec -lt 3000) { Ok ("撤销用服务端剩余时间（" + $leftSec + "s，未采信 3600s）") } else { Bad ("撤销剩余 → ok=" + $u0.ok + " remain=" + $u0.remainMs) }
  $u1 = PostJson 'undo' @{ remainMs = 3600000 }
  if ($u1.ok -eq $false -and $u1.reason -eq 'nothing-to-undo') { Ok "重复撤销被拒（nothing-to-undo）" } else { Bad ("重复 undo → ok=" + $u1.ok + " reason=" + $u1.reason) }
  PostJson 'abandon' '{}' | Out-Null
  Start-Sleep -Milliseconds 300

  $before = (GetState).settings.quiet
  $s2 = PostJson 'settings' @{ quiet = (-not $before); focusSec = 5 }
  $after = (GetState).settings.quiet
  if ($s2.ok -eq $false -and $after -eq $before) { Ok "settings 校验失败时不落状态" } else { Bad ("settings 部分生效：before=" + $before + " after=" + $after + " ok=" + $s2.ok) }
} catch {
  Bad ("API 测试异常: " + $_.Exception.Message.Split("`n")[0])
}

if ($hadState -and (Test-Path $stateBak)) {
  Copy-Item $stateBak $stateFile -Force
  Remove-Item $stateBak -Force -ErrorAction SilentlyContinue
  # 只还原文件不够：插件内存里还是测试数据，会被 60 秒后的落盘覆盖回去
  try { PostJson 'reload' '{}' | Out-Null } catch { }
  Write-Host "  已恢复测试前的存档（并让插件重新读盘）" -ForegroundColor DarkGray
}
Write-Host ""
if ($fail -eq 0) { Write-Host "===== 全部通过 =====" -ForegroundColor Green } else { Write-Host ("===== " + $fail + " 项失败 =====") -ForegroundColor Red; exit 1 }
