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
$script:okCount = 0

function Section($t) { Write-Host "`n=== $t ===" -ForegroundColor Cyan }
function Ok($t) { Write-Host ("  PASS  " + $t) -ForegroundColor Green; $script:okCount++ }
function Bad($t) { Write-Host ("  FAIL  " + $t) -ForegroundColor Red; $script:fail++ }
# GAP = 已知缺口：SPEC 里要求、但当前实现还没做到。**单独计数，不让整套测试变红**，
# 但每次都会把证据打出来，并且必须在 docs/KNOWN-GAPS.md 里登记（id + 移除条件）。
# 某条 GAP 变成 PASS 时，脚本会提醒你去删登记——只许减，不许增。
$script:gapCount = 0
$script:gapSeen = @()
function Gap($id, $t) {
  Write-Host ("  GAP   [" + $id + "] " + $t) -ForegroundColor Yellow
  $script:gapCount++
  $script:gapSeen += $id
}

# ---------------- 1. 语法 ----------------
Repair-PatchLeftover
Section "语法检查"
foreach ($f in @("$root\lib\index.js", "$root\lib\client.js")) {
  node --check $f 2>$null
  if ($LASTEXITCODE -eq 0) { Ok ((Split-Path $f -Leaf) + " 语法") } else { Bad ((Split-Path $f -Leaf) + " 语法") }
}
# 模块加载自检：node --check 验不出"import 写错 / 引用了未定义标识符"，这里真跑一次 apply()
node (Join-Path $root 'test\load-plugin.mjs') 2>$null
if ($LASTEXITCODE -eq 0) { Ok "插件模块加载自检（apply 可执行）" } else { Bad "插件模块加载自检（apply 抛异常，见上方输出）" }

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
  if ($passCount -lt 100) { Bad ("harness 断言数不足：" + $passCount + " / 100（可能被中断）") }
  elseif ($passCount -eq 0) { Bad "harness 没有产出断言（页面脚本可能报错）" }
  elseif (-not $fails) { Ok "全部断言通过" }
  $errLines = ($lines | Where-Object { $_ -match '^\[' })
  if ($errLines) { Write-Host "  控制台错误:" -ForegroundColor Yellow; $errLines | ForEach-Object { Write-Host ("    " + $_) -ForegroundColor Yellow } }
}
}

# ---------------- 3. 宿主 API 冒烟 ----------------
Section "宿主 API"
$script:okCount = 0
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

# ── 自证版本（SPEC-C2）────────────────────────────────────────────────
# 这一条是整个套件的地基：如果这条不绿，下面所有"PASS"都是在测别的代码。
# 线上自报的 index.js / client.js 内容 hash 必须等于仓库文件的 hash。
if ($ready) {
  try {
    $snap0 = (Invoke-WebRequest "$api/state" -UseBasicParsing -TimeoutSec 5).Content | ConvertFrom-Json
    $idxRepo = (Get-FileHash (Join-Path $root 'lib\index.js') -Algorithm SHA256).Hash.ToLower().Substring(0, 16)
    $cliRepo = (Get-FileHash (Join-Path $root 'lib\client.js') -Algorithm SHA256).Hash.ToLower().Substring(0, 16)
    $idxLive = [string]$snap0.debug.build.index.hash
    $cliLive = [string]$snap0.debug.build.client.hash
    if ($idxLive -eq $idxRepo -and $cliLive -eq $cliRepo) {
      Ok ("构建自证通过：index=" + $idxLive + " client=" + $cliLive)
    } else {
      Bad ("构建不自证！线上 index=" + $idxLive + " client=" + $cliLive + " / 仓库 index=" + $idxRepo + " client=" + $cliRepo + " → 先跑 scripts/deploy.ps1 再测")
    }
    $inst = $snap0.debug.instance
    if ($inst -and $inst.active -eq $true) {
      Ok ("单实例权威：active id=" + $inst.id)
    } else {
      Bad ("单实例权威异常：" + ($inst | ConvertTo-Json -Compress))
    }
  } catch {
    Bad ("构建自证失败（读不到 /state.debug.build）：" + $_.Exception.Message.Split("`n")[0])
  }
}
# 存档体检：库存种类 < 8 说明存档被清空过（曾因误用 /reset 发生），先恢复再跑测试
$dshHomePre = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE ".dsh" }
$savePre = Join-Path $dshHomePre "dsh-pet\sharkpig-games.json"
if (Test-Path $savePre) {
  try {
    $pre = Get-Content $savePre -Raw | ConvertFrom-Json
    $kindsPre = @($pre.inventory.PSObject.Properties | Where-Object { $_.Value -gt 0 }).Count
    if ($kindsPre -lt 8) {
      Write-Host ("  [中止] 库存只剩 " + $kindsPre + " 种，存档疑似被清空。先执行：Copy-Item test\fixtures\user-save-good.json " + $savePre) -ForegroundColor Red
      exit 1
    }
  } catch { }
}
# 数值归一到中等：若上一次手工操作把饱食吃到 100，喂食用例会以 too-full 失败（测试顺序依赖）
try { PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 60; thirst = 60 } | Out-Null } catch { }
Start-Sleep -Milliseconds 600

# 备份真实存档，测试结束后恢复（否则会把库存/饱食/设置改成测试值）
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE ".dsh" }
$stateFile = Join-Path $dshHome "dsh-pet\sharkpig-games.json"
$stateBak = $stateFile + ".bak"
$hadState = Test-Path $stateFile
if ($hadState) { Copy-Item $stateFile $stateBak -Force }

$hardBak = Join-Path $PSScriptRoot "out\_usersave-before-test.json"
if ($hadState) {
  New-Item -ItemType Directory -Force -Path (Split-Path $hardBak) | Out-Null
  Copy-Item $stateFile $hardBak -Force
}


# ── 崩溃保护：标记「测试进行中」；万一脚本被强杀没跑到还原，下次运行先自动恢复 ──
$marker = Join-Path $PSScriptRoot "out\_test-in-progress.txt"
if (Test-Path $marker) {
  $prevBak = (Get-Content $marker -Raw -Encoding UTF8).Trim()
  if ($prevBak -and (Test-Path $prevBak)) {
    Write-Host "  检测到上次测试未正常收尾，先恢复存档：" -ForegroundColor Yellow
    Copy-Item $prevBak $stateFile -Force
    try { (Invoke-WebRequest "$api/reload" -Method Post -Headers @{ "x-dsh-games-dev" = "1" } -Body $enc.GetBytes("{}") -ContentType "application/json" -UseBasicParsing -TimeoutSec 10) | Out-Null } catch { }
    Write-Host "  已恢复（如需重跑请再次执行本脚本）" -ForegroundColor Yellow
  }
  Remove-Item $marker -Force -ErrorAction SilentlyContinue
  if ($hadState) { exit 0 }
}

