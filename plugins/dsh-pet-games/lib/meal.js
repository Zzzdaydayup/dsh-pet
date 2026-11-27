/**
 * 饭点 / 发奖 / 日程（纯函数 + 数据表）
 *
 * 从 lib/index.js 抽出的第三块：饭票发放计划、奖励抽取、稀有度阶梯、库存解锁、日程工具，
 * 以及食材目录等只读数据表。
 * 这里**不读存档、不碰 HTTP、不依赖定时器**：函数只接收参数、返回结果。
 * `rollReward` / `pickItem` / `pick` 里的 Math.random 保持原语义（不注入随机源，那是行为改动）。
 *
 * 依赖方向（本文件不允许 import index.js 或 save.js）：
 *   mood.js <- meal.js <- save.js <- index.js
 */

// ---------------------------------------------------------------- 数据表

export const FEED_VALUE = { common: 22, rare: 30, epic: 38, legendary: 48 };

export const CATALOG = {
  'snack.corn': { kind: 'snack', name: '水果玉米', rarity: 'rare', emoji: '🌽' },
  'snack.jianbing': { kind: 'snack', name: '酱香饼', rarity: 'epic', emoji: '🥞' },
  'snack.noodle': { kind: 'snack', name: '方便面', rarity: 'common', emoji: '🍜' },
  'snack.chips': { kind: 'snack', name: '薯片', rarity: 'rare', emoji: '🍟' },
  'snack.rice': { kind: 'snack', name: '油饭', rarity: 'legendary', emoji: '🍚' },
  'snack.chicken': { kind: 'snack', name: '椒麻鸡', rarity: 'legendary', emoji: '🍗' },
  'snack.hotpot': { kind: 'snack', name: '火锅', rarity: 'legendary', emoji: '🍲' },
  'drink.water': { kind: 'drink', name: '矿泉水', rarity: 'common', emoji: '💧' },
  'drink.tea': { kind: 'drink', name: '东方树叶', rarity: 'epic', emoji: '🍵' },
  'drink.mangopomelo': { kind: 'drink', name: '杨枝甘露', rarity: 'rare', emoji: '🥭' },
  'drink.chagee': { kind: 'drink', name: '霸王茶姬', rarity: 'epic', emoji: '🧋' },
  'drink.luckin': { kind: 'drink', name: '瑞幸', rarity: 'common', emoji: '☕' },
};

export const RARITY_LABEL = { legendary: '传说', epic: '史诗', rare: '稀有', common: '普通' };

/** 转盘：8 格，等概率，越靠后越稀有 */
// 转盘 = 全部 12 种食材（原来只挑了 8 种）
export const WHEEL = [
    'snack.corn', 'snack.jianbing', 'snack.noodle', 'snack.chips',
    'snack.rice', 'snack.chicken', 'snack.hotpot',
    'drink.water', 'drink.tea', 'drink.mangopomelo', 'drink.chagee', 'drink.luckin',
  ];

// ---------------------------------------------------------------- 常量

export const MEAL_TOKEN_MAX = 2;                            // 饭票上限：不累计超过 2 份
export const DEFAULT_MEAL_ISSUE_AT = ['12:00', '17:30'];    // 默认发放点：午饭 / 晚饭

/** 稀有度阶梯：3 份低档合成 1 份高档 */
export const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

// ---------------------------------------------------------------- 工具

export const pick = (pool, vars = {}) =>
  String(pool[Math.floor(Math.random() * pool.length)]).replace('{m}', String(vars.m ?? ''));

/** 出声策略：勿扰只保留"完成奖励"一句；安静只掐监督语 */
export function maySay(kind, settings) {
  const st = settings || {};
  if (st.dnd) return kind === 'done';
  if (st.quiet) return kind !== 'supervise';
  return true;
}

/** 本地日期键（跨天重置用） */
export function dayKey(d) {
  const x = d || new Date();
  const p = (n) => String(n).padStart(2, '0');
  return x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate());
}

/** 有效连续天数：昨天或今天没做过就算断了（只存"上次活跃日"，显示时判断） */
export function activeStreak(state) {
  const st = state && state.streak;
  if (!st || !st.days || !st.last) return 0;
  const today = dayKey();
  const yKey = dayKey(new Date(Date.now() - 86400000));
  return st.last === today || st.last === yKey ? st.days : 0;
}

/** 跨天时把"今日轮数"归零（否则"今日 N 个"会永久累加、长休息节奏也错位） */
export function ensureDay(s) {
  const k = dayKey();
  if (s.dayKey !== k) {
    s.dayKey = k;
    s.roundsToday = 0;
  }
}

/** HH:MM 规范化（非法返回 null）；发放时间点只认 00:00–23:59 */
export const hhmmOf = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ''));
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (!(h >= 0 && h <= 23) || !(mi >= 0 && mi <= 59)) return null;
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
};

/** 发放时间点：去重、升序、最多 4 个；空/非法回落到默认 12:00 / 17:30 */
export function normalizeIssueAt(list) {
  const raw = Array.isArray(list) ? list : [];
  const clean = [...new Set(raw.map(hhmmOf).filter(Boolean))].sort();
  return clean.length ? clean.slice(0, 4) : DEFAULT_MEAL_ISSUE_AT.slice();
}

