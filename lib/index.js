import { readFile } from 'node:fs/promises';
/**
 * dsh-pet-games · 宿主侧（P1：番茄钟，做进宠物里）
 *
 * 原则：
 *   · 不碰 dsh-pet 的代码，只用它的公开 HTTP 接口驱动宠物
 *   · 控制入口是宠物自己的右键菜单（/menu/item + /menu/events）
 *   · 专注时用 /lock 占住宠物（随机动作停摆），循环播「番茄钟-站岗」
 *   · 倒计时由前端小挂件渲染，宿主只给 endsAt（绝对时间戳），前端本地每秒算
 *
 * 对外路由 /sharkpig-games/*：
 *   GET  /state    → phase / endsAt / 库存
 *   POST /start {focusSec?} | /pause | /resume | /abandon | /skip
 *   POST /settings {focusSec, shortBreakSec, longBreakSec, longEvery}
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const name = 'sharkpig-games';
export const inject = ['webServer'];

const ROUTE = '/sharkpig-games';
const PET_ROUTE = '/dsh-pet-7340';
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh');
const STATE_FILE = join(DSH_HOME, 'dsh-pet', 'sharkpig-games.json');

const OWNER = '🐷 鲨猪';
const LEGACY_OWNERS = ['🍅 番茄钟', '🐷 猪猪食堂'];
const SLIDE_ANIM = '移动-滑行';      // 10 秒滑行片段：比任何一次移动都长，不会中途结束
const GOBBLE_ANIM = '进食-快吃'; // 裁掉开头 1.7 秒静止：走到就跟上转身，不站着发懵  // 背过身猛吃，所有食物通用
const NEW_ANIM_READY = true;
const PLACE_MODE_ENABLED = true; // 投放链路（走过去吃）暂不启用：位置协调 bug 太多         // 新素材装好后改 true
const ANIM_EAT = '吃什么-舔嘴回味'; // TODO: 换成专用的「进食-咀嚼」
const ANIM_DRINK = '吃什么-舔嘴回味'; // TODO: 换成专用的「饮用-仰头」
const FEED_VALUE = { common: 22, rare: 30, epic: 38, legendary: 48 };

/**
 * 随时间衰减：每 X 分钟掉 1 点（0-100）
 * 参考 MiroPets（同类虚拟宠物）：饥饿 -2/小时 = 50 小时清空；我们略快，留出投喂的意义。
 *   satiety / thirst 都是 15 分钟/点 → 约 25 小时清空（≈ 每日 96 点消耗）
 * 按"每天 4-6 轮番茄钟 + 2 次饭点转盘"校准：5 轮 + 2 转盘 ≈ 196 点收入 vs 192 点消耗，基本打平。
 */
const DECAY_MIN = { satiety: 15, thirst: 15 };
/** 低于这个值才开始喊饿/渴 */
const BEG_BELOW = 35;
/** 两次喊话的最小间隔（毫秒） */
const BEG_GAP_MS = 20 * 60000;
/** 太饱时拒绝投喂的阈值 */
const FULL_GUARD = 95;

// ---------------------------------------------------------------- 状态判定引擎（P1）
/**
 * 宠物状态：昏迷 / 好渴 / 好饿 / 好饱 / 正常。
 *   优先级：faint > thirsty > hungry > full > ok
 *   防抖：进入看 enter 阈值，退出看 exit 阈值；当前状态在 holdMs 内不切换。
 *   例外：昏迷「进入」立即生效（不等待保持期）；只有退出要满足 90s + 饱食/水分都 ≥25。
 */
const MOOD_CODES = ['faint', 'thirsty', 'hungry', 'full', 'ok'];
const MOOD_LABEL = { faint: '昏迷', thirsty: '好渴', hungry: '好饿', full: '好饱', ok: '正常' };
const MOOD_FORCED = { faint: true, full: true };
const MOOD_HOLD_MS = { faint: 90_000, thirsty: 30_000, hungry: 30_000, full: 30_000 };
const MOOD_ENTER = { faintBelow: 15, thirsty: 40, hungry: 40, full: 90 };
const MOOD_EXIT = { faintSat: 25, faintThirst: 25, thirsty: 44, hungry: 44, full: 86 };

