// 姿态引擎「节奏体检」：一条命令量出 进入/循环/退出 的实播时长与循环重投间隔。
// 用法：node scripts/measure-cadence.cjs [faint|full] [秒数]
// 设计：不依赖审计 agent，不写存档（只用 dev 的 /grant 改数值，跑完还原）。
const H = { 'content-type': 'application/json', 'x-dsh-games-dev': '1' };
const A = 'http://127.0.0.1:3080/sharkpig-games';
const API = A;

const kind = (process.argv[2] || 'faint').toLowerCase();
const seconds = Number(process.argv[3] || 20);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = async () => (await (await fetch(API + '/state', { cache: 'no-store' })).json());
const grant = (o) => fetch(API + '/grant', { method: 'POST', headers: H, body: JSON.stringify(Object.assign({ key: 'snack.corn', n: 1 }, o)) });

(async () => {
  const s0 = await state();
  const sat0 = Math.round(s0.canteen.satiety), thi0 = Math.round(s0.canteen.thirst);
  const want = kind === 'full' ? { satiety: 96, thirst: 60 } : { satiety: 10, thirst: 60 };
  const clipKey = kind === 'full' ? '好饱' : '昏迷';

  await fetch(API + '/mood/stop', { method: 'POST', headers: H, body: '{}' });
  await sleep(900);
  await grant(want);

  const marks = [];
  let lastPhase = '';
  const t0 = Date.now();
  const seen = new Set();
  while (Date.now() - t0 < seconds * 1000) {
    const d = (await state()).debug.moodAnim;
    if (d.phase !== lastPhase) {
      marks.push({ phase: d.phase, at: Date.now() - t0, clip: d.pose.clip });
      lastPhase = d.phase;
    }
    for (const x of d.log || []) seen.add(x.at + '|' + x.clip);
    await sleep(150);
  }

  const playsOf = (n) => marks.filter((m) => m.phase === 'looping').length;
  console.log('=== 节奏体检（' + kind + '，' + seconds + 's）===');
  marks.forEach((m) => console.log('  +' + (m.at / 1000).toFixed(2) + 's  ' + m.phase + '  ' + m.clip));

  const enter = marks.find((m) => m.phase === 'entering');
  const loop = marks.find((m) => m.phase === 'looping');
  if (enter && loop) console.log('  进入段实播 ≈ ' + (loop.at - enter.at) + 'ms（素材 ' + (kind === 'full' ? 3750 : 3960) + '）');

  // 循环重投间隔：用日志里目标片段的 play 时间差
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

  await fetch(API + '/mood/stop', { method: 'POST', headers: H, body: '{}' });
  await sleep(600);
  await grant({ satiety: sat0, thirst: thi0 });
  console.log('  已还原数值 ' + sat0 + '/' + thi0);
})();