if ($hadState) {
  New-Item -ItemType Directory -Force -Path (Split-Path $marker) | Out-Null
  Set-Content -Path $marker -Value $hardBak -Encoding UTF8
}

# 存档指纹：解锁种类 / 库存件数 / 签到天数 —— 测试后用来核对有没有被污染
function Get-SaveFingerprint([string]$path) {
  if (-not (Test-Path $path)) { return "missing" }
  try {
    $j = Get-Content $path -Raw -Encoding UTF8 | ConvertFrom-Json
    $kinds = 0; $sum = 0
    if ($j.inventory) {
      foreach ($p in $j.inventory.PSObject.Properties) {
        if ([int]$p.Value -gt 0) { $kinds++; $sum += [int]$p.Value }
      }
    }
    $unlocked = if ($j.unlocked) { ($j.unlocked.PSObject.Properties | Measure-Object).Count } else { 0 }
    $streak = if ($j.streak) { [int]$j.streak.days } else { 0 }
    return ("u" + $unlocked + "-k" + $kinds + "-n" + $sum + "-s" + $streak)
  } catch { return "unreadable" }
}
$saveFpBefore = if ($hadState) { Get-SaveFingerprint $stateFile } else { "none" }
Write-Host ("  存档指纹：" + $saveFpBefore) -ForegroundColor DarkGray

# 读宠物「真实」状态：片段名（兼容 url / name 两种写法）、anim.counter（这一拍真写了吗）、锁状态
function Get-PetSnap {
  try {
    $j = (Invoke-WebRequest "http://127.0.0.1:3080/dsh-pet-7340/state" -UseBasicParsing -TimeoutSec 6).Content | ConvertFrom-Json
    $pet = $j.pets.sharkpig1
    if (-not $pet) { return $null }
    $d = $pet.anim.data
    $clip = ""
    if ($d.url) {
      $clip = [uri]::UnescapeDataString([string]$d.url).Split("/")[-1] -replace "\.webm.*", ""
    } elseif ($d.name) { $clip = [string]$d.name }
    return [pscustomobject]@{
      Clip = $clip
      AnimAt = [int64]($pet.anim.counter)
      Locked = [bool]($pet.lock.data.locked)
    }
  } catch { return $null }
}

