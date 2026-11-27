/**
 * 存档层（SPEC-B1 / SPEC-B3）
 *
 * 从 lib/index.js 抽出的第二块：状态文件的默认值、字段消毒、迁移、读取、备份、落盘。
 * 这里**不碰 HTTP、不碰定时器、不认识实例**：落盘门是参数传进来的 `life`（SPEC-C1）。
 * 目标：存档相关规则只有这一处可改，不会被别处的补丁顺手改掉。
 *
 * 依赖方向（不允许反向 import index.js，否则循环依赖）：
 *   mood.js ← save.js ← index.js
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { MOOD_CODES } from './mood.js';
import { DEFAULT_MEAL_ISSUE_AT, MEAL_TOKEN_MAX, hhmmOf, normalizeIssueAt } from './meal.js';

export const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh');
export const STATE_FILE = join(DSH_HOME, 'dsh-pet', 'sharkpig-games.json');

// ---------------------------------------------------------------- 存档 schema 常量
export const DEFAULT_SETTINGS = {
  focusSec: 1500,
  shortBreakSec: 300,
  longBreakSec: 900,
  longEvery: 4,
  mealIssueAt: DEFAULT_MEAL_ISSUE_AT.slice(),        // 每天自动发饭票的时间点（本地时区）
  quiet: false,
  sound: false,     // 声音默认关
  dnd: false,       // 勿扰模式
  autoOpen: true,   // 完成一轮是否自动弹面板
  devUnlimitedWheel: false,   // 调试：转盘不限次数、不限时间（上线前保持 false）
};

// ---------------------------------------------------------------- 字段校验
/** 字段消毒：正常载入与 .lastgood 回滚共用（避免回滚绕过校验） */
export function sanitizeFields(merged) {
  const PHASES = ['idle', 'focus', 'break', 'paused'];
  if (!PHASES.includes(merged.pomodoro.phase)) merged.pomodoro.phase = 'idle';
  if (merged.pomodoro.phase === 'focus' && !Number.isFinite(Number(merged.pomodoro.endsAt))) {
    merged.pomodoro.phase = 'idle';
    merged.pomodoro.endsAt = 0;
  }
  const clampNum = (v, lo, hi, dflt) => {
    const x = Number(v);
    return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : dflt;
  };
  merged.canteen.satiety = clampNum(merged.canteen.satiety, 0, 100, 80);
  merged.canteen.thirst = clampNum(merged.canteen.thirst, 0, 100, 80);
  merged.canteen.lastDecayAt = clampNum(merged.canteen.lastDecayAt, 0, Number.MAX_SAFE_INTEGER, 0);
  // 状态戳同样消毒：非法 code / 时间戳直接丢弃，下一次判定重建；时钟回拨到未来的按当前时间算
  {
    const m = merged.canteen.mood;
    const okSince = m && Number.isFinite(Number(m.sinceAt)) && Number(m.sinceAt) > 0;
    if (!m || typeof m !== 'object' || !MOOD_CODES.includes(m.code) || !okSince) {
      merged.canteen.mood = null;
    } else {
      merged.canteen.mood = { code: m.code, sinceAt: Math.min(Number(m.sinceAt), Date.now()) };
    }
  }
  // 饭票：0..2 的整数；发放记录只保留当天形状（旧档没有就空着，首次 sync 会补当天已过的点）
  merged.canteen.tokens = Math.max(0, Math.min(MEAL_TOKEN_MAX, Math.round(Number(merged.canteen.tokens) || 0)));
  {
    const iss = merged.canteen.issued && typeof merged.canteen.issued === 'object' ? merged.canteen.issued : {};
    merged.canteen.issued = {
      day: typeof iss.day === 'string' ? iss.day : '',
      slots: Array.isArray(iss.slots) ? [...new Set(iss.slots.map(hhmmOf).filter(Boolean))] : [],
    };
  }
  delete merged.canteen.gifts;   // 旧版"每天各领一次"的标记，已由 issued 取代
  for (const k of Object.keys(merged.inventory)) {
    const v = Math.floor(Number(merged.inventory[k]));
    if (!Number.isFinite(v) || v <= 0) delete merged.inventory[k];
    else merged.inventory[k] = Math.min(99, v);
  }
  // 旧版落盘令牌（对象身份，写进 JSON 会变成 "{}"）：已由 __spgOwner 字符串取代（SPEC-C1）
  delete merged.__spgSaveToken;
  return merged;
}

