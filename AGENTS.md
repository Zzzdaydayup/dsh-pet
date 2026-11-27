# AGENTS.md —— 给 AI agent 的安装手册

> 你在一台新电脑上，要把 `dsh-pet-games`（鲨猪桌宠的番茄钟插件）装进 DSH。
> 按本文件从上往下做，**不要跳步**，每步都有验证命令。

## 0. 铁律（读之前先记住）

1. **绝对不要手改** `~/.dsh/profiles/<name>/cordis.patch.yml`（Windows 是 `%USERPROFILE%\.dsh\profiles\<name>\cordis.patch.yml`）。
   曾有人在这里加了一行 `disabled: true` 又被打断，导致整个 DSH Web 起不来。
   任何时候只通过 `dsh plugin` 命令改 profile；唯一例外是 `scripts/reload.ps1` 的 disable/enable 窗口，它必须 `finally` 还原。
2. **不要碰用户存档**：`~/.dsh/dsh-pet/sharkpig-games.json`。卸载/重装插件都不会动它。
   测试/审计/自测一律走 `test/run.ps1`（自带备份+还原+指纹复核）或 `dryRun`；万一怀疑被污染，跑 `test/guard-save.ps1`。
3. 装完必须**重启 `dsh web`** 才会生效（这是 Cordis 插件的加载时机）。
4. 如果 DSH 起不来，先看第 5 节「故障处理」，不要乱删目录。
5. **开工先读 [`docs/SPEC.md`](docs/SPEC.md)**。那页写的是不可协商的不变量（什么算"对"）。
   对话历史会被压缩、会被忘；文件不会。压缩摘要只会留下"代码长什么样"，不会留下"用户要什么"。
6. **`.ps1` 必须是 UTF-8 with BOM**。没有 BOM 时 PowerShell 5.1 按 ANSI 读中文，直接语法错误——
   而且编辑工具保存时会悄悄丢掉 BOM，所以改完任何 `.ps1` 都要补回 BOM（`deploy.ps1` 会检查）。
7. **一个"当前实例"只有一个权威**：`lib/lifecycle.js`。不要新增 `disposed` / 实例门 / 落盘令牌之类的第二套判定。


## 1. 环境探测（先做这个）

```powershell
node -v                 # 需要 >= 22
dsh --version           # 需要能跑
echo $env:DSH_HOME      # 留空则默认 %USERPROFILE%\.dsh
dsh --profile web --dump-config | Select-String "dsh-pet"   # 看已装了什么
```

判定：
- 没有 `dsh` → 先装 DSH（询问用户），不要继续。
- `dsh-pet` 没装 → 第 2 步要先装它（它是桌宠本体，本插件只驱动它）。

## 2. 安装

### 方案 A（推荐，目标机不 clone，直接从 GitHub 装）

```powershell
dsh plugin --profile web add dsh-pet                       # 若已装可跳过
dsh plugin --profile web add github:<owner>/dsh-pet-games   # 换成实际仓库地址
```

### 方案 B（本机开发：已经 clone 过）

```powershell
dsh plugin --profile web add file:<clone 的绝对路径>         # 例：file:D:/pet/dsh-pet-games
```

仓库里有一键脚本，等价于上面两步：

```powershell
powershell -File scripts/install.ps1 -Source github -Repo <owner>/dsh-pet-games
# 或： powershell -File scripts/install.ps1 -Source file
```

macOS / Linux：`bash scripts/install.sh --source github --repo <owner>/dsh-pet-games`

## 3. 重启并验证（三条硬指标）

```powershell
# 3.1 配置里能看到插件
dsh --profile web --dump-config | Select-String "dsh-pet-games"

# 3.2 重启 dsh web（由用户在前面那个终端 Ctrl+C 后重新运行，或另开终端）
dsh web

# 3.3 接口活着
curl.exe -s http://127.0.0.1:3080/sharkpig-games/state
# 期望：一段 JSON，包含 "phase":"idle" 和 "catalog"
```

三条都过 = 装好了。

**3.4 界面验证（需要用户动手）**：刷新 DSH 页面，右键点小猪，应出现三项：
`🍅 番茄钟 / 🍖 猪猪食堂 / 🔔 勿扰：关`。

## 4. 改代码后怎么验证（三层，缺一层等于没测）

```powershell
# ① 开任务：声明这一轮做什么、只许动哪些文件（越界会判红）
powershell -File scripts/task.ps1 -Start -Objective "修 N38 点击被吞" -Files lib/index.js -Spec SPEC-A4

# ② 部署：语法门禁 → 覆盖前快照 → 重载 → 校验线上 self-report 的源码 hash == 仓库 hash
#     任何一步失败自动回滚，线上不会留坏版本
powershell -File scripts/deploy.ps1

# ③ 回归
powershell -File test\run.ps1
```