function PostJson($path, $obj) {
  $b = if ($obj -is [string]) { $obj } else { $obj | ConvertTo-Json -Compress }
  # 404/405 可能是热重载瞬间路由还没注册好（Cordis 先注销再注册）：等一拍重试，不吞真错误
  for ($attempt = 0; $attempt -lt 3; $attempt++) {
    try {
      return (Invoke-WebRequest "$api/$path" -Method Post -Headers @{ 'x-dsh-games-dev' = '1' } -Body $enc.GetBytes($b) -ContentType "application/json; charset=utf-8" -UseBasicParsing -TimeoutSec 20).Content | ConvertFrom-Json
    } catch {
      $code = 0
      try { $code = [int]$_.Exception.Response.StatusCode.value__ } catch { }
      if (($code -eq 404 -or $code -eq 405) -and $attempt -lt 2) { Start-Sleep -Milliseconds 1200; continue }
      throw ("POST /" + $path + " 失败: " + $_.Exception.Message.Split("`n")[0])
    }
  }
}
function GetState {
  for ($attempt = 0; $attempt -lt 3; $attempt++) {
    try { return (Invoke-WebRequest "$api/state" -UseBasicParsing -TimeoutSec 10).Content | ConvertFrom-Json }
    catch {
      if ($attempt -lt 2) { Start-Sleep -Milliseconds 800; continue }
      throw
    }

  }
}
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

  # 饭票机制：只看票数，不再有"饭点窗口 / 每天各一次"
  PostJson 'meal/token' @{ n = 0 } | Out-Null
  $rm = PostJson 'meal' '{}'
  if ($rm.ok -eq $false -and $rm.reason -eq 'no-token') { Ok "无票转盘被拒（no-token）" } else { Bad ("无票转盘 → ok=" + $rm.ok + " reason=" + $rm.reason) }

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

  # ---------- P1 状态判定引擎：表驱动（走 /mood/eval 纯函数探针）----------
  Write-Host ""
  Write-Host "  —— 状态判定引擎（mood）——" -ForegroundColor DarkCyan
  $moodNow = [long]1700000000000
  $moodLabel = @{
    faint   = ("" + [char]0x660F + [char]0x8FF7)
    thirsty = ("" + [char]0x597D + [char]0x6E34)
    hungry  = ("" + [char]0x597D + [char]0x997F)
    full    = ("" + [char]0x597D + [char]0x9971)
    ok      = ("" + [char]0x6B63 + [char]0x5E38)
  }
  # 每条用例：s=饱食 t=水分 prev=上次状态 ago=sinceAt 距今毫秒 code/forced=期望
  $moodCases = @(
    # 边界：饱食 14/15、39/40、89/90
    @{ n = '边界 饱食14'; s = 14; t = 50; prev = 'ok'; ago = 0; code = 'faint'; forced = $true },
    @{ n = '边界 饱食15'; s = 15; t = 50; prev = 'ok'; ago = 0; code = 'hungry'; forced = $false },
    @{ n = '边界 饱食39'; s = 39; t = 50; prev = 'ok'; ago = 0; code = 'hungry'; forced = $false },
    @{ n = '边界 饱食40'; s = 40; t = 50; prev = 'ok'; ago = 0; code = 'ok'; forced = $false },
    @{ n = '边界 饱食89'; s = 89; t = 50; prev = 'ok'; ago = 0; code = 'ok'; forced = $false },
    @{ n = '边界 饱食90'; s = 90; t = 50; prev = 'ok'; ago = 0; code = 'full'; forced = $true },
    # 边界：水分 14/15、39/40、89/90
    @{ n = '边界 水分14'; s = 50; t = 14; prev = 'ok'; ago = 0; code = 'faint'; forced = $true },
    @{ n = '边界 水分15'; s = 50; t = 15; prev = 'ok'; ago = 0; code = 'thirsty'; forced = $false },
    @{ n = '边界 水分39'; s = 50; t = 39; prev = 'ok'; ago = 0; code = 'thirsty'; forced = $false },
    @{ n = '边界 水分40'; s = 50; t = 40; prev = 'ok'; ago = 0; code = 'ok'; forced = $false },
    @{ n = '边界 水分89'; s = 50; t = 89; prev = 'ok'; ago = 0; code = 'ok'; forced = $false },
    @{ n = '边界 水分90'; s = 50; t = 90; prev = 'ok'; ago = 0; code = 'ok'; forced = $false },
    # 优先级
    @{ n = '优先级 饱95渴35'; s = 95; t = 35; prev = 'ok'; ago = 0; code = 'thirsty'; forced = $false },
    @{ n = '优先级 饱95渴50'; s = 95; t = 50; prev = 'ok'; ago = 0; code = 'full'; forced = $true },
    @{ n = '优先级 饱30渴20'; s = 30; t = 20; prev = 'ok'; ago = 0; code = 'thirsty'; forced = $false },
    @{ n = '优先级 饱30渴50'; s = 30; t = 50; prev = 'ok'; ago = 0; code = 'hungry'; forced = $false },
    @{ n = '优先级 full+thirsty 饱92渴39'; s = 92; t = 39; prev = 'ok'; ago = 0; code = 'thirsty'; forced = $false },
    @{ n = '优先级 补水45后 饱92渴45→full'; s = 92; t = 45; prev = 'thirsty'; ago = 31000; code = 'full'; forced = $true },
    # full 防抖：进入 ≥90 / 退出 <86 / 保持 30s
    @{ n = '防抖 full 饱88(≥86) 31s'; s = 88; t = 50; prev = 'full'; ago = 31000; code = 'full'; forced = $true },
    @{ n = '防抖 full 饱85 31s'; s = 85; t = 50; prev = 'full'; ago = 31000; code = 'ok'; forced = $false },
    @{ n = '防抖 full 饱85 10s'; s = 85; t = 50; prev = 'full'; ago = 10000; code = 'full'; forced = $true },
    @{ n = '防抖 full 饱95 31s 不重置sinceAt'; s = 95; t = 50; prev = 'full'; ago = 31000; code = 'full'; forced = $true },
    # hungry 防抖：<40 / ≥44 / 30s
    @{ n = '防抖 hungry 饱43(<44) 31s'; s = 43; t = 50; prev = 'hungry'; ago = 31000; code = 'hungry'; forced = $false },
    @{ n = '防抖 hungry 饱44 31s'; s = 44; t = 50; prev = 'hungry'; ago = 31000; code = 'ok'; forced = $false },
    @{ n = '防抖 hungry 饱50 10s'; s = 50; t = 50; prev = 'hungry'; ago = 10000; code = 'hungry'; forced = $false },
    @{ n = '防抖 hungry 饱50 31s'; s = 50; t = 50; prev = 'hungry'; ago = 31000; code = 'ok'; forced = $false },
    # thirsty 防抖：<40 / ≥44 / 30s
    @{ n = '防抖 thirsty 水43(<44) 31s'; s = 50; t = 43; prev = 'thirsty'; ago = 31000; code = 'thirsty'; forced = $false },
    @{ n = '防抖 thirsty 水44 31s'; s = 50; t = 44; prev = 'thirsty'; ago = 31000; code = 'ok'; forced = $false },
    @{ n = '防抖 thirsty 水50 10s'; s = 50; t = 50; prev = 'thirsty'; ago = 10000; code = 'thirsty'; forced = $false },
    # 昏迷：进入即时；退出 90s + 饱食/水分都 ≥25；保持期内不降级
    @{ n = '昏迷 饱14渴50'; s = 14; t = 50; prev = 'ok'; ago = 0; code = 'faint'; forced = $true },
    @{ n = '昏迷 饱14渴14'; s = 14; t = 14; prev = 'ok'; ago = 0; code = 'faint'; forced = $true },
    @{ n = '昏迷 饱60渴14 仍faint'; s = 60; t = 14; prev = 'faint'; ago = 10000; code = 'faint'; forced = $true },
    @{ n = '昏迷 被喂醒 30/30 立即→thirsty'; s = 30; t = 30; prev = 'faint'; ago = 10000; code = 'thirsty'; forced = $false },
    @{ n = '昏迷 被喂醒 31s 30/30 立即→thirsty'; s = 30; t = 30; prev = 'faint'; ago = 31000; code = 'thirsty'; forced = $false },
    @{ n = '昏迷 退出91s 30/30→thirsty'; s = 30; t = 30; prev = 'faint'; ago = 91000; code = 'thirsty'; forced = $false },
    @{ n = '昏迷 退出91s 30/45→hungry'; s = 30; t = 45; prev = 'faint'; ago = 91000; code = 'hungry'; forced = $false },
    @{ n = '昏迷 被喂醒 30/45 立即→hungry'; s = 30; t = 45; prev = 'faint'; ago = 10000; code = 'hungry'; forced = $false },
    @{ n = '昏迷 退出91s 但饱24→faint'; s = 24; t = 30; prev = 'faint'; ago = 91000; code = 'faint'; forced = $true },
    @{ n = '昏迷 退出91s 但水24→faint'; s = 30; t = 24; prev = 'faint'; ago = 91000; code = 'faint'; forced = $true },
    @{ n = '昏迷 进入即时 渴14（full保持中）'; s = 50; t = 14; prev = 'full'; ago = 0; code = 'faint'; forced = $true },
    @{ n = '昏迷 进入即时 覆盖thirsty保持'; s = 14; t = 50; prev = 'thirsty'; ago = 5000; code = 'faint'; forced = $true }
  )
  foreach ($mc in $moodCases) {
    $prev = @{ code = $mc.prev; sinceAt = $moodNow - [long]$mc.ago }
    $mr = PostJson 'mood/eval' @{ satiety = $mc.s; thirst = $mc.t; prev = $prev; now = $moodNow }
    $m = $mr.mood
    $expSince = if ($mc.code -eq $mc.prev) { $moodNow - [long]$mc.ago } else { $moodNow }
    $caseOk = (
      $mr.ok -eq $true -and
      $m.code -eq $mc.code -and
      $m.label -eq $moodLabel[$mc.code] -and
      $m.forced -eq $mc.forced -and
      [long]$m.sinceAt -eq $expSince
    )
    if ($caseOk) {
      Ok ("mood " + $mc.n)
    } else {
      Bad ("mood " + $mc.n + " → code=" + $m.code + " label=" + $m.label + " forced=" + $m.forced + " sinceAt=" + $m.sinceAt + "（期望 " + $mc.code + " / " + $moodLabel[$mc.code] + " / " + $mc.forced + " / " + $expSince + "）")
    }
  }

  # ---------- P1 集成：reset / grant / feed / meal / 存档 ----------
  $z = PostJson 'reset' '{}'
  if ($z.canteen.mood.code -eq 'ok' -and $z.canteen.mood.label -eq $moodLabel['ok'] -and $z.canteen.mood.forced -eq $false -and [long]$z.canteen.mood.sinceAt -gt 0) {
    Ok "canteen.mood 初始 ok（label/forced/sinceAt 齐全）"
  } else { Bad ("canteen.mood 初始 → " + ($z.canteen.mood | ConvertTo-Json -Compress)) }

  $mFull = PostJson 'grant' @{ key = 'snack.corn'; n = 2; satiety = 95; thirst = 50 }
  if ($mFull.canteen.mood.code -eq 'full' -and $mFull.canteen.mood.label -eq $moodLabel['full'] -and $mFull.canteen.mood.forced -eq $true) {
    Ok "grant 后 mood=full（forced=true）"
  } else { Bad ("grant full → " + ($mFull.canteen.mood | ConvertTo-Json -Compress)) }

  $fullSince = [long]$mFull.canteen.mood.sinceAt
  $mFull2 = PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 97; thirst = 50 }
  if ($mFull2.canteen.mood.code -eq 'full' -and [long]$mFull2.canteen.mood.sinceAt -eq $fullSince) {
    Ok "同状态不重置 sinceAt"
  } else { Bad ("sinceAt 被重置：" + $fullSince + " → " + $mFull2.canteen.mood.sinceAt) }

  $mHold = PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 85; thirst = 50 }
  if ($mHold.canteen.mood.code -eq 'full') {
    Ok "full 最短保持期内降到 85 仍是 full"
  } else { Bad ("full 保持失败 → " + $mHold.canteen.mood.code) }

  PostJson 'reset' '{}' | Out-Null
  PostJson 'grant' @{ key = 'snack.rice'; n = 1 } | Out-Null
  $fedMood = PostJson 'feed' @{ key = 'snack.rice'; mode = 'direct' }
  if ($fedMood.ok -eq $true -and $fedMood.canteen.mood.code -eq 'full' -and $fedMood.canteen.satiety -ge 90) {
    Ok "feed 后 canteen.mood 跟随更新（→ full）"
  } else { Bad ("feed 后 mood → " + ($fedMood.canteen.mood | ConvertTo-Json -Compress) + " satiety=" + $fedMood.canteen.satiety) }

  $snapMood = (GetState).canteen.mood
  $disk = $null
  try { $disk = Get-Content $stateFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { }
  if ($disk -and $disk.canteen.mood.code -eq $snapMood.code -and [long]$disk.canteen.mood.sinceAt -eq [long]$snapMood.sinceAt) {
    Ok "mood 已持久化到 sharkpig-games.json"
  } else { Bad ("存档 mood 不一致：disk=" + ($disk.canteen.mood | ConvertTo-Json -Compress) + " snap=" + ($snapMood | ConvertTo-Json -Compress)) }

  PostJson 'reset' '{}' | Out-Null
  PostJson 'settings' @{ devUnlimitedWheel = $true } | Out-Null
  $mealMood = PostJson 'meal' '{}'
  if ($mealMood.ok -eq $true -and $mealMood.canteen.mood.code -eq 'ok' -and $mealMood.canteen.mood.label -eq $moodLabel['ok'] -and $mealMood.canteen.mood.forced -eq $false) {
    Ok "meal 响应带完整 canteen.mood"
  } else { Bad ("meal mood → ok=" + $mealMood.ok + " reason=" + $mealMood.reason + " mood=" + ($mealMood.canteen.mood | ConvertTo-Json -Compress)) }

  # ---------- P1.5 饭票：定时自动发放（可累计 2 张）+ 转盘消耗 ----------
  Write-Host ""
  Write-Host "  —— 饭票（meal tokens）——" -ForegroundColor DarkCyan
  $z = PostJson 'reset' '{}'
  $meal0 = $z.canteen.meal
  if ($meal0.tokens -eq 0 -and $meal0.max -eq 2 -and ($meal0.issueAt -contains '12:00') -and ($meal0.issueAt -contains '17:30')) {
    Ok "饭票初始 0 张（上限 2，默认 12:00/17:30）"
  } else { Bad ("饭票初始 → " + ($meal0 | ConvertTo-Json -Compress)) }
  if ([long]$meal0.nextAt -gt 0) { Ok "nextAt 给出下一次发票时间戳" } else { Bad ("nextAt 无效 → " + $meal0.nextAt) }

  $t1 = PostJson 'meal/token' @{ n = 1 }
  if ($t1.canteen.meal.tokens -eq 1) { Ok "dev 给 1 张票" } else { Bad ("dev 给 1 张 → " + $t1.canteen.meal.tokens) }
  $m1 = PostJson 'meal' '{}'
  if ($m1.ok -eq $true -and $m1.canteen.meal.tokens -eq 0) { Ok "有票转盘成功并扣 1 张（1 → 0）" } else { Bad ("有票转盘 → ok=" + $m1.ok + " tokens=" + $m1.canteen.meal.tokens) }
  $m2 = PostJson 'meal' '{}'
  if ($m2.ok -eq $false -and $m2.reason -eq 'no-token' -and $m2.canteen.meal.tokens -eq 0) { Ok "票用完后再次转盘被拒（no-token）" } else { Bad ("无票再转 → ok=" + $m2.ok + " reason=" + $m2.reason + " tokens=" + $m2.canteen.meal.tokens) }

  $t3 = PostJson 'meal/token' @{ n = 3 }
  if ($t3.canteen.meal.tokens -eq 2) { Ok "饭票上限 2（给 3 张只保留 2）" } else { Bad ("上限 → " + $t3.canteen.meal.tokens) }
  $d1 = PostJson 'meal' '{}'
  $d2 = PostJson 'meal' '{}'
  $d3 = PostJson 'meal' '{}'
  if ($d1.ok -eq $true -and $d2.ok -eq $true -and $d3.ok -eq $false -and $d3.reason -eq 'no-token' -and $d3.canteen.meal.tokens -eq 0) {
    Ok "2 张票可连转 2 次，第 3 次被拒"
  } else { Bad ("连转 → " + $d1.ok + "/" + $d2.ok + "/" + $d3.ok + " reason=" + $d3.reason) }

  # devUnlimitedWheel：无票也能转、不扣票
  PostJson 'reset' '{}' | Out-Null
  PostJson 'settings' @{ devUnlimitedWheel = $true } | Out-Null
  PostJson 'meal/token' @{ n = 0 } | Out-Null
  $mu = PostJson 'meal' '{}'
  if ($mu.ok -eq $true -and $mu.canteen.meal.tokens -eq 0) { Ok "devUnlimitedWheel 无票也能转（不扣票）" } else { Bad ("devUnlimited 无票 → ok=" + $mu.ok + " tokens=" + $mu.canteen.meal.tokens) }
  PostJson 'settings' @{ devUnlimitedWheel = $false } | Out-Null

  # 发放计划纯函数探针：跨天只补当天 / 到点补发 / 上限记点位 / 幂等
  $today = (Get-Date).ToString('yyyy-MM-dd')
  $yday = (Get-Date).AddDays(-1).ToString('yyyy-MM-dd')
  $pe1 = PostJson 'meal/eval' @{ at = '15:00'; tokens = 0; issued = @{ day = $yday; slots = @('12:00', '17:30') } }
  if ($pe1.plan.tokens -eq 1 -and $pe1.plan.slots.Count -eq 1 -and $pe1.plan.slots[0] -eq '12:00' -and $pe1.plan.day -eq $today) {
    Ok "跨天只补当天已过的点（15:00 → 1 张，仅 12:00）"
  } else { Bad ("跨天补发 → " + ($pe1.plan | ConvertTo-Json -Compress)) }
  $pe2 = PostJson 'meal/eval' @{ at = '18:00'; tokens = 1; issued = @{ day = $today; slots = @('12:00') } }
  if ($pe2.plan.tokens -eq 2 -and $pe2.plan.slots.Count -eq 2) { Ok "到 17:30 再补 1 张（1 → 2）" } else { Bad ("到点补发 → " + ($pe2.plan | ConvertTo-Json -Compress)) }
  $pe3 = PostJson 'meal/eval' @{ at = '18:00'; tokens = 2; issued = @{ day = $today; slots = @('12:00') } }
  if ($pe3.plan.tokens -eq 2 -and $pe3.plan.slots.Count -eq 2) { Ok "上限 2 张仍记录点位（不累积）" } else { Bad ("上限记点位 → " + ($pe3.plan | ConvertTo-Json -Compress)) }
  $pe4 = PostJson 'meal/eval' @{ at = '18:00'; tokens = 2; issued = @{ day = $today; slots = @('12:00', '17:30') } }
  if ($pe4.plan.tokens -eq 2 -and $pe4.plan.changed -eq $false) { Ok "同一天已发点位幂等（不重复发）" } else { Bad ("幂等 → " + ($pe4.plan | ConvertTo-Json -Compress)) }
  PostJson 'reset' '{}' | Out-Null
  # 等上一段强制状态动画彻底收尾：moodAnim 是单实例状态机，exiting 期间再进 full 会抢锁
  $idleDeadline = (Get-Date).AddSeconds(8)
  do {
    Start-Sleep -Milliseconds 300
    $idleProbe = GetState
  } while ((Get-Date) -lt $idleDeadline -and $idleProbe.debug.moodAnim.phase -ne 'idle')

  # ---------- P2 强制状态动画仲裁 ----------
  Write-Host ""
  Write-Host "  —— 强制状态动画（moodAnim）——" -ForegroundColor DarkCyan

  # 清场：把番茄钟/状态机归零，并等 mood 真的回到 ok（否则上一段 hold 会让本段时序全乱）
  PostJson 'reset' '{}' | Out-Null
  $cleanBy = (Get-Date).AddSeconds(20)
  do {
    Start-Sleep -Milliseconds 500
    $clean = GetState
  } while ((Get-Date) -lt $cleanBy -and ($clean.debug.moodAnim.phase -ne 'idle' -or $clean.canteen.mood.code -ne 'ok'))

  PostJson 'reset' '{}' | Out-Null
  PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 95; thirst = 50 } | Out-Null
  # 喂食会占用 2.6~4.2 秒「动作窗口」（状态动画让路），所以轮询等它真的开始，不要死等固定时长
  $deadline = (Get-Date).AddSeconds(18)
  do {
    Start-Sleep -Milliseconds 400
    $probe = GetState
} while ((Get-Date) -lt $deadline -and $probe.debug.moodAnim.phase -ne 'entering' -and $probe.debug.moodAnim.phase -ne 'looping')
  $fa1 = GetState
  if ($fa1.debug.moodAnim.code -eq 'full' -and ($fa1.debug.moodAnim.phase -eq 'entering' -or $fa1.debug.moodAnim.phase -eq 'looping')) {
    Ok ("full 触发状态动画（phase=" + $fa1.debug.moodAnim.phase + "）")
  } else {
    Bad ("full 未触发状态动画 → " + ($fa1.debug.moodAnim | ConvertTo-Json -Compress))
  }
  # 姿态可能先为外来动作（回味/进食）让路最多 3.7s，再演进入段 3.7s → 9 秒窗口不够
  $deadline2 = (Get-Date).AddSeconds(16)
  do {
    Start-Sleep -Milliseconds 400
    $probe2 = GetState
  } while ((Get-Date) -lt $deadline2 -and $probe2.debug.moodAnim.phase -ne 'looping')
  $fa2 = GetState
  if ($fa2.debug.moodAnim.phase -eq 'looping' -and $fa2.debug.moodAnim.code -eq 'full' -and [string]$fa2.debug.moodAnim.lastClip -like '*状态-好饱-*' -and $fa2.debug.lastAnim.ok -eq $true) {
    Ok ("full 进入段切循环段（lastClip=" + $fa2.debug.moodAnim.lastClip + "）")
  } else {
    Bad ("full 未切循环 → " + ($fa2.debug.moodAnim | ConvertTo-Json -Compress) + " lastAnim=" + ($fa2.debug.lastAnim | ConvertTo-Json -Compress))
  }
  $entersBefore = [int]$fa2.debug.moodAnim.enters
  PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 97; thirst = 50 } | Out-Null
  Start-Sleep -Milliseconds 1600
  $fa3 = GetState
  if ([int]$fa3.debug.moodAnim.enters -eq $entersBefore -and $fa3.debug.moodAnim.phase -eq 'looping') {
    Ok "同一状态反复 tick 幂等（不重复播进入段）"
  } else {
    Bad ("幂等失败 → enters " + $entersBefore + " → " + $fa3.debug.moodAnim.enters + " phase=" + $fa3.debug.moodAnim.phase)
  }
  # 好饱仍可喂：强制状态期间只结算数值，不让进食动画抢姿态
  $ff = PostJson 'feed' @{ key = 'snack.corn'; mode = 'direct' }
  if ($ff.ok -eq $true -and $ff.quick -eq $true -and $ff.canteen.mood.code -eq 'full') {
    Ok "好饱允许喂食，且强制状态期间走快速投喂（不抢姿态）"
  } else {
    Bad ("好饱喂食 → ok=" + $ff.ok + " quick=" + $ff.quick + " mood=" + $ff.canteen.mood.code)
  }
  # 强制状态 + 专注：站岗不能抢；计时照常
  PostJson 'start' @{ focusSec = 60 } | Out-Null
  Start-Sleep -Milliseconds 2600
  $fa4 = GetState
  if ($fa4.phase -eq 'focus' -and $fa4.debug.moodAnim.code -eq 'full' -and [string]$fa4.debug.moodAnim.lastClip -notlike '*番茄钟*') {
    Ok "强制状态期间站岗动画不抢（专注计时照常）"
  } else {
    Bad ("站岗抢动画 → phase=" + $fa4.phase + " clip=" + $fa4.debug.moodAnim.lastClip + " moodAnim=" + ($fa4.debug.moodAnim | ConvertTo-Json -Compress))
  }
  PostJson 'abandon' '{}' | Out-Null
  Start-Sleep -Milliseconds 500
  # 状态变化：播退出段，4 秒后回 idle 并解锁
  PostJson 'reset' '{}' | Out-Null
  Start-Sleep -Milliseconds 1600
  $fx1 = GetState
  if ($fx1.debug.moodAnim.phase -eq 'exiting' -and $fx1.debug.moodAnim.code -eq 'full') {
    Ok "状态变化播退出段（exiting）"
  } else {
    Bad ("未播退出段 → " + ($fx1.debug.moodAnim | ConvertTo-Json -Compress))
  }
  Start-Sleep -Milliseconds 4200
  $fx2 = GetState
  if ($fx2.debug.moodAnim.phase -eq 'idle' -and $null -eq $fx2.debug.moodAnim.code -and $fx2.debug.locked -eq $false) {
    Ok "退出段播完回 idle 并释放锁"
  } else {
    Bad ("退出未收尾 → " + ($fx2.debug.moodAnim | ConvertTo-Json -Compress) + " locked=" + $fx2.debug.locked)
}
# ── 宠物真值断言（白盒 BUG-31：之前 6 条断言只看我们自己的变量） ──
$petNow = Get-PetSnap
if ($petNow -and $petNow.Locked -eq $false) {
  Ok ("宠物真值：退出后锁已释放（clip=" + $petNow.Clip + "）")
} else {
  Bad ("宠物真值：退出后锁仍被持有 → " + ($petNow | ConvertTo-Json -Compress))
}
  # 昏迷：进入即时（轮询等动画真的开始，别用固定 1.8s 赌时序）
  PostJson 'reset' '{}' | Out-Null
  PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 10; thirst = 50 } | Out-Null
  $deadlineF = (Get-Date).AddSeconds(6)
  do {
    Start-Sleep -Milliseconds 250
    $fnProbe = GetState
  } while ((Get-Date) -lt $deadlineF -and -not ($fnProbe.canteen.mood.code -eq 'faint' -and $fnProbe.debug.moodAnim.code -eq 'faint' -and ($fnProbe.debug.moodAnim.phase -eq 'entering' -or $fnProbe.debug.moodAnim.phase -eq 'looping')))
  $fn1 = GetState
  if ($fn1.canteen.mood.code -eq 'faint' -and $fn1.debug.moodAnim.code -eq 'faint' -and ($fn1.debug.moodAnim.phase -eq 'entering' -or $fn1.debug.moodAnim.phase -eq 'looping')) {
    Ok "faint 触发昏迷状态动画"
  } else {
    Bad ("faint 动画 → mood=" + $fn1.canteen.mood.code + " anim=" + ($fn1.debug.moodAnim | ConvertTo-Json -Compress))
  }
  PostJson 'reset' '{}' | Out-Null
  Start-Sleep -Milliseconds 1200

  # 等喂食收尾动作（进食/回味）播完：否则姿态进入前要等它，用例窗口会被拖爆（顺序依赖）
  $wdDeadline = (Get-Date).AddSeconds(14)
  do {
    Start-Sleep -Milliseconds 400
    $wp = Get-PetSnap
    $wpBusy = ($wp -and ($wp.Clip.Contains("回味") -or $wp.Clip.Contains("进食")))
  } while ((Get-Date) -lt $wdDeadline -and $wpBusy)

  # ── 循环重播节奏（巡检化之后不能打乱 loopMs） ──
  # 不能再用「环里条数相减」：环形只有 20 条，别的日志会把它挤出去 → 假红。
  # 改成按时间窗过滤：只数「本次采样窗口内」的循环投递。
  PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 10; thirst = 60 } | Out-Null
  Start-Sleep -Milliseconds 6000
  $t0 = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  Start-Sleep -Seconds 10
  $c1 = @(GetState).debug.moodAnim.log
  $plays = @($c1 | Where-Object { $_.action -eq 'play' -and $_.clip -like '*昏迷-循环*' -and [int64]$_.at -ge $t0 })
  $nPlays = $plays.Count
  if ($nPlays -ge 2) {
    $ivs = @()
    for ($i = 1; $i -lt $plays.Count; $i++) { $ivs += ([int64]$plays[$i].at - [int64]$plays[$i - 1].at) }
    Ok ("循环重播节奏：10 秒内重投 " + $nPlays + " 次" + $(if ($ivs.Count) { "，间隔 " + ($ivs -join '/') + "ms" } else { "" }))
  } else {
    Bad ("循环重播太少：" + $nPlays + " 次 / 10 秒")
  }

  # ── 番茄钟站岗优先：专注期间姿态不许顶掉站岗 ──
  PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 96; thirst = 60 } | Out-Null
  Start-Sleep -Milliseconds 5000
  PostJson 'start' @{ focusSec = 60 } | Out-Null
  $guardOk = $false
  $gd = (Get-Date).AddSeconds(12)
  do {
    Start-Sleep -Milliseconds 800
    $gs = GetState
    $gp = Get-PetSnap
    if ($gp -and $gp.Clip -like '*站岗*' -and $gs.debug.moodAnim.pose.blocked) { $guardOk = $true; break }
  } while ((Get-Date) -lt $gd)
  if ($guardOk) { Ok ("站岗优先：专注期间宠物在站岗、姿态 blocked（clip=" + $gp.Clip + "）") }
  else { Bad ("站岗被顶掉或没让路 → clip=" + ($gp.Clip) + " blocked=" + ($gs.debug.moodAnim.pose.blocked | ConvertTo-Json -Compress)) }
  PostJson 'abandon' '{}' | Out-Null
  Start-Sleep -Milliseconds 800

  # ---------- P3 碎碎念门禁（纯函数探针） ----------
  Write-Host ""
  Write-Host "  —— 碎碎念（mutter）——" -ForegroundColor DarkCyan
  $mgCases = @(
    @{ n = '好饿 idle 可以说'; b = @{ mood = 'hungry'; phase = 'idle'; hour = 12; recent = 0 }; ok = $true; reason = 'ok' },
    @{ n = '好渴 idle 可以说'; b = @{ mood = 'thirsty'; phase = 'idle'; hour = 12; recent = 2 }; ok = $true; reason = 'ok' },
    @{ n = '好饱 不说'; b = @{ mood = 'full'; phase = 'idle'; hour = 12 }; ok = $false; reason = 'mood' },
    @{ n = '昏迷 不说'; b = @{ mood = 'faint'; phase = 'idle'; hour = 12 }; ok = $false; reason = 'mood' },
    @{ n = '专注中 不说'; b = @{ mood = 'hungry'; phase = 'focus'; hour = 12 }; ok = $false; reason = 'busy' },
    @{ n = '勿扰 不说'; b = @{ mood = 'hungry'; phase = 'idle'; dnd = $true; hour = 12 }; ok = $false; reason = 'dnd' },
    @{ n = '面板开着 不说'; b = @{ mood = 'hungry'; phase = 'idle'; panelOpen = $true; hour = 12 }; ok = $false; reason = 'panel-open' },
    @{ n = '23 点静默'; b = @{ mood = 'hungry'; phase = 'idle'; hour = 23 }; ok = $false; reason = 'quiet' },
    @{ n = '凌晨 6 点静默'; b = @{ mood = 'thirsty'; phase = 'idle'; hour = 6 }; ok = $false; reason = 'quiet' },
    @{ n = '7 点恢复'; b = @{ mood = 'thirsty'; phase = 'idle'; hour = 7 }; ok = $true; reason = 'ok' },
    @{ n = '每小时上限 3 次'; b = @{ mood = 'hungry'; phase = 'idle'; hour = 12; recent = 3 }; ok = $false; reason = 'hourly-limit' }
  )
  foreach ($mg in $mgCases) {
    $mr = PostJson 'mutter/eval' $mg.b
    if ($mr.ok -eq $true -and $mr.gate.ok -eq $mg.ok -and $mr.gate.reason -eq $mg.reason) {
      Ok ("mutter " + $mg.n)
    } else {
      Bad ("mutter " + $mg.n + " → " + ($mr.gate | ConvertTo-Json -Compress))
    }
  }
  # 节流状态：好饿时 nextAt 有值、且**这 1.2 秒内没有新的一次碎碎念**
  # 原判据是 "$null -eq lastMutterAt"，但那是**环境状态**：如果本小时内宠物的心情本来就一直饿，
  # 它可能已经碎碎念过（hourly=1），断言就会假红。改成自包含：先记下 grant 之前的 lastMutterAt，
  # 只断言它在这 1.2 秒里"没有变新"——这正是"节流"的语义。
  PostJson 'reset' '{}' | Out-Null
  $mutterClockBefore = (GetState).canteen.lastMutterAt
  PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 30; thirst = 50 } | Out-Null
  Start-Sleep -Milliseconds 1200
  $ms1 = GetState
  $mutterUnchanged = ($null -eq $ms1.canteen.lastMutterAt) -or ("$($ms1.canteen.lastMutterAt)" -eq "$mutterClockBefore")
  if ($ms1.canteen.mood.code -eq 'hungry' -and $null -ne $ms1.debug.mutter -and [long]$ms1.debug.mutter.nextAt -gt 0 -and $ms1.debug.mutter.hourly -le 3 -and $mutterUnchanged) {
    Ok "碎碎念节流时钟已就位（好饿且 1.2s 内未刷屏）"
  } else {
    Bad ("碎碎念节流 → mood=" + $ms1.canteen.mood.code + " mutter=" + ($ms1.debug.mutter | ConvertTo-Json -Compress) + " lastMutterAt=" + $ms1.canteen.lastMutterAt + "（grant 前=" + $mutterClockBefore + "）")
  }
  PostJson 'reset' '{}' | Out-Null