export function defaultState() {
  return {
    version: 2,
    pomodoro: {
      phase: 'idle',
      endsAt: 0,
      pausedRemainMs: 0,
      roundStartedAt: 0,
      roundsToday: 0,
      roundsTotal: 0,
      focusSec: DEFAULT_SETTINGS.focusSec,
      lastBeatMin: 0,
      settings: { ...DEFAULT_SETTINGS },
    },
    inventory: {},
    unlocked: {},   // key -> 首次获得的时间戳（图鉴永久记录）
    pity: 0,        // 连续没出史诗+的轮数
    achievedAll: 0, // 集齐 12 种的时间戳
    rewardHistory: [],
    dayStats: {},     // 最近 30 天每天完成轮数
    streak: { days: 0, last: '' },
    milestones: [],
    focusTotalSec: 0,
    lastReward: null,
    canteen: {
      satiety: 80, thirst: 80, lastDecayAt: 0, mood: null,
      tokens: 0,                                   // 当前饭票数（0..MEAL_TOKEN_MAX）
      issued: { day: '', slots: [] },              // 今天已处理过的发放点
    },
  };
}

/** 旧存档迁移：只有 mealSlots 时取每段 start 作为发放时间（用户现有设置不突变） */
function migrateMealSettings(settings, rawSettings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const raw = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
  if (!Array.isArray(raw.mealIssueAt) || !raw.mealIssueAt.length) {
    const slots = Array.isArray(raw.mealSlots) ? raw.mealSlots : [];
    const starts = slots.map((x) => hhmmOf(x && x.start)).filter(Boolean);
    if (starts.length) s.mealIssueAt = starts;
  }
  s.mealIssueAt = normalizeIssueAt(s.mealIssueAt);
  delete s.mealSlots;   // 旧字段不再使用
  return s;
}

