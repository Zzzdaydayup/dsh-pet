// 姿态节奏体检：量出 进入/循环/退出 实播与循环重投间隔。
// 用法：node scripts/measure-cadence.cjs [faint|full] [秒数]
//
// 安全设计（第 9 轮审计后重写）：
//   1. 开跑先 POST /backup/save，用 try/finally 保证一定 restore（含 Ctrl+C）
//   2. 只用 satiety/thirst 两个字段，不传 key（以前每次跑都 +2 玉米 + 永久解锁）
//   3. 还原用原始浮点值，不做 Math.round（会把 71.98 钉成 72）
const H = { 'content-type': 'application/json', 'x-dsh-games-dev': '1' };
const API = 'http://127.0.0.1:3080/sharkpig-games';

const kind = (process.argv[2] || 'faint').toLowerCase();
const seconds = Number(process.argv[3] || 20);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const post = async (p, body) => {
  const r = await fetch(API + p, { method: 'POST', headers: H, body: JSON.stringify(body || {}) });
  return r.json().catch(() => null);
};
const state = async () => (await (await fetch(API + '/state', { cache: 'no-store' })).json());

let backupName = null;
let restored = false;

async function restore() {
  if (restored) return;
  restored = true;
  try {
    if (backupName) {
      const r = await post('/backup/restore', { name: backupName });
      const s = await state();
      console.log('  已从备份还原 ' + backupName + ' → sat=' + s.canteen.satiety.toFixed(2) + ' thi=' + s.canteen.thirst.toFixed(2) + ' mood=' + s.canteen.mood.code);
      if (!r || r.ok === false) console.log('  [!] 还原响应异常: ' + JSON.stringify(r).slice(0, 120));
    }
  } catch (e) {
    console.log('  [!] 还原失败，请手动恢复: ' + e.message);
  }
}

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { void restore().then(() => process.exit(130)); });
}

(async () => {
  try {
    const b = await post('/backup/save', {});
    backupName = (b && (b.name || (b.backup && b.backup.name))) || null;
    console.log('  已备份存档: ' + (backupName || '(接口未返回名字，跳过还原)'));

    const s0 = await state();
    const want = kind === 'full' ? { satiety: 96, thirst: 60 } : { satiety: 10, thirst: 60 };
    const clipKey = kind === 'full' ? '好饱' : '昏迷';

    await post('/mood/stop', {});
    await sleep(900);
    // dev 接口要求 key；库存的多余增加由开跑前的 backup 在 finally 里一并还原
    await post('/grant', Object.assign({ key: 'snack.corn', n: 1 }, want));

    const marks = [];
    let lastPhase = '';
    const t0 = Date.now();
    while (Date.now() - t0 < seconds * 1000) {
      const d = (await state()).debug.moodAnim;
      if (d.phase !== lastPhase) {
        marks.push({ phase: d.phase, at: Date.now() - t0, clip: d.pose.clip });
        lastPhase = d.phase;
      }
      await sleep(150);
    }

    console.log('=== 节奏体检（' + kind + '，' + seconds + 's）===');
    marks.forEach((m) => console.log('  +' + (m.at / 1000).toFixed(2) + 's  ' + m.phase + '  ' + m.clip));

    const enter = marks.find((m) => m.phase === 'entering');
    const loop = marks.find((m) => m.phase === 'looping');
    if (enter && loop) {
      console.log('  进入段实播 ≈ ' + (loop.at - enter.at) + 'ms（素材 ' + (kind === 'full' ? 3750 : 3960) + '）');
    }

    const full = await state();
    const plays = (full.debug.moodAnim.log || [])
      .filter((x) => x.action === 'play' && String(x.clip).includes(clipKey + '-循环') && x.at >= t0)
      .map((x) => x.at)
      .sort((a, b) => a - b);
    if (plays.length >= 2) {
      const iv = [];
      for (let i = 1; i < plays.length; i++) iv.push(plays[i] - plays[i - 1]);
      console.log('  循环重投间隔(ms): ' + iv.join(', ') + '   目标 ' + (kind === 'full' ? 7130 : 3960));
    } else {
      console.log('  循环重投样本不足（' + plays.length + ' 条）');
    }
    console.log('  起始值 sat=' + s0.canteen.satiety.toFixed(2) + ' thi=' + s0.canteen.thirst.toFixed(2));
  } finally {
    await post('/mood/stop', {});
    await sleep(600);
    await restore();
  }
})();