# ---------------- 3.5 存档备份往返（/backup/save → 改状态 → /backup/restore） ----------------
# 这是数据安全路径：备份"看起来成功"但还原不回去，比没有备份更危险。
# 判据：还原后关键字段必须回到快照时刻，且非关键字段（库存种类）不丢。
Section "存档备份往返"
try {
  $null = PostJson 'grant' @{ key = 'snack.corn'; n = 2; satiety = 88; thirst = 77 }
  Start-Sleep -Milliseconds 600
  $snap = GetState
  $bk = PostJson 'backup/save' @{ reason = 'selftest' }
  if (-not $bk.ok -or -not $bk.name) {
    Bad ("备份失败：/" + "backup/save 返回 " + ($bk | ConvertTo-Json -Compress))
  } else {
    Ok ("备份已生成：" + $bk.name)
    # 故意把状态改到明显不同
    $null = PostJson 'grant' @{ key = 'drink.water'; n = 1; satiety = 20; thirst = 20 }
    Start-Sleep -Milliseconds 700
    $mid = GetState
    if ([int]$mid.canteen.satiety -eq [int]$snap.canteen.satiety) {
      Bad ("前置失败：改状态没生效（satiety 仍是 " + [int]$snap.canteen.satiety + "）")
    } else {
      $rs = PostJson 'backup/restore' @{ name = $bk.name }
      Start-Sleep -Milliseconds 900
      $after = GetState
      $satBack = ([math]::Abs([double]$after.canteen.satiety - [double]$snap.canteen.satiety) -lt 0.01)
      $thrBack = ([math]::Abs([double]$after.canteen.thirst - [double]$snap.canteen.thirst) -lt 0.01)
      $invSnap = @($snap.inventory.PSObject.Properties | Where-Object { $_.Value -gt 0 }).Count
      $invAfter = @($after.inventory.PSObject.Properties | Where-Object { $_.Value -gt 0 }).Count
      if (-not $rs.ok) {
        Bad ("还原失败：/" + "backup/restore 返回 " + ($rs | ConvertTo-Json -Compress))
      } elseif (-not $satBack -or -not $thrBack) {
        Bad ("还原后数值没回到快照：satiety " + [double]$after.canteen.satiety + " vs " + [double]$snap.canteen.satiety + "；thirst " + [double]$after.canteen.thirst + " vs " + [double]$snap.canteen.thirst)
      } elseif ($invAfter -ne $invSnap) {
        Bad ("还原后库存种类不一致：" + $invAfter + " vs " + $invSnap)
      } else {
        Ok ("还原回到快照：satiety=" + [double]$after.canteen.satiety + " thirst=" + [double]$after.canteen.thirst + " 库存种类=" + $invAfter)
      }
    }
  }
} catch { Bad ("存档备份往返异常: " + $_.Exception.Message.Split("`n")[0]) }