export function loadState() {
  try {
    if (!existsSync(STATE_FILE)) return defaultState();
    const parsed = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
    const base = defaultState();
    const merged = { ...base, ...parsed, version: base.version, pomodoro: { ...base.pomodoro, ...(parsed.pomodoro ?? {}) } };
    merged.pomodoro.settings = { ...DEFAULT_SETTINGS, ...(merged.pomodoro.settings ?? {}) };
    migrateMealSettings(merged.pomodoro.settings, parsed.pomodoro && parsed.pomodoro.settings);
    merged.inventory = { ...(parsed.inventory ?? {}) };
    merged.canteen = { ...base.canteen, ...(parsed.canteen ?? {}) };
    merged.unlocked = { ...(parsed.unlocked ?? {}) };

    // 关键字段消毒：损坏的数值/非法状态不能带进运行时
    sanitizeFields(merged);
    // 载入成功就补一份 .lastgood：保证任何时候都有可回滚的版本
    try {
      if (!existsSync(STATE_FILE + '.lastgood')) copyFileSync(STATE_FILE, STATE_FILE + '.lastgood');
    } catch { /* ignore */ }
    return merged;
  } catch (err) {
    // 只有"内容解析失败"才算损坏；ENOENT/EACCES/EBUSY 之类不该把好档改名（白盒 BUG-17）
    const isParseError = err instanceof SyntaxError || /JSON/i.test(String(err && err.message));
    if (!isParseError) {
      console.warn('[sharkpig-games] 读存档失败（非解析错误，保留原文件）：' + String(err));
      try {
        const good = STATE_FILE + '.lastgood';
        if (existsSync(good)) {
          const parsed = JSON.parse(readFileSync(good, 'utf8'));
          const b = defaultState();
          const m = { ...b, ...parsed, version: b.version,
            pomodoro: { ...b.pomodoro, ...(parsed.pomodoro ?? {}) },
            canteen: { ...b.canteen, ...(parsed.canteen ?? {}) },
            inventory: { ...(parsed.inventory ?? {}) },
            unlocked: { ...(parsed.unlocked ?? {}) } };
          m.pomodoro.settings = { ...DEFAULT_SETTINGS, ...(m.pomodoro.settings ?? {}) };
          migrateMealSettings(m.pomodoro.settings, parsed.pomodoro && parsed.pomodoro.settings);
          sanitizeFields(m);
          console.warn('[sharkpig-games] 主存档读取失败，已改用 .lastgood');
          return m;
        }
      } catch { /* ignore */ }
      return defaultState();
    }
    // 存档坏了先留证据，再尝试用 .lastgood 回滚
    try {
      renameSync(STATE_FILE, STATE_FILE + '.corrupt-' + Date.now());
      console.warn('[sharkpig-games] 存档解析失败，已备份为 .corrupt-*：' + String(err));
      // 优先用 backups/ 里最新的那份（比 .lastgood 新，且可能有用户真实数据）
      try {
        const list = listBackups();
        const newest = list[list.length - 1];
        if (newest) {
          copyFileSync(join(BACKUP_DIR, newest.name), STATE_FILE);
          const recovered = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
          const base2 = defaultState();
          const merged2 = { ...base2, ...recovered, version: base2.version,
            pomodoro: { ...base2.pomodoro, ...(recovered.pomodoro || {}) },
            canteen: { ...base2.canteen, ...(recovered.canteen || {}) },
            inventory: { ...(recovered.inventory || {}) },
            unlocked: { ...(recovered.unlocked || {}) } };
          sanitizeFields(merged2);
          console.warn('[sharkpig-games] 已从备份恢复：' + newest.name);
          return merged2;
        }
      } catch { /* 继续走 .lastgood */ }
    } catch { /* ignore */ }
    try {
      const good = STATE_FILE + '.lastgood';
      if (existsSync(good)) {
        const parsed = JSON.parse(readFileSync(good, 'utf8'));
        console.warn('[sharkpig-games] 已从 .lastgood 回滚');
        const b2 = defaultState();
        const m2 = { ...b2, ...parsed, version: b2.version, pomodoro: { ...b2.pomodoro, ...(parsed.pomodoro ?? {}) } };
        m2.pomodoro.settings = { ...DEFAULT_SETTINGS, ...(m2.pomodoro.settings ?? {}) };
        migrateMealSettings(m2.pomodoro.settings, parsed.pomodoro && parsed.pomodoro.settings);
        m2.inventory = { ...(parsed.inventory ?? {}) };
        m2.canteen = { ...b2.canteen, ...(parsed.canteen ?? {}) };
        m2.unlocked = { ...(parsed.unlocked ?? {}) };
        return sanitizeFields(m2);
      }
    } catch { /* ignore */ }
    return defaultState();
  }
}

let lastSaveHash = '';
let lastSaveAt = 0;

// ---------------------------------------------------------------- 存档版本备份
// 每次落盘前把「上一版」快照进 backups/：最多 20 份、最快 5 分钟一份。
// 目的：测试误 reset、手滑、插件写坏数据时永远能回退到几分钟前。
export const BACKUP_DIR = join(dirname(STATE_FILE), 'backups');
export const BACKUP_KEEP = 20;
const BACKUP_MIN_GAP = 5 * 60_000;

export function listBackups() {
  try {
    return readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => {
        const p = join(BACKUP_DIR, f);
        let at = 0;
        let size = 0;
        try { at = statSync(p).mtimeMs; size = statSync(p).size; } catch { /* ignore */ }
        return { name: f, at, size };
      });
  } catch { return []; }
}

