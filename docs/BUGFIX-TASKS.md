# BUGFIX-TASKS.md —— 四个待修问题的作业书（审计后的准确版）

> 源自 `D:\pet\1126_bugfix.txt`（上一轮 agent 的总结）。原文有 5 处事实错误、3 处已过时的
> 建议，其中两条**照做会违反 `docs/SPEC.md` 的不变量**。本文件是审计后的版本，以本文件为准。
>
> 审计时间：2026-11-27。审计方法：逐条到源码/接口/实测里核对，不采信任何"我记得"。

---

## 0. 环境（已核对）

| 项 | 路径 |
|---|---|
| 仓库（要改的） | `D:\pet\dsh-pet-games` |
| 运行时副本（部署目标，**不要手改**） | `C:\Users\Administrator\.dsh\profiles\web\node_modules\dsh-pet-games\lib` |
| 桌宠本体（第三方，只读） | `C:\Users\Administrator\.dsh\profiles\web\node_modules\dsh-pet\lib` |
| 宠物素材 | `C:\Users\Administrator\.dsh\dsh-pet\pet\鲨猪-animation\` |
| 表情包 | `C:\Users\Administrator\.dsh\dsh-pet\pet\鲨猪-memes\` |
| 宠物配置 | `C:\Users\Administrator\.dsh\dsh-pet\pet\鲨猪-config.jsonc` |
| 用户存档（**绝对不要手工改**） | `C:\Users\Administrator\.dsh\dsh-pet\sharkpig-games.json` |
| 宠物实例 id | `sharkpig1` |

- 服务：`http://127.0.0.1:3080`；插件前缀 `/sharkpig-games`；宠物前缀 `/dsh-pet-7340`
- 代码结构（**原文写的"index.js 约 2800 行"已过时**）：`lib/index.js`（宿主主体）、
  `lib/lifecycle.js`（唯一实例权威）、`lib/mood.js`（心情/阈值/强制状态常量）、`lib/client.js`（浏览器侧）

## 1. 必须遵守的流程（原文没有，这一节是新增的）

```powershell
# ① 开任务：声明目标 + 只许改哪些文件
powershell -File scripts\task.ps1 -Start -Objective "修 B：点击被僵尸实例吃掉" -Files lib/index.js -Spec SPEC-A3
# ② 改完部署（语法门禁 + 构建 hash 自证 + 健康检查 + 失败自动回滚）
powershell -File scripts\deploy.ps1
# ③ 回归（前端 106 + 宿主 107 + SPEC 三条；允许 docs/KNOWN-GAPS.md 里登记过的 GAP）
powershell -File test\run.ps1
# ④ 收尾
powershell -File scripts\task.ps1 -Check
powershell -File scripts\task.ps1 -Close
```

- **一次只改一处**：`scripts/fix.ps1` 强制"一个假设 + 一个文件"，验证失败自动把文件还原到开修前的字节。
- **提交前**会自动跑 `scripts/precommit.ps1`（BOM / doc-gate / ESM 语法 / 任务范围），不要用 `--no-verify`。
- 回归里若某条 `GAP` 变成 `PASS`，**必须在同一个提交里删掉 `docs/KNOWN-GAPS.md` 的对应登记**。
- **禁止** `POST /sharkpig-games/reset`（历史上把用户 148 份食材清成 1 份）。要造数值用 `/grant`。
- **禁止**手改 `~/.dsh/profiles/web/cordis.patch.yml`。
- 测试一律走 `test/run.ps1`（自带存档备份 + 还原 + 指纹复核）；怀疑被污染跑 `test/guard-save.ps1`。

## 2. 对原文的事实更正（重要）

| # | 原文说法 | 实际（已核对） |
|---|---|---|
| 1 | 修 B 要恢复 `instanceActiveHook()` 做存活判定 | **已过时且违规**。该机制已被删除，现在只有一个权威：`lib/lifecycle.js`。用 `life.isActive()`（`SPEC-C1` 禁止第二套判定） |
| 2 | 回归期望"前端 106 + 宿主 105" | 现在是 **106 + 107**，另加 3 条 SPEC 断言（A1/A3/A6）。A3 目前是已登记 GAP |
| 3 | `debug.pose` 能看姿态状态 | `/state` 的 `debug` 里**没有** `pose` 了。真实字段是 `debug.moodAnim.{phase,code,lastClip,enters,loops}` |
| 4 | 加锁（`/lock`）能压制动作用过，只是"画面定格" | 结论对，但原因要写清：`setFrozen(true)` = `frontVideo().pause()`，所以画面停死；**正确压制是宠物原生 sleep** |
| 5 | 部署后必须重启 `dsh web` 才能清旧实例 | 修复 B 的根因后**不再需要**。当前僵尸能存活，是因为 `pollClicks` 的 `while` 循环内部没有再检查实例存活（见 B） |