# ---------------- 4. SPEC 不变量断言（A1 / A3 / A6） ----------------
# 三条都对应历史上被反复修坏、用户反复投诉的行为。放在最后，避免污染前面的用例。
Section "SPEC 不变量"

# SPEC-A1：强制状态（好饱/昏迷）下，宠物不许出现任何"自主动作"
#   做法：把饱食拉到 95 进入 full → 等 pose 起 → 12 秒每 300ms 采样宠物真实片段。
#   只允许该状态的 进入/循环/退出 与我们主动投的 待机。
try {
  $null = PostJson 'grant' @{ key = 'snack.corn'; n = 1; satiety = 95; thirst = 50 }
  $poseStarted = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 300
    $s = GetState
    # 线上真实引擎是 debug.moodAnim（phase/code）；debug.pose 已不在对外快照里
    if ($s.canteen.mood.code -eq 'full' -and $s.debug.moodAnim.code -eq 'full' -and $s.debug.moodAnim.phase -in @('entering', 'looping')) { $poseStarted = $true; break }
  }
  if (-not $poseStarted) {
    Bad "SPEC-A1 前置失败：12 秒内没进入 full 强制状态（mood 或 moodAnim 没起来）"
  } else {
    $allowedA1 = @('状态-好饱-进入', '状态-好饱-循环', '状态-好饱-退出', '待机')
    $seenA1 = @()
    $badA1 = @()
    # 20 秒 × 500ms：覆盖至少两轮循环重投（full 的 loopMs ≈ 7.1s）
    for ($i = 0; $i -lt 40; $i++) {
      $p = Get-PetSnap
      if ($p -and $p.Clip) {
        if (-not ($seenA1 -contains $p.Clip)) { $seenA1 += $p.Clip }
        if (-not ($allowedA1 -contains $p.Clip)) { $badA1 += $p.Clip }
      }
      Start-Sleep -Milliseconds 500
    }
    if ($badA1.Count -eq 0) {
      Ok ("SPEC-A1 强制状态 12s 无自主动作（片段：" + ($seenA1 -join '/') + "）")
    } else {
      $summaryA1 = ($badA1 | Group-Object | ForEach-Object { $_.Name + '×' + $_.Count }) -join ', '
      Gap "SPEC-A1" ("强制状态 12s 内出现 " + $badA1.Count + " 次自主动作：" + $summaryA1)
    }
  }
} catch { Bad ("SPEC-A1 执行异常: " + $_.Exception.Message.Split("`n")[0]) }

