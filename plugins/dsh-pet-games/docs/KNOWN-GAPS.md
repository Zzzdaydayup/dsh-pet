# KNOWN-GAPS.md —— 已知缺口登记簿（只许减，不许增）

> `test/run.ps1` 里的 `GAP` 行 = SPEC 里要求了、但当前实现还没做到的事。
> 它**单独计数**，不让整套测试变红（否则修 A 的时候 B 的洞会把一切都染红，人就会习惯性忽略红色）。
>
> 代价是：不登记就等于偷偷放宽标准。所以规矩是——
>
> 1. 任何 `GAP` 必须在这里有一条登记（id + 现象 + 证据 + 移除条件）。
> 2. 某条 `GAP` 变成 `PASS` 时，必须**在同一个提交里**删掉这里的登记。
> 3. **新增 GAP 视为回归**：先证明它是不可修的，否则不许加。

## 当前缺口

（暂无）

## 已关闭

### GAP-1 · SPEC-A3 菜单点击后服务端收不到事件 —— 2026-11-27 关闭

| 项 | 内容 |
|---|---|
| 不变量 | SPEC-A3：用户点击菜单项后必须立即有可见反馈 |
| 现象 | `POST /dsh-pet-7340/menu/click` 返回 `{"ok":true,"delivered":true}`，但本实例 `debug.clicks.events` 恒为 0；偶发（约 2/4 次）能收到，20ms 级 |
| 实测根因 | 宠物端 `MenuRegistry` 的 waiter 是**服务端对象**，客户端 abort/断连不会摘掉它；`click()` 叫醒全部 waiter，谁先跑完 `poll()` 谁读走标记（读即清空）。进程里残留的**旧模块版本** `pollClicks` 循环（用全局 `fetch` 长轮询、没有 `life` 检查）不停重挂 waiter，长期排在新实例前面 |
| 修法 | ①`pollClicks` 每轮与每次 `await` 后都问 `life.isActive()`；②进程级熔断：当前版本不用 `fetch` 打 `/menu/events`，因此进程内任何 `fetch('/menu/events')` 必属旧代码 → 让它停在永不结算的 Promise 上，再也挂不上 waiter；③`reapMenuWaiters` 强制重注册抢回队首；④改独立短连接（`connection: close`）避免 keep-alive 重发多挂 waiter |
| 结果 | 连点 8 次 8/8 到达（2–5ms）；`run.ps1` 连跑 3 遍 `SPEC-A3 PASS`（20/44/20ms）；`debug.clicks.stolen=0` |
| 证据 | 提交见 `fix(B): 菜单点击被旧模块实例的孤儿 waiter 吃掉`；`/state.debug.clicks.life` 提供 applies/disposes/listeners/pollers 计数 |

## 附：本次审计中**确认不需要修**的一条

SPEC-A1（强制状态不主动做动作）在当前构建上**已满足**，不做 sleep 改造：

- `full`：60 秒 × 300 次采样（每 200ms 读宠物 `anim.data.url`），只出现 `状态-好饱-循环`，**其它片段 0 次**
- `faint`：60 秒 × 300 次采样，只出现 `状态-昏迷-进入 / 状态-昏迷-循环`，**其它片段 0 次**
- 为什么不接宠物原生 `/sleep`（虽然它确实能压制自主动作）：`dsh-pet` 的 `sleepBlocked()` 在睡姿下拒绝
  `/anim`、`/broadcast`、`/menu/click?pet=…`；而"持锁"又会反过来让 `/sleep` 返回 `locked` 且
  `setFrozen(true)` 把画面定格。即**"一直睡"与插件的动作面（喂食/站岗/菜单）在第三方实现里互斥**。
  实测接入 sleep 后 `run.ps1` 5 项红（含 `delivered:false / reason:sleeping`）。
  结论：现状已达标，接入 sleep 是净负收益。