## 3. 逐条任务

### A. 强制状态（好饱/昏迷）必须"一直躺着睡"，不主动做动作

**根因（已核对）**：宠物端有自己的自主动作调度器（`dsh-pet/lib/client.js` L1152 `rollKind`），
插件投什么动画它不管。但宠物端已有原生睡觉模式，且**睡觉时不会跑自主动作**：

- `dsh-pet/lib/client.js` L9300：`if (!hostInstruction && deps.sleeping?.() === true && deps.locked?.() !== true && !isSleepAllowedAction(leaf))` → 睡姿期间自主动作被跳过
- 宿主 `handleSleepRoutes`（`dsh-pet/lib/index.js`）：`rest === "sleep"` → `sleep.enter(petId, names)`；
  `rest === "wake"` → `sleep.wake(petId)`

**接口事实（已核对，照这个写）**：

```
POST /dsh-pet-7340/sleep?pet=sharkpig1
  成功 → { ok:true, sleeping:true, changed, start, loop, end }
  失败 → reason: "locked"（被锁占用）/ "no-sleep-animations"（配置里没有 animations.sleep）
POST /dsh-pet-7340/wake?pet=sharkpig1
  → { ok:true, sleeping:false, changed }
```

**关键约束（原文只说了一半）**：

1. **有锁时不能睡**：`if (lock.locked(who.petId)) return failResult("locked", ...)`。
   番茄钟专注期间插件持有 `sharkpig-pomodoro` 锁 → 此时调 `/sleep` 会失败。
   **必须**设计好优先级：专注（站岗）优先于强制状态睡眠；专注结束后再送回去睡。
2. **`animations.sleep` 是多套随机挑一套**：`pickSleepNames()` 用 `Math.random()` 从 `usable` 里挑。
   所以要区分"好饱"和"昏迷"，**不能**同时配两套——必须写配置时只保留当前状态的那一套：
   备份 → 原子写（tmp + rename）→ 调 `/sleep` → 失败则还原配置。
   **写配置之前先备份**（原文那条"备份写在修改之后"的坑）。
3. `sleep` 段形状：`{ "sleep": [ { "start": ["状态-好饱-进入"], "loop": ["状态-好饱-循环"], "end": ["状态-好饱-退出"] } ] }`
   （`start/loop/end` 都是字符串数组，各挑一个）
4. 用户点击宠物 / 从菜单选动作时，宠物端会自动 `sleep.wake(petId)`（`dsh-pet/lib/index.js` L4831）；
   用户动作播完后插件要把它**送回睡**。

**改法（建议，最终由实现者判断）**：
- `lib/index.js` 的强制状态引擎（`moodAnim`）进入 full/faint 时：按当前状态准备单套 sleep 配置 → `/sleep`；
  退出时 `/wake`。失败（`locked`）就记日志并保持现状，不要死循环重试。
- 专注开始时 `/wake`（否则会一直睡），专注结束若仍在强制状态则重新 `/sleep`。
- 保留现有重投逻辑作为**兜底**（sleep 失败时仍然能看到状态动画），但不要两条路径同时抢。

**验收（必须有数字）**：
- 进入 full 后连续采样 **60 秒**、每 200ms 读一次宠物 `anim.data.url`：只允许出现
  `状态-好饱-进入/循环/退出`，**其它片段计数必须为 0**。
- 同样测 faint 60 秒，0 次其它片段。
- `run.ps1` 的 `SPEC-A1` 必须从 GAP/PASS 状态变成 **PASS**（12s/20s 版本只是门槛，60s 是正式验收）。
- 专注期间（持锁）不得因 sleep 失败而报错刷屏：`/state.debug.lastTickError` 必须为 null。

### B. 菜单「🐷 猪猪食堂」点了没反应 / 要 6 秒才开

**根因（已核对并复现）**：宠物端 `MenuRegistry.assert.poll(owner, waitMs)` 是"谁先轮询谁拿到，
返回即清空"。插件被热重载后，**旧实例的 `pollClicks` 长轮询仍停泊在服务端**，点击被它消费掉，
新实例永远收不到。

实测证据（2026-11-27）：

```
GET /state → debug.clicks = { polls: 83, events: 0, running: true }
POST /dsh-pet-7340/menu/click → {"ok":true,"delivered":true}
之后 4 秒内 debug.clicks.events 一直是 0，openAt 不变
```