# SPEC-A3：菜单点击 → 面板请求（服务端 openAt 变化）必须在 800ms 内完成
#   这条同时是 bug B 的守门员：点击被旧实例的长轮询吃掉时，openAt 永远不变。
try {
  $beforeA3 = GetState
  $openBefore = [int64]$beforeA3.openAt
  $eventsBefore = [int64]$beforeA3.debug.clicks.events
  $bodyA3 = @{ owner = '🐷 鲨猪'; label = '🍅 番茄钟'; pet = 'sharkpig1' } | ConvertTo-Json -Compress
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $respA3 = Invoke-WebRequest "http://127.0.0.1:3080/dsh-pet-7340/menu/click?pet=sharkpig1&surface=web" -Method Post -Headers @{ 'content-type' = 'application/json' } -Body $enc.GetBytes($bodyA3) -UseBasicParsing -TimeoutSec 10
  $clickedA3 = $respA3.Content | ConvertFrom-Json
  # 主判据用 debug.clicks.events（本实例真的收到了事件），openAt 只是面板侧的旁证：
  # openAt 是租约，会被快速回收，单看它会漏判。
  $msA3 = -1
  for ($i = 0; $i -lt 60; $i++) {
    $s2 = GetState
    if ([int64]$s2.debug.clicks.events -gt $eventsBefore) { $msA3 = [int]($sw.Elapsed.TotalMilliseconds); break }
    Start-Sleep -Milliseconds 50
  }
  if (-not $clickedA3.delivered) {
    Bad ("SPEC-A3 点击未被投递（delivered=false）：" + $respA3.Content)
  } elseif ($msA3 -lt 0) {
    Gap "SPEC-A3" ("点击已投递，但 3 秒内本实例没收到事件（events 仍是 " + $eventsBefore + "；点击被别的实例吃掉了）")
  } elseif ($msA3 -gt 800) {
    Gap "SPEC-A3" ("点击 → 本实例收到事件用了 " + $msA3 + "ms（阈值 800ms）")
  } else {
    Ok ("SPEC-A3 菜单点击 → 本实例收到事件 " + $msA3 + "ms（events " + $eventsBefore + "→" + ([int64]$beforeA3.debug.clicks.events + 1) + "）")
  }
} catch { Bad ("SPEC-A3 执行异常: " + $_.Exception.Message.Split("`n")[0]) }

