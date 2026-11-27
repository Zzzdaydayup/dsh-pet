# 运维手册（自愈 / 部署 / 排障）

> 这套东西存在的唯一目的：**插件出问题时自己能恢复，别让你陪着我调试。**

## 1. 部署（唯一正确的部署方式）

```powershell
powershell -File D:\pet\dsh-pet-games\scripts\deploy.ps1
```

它做五件事：

1. **语法门禁**：把新的 `lib\index.js` 复制成 `.mjs` 跑 `node --check`，**解析不过直接中止**（线上一个字节都不动）
2. **快照当前在跑的版本** → `~\.dsh\dsh-pet\plugin-good\<时间戳>\`（保留最新 5 版，供回滚）
3. 复制 `lib\*.js` 到 profile，并逐文件核对哈希
4. 调用 `scripts\reload.ps1`：重载插件 → 检查 `debug.moodAnim.lastTickError`
5. **健康门禁**：探活 10 次，接口不 200 → **自动回滚到第 2 步的快照**并重新重载

**它不再跑测试**（以前会，那正是“每次部署都冲掉存档”的元凶）。部署期间会写 `watchdog.pause`，让看门狗暂停回滚。

## 2. 看门狗（自动恢复）

| 项目 | 值 |
|---|---|
| 脚本 | `scripts\watchdog.ps1` |
| 自动启动 | 启动文件夹里的 `dsh-pet-games-watchdog.vbs`（开机自动） |
| 日志 | `~\.dsh\dsh-pet\watchdog.log` |
| 单实例 | **命名互斥体** `Global\dsh-pet-games-watchdog`（重复实例启动即退） |
| 必须脱离 DSH | 启动它的父进程应是 `WmiPrvSE.exe`；若父进程是 `node.exe`（DSH 的 subprocess runner），DSH 一死它也跟着死 |

**判定与动作**

| 症状 | 动作 |
|---|---|
| 连续 3 次探活失败（5s 一次）/ 近 2 分钟有 tick 异常 | 回滚到最新 good 版本 → 重载插件 → 再探活（最多 3 次，15/30/60 秒退避） |
| 端口 3080 不监听（dsh web 挂了） | 恢复 good 文件 → `node bin.js web --no-open` 拉起（输出落 `dsh-web.log` / `dsh-web.err.log`）→ 等 90 秒 |
| 已有 dsh 进程在启动中 | 只等端口，不重复拉起 |

**手动重启 DSH（脱离进程树，DSH 作业对象杀不到它）**

```powershell
powershell -File D:\pet\dsh-pet-games\scripts\restart-dsh-detached.ps1 -DelaySec 4
```

**停止看门狗**：任务管理器结束跑 `watchdog.ps1` 的 powershell，或删掉启动文件夹里的 vbs。

## 2.5 排障用的状态字段

`GET /sharkpig-games/state` → `debug.moodAnim`：

| 字段 | 含义 |
|---|---|
| `phase` / `code` | 姿态状态机的相位与当前状态（full/faint） |
| `pose.phaseAt` / `pose.clipAt` | **最后一次相位/片段变更的时间戳**（判断“进入段实播多久”“循环有没有真的播”） |
| `pose.blocked` | 被别人的锁挡住时的 `{by:'lock', since}`（番茄钟站岗期间会出现） |
| `lastPoseFail` | 真正的投递失败（`lock-required` 不算，那是正常让路） |
| `lastPetError` / `lastTickError` | 最后一次宠物 HTTP 失败 / tick 异常 |


## 3. 测试（会改存档，非必要别跑）

```powershell
powershell -File D:\pet\dsh-pet-games\test\run.ps1
```

- 跑前自动备份存档 + 写“进行中”标记，跑后还原并核对指纹
- **若脚本被强杀**：标记留在 `test\out\_test-in-progress.txt`，下次运行会**先自动恢复存档再退出**，不会拿脏存档继续测

## 3.5 节奏体检（动过调度逻辑就跑一次）

```powershell
node D:\pet\dsh-pet-games\scripts\measure-cadence.cjs faint 16
node D:\pet\dsh-pet-games\scripts\measure-cadence.cjs full 18
```

输出：进入/循环/退出各段实播毫秒 + 循环重投间隔（对比素材时长 昏迷 3960 / 好饱 7130）。

**它自己不会漏存档**：开跑 `POST /backup/save` → `try/finally` → `POST /backup/restore`，并接 SIGINT/SIGTERM；还原后回读 `/state` 打印实际值。

**已知设计行为（不是 bug，别当故障修）**

| 现象 | 原因 |
|---|---|
| 喂饱后要等 **最多 30 秒**才退出「好饱」姿态 | `MOOD_HOLD_MS.full = 30_000` 是最短保持期（防抖动）；昏迷是 90 秒 |
| 数值刚变好、徽章还没变 | mood 重算在 tick 里做，且受上面的保持期约束 |
| 专注期间姿态完全不显示 | 站岗优先，姿态 `blocked={by:'lock'}` 让路；放弃后约 10~12 秒回来 |
| 点猪后动作播 10 秒、姿态 11 秒才回来 | 让路预算按片长（点击回应 10.1s）+ 0.6s 余量 |


## 4. 存档

| 路径 | 作用 |
|---|---|
| `~\.dsh\dsh-pet\sharkpig-games.json` | 主存档 |
| `~\.dsh\dsh-pet\backups\` | 自动版本备份（最多 20 份，5 分钟一份） |
| `GET /sharkpig-games/backup/list` | 列备份 |
| `POST /sharkpig-games/backup/restore {name}` | 回滚 |

## 5. 排障速查

| 症状 | 先看 |
|---|---|
| 小猪不动 / 姿态没切 | `GET /sharkpig-games/state` → `debug.moodAnim.phase / deferred / waitIdle / lastTickError` |
| 面板打不开 | 浏览器强刷 `Ctrl+Shift+R`（客户端脚本有缓存） |
| 插件整个没反应 | `watchdog.log` 最后几行；`Get-NetTCPConnection -LocalPort 3080` |
| 怀疑代码坏了 | `plugin-good\<最新>` 里是上一版可用代码，可直接拷回 profile |

## 6. 发布（已上线）

插件当前**已发布**在桌宠框架仓库里，作为子目录：

> https://github.com/Zzzdaydayup/dsh-pet/tree/main/plugins/dsh-pet-games

### 为什么是子目录、而不是独立仓库

目标仓库 `Zzzdaydayup/dsh-pet` 的 `main` 是**框架本体**（`dsh-pet/`、`assets/`、CI 打包脚本等，1333 个文件）。
本仓库是**独立历史**（192+ 提交）。直接 `git push origin main` 会被拒（非快进）；
`--force` 会把框架代码抹掉。正确做法是 **subtree 合并**：合并提交只新增
`plugins/dsh-pet-games/`（84 个文件），**原有 1333 个文件一个不丢**（合并前后逐路径比对已验证）。

### 以后怎么更新（一条命令）

```powershell
# 本仓库先提交干净，然后：
powershell -File scripts/publish.ps1            # 真发布
powershell -File scripts/publish.ps1 -DryRun    # 只合并不推送，先看 diff
```

脚本做的事：维护一个目标仓库的缓存克隆（默认 `D:\pet\.publish\dsh-pet`，可用 `-CloneDir` 改）
→ 复位到 `origin/main` → `git subtree pull --prefix=plugins/dsh-pet-games <本仓库> main`
→ 有变化就 push、没变化就说"无变化"。**本仓库有未提交改动时直接拒绝**（避免把半成品发上去）。

### 环境前提（这台机器已经配好）

- `~/.ssh/config` 里 `github.com` 指定了 `IdentityFile ~/.ssh/id_ed25519_dshpet` 与
  `ProxyCommand "C:/Program Files/Git/mingw64/bin/connect.exe" -H 127.0.0.1:11888 %h %p`。
  原来只写 `connect`（不在 PATH 里）会让所有 `git fetch/push` 直接失败；已改成绝对路径。
- 验证：`ssh -T git@github.com` 应回 `Hi Zzzdaydayup! You've successfully authenticated`。

### 副本（离线可用）

| 位置 | 是什么 |
|---|---|
| `D:\pet\repos\dsh-pet-games.git` | 本地裸镜像；`git push mirror main` 可更新 |
| `D:\pet\dsh-pet-games.bundle` | 单文件 bundle，含完整历史；`git bundle verify` 通过 |

`git clone D:\pet\dsh-pet-games.bundle dsh-pet-games` 可在任意机器上恢复一份。