也就是说：点击确实被投递了，但**没送到当前实例**。

**代码位置（已核对）**：`lib/index.js` 的 `pollClicks`，函数体开头有一次 `if (!alive()) return;`，
但 `while (!ac.signal.aborted)` 循环**内部**没有再检查。被杀掉的实例只要 abort 没生效，就会一直停泊。

**改法**：
1. `pollClicks` 每一轮（尤其是每次 `await fetch` 之后）都检查 `life.isActive()`，不活跃就 `return`
   （**用 `life`，不要恢复旧的 `instanceActiveHook`——那是被 SPEC-C1 禁止的第二套判定**）。
2. 客户端 `lib/client.js` L1105：面板收起时轮询间隔 `2500ms`。改成 ~800ms；并且**面板一打开立刻强刷一次**
   `/state`（否则新面板拿到旧快照，按钮 `disabled` 判成不可点，用户看着像"点了没反应"）。

**验收**：
- `run.ps1` 里 `SPEC-A3` 从 `GAP` 变成 `PASS SPEC-A3 菜单点击 → 面板请求 Nms`，且 **N ≤ 800**。
- 连续点 5 次不同菜单项，5 次都到达（`debug.clicks.events` 每次 +1）。
- **不需要重启 `dsh web`**：部署并重载后，旧实例应在 ≤ 1 个轮询周期内自行退出。
  如果做不到，说明第 1 条没改对。

### C. 喂食成功后应关闭食物详情，回到列表

**代码位置（已核对）**：`lib/client.js`
- L2031 `const res = await act('/feed', { key: k, mode: 'direct' });`
- L3079 `const res = await act('/feed', { key: selected, mode: 'direct' });`
- 已有 `setSelected(null)` 在 L1629 / L2772，说明模式存在。

**改法**：`/feed` 成功（`res.ok`）后立刻 `setSelected(null)`，回到列表页。
失败要保持详情页并显示原因（不要"关掉+静默失败"）。

**验收**：harness 前端断言里加一条：模拟点开某食物 → 点「喂给它」→ `/feed` 返回 ok →
`selected === null`。并在 `run.ps1` 前端部分出现对应 `PASS`。

### D. 点「放桌上」应立即关闭食堂面板

**根因（已核对）**：`lib/client.js` L950 `useEffect(() => { setPlacing(false); }, [selected, which]);`
——关面板会让 `which` 变 null，投放态被自己取消，表现成"必须放完才关"。

**改法**：依赖改成 `[selected]`（原文结论正确）。关闭面板时同时给出提示文案
「点桌面任意位置放下食物（Esc 取消）」。

**验收**：harness 断言：点「放桌上」后同一拍 `which === null && placing === true`。

### E. （附带）表情包配图灰色脏污

**注意**：原文说"12 张、10 张有灰块"，两个数字自相矛盾。**以实测为准**：
`C:\Users\Administrator\.dsh\dsh-pet\pet\鲨猪-memes\` 下 10 张 png，逐张判灰块连通域。

**约束**：
- 先备份到 `D:\pet\_memes-backup-orig\`（该目录目前是**空的**，备份动作必须先于修改）。
- 从权威副本 `D:\pet\dsh-pet-fork\dsh-pet\assets\pets\鲨猪\鲨猪-memes\` 取原图。
- 判据：中性灰（饱和度 ≈3、亮度 165~185）连通块、15~900 像素、外圈 60% 以上是皮肤色。
- 用周围皮肤色中位数填充 + 1px 羽化。
- 修完输出 3 张「改前/改后」对照图（`D:\pet\shots\` 已清理，请放
  `D:\pet\dsh-pet-games\test\out\memes-before-after\`），并给每张图的"灰块像素数 前→后"。

**验收**：修复后重跑检测脚本，10 张的灰块计数全部为 0；原图像素除灰块区域外零改动（逐像素 diff 统计）。

## 4. 交付要求

1. **每个问题一个提交**，commit message 写「改了什么 / 实测数字」。
2. 每个问题都要给**前后对比的数字**，不接受"感觉好了"。
3. 每个问题收尾时必须：`deploy.ps1` 通过 + `run.ps1` 全绿（含对应断言）+ 存档指纹前后一致。
4. 修不了就**如实说卡在哪一跳**，不要用"加个悬浮按钮绕过去"（用户明确拒绝过）。
5. 改完要告诉用户：是否需要重启 `dsh web`、是否需要 Ctrl+Shift+R 强刷，以及为什么。
