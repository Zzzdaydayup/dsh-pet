/**
 * 心情/状态判定引擎（SPEC-A1 的判定层）
 *
 * 从 lib/index.js 抽出来的第一批纯逻辑：阈值、回滞、强制状态、碎碎念门禁。
 * 这里**只放纯函数与常量**——不读存档、不碰 HTTP、不依赖定时器。
 * 这样"吃饱了该不该乱动"这类规则可以单点修改、单点测试，不会被别处的补丁顺手改掉。
 */

// ---------------------------------------------------------------- 状态判定引擎（P1）
/**
 * 宠物状态：昏迷 / 好渴 / 好饿 / 好饱 / 正常。
 *   优先级：faint > thirsty > hungry > full > ok
 *   防抖：进入看 enter 阈值，退出看 exit 阈值；当前状态在 holdMs 内不切换。
 *   例外：昏迷「进入」立即生效（不等待保持期）；只有退出要满足 90s + 饱食/水分都 ≥25。
 */
export const MOOD_CODES = ['faint', 'thirsty', 'hungry', 'full', 'ok'];
export const MOOD_LABEL = { faint: '昏迷', thirsty: '好渴', hungry: '好饿', full: '好饱', ok: '正常' };
export const MOOD_FORCED = { faint: true, full: true };
export const MOOD_HOLD_MS = { faint: 90_000, thirsty: 30_000, hungry: 30_000, full: 30_000 };
export const MOOD_ENTER = { faintBelow: 15, thirsty: 40, hungry: 40, full: 90 };
export const MOOD_EXIT = { faintSat: 25, faintThirst: 25, thirsty: 44, hungry: 44, full: 86 };

export const clampStat = (v, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : dflt;
};

/**
 * 纯函数：给定食堂数值与上一次状态，算出这一次的状态（不读写存档、不依赖 Date.now）。
 * @param {{satiety:number, thirst:number}} canteen
 * @param {{code:string, sinceAt:number}|null} prevMood
 * @param {number} now 毫秒时间戳
 * @returns {{code:string, label:string, forced:boolean, sinceAt:number}}
 */
export function resolveMood(canteen, prevMood, now, opts) {
  const userAction = !!(opts && opts.userAction);   // 喂食/喝水：立即生效，不排最短保持（黑盒 N11）
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const c = canteen && typeof canteen === 'object' ? canteen : {};
  const sat = clampStat(c.satiety, 80);
  const thirst = clampStat(c.thirst, 80);

  const prevCode = prevMood && MOOD_CODES.includes(prevMood.code) ? prevMood.code : 'ok';
  let prevSince = Number(prevMood && prevMood.sinceAt);
  if (!Number.isFinite(prevSince) || prevSince <= 0 || prevSince > ts) prevSince = ts;

  // 当前状态用「退出阈值」，其它状态用「进入阈值」——这是回滞的核心
  const faintNow = sat < MOOD_ENTER.faintBelow || thirst < MOOD_ENTER.faintBelow;
  const faintStay = prevCode === 'faint' && !(sat >= MOOD_EXIT.faintSat && thirst >= MOOD_EXIT.faintThirst);
  const faint = faintNow || faintStay;
  const thirsty = thirst < (prevCode === 'thirsty' ? MOOD_EXIT.thirsty : MOOD_ENTER.thirsty);
  const hungry = sat < (prevCode === 'hungry' ? MOOD_EXIT.hungry : MOOD_ENTER.hungry);
  const full = sat >= (prevCode === 'full' ? MOOD_EXIT.full : MOOD_ENTER.full);

  let code = faint ? 'faint' : thirsty ? 'thirsty' : hungry ? 'hungry' : full ? 'full' : 'ok';

  // 最短保持：昏迷进入不等待；其它任何切换都要等 hold 过去
  // 例外：昏迷被喂醒（双数值都回到 25 以上）立即生效——退出阈值 25 远高于进入 15，不会抖动；
  // 否则用户喂完还要干等最多 90 秒才看到它站起来。
  const wokeFromFaint = prevCode === 'faint' && code !== 'faint';
  if (!userAction && code !== 'faint' && !wokeFromFaint && prevCode !== 'ok' && ts - prevSince < MOOD_HOLD_MS[prevCode]) {
    code = prevCode;
  }

  return {
    code,
    label: MOOD_LABEL[code],
    forced: !!MOOD_FORCED[code],
    sinceAt: code === prevCode ? prevSince : ts,
  };
}

