# doc-gate.ps1 —— AGENTS.md / docs/*.md 的可机械校验部分
# （把 neat-freak「第四步：自检清单」里能用脚本判断的条目固化成门禁）
#
# 检查项：
#   1) 尺寸：AGENTS.md <= 300 行且 <= 15KB；docs/*.md 单个 <= 1500 行
#   2) 相对时间词：AGENTS.md / docs/*.md 不许出现 今天|昨天|刚刚|最近|上周|这周|yesterday|recently
#   3) 路径真实性：文中引用的 scripts/*.ps1、test/*.ps1、lib/*.js、docs/*.md 必须真实存在
#   4) AGENTS.md 反膨胀：相对 HEAD 净增 > 30 行判红（该进 docs/ 而不是规则手册）
#   5) 脱敏：仓库内（排除 .git / node_modules / test/out）不许出现 sk- / AKIA / ghp_ 形态的密钥
#
# 任何一条命中：打印文件名 + 行号，exit 1。全部通过：✓ doc-gate 通过
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$problems = @()

function Add-Problem([string]$msg) { $script:problems += $msg }
function Get-Abs([string]$rel) { return [IO.Path]::GetFullPath((Join-Path $root $rel)) }

function Get-LineCount([string]$abs) {
  if (-not (Test-Path -LiteralPath $abs)) { return 0 }
  return @([IO.File]::ReadAllLines($abs, [Text.Encoding]::UTF8)).Count
}