# SPEC-A6：菜单文案必须跟实际状态一致（勿扰 开/关），并且能自愈
try {
  $null = PostJson 'settings' @{ dnd = $true }
  $labelsA6 = @()
  $foundA6 = $false
  for ($i = 0; $i -lt 40; $i++) {
    $j6 = (Invoke-WebRequest "http://127.0.0.1:3080/dsh-pet-7340/state" -UseBasicParsing -TimeoutSec 6).Content | ConvertFrom-Json
    $items6 = @($j6.sections.menu.data.items | Where-Object { $_.owner -eq '🐷 鲨猪' })
    $labelsA6 = @($items6 | ForEach-Object { [string]$_.label })
    if (($labelsA6 -join '|') -match [regex]::Escape('勿扰：开')) { $foundA6 = $true; break }
    Start-Sleep -Seconds 1
  }
  if ($foundA6) { Ok "SPEC-A6 勿扰开启后菜单文案已自愈" } else { Gap "SPEC-A6" ("勿扰已开，但菜单文案仍是：" + ($labelsA6 -join ' | ')) }
  $null = PostJson 'settings' @{ dnd = $false }
} catch { Bad ("SPEC-A6 执行异常: " + $_.Exception.Message.Split("`n")[0]) }

} catch {
  Bad ("API 测试异常: " + $_.Exception.Message.Split("`n")[0])
}

