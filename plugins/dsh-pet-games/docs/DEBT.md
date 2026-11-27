# DEBT.md —— 已知技术债（已确认但本轮不修）

> 与 `KNOWN-GAPS.md` 的区别：
> · **KNOWN-GAPS** = SPEC 要求了、测试能判出来、但还没做到（会被 `run.ps1` 以 `GAP` 行点名）
> · **DEBT** = 已确认存在、但既不影响不变量、也没有断言在盯的事（死代码、可维护性、覆盖空洞）
>
> 增删都要写理由。修掉一条就删一条。

## A. 死代码 / 无用符号（2026-11-27 已清理）

以下全部删除，`lib/index.js` 从 2614 行降到 2304 行：

| 项 | 处置 |
|---|---|
| `moodWatchdog()`（79 行，从未被启动） | 删 |
| `moodLog` / `logMood()`（只写不读） | 删（`/state` 读的是另一份 `moodLogRing`） |
| `moodAnim.waitIdle` / `exitPending`（从未被置真） | 删字段与复位 |
| 未使用的 import：`MOOD_CODES` / `MOOD_HOLD_MS` / `MOOD_ENTER` / `MOOD_EXIT` / `MUTTER_QUIET_FROM` / `MUTTER_QUIET_TO` | 删 |
| `LEGACY_OWNERS` / `SLIDE_ANIM` / `NEW_ANIM_READY` / `ANIM_EAT` / `ANIM_DRINK` / `LOCK_ID` / `mmss` | 删 |

**过程中踩的坑（值得记）**：批量删 import 用的正则 `[\s\S]*?` 从第一个 `import {` 起匹配，
跨块吞掉了 `node:fs` / `node:http` / `meal.js` / `save.js` / `pose.js` / `Lifecycle` 的导入。
`node --check` 全绿、`deploy.ps1` 的语法门禁也全绿，但插件在 DSH 里激活失败（`/state` 404）。
于是补了 `test/load-plugin.mjs`：桩 ctx 真跑一次 `apply()`，秒级暴露这类错误，已接进
`precommit.ps1` 与 `run.ps1`。**教训：正则做批量改动必须锚定唯一边界，改完必须"真加载"一次。**

## B. 未覆盖的接口（有路由，无断言）

| 路由 | 现状 |
|---|---|
| `POST /mood/resync` | 前端拖拽结束时调用；`run.ps1` 没有任何断言碰它。历史上它曾引用未定义的 `playMoodClip`（已修） |
| `POST /mood/say` | 强制状态下点击回应；同样无断言 |
| `POST /broadcast` 相关 | 只在宠物端，插件侧无覆盖 |
| `GET /backup/list`、`POST /backup/save|restore` | 存在且可用，但回归不验证"备份能还原" |

建议：给 `/backup/save` + `/backup/restore` 加一条往返断言（这是数据安全路径，优先级最高）。

## C. 结构

