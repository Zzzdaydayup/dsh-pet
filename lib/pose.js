/**
 * 姿态（强制状态动画）的判定规则与让路预算 —— 纯函数 + 只读的宠物配置缓存
 *
 * 从 lib/index.js 抽出的第四块。这里只放「这段片子是不是我们的」「让路要等多久」
 * 这类判定，供姿态状态机（仍在 index.js）调用。
 *
 * 为什么状态机（poseEnter/poseLoop/poseExit/poseStop/poseGuard）**没有**一起搬走：
 * 它和 apply() 作用域里的 11 份可变状态互相咬合（port / lockHandle / lastLockRenew /
 * moodHoldLocked / moodAnim / P() / actionBusy / lastPoseFail / moodWakeTimer /
 * lastPoseFail / 诊断计数），其中 lockHandle 与 moodHoldLocked 又与宠物桥接层
 *（petFetch/petLock/petUnlock）双向共享：引擎要清锁、petUnlock 又要问引擎「还占着吗」。
 * 强行 createPoseEngine 会先欠下「宠物桥接分模块」这一步，且时序（进入 3.7s / 循环 7.1s /
 * 退出 1.7s、提前 60ms 交接）正是 SPEC-A1/A2 的断言对象。宁可不拆，也不拆出跑不稳的版本。
 *
 * 依赖方向：mood.js / save.js(DSH_HOME) ← pose.js ← index.js
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MOOD_ANIM } from './mood.js';
import { DSH_HOME } from './save.js';

// 只读：从宠物配置取「默认闲置」片段名（animations.idle），作为“动作已结束”的判据。
// 这样不依赖秒数——宠物自己回到默认状态，我们才切回姿态。
let petIdleClips = null;
let petIdleAt = 0;
export function getIdleClipNames() {
  const nowT = Date.now();
  if (petIdleClips && nowT - petIdleAt < 60_000) return petIdleClips;
  petIdleAt = nowT;
  const set = new Set(['待机']);
  try {
    const raw = readFileSync(join(DSH_HOME, 'dsh-pet', 'pet', '鲨猪-config.jsonc'), 'utf8');
    const cfg = JSON.parse(raw);
    const idle = cfg && cfg.animations && cfg.animations.idle;
    if (Array.isArray(idle)) for (const x of idle) if (typeof x === 'string') set.add(x);
  } catch { /* 读不到就用默认 */ }
  petIdleClips = set;
  return set;
}

// 已知片段时长（毫秒）：让路时按它算预算，别拿 10.6s 一刀切
export const DURATION_HINTS = {
  '吃什么-舔嘴回味-短': 3300,
  '进食-快吃': 8400,
  '移动-赶路': 8300,
  '番茄钟-站岗': 10100,
};
export const durationHint = (clip) => {
  if (!clip) return null;
  if (DURATION_HINTS[clip]) return DURATION_HINTS[clip];
  if (clip.startsWith('点击回应')) return 10100;
  if (clip.startsWith('吃什么')) return 10100;
  if (clip.startsWith('小动作') || clip.startsWith('工作状态')) return 10100;
  return null;
};
export function poseIsOurs(clip) {
  // null / undefined / 空串一律视为「未知」：不能当成自己的片段，否则用户动作会被抢
  if (!clip) return false;
  if (getIdleClipNames().has(clip)) return true;
  return Object.values(MOOD_ANIM).some((c) => c.enter === clip || c.loop === clip || c.exit === clip);
}
