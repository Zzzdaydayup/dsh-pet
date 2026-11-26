# DEBT.md —— 已知技术债（已确认但本轮不修）

> 与 `KNOWN-GAPS.md` 的区别：
> · **KNOWN-GAPS** = SPEC 要求了、测试能判出来、但还没做到（会被 `run.ps1` 以 `GAP` 行点名）
> · **DEBT** = 已确认存在、但既不影响不变量、也没有断言在盯的事（死代码、可维护性、覆盖空洞）
>
> 增删都要写理由。修掉一条就删一条。

## A. 死代码 / 无用符号（`lib/index.js`）

| 项 | 证据 | 建议 |
|---|---|---|
| `moodWatchdog()` | 定义在文件里，**没有任何启动点**（无 `setTimeout(moodWatchdog)` 之外的自举） | 删；或如果还需要它，先补一个启动点与断言 |
| `moodLog` / `logMood()` | 只写不读（`/state` 里读的是 `moodLogRing`，另一个数组） | 删其中一个，保留真正被读的那份 |
| `moodAnim.waitIdle` / `exitPending` | 只在 `snapshot` 里被读取，**从未被赋值** | 删字段；否则 `/state` 永远给出 undefined |
| `MOOD_HOLD_MS` / `MOOD_ENTER` / `MOOD_EXIT` / `MOOD_CODES` 的 import | `sanitizeFields` 搬去 `save.js` 后，index.js 里已不再使用 | 删 import（`node --check` 不报未使用 import，所以容易一直留着） |
| `LEGACY_OWNERS` / `SLIDE_ANIM` / `NEW_ANIM_READY` / `ANIM_EAT` / `ANIM_DRINK` / `LOCK_ID` / `mmss` | 全文只出现 1 次（就是定义行） | 删 |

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
| 姿态状态机仍在 `lib/index.js` | 约 294 行，依赖 apply 作用域 11 份可变状态（`port`/`moodAnim`/`lockHandle`/`moodHoldLocked`/`lastPoseFail`/`moodLogRing`/`P()`/`nowMs`/`lastLockRenew`/`actionBusy`/`moodWakeTimer`），且宠物桥接层反过来读锁状态 → 直接抽 `pose.js` 会循环依赖。**正确顺序**：先抽宠物桥接模块（计划名 `pet.js`，与现在同目录），再 `createPoseEngine({ pet, life, now, log })`。每步单独 deploy+run |
| `lib/client.js` 3095 行单文件 | 与 index.js 同样的病。拆分顺序建议：`client/api.js`（fetch 与 setState）→ `client/panels.js`（食堂/番茄钟/图鉴 UI）→ `client/index.js`（装配）。注意 harness 断言直接吃 `client.js`，拆之前先给 harness 加"模块装配"入口 |
| `lib/index.js.mybroken.bak` | 2026-11-19 留下的坏版本副本（70 KB），已被 `.gitignore` 忽略、不在版本库、也没有任何代码引用 → **已删除**（2026-11-27） |

## D. 环境/运行时事实（写下来省得下次再踩）

1. **热重载会留下旧模块的闭包**：`reload.ps1` 让插件重新 import，但旧模块里正在跑的循环（比如旧 `pollClicks`）不会自动停。这就是"菜单点击偶发丢失"的真因，现由 `pollClicks` 的 `life.isActive()` 每轮检查 + 进程级熔断兜住。
2. **客户端脚本必须页面硬刷新**：`dsh web` 分发的是启动时打包的 bundle，重载插件 / 重启服务都只换了磁盘文件，浏览器要 `Ctrl+Shift+R` 才会拿到新的。
3. **构建自证的两种语义**：`debug.build.index` 是"模块加载那一刻的字节"（证明内存里跑的宿主代码），`debug.build.client` 是"当前会下发给浏览器的字节"（请求时按 mtime 缓存计算）。两者故意不同，不要"统一"成一种。
4. **宠物端 `sleep` 与插件动作面互斥**：睡姿下 `dsh-pet` 会拒绝 `/anim`、`/broadcast`、`/menu/click?pet=…`；而持锁又让 `/sleep` 返回 `locked`、`setFrozen(true)` 还会冻结画面。所以不要试图用 sleep 压制"自主动作"，详见 `KNOWN-GAPS.md` 附录。