/** 把当前磁盘上的存档复制一份到 backups/；返回备份文件名或 null */
export function backupNow(reason, force = false) {
  try {
    if (!existsSync(STATE_FILE)) return null;
    const files = listBackups();
    const newest = files[files.length - 1];
    if (!force && newest && Date.now() - newest.at < BACKUP_MIN_GAP) return null;
    mkdirSync(BACKUP_DIR, { recursive: true });
    const d = new Date();
    const pad = (x) => String(x).padStart(2, '0');
    const stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate())
      + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    const tag = String(reason || 'auto').replace(/[^a-z0-9_-]/gi, '').slice(0, 18) || 'auto';
    let name = stamp + '-' + tag + '.json';
    let i = 1;
    while (existsSync(join(BACKUP_DIR, name))) { name = stamp + '-' + tag + '-' + (i++) + '.json'; }
    copyFileSync(STATE_FILE, join(BACKUP_DIR, name));
    // 只留最近 BACKUP_KEEP 份
    const all = listBackups();
    for (const f of all.slice(0, Math.max(0, all.length - BACKUP_KEEP))) {
      try { unlinkSync(join(BACKUP_DIR, f.name)); } catch { /* ignore */ }
    }
    return name;
  } catch (err) {
    console.warn('[sharkpig-games] 备份失败：' + String(err));
    return null;
  }
}

/**
 * 落盘（SPEC-B1 / SPEC-C1）。
 * 只有一道门：life。旧实例、被取代的实例、别人的 state 对象，全部在这里一次性拦掉——
 * 原来这里是两层（__spgSaveToken + __spgInst/__spgSelfId），两层各自被改过，谁也不完整。
 * @param {object} state
 * @param {import('./lifecycle.js').Lifecycle} life
 * @param {{force?: boolean}} [opts] force 仅供"仍在位"的实例做收尾落盘
 * @returns {boolean} 是否真的写了盘
 */
export function saveState(state, life, opts = {}) {
  try {
    if (!life || !state || typeof state !== 'object') return false;
    if (!opts.force && !life.isActive()) return false;   // 被取代 / 已卸载：闭嘴
    if (state.__spgOwner !== life.id) return false;      // 不是本实例的 state 对象：闭嘴
    // 去抖：整份 JSON 完全一致且 5 分钟内刚写过才跳过。
// 注意（白盒 A-2）：state 里有 lastTickAt/lastDecayAt 这类每拍必变的字段，所以这条跳过条件
// 实际上几乎不会命中——真实写入频率约 30 秒一次。这里不做优化：writeFileSync+rename 是原子的，
// 30 秒一次全量写（~4KB）开销可忽略，而去掉「每拍必变」的指纹反而容易漏写。
    const body = JSON.stringify(state, null, 2);
    if (body === lastSaveHash && Date.now() - lastSaveAt < 300000) return false;

    // .lastgood 每 5 分钟才轮转一次（原来每次落盘都 copy，写 IO 翻倍）
    try {
      const lg = STATE_FILE + '.lastgood';
      const stale = !existsSync(lg) || Date.now() - statSync(lg).mtimeMs > 300000;
      if (stale && existsSync(STATE_FILE)) copyFileSync(STATE_FILE, lg);
    } catch { /* ignore */ }

    mkdirSync(dirname(STATE_FILE), { recursive: true });
    backupNow('auto');   // 备份「上一版」，任何一次写坏都能回退
    const tmp = STATE_FILE + '.tmp';
    writeFileSync(tmp, body, 'utf8');
    renameSync(tmp, STATE_FILE);
    lastSaveHash = body;   // 只有真的写成功才推进去抖指纹（白盒 BUG-16）
    lastSaveAt = Date.now();
    return true;
  } catch (err) {
    console.warn('[sharkpig-games] 写状态失败：' + String(err));
    return false;
  }
}
