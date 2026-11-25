# 运维手册（自愈 / 部署 / 排障）

> 这套东西存在的唯一目的：**插件出问题时自己能恢复，别让你陪着我调试。**

## 1. 部署（唯一正确的部署方式）

```powershell
powershell -File D:\pet\dsh-pet-games\scripts\deploy.ps1
```

它做三件事：

1. **快照当前在跑的版本** → `~\.dsh\dsh-pet\plugin-good\<时间戳>\`（保留最近 5 版，供回滚）
2. 复制 `lib\*.js` 到 profile
3. 调用 `scripts\reload.ps1`：重载插件 → 等 `/state` 200 → 检查 `debug.moodAnim.lastTickError`

**它不再跑测试**（以前会，那正是“每次部署都冲掉存档”的元凶）。

## 2. 看门狗（自动恢复）

| 项目 | 值 |
|---|---|
| 脚本 | `scripts\watchdog.ps1` |
| 自动启动 | 启动文件夹里的 `dsh-pet-games-watchdog.vbs`（开机自动） |
| 日志 | `~\.dsh\dsh-pet\watchdog.log` |
| 一键重启 | 双击 `scripts\watchdog-restart.vbs` |

**判定与动作**

| 症状 | 动作 |
|---|---|
| 连续 3 次探活失败（5s 一次）/ 近 2 分钟有 tick 异常 | 回滚到最近 good 版本 → 重载插件 → 再探活 |
| 端口 3080 不监听（dsh web 挂了） | 恢复 good 文件 → 若无 dsh 进程则隐藏启动 `dsh web` → 等 90 秒 |
| 已有 dsh 进程在启动中 | 只等端口，不重复拉起 |

**停止看门狗**：任务管理器结束跑 `watchdog.ps1` 的 powershell，或删掉启动文件夹里的 vbs。

## 3. 测试（会改存档，非必要别跑）

```powershell
powershell -File D:\pet\dsh-pet-games\test\run.ps1
```

- 跑前自动备份存档 + 写“进行中”标记，跑后还原并核对指纹
- **若脚本被强杀**：标记留在 `test\out\_test-in-progress.txt`，下次运行会**先自动恢复存档再退出**，不会拿脏存档继续测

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