/** 把 resolveMood 的 { code, sinceAt } 写回 canteen.mood；返回完整视图 + 是否变化 */
export function reconcileMood(canteen, now, opts) {
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const prev = canteen && canteen.mood && typeof canteen.mood === 'object' ? canteen.mood : null;
  const next = resolveMood(canteen, prev, ts, opts);
  // 时钟回拨：prev.sinceAt 在未来时保留原值，避免 status 被无限 hold、每秒重写盘（白盒 BUG-20）
  if (prev && Number(prev.sinceAt) > ts && next.code === prev.code) next.sinceAt = Number(prev.sinceAt);
  const changed = !prev || prev.code !== next.code || prev.sinceAt !== next.sinceAt;
  if (canteen && typeof canteen === 'object') canteen.mood = { code: next.code, sinceAt: next.sinceAt };
  return { ...next, changed };
}

// ---------------------------------------------------------------- 强制状态动画（P2）
/**
 * 强制状态（好饱 / 昏迷）独占宠物：
 *   entering（进入段播到 3.6s 切循环）→ looping（每 loopMs 重播）→ exiting（4.0s）→ idle
 * 素材由 dsh-pet 自己的 /thumb 路由暴露，我们只给 URL，不碰宠物代码。
 */
export const MOOD_ANIM = {
  // 好饱三段是同一段 10 秒母片切出来的（进入 3.75s / 循环 3.58s / 退出 1.74s），时长按实际片子设，衔接才不空转
  full: { enter: '状态-好饱-进入', loop: '状态-好饱-循环', exit: '状态-好饱-退出', enterMs: 3755, loopMs: 7135, exitMs: 1715 },
  // 2026-11-27：昏迷改成 11-22 原片（晕倒+星星）重做，三段都是 4.04s；exitMs 从 1835 → 4000，否则醒来只播一半
  faint: { enter: '状态-昏迷-进入', loop: '状态-昏迷-循环', exit: '状态-昏迷-退出', enterMs: 3965, loopMs: 3965, exitMs: 4000 },
};

// ---------------------------------------------------------------- 碎碎念（P3）
export const MUTTER_MIN_MS = 12 * 60_000;
export const MUTTER_MAX_MS = 25 * 60_000;
export const MUTTER_HOURLY_MAX = 3;
export const MUTTER_QUIET_FROM = 23;   // 23:00 起静默
export const MUTTER_QUIET_TO = 7;      // 07:00 恢复
export const MUTTER_LINES = {
  hungry: [
    '肚子咕咕叫了…', '有点饿，想吃口热的', '闻到饭味了，是不是错觉',
    '我能吃掉一整碗面', '饿得没力气陪你了', '食堂什么时候开饭呀',
  ],
  thirsty: [
    '嘴巴干干的…', '好想喝口冰的', '水杯空了半天了',
    '嗓子快冒烟了', '想喝奶茶，就一小口', '再不喝水要成鱼干了',
  ],
};
export const MUTTER_ANIM = { hungry: '碎碎念-叉腰叹气', thirsty: '碎碎念-托腮发呆' };
export const quietHourValue = (h) => h >= MUTTER_QUIET_FROM || h < MUTTER_QUIET_TO;

/** 纯函数：碎碎念门禁（/mutter/eval 也走它，测试不依赖时钟） */
export function mutterGate({ moodCode, phase, dnd, panelOpen, quiet, recent }) {
  if (moodCode !== 'hungry' && moodCode !== 'thirsty') return { ok: false, reason: 'mood' };
  if (phase !== 'idle') return { ok: false, reason: 'busy' };
  if (dnd) return { ok: false, reason: 'dnd' };
  if (panelOpen) return { ok: false, reason: 'panel-open' };
  if (quiet) return { ok: false, reason: 'quiet' };
  if (Number(recent) >= MUTTER_HOURLY_MAX) return { ok: false, reason: 'hourly-limit' };
  return { ok: true, reason: 'ok' };
}