| 项 | 说明 |
|---|---|
| ~~姿态状态机在 `lib/index.js`~~ | **2026-11-27 已完成**：先抽 `lib/pet.js`（241 行，宠物 HTTP 桥接 + `petId/lockHandle/lastLockRenew/moodHoldLocked/petSettings/lastPetError`），再抽 `lib/pose.js`（485 行，`pose*` 全家 + `moodAnim` 仲裁 + `moodCfg/moodLogRing/lastPoseFail/moodWakeTimer`）。`lib/index.js` 2517 → 1990 行。`moodHoldLocked` 的双向读写改成 `pet.setHoldLocked()/isHoldLocked()`（ESM 的 live binding 只读，直接赋值会抛 TypeError）。剩下的编排层（`persist/P/moodView/syncMenu/reapMenuWaiters/menuTimer/pollClicks` + `/state` 快照装配）留在 index：它们是 pet/pose 的调用方，反向 import 会成循环依赖或第二份可变状态 |
| ~~`lib/client.js` 3214 行单文件~~ | **2026-11-27 已改为「parts 源码 → 拼接产物」**。宿主只加载 `lib/client.js` 一个文件，且本仓库无构建工具链，所以做的是**片段式拆分**（不是 ESM 模块）：源码在 `lib/client/parts/`，10 个片段按文件名序**逐字节**拼成 `lib/client.js`（产物 3214 行，与拆分前字节完全一致，`git diff` 为空可自证）。拼接器 `scripts/build-client.mjs`：默认生成，`--check` 只校验不写。`deploy.ps1` 在语法门禁之前先跑生成（每次部署都从 parts 出产物）；`precommit.ps1` 用 `--check` 拦"手改产物"造成的漂移。片段划分：`00-header`（文件头注释）/ `10-boot`（`API`/`PANEL_W`/最后交互宠物指针）/ `20-build-core`（`fmt`/`clamp`/`foodPic`/`foodImg`/`findPetRect`/`createChime`）/ `30-css`（`PANEL_CSS` 746 行 + `ensurePanelCss`）/ `40-icons`（`ICON_PATHS` + `Ico`）/ `50-panels-core`（`Panels` 的 67 次 hook 调用、轮询与自愈、`act`/`spinWheel`、定位与 UI 构件）/ `60-pomodoro`（番茄钟分支 168 行）/ `70-sprites`（像素 SVG 群 583 行，只依赖 `h`）/ `80-canteen`（食堂分支 420 行）/ `90-tail`（`PanelBoundary` + `apply` + loader）。**逻辑上仍然是一份 IIFE**：`Panels()` 单函数 2213 行，番茄钟分支/食堂分支分别用到 23 / 77 个 `Panels` 局部（含 6 / 11 个 setter），而 hooks 顺序本身就是不变量——真拆成独立组件要重排 hook 并给每个分支开 props 白名单，收益抵不过风险，故只做物理拆分 |
| 片段拆分只降"编辑面"，不降"运行期复杂度" | `lib/client.js` 是生成物，行数恒为 3214（= parts 之和）。想真正减少行数只能做**行为等价的压缩/去重**（如合并 `70-sprites` 里重复的 `put()`、把三段 `<svg>` 模板数据化），那类改动不是逐字节等价，必须单独一轮、逐块用 `run.ps1` 的 111 项前端断言兜底 |
| 函数体内"引用未定义标识符"只有跑到才暴露 | `node --check` 与 `load-plugin.mjs` 都抓不到（前者只验语法，后者只跑 `apply()` 的模块级与注册路径）。已实测两次：`port` 被当成闭包变量搬进模块 → 长轮询每轮抛 `ReferenceError` 被 catch 吞掉，只有 `SPEC-A3` 抓到；`playMoodClip` 在 `/mood/resync` 里未定义。**建议**：给 `/mood/resync`、`/mood/say` 各补一条断言（见 B 节） |
| `lib/index.js.mybroken.bak` | 2026-11-19 留下的坏版本副本（70 KB），已被 `.gitignore` 忽略、不在版本库、也没有任何代码引用 → **已删除**（2026-11-27） |

## D. 环境/运行时事实（写下来省得下次再踩）

1. **热重载会留下旧模块的闭包**：`reload.ps1` 让插件重新 import，但旧模块里正在跑的循环（比如旧 `pollClicks`）不会自动停。这就是"菜单点击偶发丢失"的真因，现由 `pollClicks` 的 `life.isActive()` 每轮检查 + 进程级熔断兜住。
2. **客户端脚本必须页面硬刷新**：`dsh web` 分发的是启动时打包的 bundle，重载插件 / 重启服务都只换了磁盘文件，浏览器要 `Ctrl+Shift+R` 才会拿到新的。
3. **构建自证的两种语义**：`debug.build.index` 是"模块加载那一刻的字节"（证明内存里跑的宿主代码），`debug.build.client` 是"当前会下发给浏览器的字节"（请求时按 mtime 缓存计算）。两者故意不同，不要"统一"成一种。
4. **宠物端 `sleep` 与插件动作面互斥**：睡姿下 `dsh-pet` 会拒绝 `/anim`、`/broadcast`、`/menu/click?pet=…`；而持锁又让 `/sleep` 返回 `locked`、`setFrozen(true)` 还会冻结画面。所以不要试图用 sleep 压制"自主动作"，详见 `KNOWN-GAPS.md` 附录。