export const minutesOf = (hhmm) => {
  const v = hhmmOf(hhmm);
  return v ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) : null;
};

/** 下一次发放的毫秒时间戳（今天剩余的点；今天的都过了就指向明天第一个点） */
export function nextIssueAt(now, settings) {
  const mins = normalizeIssueAt(settings && settings.mealIssueAt)
    .map(minutesOf).filter((v) => v !== null).sort((a, b) => a - b);
  if (!mins.length) return null;
  const d = now instanceof Date ? now : new Date(now || Date.now());
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const next = mins.find((m) => m > nowMin);
  if (next !== undefined) return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() + next * 60000;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() + mins[0] * 60000;
}

// ---------------------------------------------------------------- 饭票发放

/**
 * 纯函数：某一时刻饭票应该发到多少（/meal/eval 探针也走它，测试不依赖真实时钟）。
 * - issued.day 不是今天 → 跨天/时钟回拨：只重置当天记录，不补前几天
 * - 到点就发，最多 MEAL_TOKEN_MAX 张；因上限没加上也要把点位记进 slots，避免下次重复尝试
 */
export function planMealIssue({ now, settings, tokens, issued }) {
  const d = now instanceof Date ? now : new Date(now || Date.now());
  const today = dayKey(d);
  const prev = issued && typeof issued === 'object' ? issued : {};
  const sameDay = prev.day === today;
  const kept = sameDay && Array.isArray(prev.slots) ? prev.slots.map(hhmmOf).filter(Boolean) : [];
  const slots = [...new Set(kept)];
  const before = Math.max(0, Math.min(MEAL_TOKEN_MAX, Math.round(Number(tokens) || 0)));
  let tk = before;
  let changed = !sameDay || !Array.isArray(prev.slots)
    || kept.length !== (Array.isArray(prev.slots) ? prev.slots.length : 0)
    || Number(tokens) !== before;
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const issueList = normalizeIssueAt(settings && settings.mealIssueAt);
  // 只补「刚过点 3 小时内」的发放：否则改设置成一个早已过去的时间就能反复补票（白盒 BUG-19）
  const GRACE_MIN = 180;
  for (const p of issueList) {
    const m = minutesOf(p);
    if (m === null || m > nowMin || slots.includes(p)) continue;
    if (nowMin - m > GRACE_MIN) { slots.push(p); changed = true; continue; }   // 记点位但不发
    if (slots.length >= Math.max(1, issueList.length)) continue;                // 点位不超配
    slots.push(p);                       // 先记点位：即使因上限作废，今天也不再重试
    if (tk < MEAL_TOKEN_MAX) tk += 1;
    changed = true;
  }
  return { day: today, tokens: tk, slots, changed };
}

// ---------------------------------------------------------------- 奖励

export const pickItem = (kind, rarity) => {
  const pool = Object.entries(CATALOG).filter(([, v]) => v.kind === kind && v.rarity === rarity);
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
};

export function rollReward(state) {
  // 完成一轮必得一份：稀有度固定权重抽（传说 2% / 史诗 12% / 稀有 30% / 普通 56%）
  const roll = Math.random() * 100;
  const w = { legendary: 2, epic: 12, rare: 30, common: 0 };
  w.common = Math.max(0, 100 - w.legendary - w.epic - w.rare);
  let rarity = 'common';
  let acc = 0;
  for (const tier of ['legendary', 'epic', 'rare']) {
    acc += w[tier];
    if (roll < acc) { rarity = tier; break; }
  }
  // 保底：连续 10 轮没出史诗及以上，这一轮强制给史诗+
  const pity = Number((state && state.pity) || 0);
  if (pity >= 9 && rarity !== 'epic' && rarity !== 'legendary') {
    rarity = Math.random() < 0.15 ? 'legendary' : 'epic';
  }
  if (state) state.pity = rarity === 'epic' || rarity === 'legendary' ? 0 : pity + 1;
  const pickKindFirst = (rarity) => {
    const order = Math.random() < 0.5 ? ['snack', 'drink'] : ['drink', 'snack'];
    for (const kind of order) {
      const hit = pickItem(kind, rarity);
      if (hit) return hit;
    }
    // 该稀有度一件都没有才降级（例如传说级目前没有饮料）
    for (const tier of ['epic', 'rare', 'common']) {
      for (const kind of order) {
        const hit = pickItem(kind, tier);
        if (hit) return hit;
      }
    }
    return null;
  };
  const hit = pickKindFirst(rarity);
  return hit ? { type: 'item', key: hit[0], item: hit[1] } : { type: 'none' };
}

/** 记录解锁；集齐 12 种时写成就时间 */
export function markUnlocked(state, key) {
  if (!state.unlocked) state.unlocked = {};
  if (!state.unlocked[key]) state.unlocked[key] = Date.now();
  const total = Object.keys(CATALOG).length;
  if (!state.achievedAll && Object.keys(state.unlocked).length >= total) {
    state.achievedAll = Date.now();
  }
}