- **别再只靠 `run.ps1 -Reload`**：它只能证明"某个版本"通过。现在 `run.ps1` 会读回
  `/state.debug.build` 与仓库文件 hash 比对，不一致直接判红（`构建不自证`）。
  历史事故的根源就是"改了代码，测的是内存里旧的那份，报绿"——这条断言把它堵死。
- 期望输出：`断言通过 111 项` + `宿主断言通过 110 项` + `===== 全部通过 =====`，
  并且开头有 `PASS 构建自证通过：index=… client=…` 和 `PASS 单实例权威：active id=…`。
- 需要本机有 Chrome；可用 `CHROME_PATH` 指定。
- 改的是"某个 bug"时走 `scripts/fix.ps1`：强制「一个假设 + 一个文件」，验证失败**自动回退**，
  并把文件还原到开修前的字节。细则见 [`docs/BUGFIX.md`](docs/BUGFIX.md)。
- 收尾：`scripts/task.ps1 -Check`（确认都在范围内）→ `scripts/task.ps1 -Close`。
- 提交前会自动跑 `scripts/precommit.ps1`（BOM / doc-gate / ESM 语法 / 任务范围）；
  `.git/hooks/pre-commit` 会拦下不达标的提交，别用 `--no-verify` 绕过。


## 5. 故障处理

| 症状 | 处理 |
|---|---|
| `dsh web` 起不来 | 先看 `~/.dsh/profiles/web/cordis.patch.yml` 是否被改坏；若有 `.bak`，直接覆盖回去：`Copy-Item cordis.patch.yml.bak cordis.patch.yml -Force` |
| 插件菜单不出现 | `dsh --profile web --dump-config` 里没有 `dsh-pet-games` → 重跑第 2 步 |
| `/sharkpig-games/state` 404 | 插件没加载：确认 profile 的 `dsh.profile.bundles` 含 `dsh-pet-games`，然后重启 |
| 405 / 接口报错 | 插件刚重载还没注册完，等 5–10 秒再试（`run.ps1` 已内置 30 秒轮询） |
| 面板打不开但接口正常 | 浏览器缓存：刷新页面（客户端脚本由 DSH 动态提供） |
| 存档疑似损坏 | 插件会自己备份成 `*.corrupt-<时间戳>` 并从 `.lastgood` 回滚；不要手工删存档 |

## 6. 卸载

```powershell
dsh plugin --profile web remove dsh-pet-games
# 重启 dsh web
```

存档保留，重新装回来数据还在。

## 7. 仓库里各目录的作用

| 路径 | 作用 |
|---|---|
| `docs/SPEC.md` | **不可协商的不变量**（什么算"对"）——开工先读这页 |
| `docs/BUGFIX.md` | 修 bug 的纪律：一个假设、一个文件、失败回退 |
| `lib/index.js` | 宿主半侧（路由、计时、状态机、宠物桥接） |
| `lib/lifecycle.js` | 唯一的「当前实例」权威（所有门都问它） |
| `lib/mood.js` | 心情/阈值/回滞/强制状态/碎碎念门禁（纯函数） |
| `lib/client.js` | 浏览器半侧（面板 UI、样式、交互） |
| `assets/food/*.png` | 12 种食材插图（由宿主 `/pic/` 提供） |
| `cordis.patch.yml` | bundle patch：把插件挂进配置树 |
| `test/run.ps1` | 回归：前端真机 harness + 宿主 API + 构建自证 |
| `test/load-plugin.mjs` | 模块加载自检：桩 ctx 真跑一次 `apply()`（`node --check` 验不出的引用错误） |
| `test/guard-save.ps1` | 存档守卫：判定/修复被测试污染的存档 |
| `test/harness/` | 无头 Chrome 跑的测试页（含 React UMD） |
| `scripts/task.ps1` | 任务闸门：目标 + 允许改动的文件清单 |
| `scripts/fix.ps1` | 修 bug：单假设 + 单文件 + 失败自动回退 |
| `scripts/deploy.ps1` | 部署：语法门禁 + 快照 + 重载 + 构建 hash 自证 + 失败回滚 |
| `scripts/install.ps1` | 一键安装（含自动装 git 钩子） |
| `scripts/install-hooks.ps1` | 安装 `.git/hooks/pre-commit`（钩子不进版本库，clone 后必跑一次） |
| `scripts/precommit.ps1` | 提交前门禁：BOM / doc-gate / ESM 语法 / 任务范围 |
| `scripts/doc-gate.ps1` | neat-freak 机械子集：文档尺寸、相对时间词、路径真实性、反膨胀、脱敏 |
| `scripts/hooks/pre-commit` | 钩子权威副本（进版本库，由 install-hooks 安装到 `.git/hooks/`） |
| `CHANGELOG-optimization.md` | 逐轮改动记录 |