function Get-Rel([string]$abs) { return $abs.Substring($root.Length + 1).Replace('\', '/') }

# ── 1. 尺寸 ──────────────────────────────────────────────────────────
$agentsRel = 'AGENTS.md'
$agentsAbs = Get-Abs $agentsRel
$agentsLines = 0
if (-not (Test-Path -LiteralPath $agentsAbs)) {
  Add-Problem 'AGENTS.md：文件不存在'
} else {
  $agentsLines = Get-LineCount $agentsAbs
  $agentsBytes = (Get-Item -LiteralPath $agentsAbs).Length
  if ($agentsLines -gt 300) {
    Add-Problem ("AGENTS.md：{0} 行（上限 300）——超尺寸先精简，历史叙事迁去 docs/" -f $agentsLines)
  }
  if ($agentsBytes -gt 15 * 1024) {
    Add-Problem ("AGENTS.md：{0} 字节（上限 15KB）——超尺寸先精简" -f $agentsBytes)
  }
}

$docsDir = Get-Abs 'docs'
$docFiles = @()
if (Test-Path -LiteralPath $docsDir) {
  $docFiles = @(Get-ChildItem -LiteralPath $docsDir -File -Filter *.md)
}
foreach ($f in $docFiles) {
  $n = Get-LineCount $f.FullName
  if ($n -gt 1500) {
    Add-Problem ("docs/" + $f.Name + "：" + $n + " 行（上限 1500）——切分成多文件并加目录索引")
  }
}

# 参与文本检查的文件：AGENTS.md + docs/*.md
$scan = @()
if (Test-Path -LiteralPath $agentsAbs) { $scan += @{ Rel = $agentsRel; Abs = $agentsAbs } }
foreach ($f in $docFiles) { $scan += @{ Rel = ('docs/' + $f.Name); Abs = $f.FullName } }

# ── 2. 相对时间词 ────────────────────────────────────────────────────
$timeRe = '今天|昨天|刚刚|最近|上周|这周|yesterday|recently'
foreach ($item in $scan) {
  $lines = [IO.File]::ReadAllLines($item.Abs, [Text.Encoding]::UTF8)
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $m = [regex]::Match($lines[$i], $timeRe, 'IgnoreCase')
    if ($m.Success) {
      Add-Problem ('{0}:{1}: 相对时间词「{2}」——历史叙事/相对时间必须写成绝对日期' -f $item.Rel, ($i + 1), $m.Value)
    }
  }
}

# ── 3. 路径真实性 ────────────────────────────────────────────────────
$pathRe = '(?:scripts|test|lib|docs)[\\/][A-Za-z0-9._-]+\.(?:ps1|js|md)'
foreach ($item in $scan) {
  $lines = [IO.File]::ReadAllLines($item.Abs, [Text.Encoding]::UTF8)
  for ($i = 0; $i -lt $lines.Count; $i++) {
    foreach ($m in [regex]::Matches($lines[$i], $pathRe)) {
      $ref = $m.Value.Replace('\', '/')
      if (-not (Test-Path -LiteralPath (Get-Abs $ref))) {
        Add-Problem ('{0}:{1}: 引用的路径不存在：{2}' -f $item.Rel, ($i + 1), $ref)
      }
    }
  }
}

# ── 4. AGENTS.md 反膨胀（相对 HEAD 的净增行数） ─────────────────────
if (Test-Path -LiteralPath $agentsAbs) {
  $tracked = $false
  $null = & git -C $root ls-files --error-unmatch -- AGENTS.md 2>$null
  if ($LASTEXITCODE -eq 0) { $tracked = $true }
  $net = 0
  if (-not $tracked) {
    $net = $agentsLines
  } else {
    $stat = & git -C $root diff --numstat HEAD -- AGENTS.md 2>$null
    if ($LASTEXITCODE -eq 0 -and $stat) {
      $parts = ("$stat".Trim() -split '\s+')
      if ($parts.Count -ge 2 -and $parts[0] -match '^\d+$' -and $parts[1] -match '^\d+$') {
        $net = [int]$parts[0] - [int]$parts[1]
      }
    }
  }
  if ($net -gt 30) {
    Add-Problem ("AGENTS.md：相对 HEAD 净增 +{0} 行（上限 30）——该进 docs/ 而不是规则手册" -f $net)
  } else {
    Write-Host ("  · AGENTS.md 相对 HEAD 净增 " + $net + " 行") -ForegroundColor DarkGray
  }
}

# ── 5. 脱敏（全仓库扫描，排除 .git / node_modules / test/out） ──────
$secretRes = @('sk-[A-Za-z0-9]{20,}', 'AKIA[0-9A-Z]{16}', 'ghp_[A-Za-z0-9]{30,}')
$skipDirs = @('.git', 'node_modules')

function Get-ScanFiles([string]$dir) {
  $out = @()
  foreach ($f in @(Get-ChildItem -LiteralPath $dir -File -Force)) { $out += $f }
  foreach ($d in @(Get-ChildItem -LiteralPath $dir -Directory -Force)) {
    if ($skipDirs -contains $d.Name) { continue }
    if ($d.FullName -ieq (Join-Path $root 'test\out')) { continue }
    $out += Get-ScanFiles $d.FullName
  }
  return $out
}

$allFiles = @(Get-ScanFiles $root)
$scanned = 0
foreach ($f in $allFiles) {
  if ($f.Length -gt 4 * 1024 * 1024) { continue }
  $bytes = [IO.File]::ReadAllBytes($f.FullName)
  $isBinary = $false
  $limit = [Math]::Min($bytes.Length, 8192)
  for ($i = 0; $i -lt $limit; $i++) {
    if ($bytes[$i] -eq 0) { $isBinary = $true; break }
  }
  if ($isBinary) { continue }
  $scanned++
  $text = [Text.Encoding]::UTF8.GetString($bytes)
  $lines = $text -split "\r\n|\r|\n"
  for ($i = 0; $i -lt $lines.Count; $i++) {
    foreach ($re in $secretRes) {
      if ($lines[$i] -match $re) {
        $hit = [regex]::Match($lines[$i], $re).Value
        $shown = $hit
        if ($hit.Length -gt 12) { $shown = $hit.Substring(0, 6) + '…' + $hit.Substring($hit.Length - 4) }
        Add-Problem ('{0}:{1}: 疑似密钥（{2}）——立刻轮换并删除明文' -f (Get-Rel $f.FullName), ($i + 1), $shown)
      }
    }
  }
}
Write-Host ("  · 脱敏扫描：{0} 个文本文件" -f $scanned) -ForegroundColor DarkGray

# ── 结论 ─────────────────────────────────────────────────────────────
if ($problems.Count -gt 0) {
  Write-Host ''
  Write-Host ("✗ doc-gate 失败：" + $problems.Count + " 处") -ForegroundColor Red
  foreach ($p in $problems) { Write-Host ('  ✗ ' + $p) -ForegroundColor Red }
  exit 1
}
Write-Host '✓ doc-gate 通过' -ForegroundColor Green
exit 0
