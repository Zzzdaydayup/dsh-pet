# AGENTS.md —— 给 AI agent 的安装手册

> 你在一台新电脑上，要把 `dsh-pet-games`（鲨猪桌宠的番茄钟插件）装进 DSH。
> 按本文件从上往下做，**不要跳步**，每步都有验证命令。

## 0. 铁律（读之前先记住）

1. **绝对不要手改** `~/.dsh/profiles/<name>/cordis.patch.yml`（Windows 是 `%USERPROFILE%\.dsh\profiles\<name>\cordis.patch.yml`）。
   曾有人在这里加了一行 `disabled: true` 又被打断，导致整个 DSH Web 起不来。
   任何时候只通过 `dsh plugin` 命令改 profile。
2. **不要碰用户存档**：`~/.dsh/dsh-pet/sharkpig-games.json`。卸载/重装插件都不会动它。
3. 装完必须**重启 `dsh web`** 才会生效（这是 Cordis 插件的加载时机）。
4. 如果 DSH 起不来，先看第 5 节「故障处理」，不要乱删目录。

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

## 4. 改代码后怎么验证

```powershell
powershell -File test/run.ps1 -Reload
```

- **必须带 `-Reload`**：不带的话宿主段测的是「内存里已加载的旧代码」，改了 `lib/index.js` 也测不出来（这个坑踩过）。
- 期望输出：`断言通过 71 项` + 宿主 22 项 + `===== 全部通过 =====`。
- 需要本机有 Chrome；可用 `CHROME_PATH` 指定。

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
| `lib/index.js` | 宿主半侧（路由、计时、状态机、存档） |
| `lib/client.js` | 浏览器半侧（面板 UI、样式、交互） |
| `assets/food/*.png` | 12 种食材插图（由宿主 `/pic/` 提供） |
| `cordis.patch.yml` | bundle patch：把插件挂进配置树 |
| `test/run.ps1` | 回归：前端真机 harness + 宿主 API |
| `test/harness/` | 无头 Chrome 跑的测试页（含 React UMD） |
| `scripts/install.ps1` | 一键安装 |
| `CHANGELOG-optimization.md` | 逐轮改动记录 |