const clampStat = (v, dflt) => {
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
function resolveMood(canteen, prevMood, now, opts) {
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
function reconcileMood(canteen, now, opts) {
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const prev = canteen && canteen.mood && typeof canteen.mood === 'object' ? canteen.mood : null;
  const next = resolveMood(canteen, prev, ts, opts);
  // 时钟回拨：prev.sinceAt 在未来时保留原值，避免 status 被无限 hold、每秒重写盘（白盒 BUG-20）
  if (prev && Number(prev.sinceAt) > ts && next.code === prev.code) next.sinceAt = Number(prev.sinceAt);
  const changed = !prev || prev.code !== next.code || prev.sinceAt !== next.sinceAt;
  if (canteen && typeof canteen === 'object') canteen.mood = { code: next.code, sinceAt: next.sinceAt };
  return { ...next, changed };
}
const FEED_LINES_EAT = ['好吃！', '唔…香', '这口真不错', '再来一份也行'];
const FEED_LINES_DRINK = ['咕嘟咕嘟…', '好喝！', '解渴', '你也喝一口'];
const FEED_LINES_COFFEE = ['这个点还喝咖啡？那我陪你到几点', '喝完这杯，再撑一轮', '咖啡管够，我管陪着'];
const CANTEEN_REFUSE = ['吃不下了…', '再吃要撑死了', '等等，让我消化一下'];
const LOCK_ID = 'sharkpig-pomodoro';
const LOCK_TTL_MS = 60_000;
const GUARD_ANIM = '番茄钟-站岗';
const GUARD_REPLAY_MS = 9_800;   // 站岗素材 10.042s；1 秒量化的 tick 下会落在第 10 拍 = 10.0s（片尾前 42ms）
const MENU_REFRESH_MS = 30_000;

// ---------------------------------------------------------------- 强制状态动画（P2）
/**
 * 强制状态（好饱 / 昏迷）独占宠物：
 *   entering（进入段播到 3.6s 切循环）→ looping（每 loopMs 重播）→ exiting（4.0s）→ idle
 * 素材由 dsh-pet 自己的 /thumb 路由暴露，我们只给 URL，不碰宠物代码。
 */
const MOOD_ANIM = {
  // 好饱三段是同一段 10 秒母片切出来的（进入 3.75s / 循环 3.58s / 退出 1.74s），时长按实际片子设，衔接才不空转
  full: { enter: '状态-好饱-进入', loop: '状态-好饱-循环', exit: '状态-好饱-退出', enterMs: 3755, loopMs: 7135, exitMs: 1715 },   // 实测 3750/7130/1710,   // 循环段已放慢到 2 倍时长（7.13s），重播间隔跟着改
  faint: { enter: '状态-昏迷-进入', loop: '状态-昏迷-循环', exit: '状态-昏迷-退出', enterMs: 3965, loopMs: 3965, exitMs: 1835 },   // 实测 3960/3960/1830,   // 2026-11-25 重生成：固定机位+绿幕+2D，实测 3.96/3.96/1.83,
};
// 只读：从宠物配置取「默认闲置」片段名（animations.idle），作为“动作已结束”的判据。
// 这样不依赖秒数——宠物自己回到默认状态，我们才切回姿态。
let petIdleClips = null;
let petIdleAt = 0;
function getIdleClipNames() {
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

const MOOD_PET_NAME = '鲨猪';



// ---------------------------------------------------------------- 碎碎念（P3）
const MUTTER_MIN_MS = 12 * 60_000;
const MUTTER_MAX_MS = 25 * 60_000;
const MUTTER_HOURLY_MAX = 3;
const MUTTER_QUIET_FROM = 23;   // 23:00 起静默
const MUTTER_QUIET_TO = 7;      // 07:00 恢复
const MUTTER_LINES = {
  hungry: [
    '肚子咕咕叫了…', '有点饿，想吃口热的', '闻到饭味了，是不是错觉',
    '我能吃掉一整碗面', '饿得没力气陪你了', '食堂什么时候开饭呀',
  ],
  thirsty: [
    '嘴巴干干的…', '好想喝口冰的', '水杯空了半天了',
    '嗓子快冒烟了', '想喝奶茶，就一小口', '再不喝水要成鱼干了',
  ],
};
const MUTTER_ANIM = { hungry: '碎碎念-叉腰叹气', thirsty: '碎碎念-托腮发呆' };
const quietHourValue = (h) => h >= MUTTER_QUIET_FROM || h < MUTTER_QUIET_TO;

/** 纯函数：碎碎念门禁（/mutter/eval 也走它，测试不依赖时钟） */
function mutterGate({ moodCode, phase, dnd, panelOpen, quiet, recent }) {
  if (moodCode !== 'hungry' && moodCode !== 'thirsty') return { ok: false, reason: 'mood' };
  if (phase !== 'idle') return { ok: false, reason: 'busy' };
  if (dnd) return { ok: false, reason: 'dnd' };
  if (panelOpen) return { ok: false, reason: 'panel-open' };
  if (quiet) return { ok: false, reason: 'quiet' };
  if (Number(recent) >= MUTTER_HOURLY_MAX) return { ok: false, reason: 'hourly-limit' };
  return { ok: true, reason: 'ok' };
}

const MEAL_TOKEN_MAX = 2;                            // 饭票上限：不累计超过 2 份
const DEFAULT_MEAL_ISSUE_AT = ['12:00', '17:30'];    // 默认发放点：午饭 / 晚饭

const DEFAULT_SETTINGS = {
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

const CATALOG = {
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

const RARITY_LABEL = { legendary: '传说', epic: '史诗', rare: '稀有', common: '普通' };

/** 给前端看的目录：补上数值与稀有度文案（FEED_VALUE 定义在下面，用函数延迟取） */
const catalogView = () =>
  Object.fromEntries(
    Object.entries(CATALOG).map(([k, v]) => [
      k,
      {
        ...v,
        rarityLabel: RARITY_LABEL[v.rarity] ?? '普通',
        value: FEED_VALUE[v.rarity] ?? 18,
      },
    ]),
  );


/** 按时段挑开场语：凌晨别喊"早上好"，深夜别喊"加油" */
function startLineFor(ts) {
  const h = new Date(ts || Date.now()).getHours();
  const pool =
    h < 6 ? ['这个点还在？我陪你一会儿', '凌晨了，小声点干活', '夜猫子，开始吧']
      : h < 11 ? ['早上好，开工', '早，今天第一轮', '清早适合做点难的']
        : h < 14 ? ['中午也别闲着', '吃完饭来一轮', '午休时间，正好']
          : h < 18 ? ['下午了，来一轮', '这个点最容易困，撑住', '下午茶时间——先做完再说']
            : h < 22 ? ['晚上好，来一轮', '今天的收尾，开始吧', '晚上安静，适合专注']
              : ['夜深了，这一轮做完就睡', '夜里的效率最高', '还醒着？那来一轮'];
  return pool[Math.floor(Math.random() * pool.length)];
}
const LINE_SUPERVISE = [
  '还剩 {m} 分钟',
  '过半了',
  '{m} 分钟，继续',
  '快到头了',
];
const LINE_DONE = ['搞定！奖励拿去', '干得漂亮，这是你的', '这轮完成，休息一下'];
const LINE_ABANDON = ['先歇着，{m} 分钟也不算白坐', '…行，下次再战', '那就先这样'];
const LINE_NOTHING = ['这轮啥也没捞着，下次加油', '运气不好，空手而归'];
const LINE_BONUS = ['塞不下那么多，这份直接进肚子了', '塞不下了，折算成饱食 +15'];

/** 喂食台词：咖啡有自己的一套，零食/饮料分开 */
function feedLineFor(item) {
  if (!item) return pick(FEED_LINES_EAT);
  if (item.kind === 'snack') return pick(FEED_LINES_EAT);
  const key = String(item.key || '');
  const isCoffee = /luckin|starbucks|coffee|咖啡/.test(key) || /瑞幸|咖啡/.test(String(item.name || ''));
  return pick(isCoffee ? FEED_LINES_COFFEE : FEED_LINES_DRINK);
}

const nowMs = () => Date.now();
const log = (m) => console.log('[sharkpig-games] ' + String(m));

/** 字段消毒：正常载入与 .lastgood 回滚共用（避免回滚绕过校验） */
function sanitizeFields(merged) {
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
  return merged;
}

function defaultState() {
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

function loadState() {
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
const BACKUP_DIR = join(dirname(STATE_FILE), 'backups');
const BACKUP_KEEP = 20;
const BACKUP_MIN_GAP = 5 * 60_000;

function listBackups() {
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
function backupNow(reason, force = false) {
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

function saveState(state) {
  try {
    // 实例仲裁（N36）：只有"当前活动实例"的 state 允许写盘。
    // 用对象身份而不是字符串 id——全局字符串会被新实例覆盖，让旧实例以为自己还活着。
    const activeToken = globalThis.__spgSaveToken;
    if (activeToken && state) {
      if (!state.__spgSaveToken) state.__spgSaveToken = activeToken;   // reset/reload 后重新加载的 state：认领
      else if (state.__spgSaveToken !== activeToken) return;           // 别的实例的 state：闭嘴
    }
    // 去抖：整份 JSON 完全一致且 5 分钟内刚写过才跳过。
// 注意（白盒 A-2）：state 里有 lastTickAt/lastDecayAt 这类每拍必变的字段，所以这条跳过条件
// 实际上几乎不会命中——真实写入频率约 30 秒一次。这里不做优化：writeFileSync+rename 是原子的，
// 30 秒一次全量写（~4KB）开销可忽略，而去掉「每拍必变」的指纹反而容易漏写。
    // N32：非活动实例禁止写盘——否则假热重载会把旧 state 盖回来
    const curInst = globalThis.__spgInst;
    if (curInst && curInst.id && globalThis.__spgSelfId && curInst.id !== globalThis.__spgSelfId) return;
    const body = JSON.stringify(state, null, 2);
    if (body === lastSaveHash && Date.now() - lastSaveAt < 300000) return;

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
  } catch (err) {
    console.warn('[sharkpig-games] 写状态失败：' + String(err));
  }
}

const pick = (pool, vars = {}) =>
  String(pool[Math.floor(Math.random() * pool.length)]).replace('{m}', String(vars.m ?? ''));

const mmss = (ms) => {
  const t = Math.max(0, Math.round(ms / 1000));
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
};

// ---------------------------------------------------------------- 宠物桥接

let petId = null;

async function discoverPet(port) {
  if (petId) return petId;
  try {
    const r = await fetch(`http://127.0.0.1:${port}${PET_ROUTE}/config`, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return null;
    const cfg = await r.json();
    for (const [kind, val] of Object.entries(cfg)) {
      if (kind === 'main' || !kind.includes('鲨猪')) continue;
      const pets = Array.isArray(val?.pets) ? val.pets : [];
      const hit = pets.find((p) => p && typeof p.id === 'string');
      if (hit) {
        petId = hit.id;
        return petId;
      }
    }
  } catch {
    /* 未启动 */
  }
  return null;
}

async function petFetch(port, path, { method = 'POST', body, lock = false, lockId = null } = {}) {
  const id = await discoverPet(port);
  if (!id) return null;
  const qs = new URLSearchParams({ pet: id, surface: 'web' });
  if (lockId) qs.set('lock', lockId);
  else if (lock && lockHandle) qs.set('lock', lockHandle);
  try {
    const r = await fetch(`http://127.0.0.1:${port}${PET_ROUTE}${path}?${qs}`, {
      method,
      headers: body ? { 'content-type': 'application/json; charset=utf-8' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      // 宠物端若半开挂起，不能让 tick 永久停在这个 await 上
      signal: AbortSignal.timeout(path === '/anim' ? 10_000 : 4000),
    });
    const j = await r.json().catch(() => null);
    if (j && j.ok === false) {
      lastPetError = { at: Date.now(), path, reason: String(j.reason || 'error'), message: String(j.message || '') };
    }
    return j;
  } catch (e) {
    lastPetError = { at: Date.now(), path, reason: 'no-response', message: String((e && (e.name || e.message)) || e) };
    return null;
  }
}

// 挂载后由 mount 注入（state 仅在 mount 作用域内），供模块级的 petSay 读取勿扰设置
let petSettings = null;

const petSay = async (port, text, duration = 4000) => {
  // 勿扰策略由 maySay(kind, settings) 统一把关；此处兜底读挂载后的设置（P 仅在 mount 作用域内可见）
  if (typeof petSettings === 'function' && petSettings() && petSettings().dnd) return;
  // 专注期间本进程持有宠物锁，宠物端要求请求带 lock=<id>，否则返回 lock-required 被静默丢弃
  const body = { text, duration, anim: false };
  const r = await petFetch(port, '/broadcast', { body, lock: true });
  if (r && r.ok === false && r.reason === 'lock-lost') {
    lockHandle = null;
    return petFetch(port, '/broadcast', { body });
  }
  return r;
};


// 强制状态动画持有宠物锁期间为 true：其它动画一律不许抢（P2 仲裁的硬闸门）
let moodHoldLocked = false;

const moodAnimUrl = (port, name) =>
  'http://127.0.0.1:' + port + PET_ROUTE + '/thumb/' + encodeURIComponent(MOOD_PET_NAME) + '/' + encodeURIComponent(name) + '.webm?v=9';   // 素材被重新生成过，换版本号强制浏览器重新取

const petAnimByName = async (port, name) => {
  // 不再自带 mood 闸门：姿态机自己也要用；其它调用方按需自行判断
  return petFetch(port, '/anim', { body: { name } });
};

const petAnimByUrl = async (port, url) => {
  // 上层（姿态机/喂食）自行决定是否让路，这里不再一票否决
  return petFetch(port, '/anim', { body: { url }, lock: true });
};

// 状态动画专用：绕过上面的闸门，但仍然带锁
const petMoodAnim = (port, name) =>
  petFetch(port, '/anim', { body: { url: moodAnimUrl(port, name) }, lock: true });

// /lock 的 lockId 是"续租"语义：空串=新建（服务器返回新 id），之后用返回的 id 续租
let lockHandle = null;
// 姿态自己的锁（与站岗的 lockHandle 分开）：冻结随机动作，让"睡觉"真的是睡觉
let poseLockId = null;
let poseLockAt = 0;
const POSE_LOCK_TTL_MS = 120_000;

async function petLock(port) {
  const res = await petFetch(port, '/lock', {
    body: { lockId: lockHandle ?? '', ttl: LOCK_TTL_MS },
  });
  if (res && res.ok && typeof res.lockId === 'string') {
    lockHandle = res.lockId;
    return res;
  }
  // 被用户交互（force release）踢掉或从未拿到：清掉句柄，重新新建一把
  if (res && (res.reason === 'lock-lost' || res.reason === 'locked')) {
    lockHandle = null;
    // 锁被别人占着就等它过期（TTL 60s），不去强抢，避免和别的插件互踢
    if (res.reason === 'locked') {
      // 我们本应在持锁状态却拿不到句柄：那把锁多半是自己的孤儿锁 → force 释放后重建（自愈）
      if (moodHoldLocked) {
        console.log('[sharkpig-games] 检测到孤儿锁，强制释放并重建');
        await petFetch(port, '/lock/release', { body: { force: true } });
        const again2 = await petFetch(port, '/lock', { body: { lockId: '', ttl: LOCK_TTL_MS } });
        if (again2 && again2.ok && typeof again2.lockId === 'string') lockHandle = again2.lockId;
        return again2;
      }
      // 别人的锁：等它过期，不抢
      return res;
    }
    const again = await petFetch(port, '/lock', { body: { lockId: '', ttl: LOCK_TTL_MS } });
    if (again && again.ok && typeof again.lockId === 'string') lockHandle = again.lockId;
    return again;
  }
  return res;
}

async function petUnlock(port, opts = {}) {
  // 强制状态动画还占着宠物时不解锁；只有状态退出 / 插件卸载才放
  if (moodHoldLocked && !opts.force) return null;
  const handle = lockHandle;
  // 没有真实句柄就别发请求：服务端编号是 lk-<时间>-<序号>，拿固定串必然 lock-lost（白盒 BUG-37）
  if (!handle) return null;
  lockHandle = null;
  
  return petFetch(port, '/lock/release', { body: { lockId: handle } });
}

const aftertasteUrl = (port) =>
  `http://127.0.0.1:${port}${PET_ROUTE}/thumb/${encodeURIComponent('鲨猪')}/${encodeURIComponent('吃什么-舔嘴回味-短')}.webm?v=1`;

const guardUrl = (port) =>
  `http://127.0.0.1:${port}${PET_ROUTE}/thumb/${encodeURIComponent('鲨猪')}/${encodeURIComponent(GUARD_ANIM)}.webm?v=3`;

// ---------------------------------------------------------------- 奖励


const pickItem = (kind, rarity) => {
  const pool = Object.entries(CATALOG).filter(([, v]) => v.kind === kind && v.rarity === rarity);
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
};


/** 出声策略：勿扰只保留"完成奖励"一句；安静只掐监督语 */
function maySay(kind, settings) {
  const st = settings || {};
  if (st.dnd) return kind === 'done';
  if (st.quiet) return kind !== 'supervise';
  return true;
}

/** 本地日期键（跨天重置用） */
function dayKey(d) {
  const x = d || new Date();
  const p = (n) => String(n).padStart(2, '0');
  return x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate());
}

/** 有效连续天数：昨天或今天没做过就算断了（只存"上次活跃日"，显示时判断） */
function activeStreak(state) {
  const st = state && state.streak;
  if (!st || !st.days || !st.last) return 0;
  const today = dayKey();
  const yKey = dayKey(new Date(Date.now() - 86400000));
  return st.last === today || st.last === yKey ? st.days : 0;
}

/** 跨天时把"今日轮数"归零（否则"今日 N 个"会永久累加、长休息节奏也错位） */
function ensureDay(s) {
  const k = dayKey();
  if (s.dayKey !== k) {
    s.dayKey = k;
    s.roundsToday = 0;
  }
}

/** HH:MM 规范化（非法返回 null）；发放时间点只认 00:00–23:59 */
const hhmmOf = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ''));
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (!(h >= 0 && h <= 23) || !(mi >= 0 && mi <= 59)) return null;
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
};

/** 发放时间点：去重、升序、最多 4 个；空/非法回落到默认 12:00 / 17:30 */
function normalizeIssueAt(list) {
  const raw = Array.isArray(list) ? list : [];
  const clean = [...new Set(raw.map(hhmmOf).filter(Boolean))].sort();
  return clean.length ? clean.slice(0, 4) : DEFAULT_MEAL_ISSUE_AT.slice();
}

const minutesOf = (hhmm) => {
  const v = hhmmOf(hhmm);
  return v ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) : null;
};

/** 下一次发放的毫秒时间戳（今天剩余的点；今天的都过了就指向明天第一个点） */
function nextIssueAt(now, settings) {
  const mins = normalizeIssueAt(settings && settings.mealIssueAt)
    .map(minutesOf).filter((v) => v !== null).sort((a, b) => a - b);
  if (!mins.length) return null;
  const d = now instanceof Date ? now : new Date(now || Date.now());
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const next = mins.find((m) => m > nowMin);
  if (next !== undefined) return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() + next * 60000;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() + mins[0] * 60000;
}

/**
 * 纯函数：某一时刻饭票应该发到多少（/meal/eval 探针也走它，测试不依赖真实时钟）。
 * - issued.day 不是今天 → 跨天/时钟回拨：只重置当天记录，不补前几天
 * - 到点就发，最多 MEAL_TOKEN_MAX 张；因上限没加上也要把点位记进 slots，避免下次重复尝试
 */
function planMealIssue({ now, settings, tokens, issued }) {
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


function rollReward(state) {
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

/** 稀有度阶梯：3 份低档合成 1 份高档 */
const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

/** 记录解锁；集齐 12 种时写成就时间 */
function markUnlocked(state, key) {
  if (!state.unlocked) state.unlocked = {};
  if (!state.unlocked[key]) state.unlocked[key] = Date.now();
  const total = Object.keys(CATALOG).length;
  if (!state.achievedAll && Object.keys(state.unlocked).length >= total) {
    state.achievedAll = Date.now();
  }
}

/** 转盘：8 格，等概率，越靠后越稀有 */
// 转盘 = 全部 12 种食材（原来只挑了 8 种）
  const WHEEL = [
    'snack.corn', 'snack.jianbing', 'snack.noodle', 'snack.chips',
    'snack.rice', 'snack.chicken', 'snack.hotpot',
    'drink.water', 'drink.tea', 'drink.mangopomelo', 'drink.chagee', 'drink.luckin',
  ];

// ---------------------------------------------------------------- 插件主体

export function apply(ctx) {
  let state = loadState();

  // 强制状态下的回应台词：点击被拦、或从菜单选动作时，让它说一句
  const MOOD_SAY = {
    full: {
      click: [
        '别戳了…撑得慌，动不了',
        '吃太饱了，让我躺会儿',
        '嗝…（肚皮朝上装死）',
        '肚子好胀，起不来',
        '再点我就赖着不动了',
        '刚吃完，消化中…',
      ],
      menu: [
        '菜单我看见了，但我懒得动',
        '你要干嘛…我起不来',
        '等我消化完再说吧',
        '这时候开番茄钟？那我躺着陪你',
        '别安排事了，先让我躺平',
      ],
    },
    faint: {
      click: [
        '……（没反应）',
        '（眼冒金星）别晃了…头晕',
        '水…给我口水…',
        '（舌头耷拉着，说不出话）',
        '（听见了，可身体不听使唤）',
        '……唔……',
      ],
      menu: [
        '（昏迷中，无法回应）',
        '菜单…看不清…',
        '（只有微弱的呼吸声）',
        '（动了动耳朵，没有更多反应）',
        '……',
      ],
    },
  };
  let lastMoodSay = { text: '', at: 0 };
  // 动作窗口：吃东西等"有始有终"的动作播完之前，强制状态动画不许抢（否则吃到一半躺下）
  let moodWakeTimer = null;
  let moodWatchMiss = 0;
  let moodWaitRetry = null;
  let lastTickError = null;   // 最近一次 tick 异常（运行期健康度）
  let lastPetError = null;    // 最近一次宠物 HTTP 失败（超时/被拒），排障用   // 进入前等 idle 的独立重试定时器
  // 进入前"等宠物回到默认闲置"的标记，和"给用户动作让路"的 deferred 分开，避免互相覆盖   // 看门狗连续命中计数
  let moodWatchDiag = null;
  const moodLog = [];   // 最近 30 条姿态动作日志（诊断用）
  function logMood(action, clip) {
    moodLog.push({ at: Date.now(), action, clip: clip || '', phase: moodAnim.phase, deferred: moodAnim.deferred ? moodAnim.deferred.clip : null });
    if (moodLog.length > 30) moodLog.shift();
  }
  const moodDiagCounts = { defer: 0, idleRepost: 0, backToPose: 0, reset: 0 };   // 分支计数（诊断）   // 看门狗诊断
  let actionBusyUntil = 0;
  let actionBusyName = '';
  function markAction(ms, name) {
    actionBusyUntil = Math.max(actionBusyUntil, nowMs() + ms);
    actionBusyName = name || '';
  }
  const actionBusy = () => nowMs() < actionBusyUntil;

  /** 强制状态下说一句；返回 { ok, reason, text } */
  async function moodSay(kind) {
    const mood = state.canteen && state.canteen.mood;
    // 存档里只存 {code, sinceAt}，forced 要按 code 判（不能读 mood.forced）
    if (!mood || !MOOD_FORCED[mood.code]) return { ok: false, reason: 'not-forced' };
    const pool = (MOOD_SAY[mood.code] || {})[kind === 'menu' ? 'menu' : 'click'];
    if (!pool || !pool.length) return { ok: false, reason: 'no-lines' };
    const ts = nowMs();
    if (ts - lastMoodSay.at < 6000) return { ok: false, reason: 'throttled', text: lastMoodSay.text };
    const cand = pool.filter((x) => x !== lastMoodSay.text);
    const text = cand[Math.floor(Math.random() * cand.length)] || pool[0];
    lastMoodSay = { text, at: ts };
    if (port) void petSay(port, text, 3500);
    return { ok: true, text, mood: mood.code };
  }
  // 新手礼包：第一次装好、库存还是空的时候给两份，避免"打开食堂什么都没有"
  if (!state.starterGranted) {
    state.starterGranted = true;
    if (!Object.keys(state.inventory || {}).length) {
      const commons = Object.keys(CATALOG).filter((k) => CATALOG[k].rarity === 'common');
      const gift = [];
      for (let i = 0; i < 2 && commons.length; i++) {
        const k = commons[Math.floor(Math.random() * commons.length)];
        state.inventory[k] = (state.inventory[k] ?? 0) + 1;
        markUnlocked(state, k);
        gift.push(CATALOG[k].name);
      }
      if (gift.length) console.log('[sharkpig-games] 新手礼包：' + gift.join('、'));
    }
    saveState(state);
  }
  let port = 0;
  let ticking = null;
  let lockTimer = null;
  let lastGuardPost = 0;
  let pendingFeed = false;   // 一次只允许一个投喂在飞行中（连点会绕过"太饱"判定）
  let lastPoseFail = null;   // 最近一次姿态投递失败（排障用）
let disposed = false;
// 点击链路诊断（/state.debug.clicks）：长轮询是否在跑、轮询了几次、收到过什么事件
const clickDiag = { running: false, polls: 0, events: 0, idleReplies: 0, lastAt: 0, lastLabel: '', lastReason: '' };
// 由 apply 安装成"本实例的判定闭包"：模块作用域每个实例各一份，旧实例的钩子仍指向旧闭包
let instanceActiveHook = () => true;      // 插件已卸载：在飞的 tick 不要再改状态
  let lastLockRenew = 0;
  let lastAnimResult = null;
  let menuTimer = null;
  let menuSig = '';
  let pollAbort = null;

  const readPort = () => {
    port = typeof ctx.webServer?.port === 'number' ? ctx.webServer.port : 0;
  };
  readPort();
  if (!port) {
    // webServer 可能晚于插件启动就绪：持续重试，拿到为止
    let tries = 0;
    const retry = () => {
      readPort();
      if (port || tries++ > 60) return;
      const id = setTimeout(retry, 1000);
      if (typeof id.unref === 'function') id.unref();
    };
    const t = setTimeout(retry, 500);
    if (typeof t.unref === 'function') t.unref();
  }

  const persist = () => saveState(state);
  const P = () => state.pomodoro;
  petSettings = () => state.pomodoro;

  // ---------------------------------------------------------------- P2 强制状态动画仲裁（宿主内存状态机）
  // idle → entering(3.6s) → looping(每 loopMs 重播) → exiting(4.0s) → idle
  const moodAnim = { phase: 'idle', code: null, since: 0, enters: 0, loops: 0, lastClip: null, lastAt: 0, error: null, deferred: null };
  let moodTimer = null;
  let moodSeq = 0;

// ══════════════════════════════════════════════════════════════════
// 极简姿态引擎（2026-11-25 重写）
//   规则只有三条：
//     1) 想显示某个姿态 → 投它的「进入」片，enterMs 后转「循环」，每 loopMs 重投一次
//     2) 姿态要结束时 → 投「退出」片，exitMs 后投「待机」，回到 idle
//     3) 不用锁、不用 deferred/waitIdle/actionBusy、不用看门狗定时器
//   抗干扰靠重投：别人插进来的动作最多显示 loopMs，然后被我们盖回来。
// ══════════════════════════════════════════════════════════════════
const moodCfg = (code) => MOOD_ANIM[code] || null;   // 被重写误删，补回
const pose = { code: null, phase: 'idle', since: 0, timer: null, stage: '', gen: 0, skipped: 0, foreignClip: '', phaseAt: 0, clipAt: 0, clip: '', blocked: null, busy: false, droppedTimers: 0, foreignSince: 0, loopDueAt: 0, loopPostedAt: 0, pb: '', endedAt: 0 };
// 热重载后旧实例的定时器仍会触发：用全局实例号做闸门，只允许最新实例投递
const poseInst = (globalThis.__poseInst = (globalThis.__poseInst || 0) + 1);
const poseAlive = () => globalThis.__poseInst === poseInst && !disposed;

/** 排一个"带代际、带阶段"的定时器：过期或阶段不符就丢弃（BUG-49） */
function poseTimer(ms, stage, fn) {
  poseClear();
  const gen = pose.gen;
  pose.stage = stage;
  pose.timer = setTimeout(() => {
    pose.timer = null;
    if (gen !== pose.gen || !poseAlive()) return;
    if (pose.phase !== stage) { pose.droppedTimers = (pose.droppedTimers || 0) + 1; return; }
    fn();
  }, ms);
  try { pose.timer.unref?.(); } catch { /* ignore */ }
}

const moodLogRing = [];
function moodLogPush(action, clip) {
  moodLogRing.push({ at: Date.now(), action, clip: clip || '', phase: pose.phase, code: pose.code });
  if (moodLogRing.length > 20) moodLogRing.shift();
}

function poseClear() {
  if (pose.timer) { clearTimeout(pose.timer); pose.timer = null; }
  pose.stage = '';
}

/** 投一个姿态片段：带锁投，锁失效时降级为无锁再试一次（BUG-48） */
async function posePost(name, gate) {
  const okNow = () => (!gate || gate()) && poseAlive();
  if (!name || !port || !okNow()) return null;
  let r = await petFetch(port, '/anim', { body: { url: moodAnimUrl(port, name) }, lock: true, lockId: poseLockId });
  if (r && r.ok === false && r.reason === 'lock-lost') {
    if (!okNow()) return null;                      // 重试前再验一次：退出/换段就别再投
    lockHandle = null;
    r = await petFetch(port, '/anim', { body: { url: moodAnimUrl(port, name) } });
  }
  if (!okNow()) return null;                        // 回写前再验一次，避免"idle + clip=循环"
  if (r === null || r === undefined) {
    pose.blocked = null;
    lastPoseFail = { name, reason: 'no-response', at: Date.now() };
    moodLogPush('fail', name);
    return null;
  }
  const reason = r && r.ok === false ? String(r.reason || '') : '';
  moodLogPush(reason ? (reason === 'lock-required' ? 'yield' : 'fail') : 'play', name);
  if (reason === 'lock-required') {
    // 别人（番茄钟站岗/喂食）正持有宠物锁：这是正常让路，不算失败
    pose.blocked = { by: 'lock', since: pose.blocked && pose.blocked.since ? pose.blocked.since : Date.now() };
    lastPoseFail = null;
  } else if (reason) {
    pose.blocked = null;
    lastPoseFail = { name, reason, at: Date.now() };
  } else {
    pose.blocked = null;
    lastPoseFail = null;
  }
  if (r && r.ok !== false) {
    pose.clip = name;
    pose.clipAt = Date.now();
    moodAnim.lastClip = name;
    moodAnim.lastAt = nowMs();
    if (r.playbackId) pose.pb = String(r.playbackId);
  }
  return r;
}

/** 保证姿态持有自己的锁（站岗在跑时不去抢，让站岗优先） */
async function poseEnsureLock() {
  if (!port) return false;
  try {
    const phase = P() && P().phase;
    if (phase && phase !== 'idle') return false;          // 番茄钟在跑：让站岗持锁
  } catch { /* ignore */ }
  if (poseLockId && Date.now() - poseLockAt < POSE_LOCK_TTL_MS / 2) return true;
  const r = await petFetch(port, '/lock', { body: { lockId: poseLockId ?? '', ttl: POSE_LOCK_TTL_MS } });
  if (r && r.ok && typeof r.lockId === 'string') { poseLockId = r.lockId; poseLockAt = Date.now(); return true; }
  poseLockId = null; poseLockAt = 0;
  return false;
}

/** 只释放自己那把锁 */
async function poseReleaseLock() {
  const mine = poseLockId;
  poseLockId = null;
  poseLockAt = 0;
  if (!mine || !port) return;
  try { await petFetch(port, '/lock/release', { body: { lockId: mine } }); } catch { /* ignore */ }
}

async function posePetLocked() {
  // 站岗（番茄钟）优先：它在专注/休息期间持有宠物锁，姿态一律让路。
  // 注意 lockHandle 是"本进程共享"的（站岗拿的也是它），所以不能用它判断"是不是别人的锁"。
  try {
    const phase = P() && P().phase;
    if (phase && phase !== 'idle') return true;      // 专注/暂停/休息：站岗在跑
  } catch { /* ignore */ }
  try {
    const j = await petFetch(port, '/state', { method: 'GET' });
    const pid = (await discoverPet(port)) || 'sharkpig1';
    const leaf = j && j.pets && j.pets[pid];
    return !!(leaf && leaf.lock && leaf.lock.data && leaf.lock.data.locked);
  } catch { return false; }
}

async function poseCurrentClip() {
  if (!port) return null;
  try {
    const j = await petFetch(port, '/state', { method: 'GET' });
    const pid = (await discoverPet(port)) || 'sharkpig1';
    const leaf = j && j.pets && j.pets[pid];
    const d = (leaf && leaf.anim && leaf.anim.data) || {};
    const name = d.url ? decodeURIComponent(String(d.url)).split('/').pop().replace(/\.webm.*/, '') : String(d.name || '');
    return name || null;   // 查不到返回 null（未知），不要谎报「是我们的」
  } catch { return null; }
}

// 已知片段时长（毫秒）：让路时按它算预算，别拿 10.6s 一刀切
const DURATION_HINTS = {
  '吃什么-舔嘴回味-短': 3300,
  '进食-快吃': 8400,
  '移动-赶路': 8300,
  '番茄钟-站岗': 10100,
};
const durationHint = (clip) => {
  if (!clip) return null;
  if (DURATION_HINTS[clip]) return DURATION_HINTS[clip];
  if (clip.startsWith('点击回应')) return 10100;
  if (clip.startsWith('吃什么')) return 10100;
  if (clip.startsWith('小动作') || clip.startsWith('工作状态')) return 10100;
  return null;
};

function poseIsOurs(clip) {
  // null / undefined / 空串一律视为「未知」：不能当成自己的片段，否则用户动作会被抢
  if (!clip) return false;
  if (getIdleClipNames().has(clip)) return true;
  return Object.values(MOOD_ANIM).some((c) => c.enter === clip || c.loop === clip || c.exit === clip);
}

async function poseEnter(code) {
  const cfg = moodCfg(code);
  if (!cfg || !poseAlive()) return;
  const gen = ++pose.gen;
  pose.code = code;
  pose.phase = 'entering'; pose.phaseAt = Date.now();
  pose.skipped = 0;   // 新姿态重新计让路（BUG-54）
  pose.foreignClip = '';
  pose.since = nowMs();
  moodAnim.code = code;
  moodAnim.phase = 'entering';
  moodAnim.since = pose.since;
  moodAnim.enters++;
  // 用户/别的插件正在演动作时，先别切：按「该片段的已知时长」等它演完（未知则最多 12 秒）
  const clipFirst = await poseCurrentClip();
  if (gen !== pose.gen || !poseAlive()) return;
  if (!poseIsOurs(clipFirst)) {
    const budget = durationHint(clipFirst) || 12_000;
    const waitUntil = Date.now() + budget + 400;
    while (Date.now() < waitUntil) {
      await new Promise((r) => setTimeout(r, 500));
      if (gen !== pose.gen || !poseAlive()) return;
      const c2 = await poseCurrentClip();
      if (poseIsOurs(c2)) break;
    }
  }
  for (let w = 0; w < 30; w++) {
    if (!(await posePetLocked())) break;
    pose.blocked = { by: 'lock', since: (pose.blocked && pose.blocked.since) || Date.now() };
    await new Promise((r) => setTimeout(r, 800));
    if (gen !== pose.gen || !poseAlive()) return;
  }
  if (await posePetLocked()) {
    // 还是被占着：不投、不抢，交给 poseGuard 在解锁后重发
    pose.blocked = { by: 'lock', since: (pose.blocked && pose.blocked.since) || Date.now() };
    pose.phase = 'idle';
    pose.code = null;
    moodAnim.phase = 'idle';
    moodAnim.code = null;
    return;
  }
  pose.blocked = null;
  const enterSentAt = Date.now();
  await posePost(cfg.enter, () => pose.gen === gen && pose.phase === 'entering');
  if (gen !== pose.gen || !poseAlive()) return;       // await 期间被切换/停止
  // 刚接手：清掉进入前的让路记账，否则上一段残留的 foreignSince 会吃掉第一轮循环的等待预算
  pose.foreignClip = '';
  pose.foreignSince = 0;
  pose.skipped = 0;
  // 本段的循环到期时刻：进入片结束前 60ms 就投循环（避免片尾闪回随机待机）
  pose.loopDueAt = enterSentAt + Math.max(200, cfg.enterMs - 500);   // 提前交接：不给随机动作留缝
  pose.loopPostedAt = 0;
  poseTimer(Math.max(200, cfg.enterMs - 500), 'entering', () => { void poseLoop(); });
}

async function poseLoop() {
  if (pose.busy) { pose.droppedTimers = (pose.droppedTimers || 0) + 1; return; }
  pose.busy = true;
  try { await poseLoopInner(); } finally { pose.busy = false; }
}

async function poseLoopInner() {
  const cfg = moodCfg(pose.code);
  if (!cfg || !poseAlive()) return;
  if (pose.phase === 'idle' || pose.phase === 'exiting') return;
  const gen = pose.gen;
  if (await posePetLocked()) {
    // 站岗/喂食正持锁：让路到底，不要强投（N17）
    pose.blocked = { by: 'lock', since: (pose.blocked && pose.blocked.since) || Date.now() };
    if (gen !== pose.gen || !poseAlive()) return;
    poseTimer(cfg.loopMs, pose.phase, () => { void poseLoop(); });
    return;
  }
  pose.blocked = null;
  const clip = await poseCurrentClip();
  if (gen !== pose.gen || pose.phase === 'exiting' || pose.phase === 'idle') return;   // BUG-50
  // 别人在演动作：按「时间预算」让路（用户动作片最长约 10s，留 0.6s 余量）
  // 宠物端把 anim.data 写回有延迟：刚投完 1.2 秒内读到的"旧片段"不算外来打断
  const justPosted = pose.clipAt && Date.now() - pose.clipAt < 1200;
  if (!poseIsOurs(clip) && !justPosted) {
    if (clip && pose.foreignClip !== clip) { pose.foreignClip = clip; pose.foreignSince = Date.now(); pose.skipped = 0; }
    if (!pose.foreignSince) pose.foreignSince = Date.now();
    // 和站岗让路保持同一套可观测语义：blocked 标明"被谁挡住"
    pose.blocked = { by: 'user', clip: pose.foreignClip, since: pose.foreignSince };
    const waited = Date.now() - (pose.foreignSince || Date.now());
    pose.skipped = (pose.skipped || 0) + 1;
    const budget = (durationHint(pose.foreignClip) || 10_600 - 400) + 400;
    if (waited < Math.min(budget, 10_600)) {
      poseTimer(500, pose.phase, () => { void poseLoop(); });
      return;
    }
    pose.skipped = 0;
    pose.foreignClip = '';
    pose.foreignSince = 0;
  }
  pose.foreignClip = '';
  pose.foreignSince = 0;
  pose.skipped = 0;
  if (pose.phase !== 'looping') pose.phaseAt = Date.now();
  pose.phase = 'looping';
  moodAnim.phase = 'looping';
  // 两件事分开：
  //   · 巡检（500ms 一次 /state）：用户点了猪，0.5 秒内就能发现并让路
  //   · 重投：只在「距上次投递 ≥ loopMs」时发生，且用精确剩余时间排期（误差 ±60ms）
  const now = Date.now();
  if (!pose.loopDueAt) pose.loopDueAt = now;          // 兜底：没设过就立刻投一次
  // 两条触发线：真实片尾信号（endedAt）优先，其次按时长估算的到期时刻
  // 防抖：一次投递后至少过 40% 片长才允许被 ended 信号触发（避免"立即 ended"打成疯转）
  const endedOk = pose.endedAt && now - (pose.loopPostedAt || 0) > Math.min(1500, cfg.loopMs * 0.4);
  // ended 信号实测比定时器更抖（3309-3921 vs 3902-4058）：只作诊断字段，不作触发条件
  const dueByEnded = false;
  if (dueByEnded || now >= pose.loopDueAt - 30) {
    const t0 = Date.now();
    moodAnim.loops++;
    const r = await posePost(cfg.loop, () => pose.gen === gen && pose.phase === 'looping');
    if (gen !== pose.gen || !poseAlive() || pose.phase !== 'looping') return;
    if (r && r.ok !== false) {
      pose.loopPostedAt = t0;
      pose.endedAt = 0;
      pose.loopDueAt = t0 + Math.max(300, cfg.loopMs - 500);   // 片长前 500ms 投下一轮（实测 60ms 太晚，会漏出随机动作）
    } else {
      pose.loopDueAt = Date.now() + 1000;                      // 失败 1 秒后重试，不白等一个 loopMs
    }
  }
  poseTimer(Math.max(60, Math.min(400, pose.loopDueAt - Date.now())), 'looping', () => { void poseLoop(); });
}

async function poseExit() {
  if (!poseAlive()) return;
  pose.gen++;
  const cfg = moodCfg(pose.code);
  if (!cfg) { await poseStop(); return; }
  poseClear();
  pose.blocked = null;
  if (pose.phase !== 'exiting') pose.phaseAt = Date.now();
  pose.phase = 'exiting'; pose.phaseAt = Date.now();
  moodAnim.phase = 'exiting';
  await posePost(cfg.exit, () => pose.phase === 'exiting');
  if (!poseAlive() || pose.phase !== 'exiting') return;
  poseTimer(Math.max(120, cfg.exitMs - 40), 'exiting', () => { void poseStop(); });
}

async function poseStop() {
  pose.gen++;
  poseClear();
  const hadPose = !!pose.code;
  pose.code = null;
  pose.phase = 'idle'; pose.phaseAt = Date.now();
  pose.skipped = 0;
  moodAnim.phase = 'idle';
  moodAnim.code = null;
  moodAnim.deferred = null;
  moodAnim.waitIdle = null;
  moodAnim.exitPending = false;
  moodHoldLocked = false;
  if (hadPose && port && poseAlive()) await posePost('待机');
  // 姿态引擎从不持锁，所以也绝不释放（lockHandle 可能是站岗/喂食的）——BUG-62
  pose.blocked = null;
  pose.foreignClip = '';
  pose.foreignSince = 0;
  await poseReleaseLock();   // 姿态结束：把冻结放开（只放自己那把）
  pose.loopDueAt = 0;
  pose.loopPostedAt = 0;
  pose.droppedTimers = 0;
}

// 兜底：任何原因导致"有姿态但没有定时器"，1 秒后自己接上（BUG-49 的最坏形态）
const poseGuard = setInterval(() => {
  if (!poseAlive()) return;
  if (!pose.code || pose.timer || pose.busy) return;
  if (pose.phase === 'exiting') void poseStop();
  else if (pose.phase === 'entering' || pose.phase === 'looping') void poseLoop();
}, 1000);
try { poseGuard.unref?.(); } catch { /* ignore */ }

    async function enterMoodAnim(code) {
  return poseEnter(code);
}

  // 看门狗：dsh-pet 自己的点击回应/悬空等动画不走我们的锁，直接查它当前播的是哪段，
  // 发现被顶掉就立刻把姿态按回去（最多 1.2 秒的视觉误差）
  let moodWatchTimer = null;
  async function moodWatchdog() {
    if (disposed) { moodWatchTimer = null; return; }   // 插件已销毁：不再自续
    if (!moodHoldLocked || !port || !moodAnim.code) {
      moodWatchTimer = setTimeout(() => { void moodWatchdog(); }, 250);
      return;
    }
    try {
      if (actionBusy()) {
        moodWatchTimer = setTimeout(() => { void moodWatchdog(); }, 250);
        return;
      }
      if (lockHandle && nowMs() - lastLockRenew > 20_000) {
        lastLockRenew = nowMs();
        await petLock(port);
      }
      const r = await fetch(`http://127.0.0.1:${port}${PET_ROUTE}/state`, { signal: AbortSignal.timeout(2500) });
      if (r.ok) {
        const j = await r.json();
        const one = j && j.pets && petId ? j.pets[petId] : null;
        const d0 = (one && one.anim && one.anim.data) || {};
        const url = d0.url ? String(d0.url) : (d0.name ? 'name:' + String(d0.name) : '');
        const cfgNow = moodCfg(moodAnim.code);
          const want = moodAnim.phase === 'entering' ? cfgNow?.enter
            : moodAnim.phase === 'exiting' ? cfgNow?.exit
            : cfgNow?.loop;
        moodWatchDiag = {
          at: nowMs(),
          got: url ? decodeURIComponent(url.split('/').pop() || '').replace(/\.webm.*/, '') : '',
          want: want || '',
          deferred: !!moodAnim.deferred,
        };

        if (url && want) {
          const gotName = url.startsWith('name:')
            ? url.slice(5)
            : decodeURIComponent(url.split('/').pop() || '').replace(/\.webm.*/, '');
          if (gotName !== want) {
            // 判据完全基于「是否回到宠物自己的默认闲置片段」，不写死秒数
            const idleNames = getIdleClipNames();
            const isIdle = idleNames.has(gotName);
            const nowW = nowMs();
            if (!moodAnim.deferred) {
              if (!isIdle) {
                // 真的在演用户动作：记录并让路，不打断
                moodAnim.deferred = { clip: gotName, at: nowW, idleStreak: 0 };
      moodDiagCounts.defer++;
                moodAnim.lastForeignAt = nowW;
                console.log('[sharkpig-games] 让路给用户动作：' + gotName);
              } else {
                // 只是默认闲置（没有动作在演）：补回姿态
                lockHandle = null;
                await petLock(port);
                await playMoodClip(want);
              }
            } else {
              // 让路中：等它连续回到默认闲置，才算动作结束
              if (isIdle) moodAnim.deferred.idleStreak = (moodAnim.deferred.idleStreak || 0) + 1;
              else moodAnim.deferred.idleStreak = 0;
              // 安全网：外部动画把姿态顶掉后，宠物可能一直不回 idle（黑盒 N1）→ 最多让路 10 秒就收回
              if (nowW - (moodAnim.deferred.at || nowW) > 10_000) moodAnim.deferred.idleStreak = 9;
              if ((moodAnim.deferred.idleStreak || 0) >= 3) {
                moodAnim.deferred = null;
                lockHandle = null;
                await petLock(port);
                await playMoodClip(want);
              }
            }
          } else {
            // 播回姿态了：清掉让路标记，否则循环重播会一直被推迟（之前这里没有 else，导致进入段卡死）
            moodAnim.deferred = null;
            moodWatchMiss = 0;
          }
        }
      }
    } catch (e) { moodWatchDiag = Object.assign({}, moodWatchDiag || {}, { err: String((e && e.message) || e) }); }
    if (disposed) { moodWatchTimer = null; return; }
    moodWatchTimer = setTimeout(() => { void moodWatchdog(); }, 250);
    if (moodWatchTimer && typeof moodWatchTimer.unref === 'function') moodWatchTimer.unref();
  }

  async function loopMoodAnim() {
  // 由极简引擎自调度，这里保持空实现兼容旧调用
  return null;
}

  async function exitMoodAnim() {
  return poseExit();
}

  function finishMoodAnim() {
  void poseStop();
}

  /**
   * 每 tick 调一次：幂等。
   * 同一个 mood.code 反复 tick 不会重复进入；只有 code 变化（或动画已结束）才重播进入段。
   */
  /** 统一的状态视图：存档里只有 {code,sinceAt}，forced/label 一律现算，避免内部调用拿到不完整对象 */
  function moodStateView() {
    const raw = state.canteen && state.canteen.mood;
    const code = (raw && raw.code) || 'ok';
    return {
      code,
      label: MOOD_LABEL[code] || '正常',
      forced: !!MOOD_FORCED[code],
      sinceAt: (raw && raw.sinceAt) || 0,
    };
  }

  async function syncMoodAnim(mood) {
    if (!mood) mood = moodStateView();
    // 兜底：外部传进来的对象可能只有 code（没有 forced），这里补齐
    if (mood && mood.forced === undefined) {
      mood = { ...mood, forced: !!MOOD_FORCED[mood.code], label: MOOD_LABEL[mood.code] || '正常' };
    }
    if (!port || !mood) return;
    // 有动作正在播（吃东西等）：等它播完再接管，避免动画被拦腰切断
    if (actionBusy()) {
      // 注意：这里绝不能 clearMoodTimer()，否则会把退出段/进入段的收尾定时器一起清掉，状态机卡死
      const wait = Math.max(120, actionBusyUntil - nowMs() + 80);
      if (!moodWakeTimer) {
        moodWakeTimer = setTimeout(() => {
          moodWakeTimer = null;
          void syncMoodAnim(moodStateView());
        }, wait);
      }
      return;
    }
    if (mood.forced) {
      if (moodAnim.code !== mood.code || moodAnim.phase === 'idle' || moodAnim.phase === 'exiting') {
        await enterMoodAnim(mood.code);
        return;
      }
      // entering/looping 由自己的定时器推进；这里只补一次续租，防止外部踢锁后没人续
      if (lockHandle && Date.now() - lastLockRenew >= 10_000) {
        lastLockRenew = Date.now();
        await petLock(port);
      }
      return;
    }
    if (moodAnim.code && moodAnim.phase !== 'exiting') await exitMoodAnim();
  }

  // ---------------------------------------------------------------- P3 碎碎念时钟
  let nextMutterAt = 0;
  const randMutterGap = () => MUTTER_MIN_MS + Math.round(Math.random() * (MUTTER_MAX_MS - MUTTER_MIN_MS));

  function initMutterClock() {
    const nowT = Date.now();
    let last = Number(state.canteen.lastMutterAt) || 0;
    if (!Number.isFinite(last) || last < 0 || last > nowT) last = 0;
    nextMutterAt = (last > 0 ? last : nowT) + randMutterGap();
    if (nextMutterAt <= nowT) nextMutterAt = nowT + randMutterGap();
  }
  initMutterClock();

  function pruneMutterLog(nowT) {
    const c = state.canteen;
    const arr = Array.isArray(c.mutterLog) ? c.mutterLog : [];
    c.mutterLog = arr.filter((t) => Number.isFinite(Number(t)) && nowT - Number(t) < 3_600_000);
    return c.mutterLog;
  }

  function pickMutterText(code) {
    const pool = MUTTER_LINES[code] || [];
    if (!pool.length) return '';
    const last = state.canteen.lastMutterText;
    const fresh = pool.filter((t) => t !== last);
    const from = fresh.length ? fresh : pool;
    return from[Math.floor(Math.random() * from.length)];
  }

  /** 好饿/好渴才碎碎念：12–25 分钟一次、每小时 ≤3 次、23–07 静默、面板开着不说 */
  function maybeMutter(moodRes, nowT) {
    const code = moodRes && moodRes.code;
    if (code !== 'hungry' && code !== 'thirsty') return;
    if (nowT < nextMutterAt) return;
    const s = P();
    const gate = mutterGate({
      moodCode: code,
      phase: s.phase,
      dnd: !!(s.settings && s.settings.dnd),
      panelOpen: !!openAt,
      quiet: quietHourValue(new Date(nowT).getHours()),
      recent: pruneMutterLog(nowT).length,
    });
    if (!gate.ok) {
      if (gate.reason === 'hourly-limit') nextMutterAt = nowT + 5 * 60_000;
      return;
    }
    const text = pickMutterText(code);
    const anim = MUTTER_ANIM[code];
    if (!text) return;
    const c = state.canteen;
    // 先落节流状态再说话：中途失败也不会下一 tick 重播
    c.lastMutterAt = nowT;
    c.lastMutterText = text;
    c.mutterLog = [...pruneMutterLog(nowT), nowT].slice(-MUTTER_HOURLY_MAX * 2);
    nextMutterAt = nowT + randMutterGap();
    persist();
    const withAnim = !(s.settings && s.settings.sound === false);
    void (async () => {
      await petSay(port, text, 5000);
      // settings.sound === false：照说，但不配动画
      if (withAnim) {
      markAction(2600, 'aftertaste');
      await petAnimByName(port, anim);
    }
    })();
  }

  const remainMs = () => {
    const s = P();
    if (s.phase === 'paused') return Math.max(0, s.pausedRemainMs);
    if (s.phase === 'idle') return 0;
    return Math.max(0, s.endsAt - nowMs());
  };

  // 菜单只是入口；开始/设置都在贴着宠物的小面板里
  // 同一个 owner 下的两个入口；菜单里不放数值（面板里看）
  // 菜单里的勿扰项跟着状态变，用户不用进面板也能静音
  const menuLabels = () => [
    '🍅 番茄钟',
    '🐷 猪猪食堂',
    (P().settings && P().settings.dnd) ? '🔕 勿扰：开' : '🔔 勿扰：关',
  ];

  async function syncMenu(force = false) {
  if (disposed) return;   // 只有卸载后才不注册；菜单注册必须始终允许（实例门在这里会挡住注册）
    const labels = menuLabels();
    const sig = labels.join('|');
    if (!force && sig === menuSig) return;
    menuSig = sig;
    if (!port) return;
    try {
      await fetch(`http://127.0.0.1:${port}${PET_ROUTE}/menu/item`, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ owner: OWNER, labels }),
        signal: AbortSignal.timeout ? AbortSignal.timeout(3000) : undefined,
      });
    } catch {
      /* ignore */
    }
  }

  /**
   * 定时发饭票：tick 与启动时调用。
   * 离线补发当天已过的发放点；跨天只补当天（不补前几天）；上限 2 张，超出作废。
   */
  async function syncMealTokens(nowOverride) {
    const c = state.canteen;
    const plan = planMealIssue({
      now: nowOverride ? new Date(nowOverride) : new Date(),
      settings: P().settings,
      tokens: c.tokens,
      issued: c.issued,
    });
    if (!plan.changed) return { changed: false, tokens: plan.tokens };
    c.tokens = plan.tokens;
    c.issued = { day: plan.day, slots: plan.slots };
    persist();
    void syncMenu(true);   // 菜单文案不含饭票，sig 不变时 syncMenu 自己会跳过
    log('饭票同步：今天已发 ' + plan.slots.join(' / ') + '，当前 ' + plan.tokens + ' 张');
    return { changed: true, tokens: plan.tokens };
  }

  // 站岗由 1 秒主时钟 drive（见 tick），这里保留空函数避免调用点报错
  const startGuardLoop = () => {};
  const stopGuardLoop = () => {};

  async function enterIdle() {
    const s = P();
    s.phase = 'idle';
    s.endsAt = 0;
    s.pausedRemainMs = 0;
    stopGuardLoop();
    if (port) await petUnlock(port);
    persist();
    await syncMenu(true);
  }

  async function startFocus(focusSec) {
    const s = P();
    const dur = Number.isFinite(focusSec) && focusSec >= 60 ? Math.round(focusSec) : s.settings.focusSec;
    s.focusSec = dur;
    s.phase = 'focus';
    s.roundStartedAt = nowMs();
    s.endsAt = s.roundStartedAt + dur * 1000;
    s.pausedRemainMs = 0;
    s.lastBeatMin = Math.ceil(dur / 60);
    s.lastAbandonRemainMs = 0;   // 新的一轮开始了，旧的撤销机会失效
    s.pausedTotalMs = 0;   // 本轮累计暂停时长
    s.interrupts = 0;      // 本轮被打断次数
    persist();
    await syncMenu(true);
    if (port) {
      startGuardLoop();
      if (maySay('start', s.settings)) void petSay(port, startLineFor(), 5000);
    }
  }

  async function finishFocus(completed) {
    const s = P();
    const now = nowMs();
    const remainBefore = s.phase === 'paused' ? Math.max(0, s.pausedRemainMs || 0) : Math.max(0, (s.endsAt || 0) - now);

    // 放弃时用"实际专注时长"（扣掉暂停时间）
    const focusMs = Number(s.focusSec ?? s.settings.focusSec ?? 1500) * 1000;
    const pausedSoFar = (s.pausedTotalMs || 0) + (s.phase === 'paused' && s.pausedAt ? now - s.pausedAt : 0);
    const elapsed = Math.max(60000, Math.min(focusMs, now - (s.roundStartedAt || now) - pausedSoFar));
    const mins = Math.max(1, Math.round(elapsed / 60000));

    stopGuardLoop();

    // —— 状态与发奖必须在任何 await 之前一次性落定，否则 tick 重入会重复结算 ——
    let reward = { type: 'none' };
    if (!completed) {
      s.phase = 'idle';
      s.endsAt = 0;
      s.pausedRemainMs = 0;
      s.lastAbandonRemainMs = remainBefore;
      persist();
    } else {
      ensureDay(s);
      s.roundsToday = (s.roundsToday || 0) + 1;
      s.roundsTotal = (s.roundsTotal || 0) + 1;

      // —— 长期反馈：每日轮数 + 连续天数 ——
      const today = dayKey();
      if (!state.dayStats || typeof state.dayStats !== 'object') state.dayStats = {};
      state.dayStats[today] = (state.dayStats[today] || 0) + 1;
      // 只留最近 30 天，别让存档无限长
      const keys = Object.keys(state.dayStats).sort();
      if (keys.length > 30) for (const k of keys.slice(0, keys.length - 30)) delete state.dayStats[k];

      const streak = state.streak && typeof state.streak === 'object' ? state.streak : { days: 0, last: '' };
      if (streak.last !== today) {
        const y = new Date(Date.now() - 86400000);
        const yKey = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
        const continueStreak = !!streak.last && streak.last === yKey;
        if (!continueStreak) {
          // 断签（或首轮）：把旧连签的「天数 + 区间两端」一起存下来，供"上次连续 N 天"显示
          if (streak.last) streak.prev = { days: streak.days || 0, from: streak.from || streak.last, to: streak.last };
          streak.from = today;
        }
        if (!streak.from) streak.from = streak.last || today;   // 老档兼容：没有 from 就补上
        streak.days = continueStreak ? (streak.days || 0) + 1 : 1;
        streak.last = today;
      }
      state.streak = streak;
      // 净专注 = 计划时长 − 暂停累计（暂停 10 分钟就不再记 25 分）
      const netSec = Math.max(60, Math.round((Number(s.focusSec ?? s.settings.focusSec ?? 1500) * 1000 - (s.pausedTotalMs || 0)) / 1000));
      state.focusTotalSec = Number(state.focusTotalSec ?? 0) + netSec;
      state.interruptsTotal = Number(state.interruptsTotal ?? 0) + (s.interrupts || 0);

      // 里程碑：累计轮数到点就记一次
      const MILESTONES = [10, 30, 60, 100, 200, 365];
      if (!Array.isArray(state.milestones)) state.milestones = [];
      for (const m of MILESTONES) {
        if (state.roundsTotal >= m && !state.milestones.includes(m)) state.milestones.push(m);
      }

      reward = rollReward(state);
      // 库存满了就换一个同类食材，避免"给了但没给"
      if (reward.type === 'item' && (state.inventory[reward.key] ?? 0) >= 99) {
        // 同类满了换同类；同类全满就换任意有空位的；实在都满，折算成一口吃的
        const alt = Object.keys(CATALOG).find((k) => CATALOG[k].kind === CATALOG[reward.key].kind && (state.inventory[k] ?? 0) < 99)
          || Object.keys(CATALOG).find((k) => (state.inventory[k] ?? 0) < 99);
        if (alt) {
          reward = { ...reward, key: alt, item: CATALOG[alt] };
        } else {
          state.canteen.satiety = Math.min(100, state.canteen.satiety + 15);
          reward = { type: 'bonus', text: '塞不下了，这份直接进肚子（饱食 +15）' };
        }
      }
      if (reward.type === 'item') {
        state.inventory[reward.key] = Math.min(99, (state.inventory[reward.key] ?? 0) + 1);
        if (!Array.isArray(state.rewardHistory)) state.rewardHistory = [];
        state.rewardHistory.push({ key: reward.key, at: now });
        if (state.rewardHistory.length > 12) state.rewardHistory = state.rewardHistory.slice(-12);
        markUnlocked(state, reward.key);
      }
      state.lastReward = { ...reward, at: now };

      const st = s.settings;
      s.cycleCount = (s.cycleCount || 0) + 1;   // 与日历日解耦：跨午夜也不会把第 4 轮降级成短休息
      const long = st.longEvery > 0 && s.cycleCount % st.longEvery === 0;
      s.breakSec = long ? st.longBreakSec : st.shortBreakSec;   // 环形进度盘要按真实时长算
      s.phase = 'break';
      s.endsAt = now + s.breakSec * 1000;
      s.interrupts = 0;   // 本轮结束，打断计数归零（总计数在 state.interruptsTotal）
      persist();

      // 完成一轮：弹出番茄钟面板（带 token 的一次性信号）
      if (s.settings.autoOpen !== false) {
        openPanel = 'pomodoro';
        flushOpenWaiters();
        openAt = now;
        const token = openAt;
        setTimeout(() => {
          if (openAt === token) openAt = 0;
        }, 6000);
      } else {
        state.rewardUnseen = now;   // 不弹面板，改用角标提示
      }
    }

    if (port) await petUnlock(port);
    await syncMenu(true);
    if (!port) return;

    if (!completed) {
      await petSay(port, pick(LINE_ABANDON, { m: mins }), 5000);
      await petAnimByName(port, '碎碎念-叉腰叹气');
      return;
    }
    if (reward.type === 'item') {
      const foodTxt = reward && reward.item ? ' ' + reward.item.emoji + ' ' + reward.item.name : '';
      const nth = Number(s.roundsToday || 0);
      const streak = activeStreak(state);
      const hh = new Date(now).getHours();
      const nthTxt = nth >= 3 ? '（今天第 ' + nth + ' 轮）' : '';
      // 深夜或今天已经做过 3 轮以上：允许收工，别一直画饼
      const wrapTxt = hh >= 23 || hh < 5 ? '，这个点了，做完就睡' : nth >= 4 ? '，今天够了' : '';
      const streakTxt = streak >= 7 ? '，第 ' + streak + ' 天了' : '';
      await petSay(port, pick(LINE_DONE) + foodTxt + nthTxt + streakTxt + wrapTxt, 6000);
      markAction(2200, 'click');
      // 庆祝片播完会由宠物端自己回 idle（锁已释放、未 frozen），不需要我们再投一次。
      // 之前这里有段 setTimeout 回待机，判的是 phase!=='idle'，而结算后相位是 'break' → 永不执行，已删。
      await petAnimByName(port, '点击回应-开心跃动');
    } else {
      await petSay(port, pick(reward.type === 'bonus' ? LINE_BONUS : LINE_NOTHING), 6000);
      await petAnimByName(port, '碎碎念-摊手耸肩');
    }
  }

  async function tick() {
    if (disposed) return;
    const s = P();
    ensureDay(s);
    // —— 饭票：到点自动发（离线补当天已过的点，上限 2 张）——
    void syncMealTokens();
    // 插件被关了很久（>2h）且这轮早该结束：按失效处理，别第二天开机白拿奖励
    if (s.phase === 'focus' && s.endsAt > 0 && Date.now() - s.endsAt > 2 * 3600 * 1000) {
      s.phase = 'idle';
      s.endsAt = 0;
      s.pausedRemainMs = 0;
      s.lastExpired = { at: Date.now(), focusSec: s.focusSec || 0 };
      persist();
      log('本轮已过期（离开超过 2 小时），不计奖励');
    }
    // 合盖/休眠：两次 tick 间隔过大说明机器睡过，把这段顺延掉，别当成"专注完成"
    {
      const nowTick = Date.now();
      const gap = s.lastTickAt ? nowTick - s.lastTickAt : 0;
      s.lastTickAt = nowTick;
      if (gap > 90 * 1000 && s.phase === 'focus' && s.endsAt > 0) {
        s.endsAt += gap;
        persist();   // 顺延要立刻落盘，否则短时间连崩两次会重复顺延
        log('检测到 ' + Math.round(gap / 60000) + ' 分钟休眠，已顺延本轮结束时间');
      }
    }
    // —— 食堂：饱食/水分随时间下降 ——
    {
      const c = state.canteen;
      const nowT = Date.now();
      if (!c.lastDecayAt) c.lastDecayAt = nowT;
      // 离线/睡眠最多按 8 小时结算，避免一觉醒来直接见底
      const rawMin = (nowT - c.lastDecayAt) / 60000;
      const min = Math.min(rawMin, 8 * 60);
        // 系统时间被回拨（甚至到未来）时不要永久冻结衰减
        if (min < 0 || !Number.isFinite(min)) {
          c.lastDecayAt = nowT;
        } else if (min > 0.05) {
        c.satiety = Math.max(0, c.satiety - min / DECAY_MIN.satiety);
        c.thirst = Math.max(0, c.thirst - min / DECAY_MIN.thirst);
        c.lastDecayAt = nowT;
        // —— 关系层：每天第一次见面，说一句"它记得你"的话 ——
    if (maySay('beg', s.settings) && port) {
      const todayM = dayKey();
      if (state.lastSeenDay !== todayM) {
        const stats = state.dayStats || {};
        const y = new Date(nowT - 86400000);
        const yKey = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
        const yRounds = stats[yKey] || 0;
        const gapDays = state.lastSeenDay ? Math.round((new Date(todayM) - new Date(state.lastSeenDay)) / 86400000) : 0;
        const fav = Object.entries(state.feedCounts || {}).sort((a, b2) => b2[1] - a[1])[0];
        let line = '';
        if (gapDays >= 2) line = gapDays + ' 天没见，我以为你把我删了';
        else if (activeStreak(state) >= 2) line = '连续第 ' + activeStreak(state) + ' 天，今天来一轮？';
        else if (yRounds > 0) line = '昨天做了 ' + yRounds + ' 轮，今天呢？';
        else if (fav && CATALOG[fav[0]]) line = '上次那个' + CATALOG[fav[0]].name + '，还有吗';
        if (line) void petSay(port, line, 5000);
        state.lastSeenDay = todayM;
      }
    }

        // 只在它闲着的时候嘟囔，专注中不打断
        const idle = s.phase === 'idle';
        if (port && idle && maySay('beg', s.settings) && c.satiety < BEG_BELOW && nowT - (c.lastBegFood ?? 0) > BEG_GAP_MS) {
          c.lastBegFood = nowT;
          void petSay(port, pick(['有点饿了…', '肚子在叫', '想吃点东西']), 4000);
        }
        if (port && idle && maySay('beg', s.settings) && c.thirst < BEG_BELOW && nowT - (c.lastBegDrink ?? 0) > BEG_GAP_MS) {
          c.lastBegDrink = nowT;
          void petSay(port, pick(['好渴…', '想喝点什么', '嘴巴干了']), 4000);
        }

        if (++canteenSaveTick >= 30) {
          canteenSaveTick = 0;
          persist();
          void syncMenu(true);
        }
      }
    }
    // —— 状态判定 / 强制状态动画仲裁 / 碎碎念：每 tick 都跑 ——
    // 不放在衰减分支里：系统时间被回拨、衰减被冻住时，状态和动画也得继续推进
    {
      const moodNowT = Date.now();
      const moodNowRes = reconcileMood(state.canteen, moodNowT);
      if (moodNowRes.changed) persist();
      if (port) {
        await syncMoodAnim(moodNowRes);
        maybeMutter(moodNowRes, moodNowT);
      }
    }
    // —— 番茄钟站岗：每 2.5s 续租锁，每 10.2s 无条件重播动画 ——
    if (s.phase === 'focus' && port && !moodHoldLocked) {
      const nowT = Date.now();
      if (nowT - lastLockRenew >= 2500) {
        lastLockRenew = nowT;
        await petLock(port);
      }
      if (lockHandle && nowT - lastGuardPost >= GUARD_REPLAY_MS) {
        lastGuardPost = nowT;
        lastAnimResult = await petAnimByUrl(port, guardUrl(port));
        if (lastAnimResult && lastAnimResult.ok === false) log('站岗动画被拒：' + JSON.stringify(lastAnimResult));
      }
    }
    if (s.phase === 'idle' || s.phase === 'paused') return;
    if (nowMs() >= s.endsAt) {
      if (s.phase === 'focus') await finishFocus(true);
      else if (s.phase === 'break') {
        s.phase = 'idle';
        s.endsAt = 0;
        persist();
        await syncMenu(true);
        if (port) await petSay(port, '休息结束，下一轮？', 4000);
      }
      return;
    }
    if (s.phase === 'focus') {
      const leftMin = Math.ceil((s.endsAt - nowMs()) / 60000);
      if (s.lastBeatMin - leftMin >= 5) {
        s.lastBeatMin = leftMin;
        // 按进度选词：20% 别说"过半了"
        const totalMin = Math.max(1, Math.round((Number(s.focusSec) || 1500) / 60));
        const donePct = Math.min(1, Math.max(0, (totalMin - leftMin) / totalMin));
        const text = donePct >= 0.8 ? pick(['快到头了', '最后一小段']) : donePct >= 0.5 ? '过半了' : '还剩 ' + leftMin + ' 分钟';
        state.lastSupervise = { text, m: leftMin, at: nowMs() };
        // 安静模式：只在面板里显示，不在嘴边冒泡
        if (port && maySay('supervise', s.settings)) await petSay(port, text, 4000);
      }
    }
  }

  let lastClick = null;
  let openAt = 0;
  // 面板打开的长轮询：菜单点击后立即唤醒前端，省掉 1 秒轮询延迟
  const openWaiters = new Set();
  function flushOpenWaiters() {
    const v = { openAt, openPanel };
    for (const w of Array.from(openWaiters)) {
      try { w(v); } catch { /* ignore */ }
    }
    openWaiters.clear();
  }
  let openPanel = 'pomodoro';
  let canteenSaveTick = 0;
  let selftest = null;
  let feedDebug = null;
  let lastPos = null;
  let feedSeq = 0; // 每次投喂自增，用来作废旧的「回到待机」定时器 // 页面每秒上报的真实位置（比例坐标）
  let selftestAt = 0;

  async function handleLabel(label) {
  clickDiag.events++; clickDiag.lastAt = Date.now(); clickDiag.lastLabel = String(label || '');
    lastClick = { label, at: nowMs() };
    if (label.includes('勿扰')) {
      const s = P();
      s.settings.dnd = !s.settings.dnd;
      persist();
      await syncMenu(true);
      if (port) {
        void petSay(port, s.settings.dnd ? '好，我不吵你了' : '那我继续陪你', 3000);
      }
      return;
    }
    if (label.includes('猪猪食堂') || label.startsWith('🍖')) {
      const token = nowMs();
      openAt = token;
      openPanel = 'canteen';
      flushOpenWaiters();
      setTimeout(() => {
        if (openAt === token) openAt = 0;
      }, 4000);
      return;
    }
    // 番茄钟菜单项：打开番茄钟面板
    if (label.includes('番茄钟') || label.startsWith('🍅')) {
      const token = nowMs();
      openAt = token;
      openPanel = 'pomodoro';
      flushOpenWaiters();
      // 一次性信号：4 秒后清零，避免前端重挂载时又弹出来
      setTimeout(() => {
        if (openAt === token) openAt = 0;
      }, 4000);
    }
  }

  async function pollClicks(ac) {
  if (disposed) return;   // 只有卸载后才停：这一层若被实例门挡住，点击就没人接了（delivered:false）
    clickDiag.running = true;
    while (!ac.signal.aborted) {
      clickDiag.polls++;
      if (!port) {
        await new Promise((r) => setTimeout(r, 1000));
        continue;
      }
      try {
        const r = await fetch(
          `http://127.0.0.1:${port}${PET_ROUTE}/menu/events?owner=${encodeURIComponent(OWNER)}&wait=20000`,
          { signal: ac.signal },
        );
        const j = await r.json();
        if (!j?.ok) {
          clickDiag.lastReason = String(j?.reason || 'not-ok');
          if (j?.reason === 'unknown-owner') await syncMenu(true);
          await new Promise((res) => setTimeout(res, 1000));
          continue;
        }
        const evs = j.events;
        // events 是完整映射 { label: petId | null }，只有值非 null 的才是"这次被点了"
        let labels = [];
        if (Array.isArray(evs)) {
          labels = evs.map((e) => (typeof e === 'string' ? e : String(e?.label ?? '')));
        } else if (evs && typeof evs === 'object') {
          labels = Object.entries(evs)
            .filter(([, v]) => v !== null && v !== undefined && v !== false)
            .map(([k]) => k);
        }
        if (!labels.length) clickDiag.idleReplies++;
        for (const label of labels) {
          if (!label) continue;
          try {
            await handleLabel(String(label));
          } catch (err) {
            lastClick = { label, at: nowMs(), error: String(err) };
          }
        }
      } catch {
        if (ac.signal.aborted) return;
        await new Promise((res) => setTimeout(res, 1500));
      }
    }
  }

  // ---------- 路由 ----------

  const json = (res, status, obj) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
  };

  /** 统一解析 JSON body：空 → {}；非对象（null/1/"x"/[]）→ null，调用方回 400 */
  async function readJsonBody(req) {
    const raw = String((await readBody(req)) || '');
    if (!raw.trim()) return {};
    const parsed = JSON.parse(raw);   // 语法错误交给上层 catch → 400
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed;
  }

  const readBody = (req) =>
    new Promise((resolve) => {
      let buf = '';
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        resolve(v);
      };
      // 客户端只发 headers 不发 body 时不能永远挂着
      const timer = setTimeout(() => finish(''), 8000);
      if (typeof timer.unref === 'function') timer.unref();
      req.on('data', (c) => {
        buf += c;
        if (buf.length > 1e6) {
          finish('');
          try { req.destroy(); } catch { /* ignore */ }
        }
      });
      req.on('end', () => { clearTimeout(timer); finish(buf); });
      req.on('close', () => { clearTimeout(timer); finish(buf); });
      req.on('error', () => { clearTimeout(timer); finish(''); });
    });

  /** 给前端/P2 动画仲裁用：始终返回 code/label/forced/sinceAt 四件套 */
  const moodView = (ts) => {
    const r = reconcileMood(state.canteen, ts);
    return { code: r.code, label: r.label, forced: r.forced, sinceAt: r.sinceAt };
  };

  const snapshot = () => {
    // 一次遍历算完 14 天：今日/近 7 天/前 7 天/逐日数组共用，避免每个请求 21 次 new Date
    const agg = (() => {
      const stats = state.dayStats || {};
      let weekNow = 0;
      let weekPrev = 0;
      const d7 = [];
      for (let i = 0; i < 14; i++) {
        const k = dayKey(new Date(Date.now() - i * 86400000));
        const c = stats[k] || 0;
        if (i < 7) {
          weekNow += c;
          d7.unshift({ d: k, n: c });
        } else {
          weekPrev += c;
        }
      }
      return { weekNow, weekPrev, d7 };
    })();
    const s = P();
    return {
      ok: true,
      phase: s.phase,
      endsAt: s.endsAt,
      remainMs: remainMs(),
      totalMs: (s.phase === 'break' ? (s.breakSec ?? s.settings.shortBreakSec) : s.focusSec) * 1000,
      roundsToday: s.roundsToday,
      roundsTotal: s.roundsTotal,
      breakLong: !!s.breakSec && s.breakSec > (s.settings.shortBreakSec || 0),
      pity: Number(state.pity || 0),
      achievedAll: state.achievedAll || 0,
      interruptsToday: s.interrupts || 0,
      interruptsTotal: state.interruptsTotal || 0,
      streakDays: activeStreak(state),
      streakRange: (() => {
        const s = state.streak;
        if (!s || !s.last) return null;
        const to = new Date(s.last + 'T00:00:00');
        if (Number.isNaN(to.getTime())) return null;
        const fmt = (d) => (d.getMonth() + 1) + '/' + d.getDate();
        // 有落盘的起点就用它（真实区间）；老档没有 from 时才退回"按天数反推"
        if (s.from) {
          const from = new Date(s.from + 'T00:00:00');
          if (!Number.isNaN(from.getTime())) return { from: fmt(from), to: fmt(to) };
        }
        // 老档没有 from：只有 days===1 时能确定区间就是当天；多天且无起点则不给区间（避免造假）
        if (Number(s.days) === 1) return { from: fmt(to), to: fmt(to) };
        return null;
      })(),
      streakPrevRange: (() => {
        const p = state.streak && state.streak.prev;
        if (!p || typeof p !== 'object' || !p.from || !p.to) return null;
        const f = new Date(p.from + 'T00:00:00');
        const t = new Date(p.to + 'T00:00:00');
        if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime())) return null;
        const fmt = (d) => (d.getMonth() + 1) + '/' + d.getDate();
        return { from: fmt(f), to: fmt(t) };
      })(),
      streakLast: (() => {
        const p = state.streak && state.streak.prev;
        if (typeof p === 'number') return p;            // 老档
        if (p && typeof p.days === 'number') return p.days;
        return (state.streak && state.streak.days) || 0;
      })(),   // 断签前的连续天数，用于"上次连续 N 天"
      weekRounds: agg.weekNow,
      milestones: state.milestones || [],
      dayStats7: agg.d7,
      weekBeforeRounds: agg.weekPrev,
      focusTotalSec: Number(state.focusTotalSec ?? 0),
      focusSec: s.focusSec,
      settings: s.settings,
      inventory: state.inventory,
      unlocked: state.unlocked || {},
      lastReward: state.lastReward,
      lastSupervise: state.lastSupervise || null,
      rewardHistory: state.rewardHistory || [],
      rewardUnseen: state.rewardUnseen || 0,
      lastExpired: state.lastExpired || null,
      undoAbandon: s.phase === 'idle' && s.lastAbandonRemainMs > 0 ? { remainMs: s.lastAbandonRemainMs } : null,
      openAt,
      openPanel,
      canteen: {
        ...state.canteen,
        mood: moodView(nowMs()),
        decayMin: DECAY_MIN,
        begBelow: BEG_BELOW,
        fullGuard: FULL_GUARD,
        meal: (() => {
          const c = state.canteen;
          const tokens = Math.max(0, Math.min(MEAL_TOKEN_MAX, Math.round(Number(c.tokens) || 0)));
          return {
            tokens,
            max: MEAL_TOKEN_MAX,
            nextAt: nextIssueAt(new Date(), P().settings),
            issueAt: normalizeIssueAt(P().settings.mealIssueAt),
            wheel: WHEEL,
          };
        })(),
      },
      selftestAt,
      lastPos,
      selftest,
      debug: {
        clicks: { ...clickDiag, running: clickDiag.running && !disposed },
      poseLock: { id: poseLockId, ageMs: poseLockId ? Date.now() - poseLockAt : 0 },
      locked: !!lockHandle,
        lastPostAt: lastGuardPost,
        lastAnim: lastAnimResult,
        moodAnim: {
          phase: moodAnim.phase,
          code: moodAnim.code,
          since: moodAnim.since,
          enters: moodAnim.enters,
          loops: moodAnim.loops,
          lastClip: moodAnim.lastClip,
          lastAt: moodAnim.lastAt,
          error: moodAnim.error,
          deferred: moodAnim.deferred ? { clip: moodAnim.deferred.clip, idleStreak: moodAnim.deferred.idleStreak || 0 } : null,
          lastForeignAt: moodAnim.lastForeignAt || 0,
          watch: moodWatchDiag,
          watchTimer: !!moodWatchTimer,
  counts: moodDiagCounts,
  lastTickError,
  lastPetError,
  pose: { code: pose.code, phase: pose.phase, phaseAt: pose.phaseAt, clip: pose.clip, clipAt: pose.clipAt, timerActive: !!pose.timer, skipped: pose.skipped, blocked: pose.blocked, busy: !!pose.busy, foreignSince: pose.foreignSince, foreignClip: pose.foreignClip, loopDueAt: pose.loopDueAt, loopPostedAt: pose.loopPostedAt, pb: pose.pb, endedAt: pose.endedAt, droppedTimers: pose.droppedTimers || 0 },
  lastPoseFail,
  actionBusyFor: Math.max(0, actionBusyUntil - nowMs()),
  waitIdle: moodAnim.waitIdle || null,
  log: moodLogRing.slice(-20),
          holdLocked: moodHoldLocked,
        },
        mutter: {
          nextAt: nextMutterAt,
          hourly: Array.isArray(state.canteen.mutterLog)
            ? state.canteen.mutterLog.filter((t) => nowMs() - Number(t) < 3_600_000).length
            : 0,
          lastAt: Number(state.canteen.lastMutterAt) || 0,
          lastText: state.canteen.lastMutterText || '',
          quiet: quietHourValue(new Date(nowMs()).getHours()),
        },
      },
      petId,
      lastClick,
      catalog: catalogView(),
    };
  };

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: ROUTE,
      handler: async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const rest = url.pathname.slice(ROUTE.length) || '/';
        try {
          if (rest.startsWith('/pic/') && req.method === 'GET') {
            const name = decodeURIComponent(rest.slice(5)).replace(/[^A-Za-z0-9._-]/g, '');
            try {
              const buf = await readFile(new URL('../assets/food/' + name, import.meta.url));
              res.statusCode = 200;
              res.setHeader('content-type', 'image/png');
              res.setHeader('cache-control', 'no-cache');
              return res.end(buf);
            } catch {
              return json(res, 404, { ok: false, error: 'not found' });
            }
          }
          // 调试接口守卫：需要自定义头。浏览器跨站 POST 无法带自定义头（会触发预检且服务端不放行），
          // 所以这既挡 CSRF，也不影响本地 curl / 测试脚本。
          const DEV_PATHS = ['/grant', '/reset', '/clear', '/selftest', '/selftest/run', '/reload', '/mood/eval', '/mood/stop', '/mutter/eval', '/meal/token', '/meal/eval', '/backup/save', '/backup/restore'];
          if (DEV_PATHS.includes(rest) && req.headers['x-dsh-games-dev'] !== '1') {
            return json(res, 403, { ok: false, reason: 'dev-only' });
          }
          // 把磁盘上的存档重新读进内存（测试结束后用，避免内存里的测试数据覆盖真实存档）
          if (rest === '/reload' && req.method === 'POST') {
            state = loadState();
            return json(res, 200, { ok: true, inventory: Object.keys(state.inventory || {}).length });
          }
          // 长轮询：菜单点击后立即返回，最迟 20 秒超时（前端会重新挂上）
          if (rest === '/wait-open' && req.method === 'GET') {
            const since = Number((req.url || '').split('since=')[1] || 0) || 0;
            if (openAt && openAt !== since) return json(res, 200, { openAt, openPanel });
            let finished = false;
            let timer = null;
            const finish = (v) => {
              if (finished) return;
              finished = true;
              openWaiters.delete(finish);
              if (timer) clearTimeout(timer);
              json(res, 200, v);
            };
            timer = setTimeout(() => finish({ openAt: 0 }), 20000);
            openWaiters.add(finish);
            req.on('close', () => {
              if (finished) return;
              finished = true;
              openWaiters.delete(finish);
              clearTimeout(timer);
            });
            return;
          }
          // 拖拽这类宠物自身交互会绕过我们的锁、把姿态顶掉；前端在拖拽结束时打这里，
          // 立刻把强制状态姿态重新按上去（最多 1 帧的视觉延迟）
          if (rest === '/mood/resync' && req.method === 'POST') {
            if (moodHoldLocked && moodAnim.code && port) {
            // 只在"确实在循环/空闲"时补姿态：进入/退出阶段一律不动，否则会把 exiting 拉回 looping（白盒 BUG-04）
            if (moodAnim.phase !== 'looping' && moodAnim.phase !== 'idle') return json(res, 200, { ok: true, skipped: true, phase: moodAnim.phase });
              lockHandle = null;                       // 拖拽可能把锁踢了，先让 petLock 重建
              const cfg = moodCfg(moodAnim.code);
              if (cfg) {
                moodAnim.phase = 'looping';
                moodAnim.since = nowMs();
                await petLock(port);
                await playMoodClip(cfg.loop);
              }
            }
            return json(res, 200, { ok: true, mood: moodView(nowMs()) });
          }
          // 强制状态下点击/菜单动作的回应：让宠物说一句（6 秒内不重复叨叨）
          if (rest === '/mood/say' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const kind = body && body.kind === 'menu' ? 'menu' : 'click';
            try {
              const r = await moodSay(kind);
              return json(res, 200, r);
            } catch (e) {
              return json(res, 500, { ok: false, reason: 'server-error', detail: String(e && e.stack || e).slice(0, 400) });
            }
          }
          // 前端自建右键菜单（强制状态下宠物本体点不动了）走这里
          if (rest === '/menu/action' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const label = body && typeof body.label === 'string' ? body.label : '';
            const okLabel = ['🍅 番茄钟', '🐷 猪猪食堂', '🔔 勿扰：关', '🔕 勿扰：开', '🍖 猪猪食堂'].includes(label)
              || label.includes('番茄钟') || label.includes('食堂') || label.includes('勿扰');
            if (!okLabel) return json(res, 400, { ok: false, reason: 'bad-label' });
            await handleLabel(label);
            return json(res, 200, { ok: true, label });
          }
          // 存档版本备份：查看 / 立即备份 / 回滚
          if (rest === '/backup/list' && req.method === 'GET') {
            const list = listBackups().map((b) => ({
              name: b.name,
              at: b.at,
              size: b.size,
              ageMin: Math.round((Date.now() - b.at) / 60000),
            }));
            return json(res, 200, { ok: true, dir: BACKUP_DIR, keep: BACKUP_KEEP, list });
          }
          if (rest === '/backup/save' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const name = backupNow((body && body.reason) || 'manual', true);
            return json(res, 200, name ? { ok: true, name } : { ok: false, reason: 'no-state-file' });
          }
          if (rest === '/backup/restore' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const want = body && typeof body.name === 'string' ? body.name.replace(/[^0-9A-Za-z._-]/g, '') : '';
            if (!want) return json(res, 400, { ok: false, reason: 'bad-request' });
            const src = join(BACKUP_DIR, want);
            if (!existsSync(src)) return json(res, 404, { ok: false, reason: 'not-found' });
            // 回滚前先把当前存档也留一份，避免回滚本身不可逆
            backupNow('before-restore', true);
            copyFileSync(src, STATE_FILE);
            state = loadState();
            persist();
            await syncMenu(true);
            return json(res, 200, { ok: true, restored: want, inventory: Object.keys(state.inventory || {}).length });
          }
          if (rest === '/state' && req.method === 'GET') return json(res, 200, snapshot());
          // 纯函数探针：传入数值 + 上一次状态 + now，只返回判定结果，不碰存档
          if (rest === '/mood/eval' && req.method === 'POST') {
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            const ts = Number.isFinite(Number(body.now)) ? Number(body.now) : nowMs();
            const mood = resolveMood(
              { satiety: body.satiety, thirst: body.thirst },
              body.prev && typeof body.prev === 'object' ? body.prev : null,
              ts,
            );
            return json(res, 200, { ok: true, mood });
          }
          // 纯函数探针：碎碎念门禁（测试与手工排查用，不读写节流状态）
          if (rest === '/mutter/eval' && req.method === 'POST') {
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            const hour = Number.isFinite(Number(body.hour)) ? Number(body.hour) : new Date(nowMs()).getHours();
            const gate = mutterGate({
              moodCode: String(body.mood ?? ''),
              phase: String(body.phase ?? 'idle'),
              dnd: !!body.dnd,
              panelOpen: !!body.panelOpen,
              quiet: body.quiet !== undefined ? !!body.quiet : quietHourValue(hour),
              recent: Math.max(0, Math.round(Number(body.recent) || 0)),
            });
            return json(res, 200, { ok: true, gate });
          }
          if (rest === '/start' && req.method === 'POST') {
            // 专注/暂停中不重开（避免重置倒计时）；休息只是建议，允许直接开下一轮
            if (P().phase === 'focus' || P().phase === 'paused') {
              return json(res, 200, { ...snapshot(), ok: false, reason: 'busy' });
            }
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            // 读 body 是异步的：这期间另一个请求可能已经开了新的一轮，必须复查
            if (P().phase === 'focus' || P().phase === 'paused') {
              return json(res, 200, { ...snapshot(), ok: false, reason: 'busy' });
            }
            if (P().phase === 'break') await enterIdle();
            const raw = Number(body.focusSec);
            // 60s ~ 24h；非法值走设置里的值
            const dur = Number.isFinite(raw) ? Math.min(86400, Math.max(60, Math.round(raw))) : undefined;
            // 把用户选的时长记进设置，下次打开面板保持
            if (dur) {
              P().settings.focusSec = dur;
              persist();
            }
            await startFocus(dur);
            return json(res, 200, snapshot());
          }
          if (rest === '/pause' && req.method === 'POST') {
            const s = P();
            if (s.phase !== 'focus') return json(res, 200, { ...snapshot(), ok: false, reason: 'wrong-phase' });
            if (s.phase === 'focus') {
              s.pausedRemainMs = Math.max(0, s.endsAt - nowMs());
              s.interrupts = (s.interrupts || 0) + 1;
              s.pausedAt = nowMs();
              if (s.pausedRemainMs <= 0) {
                await finishFocus(true);
                return json(res, 200, snapshot());
              }
              s.phase = 'paused';
              s.endsAt = 0;
              stopGuardLoop();
              persist();
              // 暂停就别继续占着宠物（否则它会僵在原地直到锁过期）
              if (port) await petUnlock(port);
              await syncMenu(true);
              if (port) await petSay(port, '暂停了？那我等你', 3000);
            }
            return json(res, 200, snapshot());
          }
          if (rest === '/resume' && req.method === 'POST') {
            const s = P();
            if (s.phase !== 'paused') return json(res, 200, { ...snapshot(), ok: false, reason: 'wrong-phase' });
            if (s.phase === 'paused') {
              // A-1：暂停超过 2 小时不再允许继续（否则暂停几天再点继续也算完成一轮、照样发奖）
              const PAUSED_MAX_MS = 2 * 60 * 60 * 1000;
              if (s.pausedAt && nowMs() - s.pausedAt > PAUSED_MAX_MS) {
                s.phase = 'idle';
                s.endsAt = 0;
                s.pausedAt = 0;
                s.pausedRemainMs = 0;
                s.pausedTotalMs = 0;
                s.lastExpired = { at: nowMs(), reason: 'paused-too-long' };
                persist();
                await syncMenu(true);
                if (port) await petSay(port, '暂停太久了，这一轮算作废', 4000);
                return json(res, 200, { ...snapshot(), ok: false, reason: 'paused-too-long' });
              }
              if (s.pausedAt) s.pausedTotalMs = (s.pausedTotalMs || 0) + Math.max(0, nowMs() - s.pausedAt);
              s.pausedAt = 0;
              s.phase = 'focus';
              s.endsAt = nowMs() + s.pausedRemainMs;
              persist();
              await syncMenu(true);
              startGuardLoop();
              if (port) await petSay(port, '继续吧', 3000);
            }
            return json(res, 200, snapshot());
          }
          if (rest === '/mood/stop' && req.method === 'POST') {
          await poseStop();   // /mood/stop 走引擎自己的收尾（BUG-52）
          moodAnim.enters = 0;
          moodAnim.loops = 0;
return json(res, 200, { ok: true, phase: moodAnim.phase, stopped: true });
        }
        if (rest === '/abandon' && req.method === 'POST') {
            const s = P();
            if (s.phase === 'focus' || s.phase === 'paused') await finishFocus(false);
            else await enterIdle();
            return json(res, 200, snapshot());
          }
          if (rest === '/feed' && req.method === 'POST') {
            if (pendingFeed) return json(res, 200, { ...snapshot(), ok: false, reason: 'busy-eating', retryInMs: 2200 });
            // 专注/休息中允许"快速投喂"：直接加数值、不播进食动画（否则会顶掉站岗并解掉锁）
            const quickFeed = P().phase !== 'idle' || pose.code !== null;   // 姿态播放中走快速投喂，不抢姿态
            pendingFeed = true;
            try {
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            const key = String(body.key ?? '');
            const item = CATALOG[key];
            if (!item) return json(res, 200, { ...snapshot(), ok: false, reason: 'unknown-item' });
            if ((state.inventory[key] ?? 0) <= 0) return json(res, 200, { ...snapshot(), ok: false, reason: 'out-of-stock' });
            if (body.dryRun) {
              // 自测专用：只算"能喂多少"，不扣库存、不改数值、不驱动宠物（浏览器侧自测会用到）
              const dryItem = CATALOG[key];
              return json(res, 200, {
                ...snapshot(),
                ok: true,
                dryRun: true,
                applied: {
                  food: dryItem.kind === 'snack' ? (dryItem.value ?? 30) : 3,
                  drink: dryItem.kind === 'drink' ? (dryItem.value ?? 30) : 2,
                },
              });
            }
            const c = state.canteen;
            // 好饱（full）状态允许喂食：用户已否决「好饱禁止喂食」，旧的 95 阈值不再拦零食
            const fullNow = reconcileMood(c, nowMs(), { userAction: true }).code === 'full';   // N27：喂到很饱时不能被 30s 保持期误判 too-full
            if (quickFeed) {
              // 专注中：只结算数值与库存，不动宠物
              if (item.kind === 'snack' && c.satiety >= FULL_GUARD && !fullNow) {
                return json(res, 200, { ...snapshot(), ok: false, reason: 'too-full' });
              }
              if (item.kind === 'drink' && c.thirst >= FULL_GUARD) {
                return json(res, 200, { ...snapshot(), ok: false, reason: 'too-full' });
              }
              state.inventory[key] = (state.inventory[key] ?? 0) - 1;
              if (state.inventory[key] <= 0) delete state.inventory[key];
              const qv = FEED_VALUE[item.rarity] ?? 22;
              const qFood = item.kind === 'snack' ? qv : 2;
              const qDrink = item.kind === 'drink' ? qv : 3;
              state.feedCounts = state.feedCounts || {};
              state.feedCounts[key] = (state.feedCounts[key] || 0) + 1;
              const qBeforeSat = c.satiety;
              const qBeforeThi = c.thirst;
              c.satiety = Math.min(100, c.satiety + qFood);
              c.thirst = Math.min(100, c.thirst + qDrink);
              const qApplied = {
                food: Math.round((c.satiety - qBeforeSat) * 10) / 10,
                drink: Math.round((c.thirst - qBeforeThi) * 10) / 10,
                overflow: Math.round(Math.max(0, qBeforeSat + qFood - 100) * 10) / 10,
              };
              reconcileMood(c, nowMs(), { userAction: true });   // N27：快速投喂同样立即生效
              persist();
              void syncMenu(true);
              if (port) await petSay(port, feedLineFor(item), 3000);
              return json(res, 200, { ...snapshot(), ok: true, fed: key, quick: true, applied: qApplied });
            }
            if (item.kind === 'snack' && c.satiety >= FULL_GUARD && !fullNow) {
              if (port) await petSay(port, pick(CANTEEN_REFUSE), 3000);
              return json(res, 200, { ...snapshot(), ok: false, reason: 'too-full' });
            }
            if (item.kind === 'drink' && c.thirst >= FULL_GUARD) {
              if (port) await petSay(port, pick(['喝不下了…', '先等一会儿再喝']), 3000);
              return json(res, 200, { ...snapshot(), ok: false, reason: 'too-full' });
            }

            // 先扣库存（避免连点重复投喂），数值等它真的开口吃再涨
            state.inventory[key] = (state.inventory[key] ?? 0) - 1;
            if (state.inventory[key] <= 0) delete state.inventory[key];

            const val = FEED_VALUE[item.rarity] ?? 18;
            const gainFood = item.kind === 'snack' ? val : 3;
            const gainDrink = item.kind === 'drink' ? val : 2;

            const placeMode = PLACE_MODE_ENABLED && body.mode === 'place' && Number.isFinite(Number(body.x)) && Number.isFinite(Number(body.y));
            const eatUrl = `http://127.0.0.1:${port}${PET_ROUTE}/thumb/${encodeURIComponent('鲨猪')}/${encodeURIComponent(GOBBLE_ANIM)}.webm?v=2`;

            if (port) {
              if (placeMode) {
                // ① 只在小猪空闲时允许（站岗中不差遣它）
                if (P().phase !== 'idle') {
                  state.inventory[key] = (state.inventory[key] ?? 0) + 1;
              persist(); // 退回库存
                  return json(res, 200, { ...snapshot(), ok: false, reason: 'pet-busy' });
                }
                const tx = Math.max(0, Math.min(1, Number(body.x)));
                // 中心对准食物：食物画在宠物图层下面，猪一站过去就把它挡住（符合"背身偷吃"的镜头）
                const ty = Math.max(0.04, Math.min(0.96, Number(body.y)));
                let sx = 0.5;
                let sy = 0.5;
                const hint = (body.from && Number.isFinite(Number(body.from.x)) && Number.isFinite(Number(body.from.y)))
                  ? body.from
                  : (lastPos && nowMs() - lastPos.at < 5000 ? lastPos : null);
                if (hint) {
                  sx = Math.max(0, Math.min(1, Number(hint.x)));
                  sy = Math.max(0, Math.min(1, Number(hint.y)));
                }
                const dist = Math.hypot(tx - sx, ty - sy);
                const dur = Math.round(Math.max(1500, Math.min(3600, 1100 + dist * 2200)));
                // 赶路专用：裁掉了原片段开头 1.75 秒静止，避免人未走、位置先飘
                const walkUrl = `http://127.0.0.1:${port}${PET_ROUTE}/thumb/${encodeURIComponent('鲨猪')}/${encodeURIComponent('移动-赶路')}.webm?v=1`;
                // ② 冻结随机行为链：走路期间只有我们能动它
                await petLock(port);
                await new Promise((r) => setTimeout(r, 120));
                // ③ 走路片段
                await petFetch(port, '/anim', { body: { url: walkUrl }, lock: true });
                await new Promise((r) => setTimeout(r, 90));
                // ④ ease-out 采样（先快后慢，到位自然减速）
                const steps = Math.max(10, Math.min(70, Math.round(dur / 40)));
                let aborted = false;
                for (let i = 1; i <= steps; i++) {
                  const u = i / steps;
                  const p = u * u * (3 - 2 * u); // smoothstep：先慢起步→加速→到位减速（ease-out 起步会像弹射）
                  const r = await petFetch(port, '/position', {
                    body: { x: sx + (tx - sx) * p, y: sy + (ty - sy) * p, mode: 'line', duration: 50 },
                    lock: true,
                  });
                  if (r && r.ok === false) {
                    // 锁被用户交互抢走：中止这次差遣，不硬拉
                    aborted = true;
                    break;
                  }
                  await new Promise((r2) => setTimeout(r2, 40));
                }
                if (aborted) {
                  state.inventory[key] = (state.inventory[key] ?? 0) + 1;
                  petUnlock(port);
                  return json(res, 200, { ...snapshot(), ok: false, reason: 'preempted' });
                }
              }
              // 原地背身猛吃
              markAction(7500, 'eat');   // 进食 4.2s + 舔嘴回味 2.6s + 余量：整段都不许抢
              const eatRes = await petFetch(port, '/anim', { body: { url: eatUrl }, lock: true }); // 持锁期间必须带 lock
              if (!eatRes || eatRes.ok === false) {
                // 动画没播成：把库存还回去，别让玩家白丢一份（白盒 BUG-27）
                state.inventory[key] = (state.inventory[key] ?? 0) + 1;
                actionBusyUntil = 0;   // 别白压 7.5 秒动作窗口
                await petUnlock(port, { force: true });
                return json(res, 200, { ...snapshot(), ok: false, reason: (eatRes && eatRes.reason) || 'anim-failed' });
              }
              // 等它转过身、真正开始吃，再让数值上涨
              await new Promise((r) => setTimeout(r, 2200));
            }

            const mySeq = ++feedSeq;
            // 吃完（约 10 秒后）主动切回待机，避免趴着的姿态被随机动作硬切
            if (port) {
              setTimeout(() => {
                if (mySeq !== feedSeq) return;
                if (P().phase !== 'idle') return;   // A-9：站岗在跑时别插回味动作
                void (async () => {
                  try {
                    markAction(3300, 'aftertaste');
                    // 喂食收尾动作：绕过「强制状态不许插动作」的闸门（否则被自己的 mood-locked 挡掉且不留痕）
                    await petFetch(port, '/anim', { body: { url: aftertasteUrl(port) }, lock: true });
                  } catch { /* ignore */ }
                })();
              }, 8300);
              setTimeout(() => {
                if (mySeq !== feedSeq) return;
                // A-9：喂完 12 秒内用户可能已经开了番茄钟——那时站岗正持锁，
                // 这里绝不能 petUnlock + 待机，否则会打断站岗一次
                if (P().phase !== 'idle') return;
                void (async () => {
                  await petUnlock(port);
                  await petFetch(port, '/anim', { body: { name: '待机' } });
                })();
              }, 11800);
            }
            state.feedCounts = state.feedCounts || {};
            state.feedCounts[key] = (state.feedCounts[key] || 0) + 1;
            const beforeSat = c.satiety;
            const beforeThi = c.thirst;
            c.satiety = Math.min(100, c.satiety + gainFood);
            c.thirst = Math.min(100, c.thirst + gainDrink);
            const applied = {
              food: Math.round((c.satiety - beforeSat) * 10) / 10,
              drink: Math.round((c.thirst - beforeThi) * 10) / 10,
              overflow: Math.round(Math.max(0, beforeSat + gainFood - 100) * 10) / 10,
            };
            reconcileMood(c, nowMs(), { userAction: true });   // N27：喂食是用户动作，跳过保持期立即生效
            persist();
            void syncMenu(true);
            // 等它真的开始咀嚼再说话（点击后约 3.2 秒）
            if (port) setTimeout(() => void petSay(port, pick(item.kind === 'snack' ? FEED_LINES_EAT : FEED_LINES_DRINK), 3000), 1000);
            return json(res, 200, { ...snapshot(), ok: true, fed: item.key ?? key, applied });
            } finally {
              pendingFeed = false;
            }
          }
          // 合成：3 份同种食材 → 1 份同类的更高稀有度
          if (rest === '/exchange' && req.method === 'POST') {
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            const key = String(body.key ?? '');
            const item = CATALOG[key];
            if (!item) return json(res, 200, { ...snapshot(), ok: false, reason: 'unknown-item' });
            if ((state.inventory[key] ?? 0) < 3) return json(res, 200, { ...snapshot(), ok: false, reason: 'not-enough' });
            const idx = RARITY_ORDER.indexOf(item.rarity);
            const nextRarity = RARITY_ORDER[idx + 1];
            if (!nextRarity) return json(res, 200, { ...snapshot(), ok: false, reason: 'max-rarity' });
            let next = Object.keys(CATALOG).filter((k) => CATALOG[k].kind === item.kind && CATALOG[k].rarity === nextRarity && (state.inventory[k] ?? 0) < 99);
            if (!next.length) return json(res, 200, { ...snapshot(), ok: false, reason: 'no-target' });
            // 优先给还没解锁过的，提高"集齐"的确定性
            const unowned = next.filter((k) => !(state.unlocked || {})[k]);
            if (unowned.length) next = unowned;

            state.inventory[key] -= 3;
            if (state.inventory[key] <= 0) delete state.inventory[key];
            const toKey = next[Math.floor(Math.random() * next.length)];
            state.inventory[toKey] = Math.min(99, (state.inventory[toKey] ?? 0) + 1);
            markUnlocked(state, toKey);
            state.rewardHistory = [...(state.rewardHistory || []), { key: toKey, at: Date.now() }].slice(-12);
            persist();
            await syncMenu(true);
            if (port) await petSay(port, '我把 ' + CATALOG[toKey].emoji + ' ' + CATALOG[toKey].name, 4000);
            return json(res, 200, { ...snapshot(), ok: true, got: { key: toKey, item: CATALOG[toKey] } });
          }
          // 撤销放弃：恢复剩余时间，不改默认时长
          if (rest === '/undo' && req.method === 'POST') {
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            const s = P();
            const s0 = P();
            // 只认服务端记下的"刚才放弃时还剩多少"：客户端传什么都不影响，也杜绝开 24h
            const serverLeft = Number(s0.lastAbandonRemainMs) || 0;
            if (serverLeft <= 0) return json(res, 200, { ...snapshot(), ok: false, reason: 'nothing-to-undo' });
            const left = Math.max(1, Math.min(86400, Math.ceil(serverLeft / 1000)));   // N26：按真实剩余，不再抬到 60s
            if (s.phase !== 'idle') return json(res, 200, { ...snapshot(), ok: false, reason: 'busy' });
            const planned = Number(s.focusSec ?? s.settings.focusSec ?? 1500);
            s.phase = 'focus';
            s.endsAt = nowMs() + left * 1000;
            s.roundStartedAt = nowMs() - Math.max(0, planned * 1000 - left * 1000);
            s.pausedRemainMs = 0;
            s.pausedTotalMs = 0;
            s.interrupts = 0;
            s.lastBeatMin = Math.ceil(left / 60);
            s.lastAbandonRemainMs = 0;
            persist();
            await syncMenu(true);
            if (port) startGuardLoop();
            return json(res, 200, { ...snapshot(), ok: true, undone: true });
          }
          if (rest === '/skip' && req.method === 'POST') {
            if (P().phase !== 'break') return json(res, 200, { ...snapshot(), ok: false, reason: 'wrong-phase' });
            if (P().phase === 'break') await enterIdle();
            return json(res, 200, snapshot());
          }
          if (rest === '/settings' && req.method === 'POST') {
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            const s = P();
            // 先把所有改动算进 patch，全部校验通过才写回（避免"报错了但已经改了"）
            const patch = {};
            const bad = [];
            for (const k of ['quiet', 'dnd', 'sound', 'autoOpen', 'devUnlimitedWheel']) {
              if (typeof body[k] === 'boolean') patch[k] = body[k];
            }
            if (Array.isArray(body.mealIssueAt)) {
              const clean = [...new Set(body.mealIssueAt.map(hhmmOf).filter(Boolean))].sort().slice(0, 4);
              if (clean.length) patch.mealIssueAt = clean;
              else bad.push('mealIssueAt');
            }
            const RANGE = { focusSec: [60, 86400], shortBreakSec: [30, 3600], longBreakSec: [30, 7200], longEvery: [1, 12] };
            for (const k of Object.keys(RANGE)) {
              if (!(k in body)) continue;
              const v = Math.round(Number(body[k]));
              const [lo, hi] = RANGE[k];
              if (Number.isFinite(v) && v >= lo && v <= hi) patch[k] = v;
              else bad.push(k);
            }
            if (bad.length) return json(res, 200, { ...snapshot(), ok: false, reason: 'bad-settings', fields: bad });
            Object.assign(s.settings, patch);
            persist();
            await syncMealTokens();   // 改了发放时间点：补发今天已过的新点位
            await syncMenu(true);
            return json(res, 200, snapshot());
          }
          // 开发用：直接给 n 张饭票（上限 2）。同时把今天已过的发放点记为已处理，避免 tick 又补
          if (rest === '/meal/token' && req.method === 'POST') {
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            const n = Math.round(Number(body.n));
            if (!Number.isFinite(n) || n < 0) return json(res, 200, { ...snapshot(), ok: false, reason: 'bad-n' });
            const c = state.canteen;
            const now = new Date();
            const nowMin = now.getHours() * 60 + now.getMinutes();
            c.tokens = Math.min(MEAL_TOKEN_MAX, n);
            c.issued = {
              day: dayKey(now),
              slots: normalizeIssueAt(P().settings.mealIssueAt).filter((p) => minutesOf(p) <= nowMin),
            };
            persist();
            await syncMenu(true);
            return json(res, 200, { ...snapshot(), ok: true, tokens: c.tokens });
          }
          // 纯函数探针：饭票发放计划（时间相关逻辑不依赖真实时钟）
          if (rest === '/meal/eval' && req.method === 'POST') {
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            const now = new Date();
            const at = hhmmOf(body.at);
            if (at) now.setHours(Number(at.slice(0, 2)), Number(at.slice(3)), 0, 0);
            const plan = planMealIssue({
              now,
              settings: { mealIssueAt: body.issueAt },
              tokens: body.tokens,
              issued: body.issued,
            });
            return json(res, 200, { ok: true, plan });
          }
          if (rest === '/pos' && req.method === 'POST') {
            try {
              const b = JSON.parse((await readBody(req)) || '{}');
              if (Number.isFinite(Number(b.x)) && Number.isFinite(Number(b.y))) {
                lastPos = { x: Math.max(0, Math.min(1, Number(b.x))), y: Math.max(0, Math.min(1, Number(b.y))), at: nowMs() };
              }
            } catch {
              /* ignore */
            }
            return json(res, 200, { ok: true });
          }
          if (rest === '/selftest/run' && req.method === 'POST') {
            selftestAt = nowMs();
            selftest = null;
            return json(res, 200, { ok: true, selftestAt });
          }
          if (rest === '/selftest' && req.method === 'POST') {
            try {
              selftest = JSON.parse((await readBody(req)) || 'null');
            } catch {
              selftest = { error: 'bad-json' };
            }
            return json(res, 200, { ok: true });
          }
          // 开发用：直接发库存（生产可删）
          // 饭点转盘：每转一次消耗 1 张饭票（devUnlimitedWheel 时不限次数、不扣票）
          if (rest === '/meal' && req.method === 'POST') {
            const c = state.canteen;
            const unlimited = !!P().settings.devUnlimitedWheel;
            const tokens = Math.max(0, Math.min(MEAL_TOKEN_MAX, Math.round(Number(c.tokens) || 0)));
            if (!unlimited && tokens < 1) {
              return json(res, 200, { ...snapshot(), ok: false, reason: 'no-token' });
            }

            const index = Math.floor(Math.random() * WHEEL.length);
            let key = WHEEL[index];
            if ((state.inventory[key] ?? 0) >= 99) {
              const alt = WHEEL.find((k) => (state.inventory[k] ?? 0) < 99);
              if (alt) key = alt;
            }
            const item = CATALOG[key];
            if (!item) return json(res, 200, { ...snapshot(), ok: false, reason: 'empty-pool' });

            state.inventory[key] = Math.min(99, (state.inventory[key] ?? 0) + 1);
            markUnlocked(state, key);
            state.rewardHistory = [...(state.rewardHistory || []), { key, at: Date.now() }].slice(-12);
            if (!unlimited) c.tokens = Math.max(0, tokens - 1);   // 成功拿到食材才扣票

            // 领到就是领到：不再"饿了就当场吃掉"（用户反馈转盘抽到却被自动吃掉，容易误以为丢东西）
            // 想吃就去食堂手动喂，数值变化也更可控
            const ate = false;
            const applied = null;
            reconcileMood(c, nowMs());
            persist();
            await syncMenu(true);
            if (port) await petSay(port, '领到 ' + item.emoji + ' ' + item.name + '，收进仓库啦', 4000);
            return json(res, 200, { ...snapshot(), ok: true, index, got: { key, item }, ate, applied });
          }

          // 开发用：清空库存
          if (rest === '/clear' && req.method === 'POST') {
            backupNow('before-clear', true);   // 清空/重置前强制留一份
            state.inventory = {};
            persist();
            await syncMenu(true);
            return json(res, 200, snapshot());
          }          if (rest === '/grant' && req.method === 'POST') {
            const body = await readJsonBody(req);
            if (!body) return json(res, 400, { ok: false, reason: 'bad-request' });
            const key = String(body.key ?? '');
            const n = Math.max(1, Math.min(20, Math.round(Number(body.n) || 1)));
            if (!CATALOG[key]) return json(res, 200, { ok: false, reason: 'unknown-item' });
            state.inventory[key] = Math.min(99, (state.inventory[key] ?? 0) + n);
            markUnlocked(state, key);
            if (Number.isFinite(Number(body.satiety))) state.canteen.satiety = Math.max(0, Math.min(100, Number(body.satiety)));
            if (Number.isFinite(Number(body.thirst))) state.canteen.thirst = Math.max(0, Math.min(100, Number(body.thirst)));
            reconcileMood(state.canteen, nowMs());
            persist();
            await syncMenu(true);
            return json(res, 200, snapshot());
          }          if (rest === '/reset' && req.method === 'POST') {
            backupNow('before-reset', true);   // 清空/重置前强制留一份
            state = defaultState();
            // 开发重置给干净状态：今天已过的发放点先记为已处理，避免 tick 立刻补票（测试才可复现）
            {
              const now = new Date();
              const nowMin = now.getHours() * 60 + now.getMinutes();
              state.canteen.issued = {
                day: dayKey(now),
                slots: normalizeIssueAt(state.pomodoro.settings.mealIssueAt).filter((p) => minutesOf(p) <= nowMin),
              };
            }
            reconcileMood(state.canteen, nowMs());
            persist();
            await syncMenu(true);
            return json(res, 200, snapshot());
          }
          return json(res, 404, { ok: false, error: 'not found' });
        } catch (err) {
          // 请求体坏了属于客户端错误：返回 400，且不回显堆栈
          const msg = String((err && err.message) || err);
          const bad = /JSON|Unexpected|Unexpected end/i.test(msg);
          return json(res, bad ? 400 : 500, { ok: false, reason: bad ? 'bad-request' : 'server-error' });
        }
      },
    }),
  );

  void syncMenu(true);
  void syncMealTokens();   // 启动补发：离线期间已过的发放点
  // 热重载/重启后若仍在专注，自动恢复站岗
  if (P().phase === 'focus') startGuardLoop();
  // 插件重载后，上一次实例的锁可能还挂在宠物上（TTL 60s）：启动时强制释放一次，否则第一次
  // playMoodClip 会拿到 lock-required，姿态按不上去
  void (async () => {
    try {
      await petFetch(port, '/lock/release', { body: { lockId: '', force: true } });
      lockHandle = null;
    } catch (e) { moodWatchDiag = Object.assign({}, moodWatchDiag || {}, { err: String((e && e.message) || e) }); }
  })();
  // 进程级兜底：单次异步异常不该让整个 DSH 挂掉（我们踩过 ReferenceError 直接 fatal load failure）
  const onAsyncError = (tag) => (e) => {
    lastTickError = { at: Date.now(), message: tag + ': ' + String((e && e.message) || e) };
    console.warn('[sharkpig-games] ' + tag + ' 已捕获（不中断宿主）：', e);
  };
  const onRejection = onAsyncError('unhandledRejection');
  const onUncaught = onAsyncError('uncaughtException');
  process.on('unhandledRejection', onRejection);
  process.on('uncaughtException', onUncaught);
  ctx.on('dispose', () => {
    disposed = true;
    try { if (globalThis.__spgInst && globalThis.__spgInst.id === INSTANCE_ID) globalThis.__spgInst = null; } catch { /* ignore */ }
    poseClear();  // 卸载：停掉姿态引擎，避免僵尸实例继续投递
    try { clearInterval(poseGuard); } catch { /* ignore */ }
    if (moodWakeTimer) { clearTimeout(moodWakeTimer); moodWakeTimer = null; }
    process.removeListener('unhandledRejection', onRejection);
    process.removeListener('uncaughtException', onUncaught);
  });

  // ── 单实例仲裁（N32）：乱序热重载时，旧实例必须彻底闭嘴 ──
  const INSTANCE_ID = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  globalThis.__spgInst = { id: INSTANCE_ID, at: Date.now() };
  globalThis.__spgSelfId = INSTANCE_ID;
  const amActive = () => {
    const cur = globalThis.__spgInst;
    return !disposed && !!cur && cur.id === INSTANCE_ID;
  };

  // 本实例的落盘令牌（对象身份，跨热重载也不会被"同名变量"覆盖）
  const mySaveToken = {};
  const myInstToken = {};
  globalThis.__spgSaveToken = mySaveToken;
  globalThis.__spgInstToken = myInstToken;
  if (state && typeof state === 'object') state.__spgSaveToken = mySaveToken;
  /** 我是不是当前活动实例（点击/菜单/落盘都先问这句） */
  const iAmActive = () => !disposed && globalThis.__spgInstToken === myInstToken;
  instanceActiveHook = iAmActive;

  void discoverPet(port);

  let tickBusy = false;
  let tickStartAt = 0;
  ticking = setInterval(() => {
    // 已不是活动实例（被新实例取代）：静默停机，绝不改状态、绝不写盘（N32）
    if (!amActive()) { try { clearInterval(ticking); } catch { /* ignore */ } return; }
    // 看门狗：上一拍卡死（宠物端无响应）超过 8s 就强制放行，避免整个插件停摆
    if (tickBusy && Date.now() - tickStartAt > 8000) {
      console.warn('[sharkpig-games] tick 超时，强制复位');
      tickBusy = false;
    }
    if (tickBusy) return;
    tickBusy = true;
    tickStartAt = Date.now();
    tick()
      .catch((e) => {
            lastTickError = { at: Date.now(), message: String((e && e.message) || e) };
            console.warn('[sharkpig-games] tick 失败：', e);
          })
      .finally(() => {
        tickBusy = false;
      });
  }, 1000);
  if (typeof ticking.unref === 'function') ticking.unref();

  // 周期性强制重注册：菜单被其它工具覆盖时能自愈
  menuTimer = setInterval(async () => {
    if (!port) return;
    try {
      const r = await fetch(`http://127.0.0.1:${port}${PET_ROUTE}/state`, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
      if (!r.ok) return;
      const j = await r.json();
      const items = j?.sections?.menu?.data?.items ?? [];
      const mine = items.filter((it) => it?.owner === OWNER).map((it) => it.label);
      const want = menuLabels();
      // 只要"实际菜单"和"应有的"不是同一组就重注册。
      // 原来只判"缺项"，所以文案过期（dnd 已是 false 但菜单还写「勿扰：开」）永远不自愈。
      const sameSet = want.length === mine.length && want.every((w) => mine.includes(w));
      if (!sameSet) await syncMenu(true);
    } catch {
      /* ignore */
    }
  }, MENU_REFRESH_MS);
  if (typeof menuTimer.unref === 'function') menuTimer.unref();

  pollAbort = new AbortController();
  void pollClicks(pollAbort);

  ctx.effect(() => () => {
    disposed = true;
    moodSeq++;
    clearMoodTimer();
    moodHoldLocked = false;
    if (port) void petUnlock(port);   // 只放自己那把（白盒 BUG-22：force 会踢掉别的持有者）
    if (ticking) clearInterval(ticking);
    if (menuTimer) clearInterval(menuTimer);
    stopGuardLoop();
    pollAbort?.abort();
    persist();
  });
}