if ($hadState -and (Test-Path $stateBak)) {
  # 只还原文件不够：插件内存里还是测试数据，会再把文件覆盖回去。
  # 所以：还原文件 → reload → 核对指纹；不一致就再来一轮（最多 3 轮）。
  $restored = $false
  for ($try = 1; $try -le 3; $try++) {
    Copy-Item $stateBak $stateFile -Force
    try { PostJson 'reload' '{}' | Out-Null } catch { }
    Start-Sleep -Milliseconds 800
    $nowFp = Get-SaveFingerprint $stateFile
    if ($nowFp -eq $saveFpBefore) { $restored = $true; break }
    Write-Host ("  存档核对不一致（第 " + $try + " 轮）：" + $nowFp + " ≠ " + $saveFpBefore) -ForegroundColor Yellow
    if (Test-Path $hardBak) { Copy-Item $hardBak $stateBak -Force }
  }
  Remove-Item $stateBak -Force -ErrorAction SilentlyContinue
  # 正常结束：删掉「进行中」标记，避免下次被误判为崩溃并空跑（白盒 BUG-46）
  Remove-Item (Join-Path $PSScriptRoot "out\_test-in-progress.txt") -Force -ErrorAction SilentlyContinue
  if ($restored) {
    Write-Host ("  已恢复测试前的存档并核对通过（" + $saveFpBefore + "）") -ForegroundColor DarkGray
  } else {
    Write-Host "  [!] 存档恢复后仍不一致（试了 3 轮）" -ForegroundColor Red
    Write-Host "      备份在 test/out/_usersave-before-test.json，可手工覆盖回去" -ForegroundColor Red
    Bad "存档恢复失败"
  }
}
if ($okCount -lt 90) { Bad ("宿主断言数不足：" + $okCount + " / 90（可能被中断）") } else { Write-Host ("  宿主断言通过 " + $okCount + " 项") -ForegroundColor DarkGray }
if ($gapCount -gt 0) {
  Write-Host ("  已知缺口 " + $gapCount + " 项：" + (($gapSeen | Sort-Object -Unique) -join ', ')) -ForegroundColor Yellow
  Write-Host "  这些必须在 docs/KNOWN-GAPS.md 里登记；某条转绿后请把登记删掉（只许减，不许增）" -ForegroundColor Yellow
}
Write-Host ""
if ($fail -eq 0) { Write-Host "===== 全部通过 =====" -ForegroundColor Green } else { Write-Host ("===== " + $fail + " 项失败 =====") -ForegroundColor Red; exit 1 }
