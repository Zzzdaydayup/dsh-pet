/**
 * dsh-pet-games · 客户端：番茄钟 + 猪猪食堂（两个面板互斥，同一时间只显示一个）
 *
 * 入口：右键小猪 → 🍅 番茄钟 / 🐷 猪猪食堂（宿主设置 openPanel + openAt 一次性信号）
 * 面板位置：跟随小猪上侧居中；拖动小猪时隐藏
 * 食堂：选中物品 → 直接喂 / 放到桌面（此时面板关闭，点桌面投放，猪走过去吃）
 *
 * 契约：window.__ModuleLoader__.load({ id, factory })；require 是 factory 入参。
 * 任何异常都兜底成空插件，绝不影响 DSH 启动。
 */
