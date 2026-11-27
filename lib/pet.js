/**
 * 宠物 HTTP 桥接（dsh-pet 的公开接口）
 *
 * 从 lib/index.js 抽出的第五块（结构抽取，行为零改动）。
 * 这里只放「跟宠物说话」这一层：发现实例、发 HTTP、拿/续/放锁、播片段、读菜单事件。
 * 它不认识插件的业务状态（番茄钟 / 食堂 / 姿态机），业务状态一律由调用方通过
 * `settings` / `owner` / `onEventInflight` 这几根线接进来。
 *
 * 为什么 `moodHoldLocked` 不导出成可变 `let`：
 * ESM 的 import 是 live binding，只读；姿态层要给桥接层赋值会直接抛 TypeError。
 * 所以桥接层提供 setHoldLocked(v) / isHoldLocked()，姿态层只走这两个方法。
 *
 * 依赖方向：node:http ← pet.js ← index.js / pose.js
 */

import { request as httpRequest } from 'node:http';

export const PET_ROUTE = '/dsh-pet-7340';
export const MOOD_PET_NAME = '鲨猪';
export const LOCK_TTL_MS = 60_000;
export const GUARD_ANIM = '番茄钟-站岗';

/**
 * @param {{
 *   life: import('./lifecycle.js').Lifecycle,
 *   log?: (m: string) => void,
 *   now?: () => number,
 *   settings?: () => ({ dnd?: boolean } | null),
 *   owner?: string,
 *   onEventInflight?: (delta: 1 | -1) => void,
 * }} opts
 */
export function createPetBridge({ life, log, now, settings, owner = '', onEventInflight } = {}) {
  const clock = typeof now === 'function' ? now : () => Date.now();
  const warn = typeof log === 'function' ? log : (m) => console.log('[sharkpig-games] ' + String(m));
  const getSettings = typeof settings === 'function' ? settings : () => null;
  const menuOwner = String(owner || '');
  const inflight = typeof onEventInflight === 'function' ? onEventInflight : () => {};

  let petId = null;
  let lockHandle = null;
  let lastLockRenew = 0;
  let moodHoldLocked = false;
  let lastPetError = null;

  async function discover(port) {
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

  async function petFetch(port, path, { method = 'POST', body, lock = false } = {}) {
    const id = await discover(port);
    if (!id) return null;
    const qs = new URLSearchParams({ pet: id, surface: 'web' });
    if (lock && lockHandle) qs.set('lock', lockHandle);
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
        lastPetError = { at: clock(), path, reason: String(j.reason || 'error'), message: String(j.message || '') };
      }
      return j;
    } catch (e) {
      lastPetError = { at: clock(), path, reason: 'no-response', message: String((e && (e.name || e.message)) || e) };
      return null;
    }
  }

  const say = async (port, text, duration = 4000) => {
    // 勿扰策略由 maySay(kind, settings) 统一把关；此处兜底读挂载后的设置
    const s = getSettings();
    if (s && s.dnd) return;
    // 专注期间本进程持有宠物锁，宠物端要求请求带 lock=<id>，否则返回 lock-required 被静默丢弃
    const body = { text, duration, anim: false };
    const r = await petFetch(port, '/broadcast', { body, lock: true });
    if (r && r.ok === false && r.reason === 'lock-lost') {
      lockHandle = null;
      return petFetch(port, '/broadcast', { body });
    }
    return r;
  };

  async function lock(port) {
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
          warn('检测到孤儿锁，强制释放并重建');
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

  async function unlock(port, opts = {}) {
    // 强制状态动画还占着宠物时不解锁；只有状态退出 / 插件卸载才放
    if (moodHoldLocked && !opts.force) return null;
    const handle = lockHandle;
    // 没有真实句柄就别发请求：服务端编号是 lk-<时间>-<序号>，拿固定串必然 lock-lost（白盒 BUG-37）
    if (!handle) return null;
    lockHandle = null;
    return petFetch(port, '/lock/release', { body: { lockId: handle } });
  }

  // ?v= 是缓存破除号：素材每重新生成一次就 +1，否则浏览器会一直用旧片段
  // v11（2026-11-27）：好饱三段改从 11-22 原始母片重做（边缘更锐），见 scripts/rekey-full-from-kit.ps1；v10 是昏迷三段一次成型
  const animUrl = (port, name) =>
    'http://127.0.0.1:' + port + PET_ROUTE + '/thumb/' + encodeURIComponent(MOOD_PET_NAME) + '/' + encodeURIComponent(name) + '.webm?v=11';

  const animByName = async (port, name) => {
    // 不再自带 mood 闸门：姿态机自己也要用；其它调用方按需自行判断
    return petFetch(port, '/anim', { body: { name } });
  };

  const animByUrl = async (port, url) => {
    // 上层（姿态机/喂食）自行决定是否让路，这里不再一票否决
    return petFetch(port, '/anim', { body: { url }, lock: true });
  };

  // 状态动画专用：绕过上面的闸门，但仍然带锁
  const moodAnim = (port, name) =>
    petFetch(port, '/anim', { body: { url: animUrl(port, name) }, lock: true });

  const aftertasteUrl = (port) =>
    `http://127.0.0.1:${port}${PET_ROUTE}/thumb/${encodeURIComponent('鲨猪')}/${encodeURIComponent('吃什么-舔嘴回味-短')}.webm?v=1`;

  const guardUrl = (port) =>
    `http://127.0.0.1:${port}${PET_ROUTE}/thumb/${encodeURIComponent('鲨猪')}/${encodeURIComponent(GUARD_ANIM)}.webm?v=3`;

  /**
   * 用**独立短连接**读一次 /menu/events，不用全局 fetch。
   *
   * 为什么：宠物端 poll 的 waiter 是服务端对象，"读取即清空"却没有任何确认机制。若一个请求
   * 在客户端被判"连接已死"而重发（keep-alive 复用撞上 server.keepAliveTimeout=5s 关连接时
   * 就会这样），第一次到达服务端的那个 waiter 已经挂上去了——它比我们眼里这条更早，点击被它
   * 读走后写进一个没人读的 socket。热重载/冷启动这种连接大换血的时刻最容易撞上。
   * agent:false + connection:close ⇒ 每条请求一条新连接，没有"复用一条快被关掉的连接"的窗口。
   */
  function menuEventsOnce(port, waitMs, ac) {
    inflight(1);
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (fn, v) => {
        if (done) return;
        done = true;
        inflight(-1);
        if (ac) ac.signal.removeEventListener('abort', onAbort);
        fn(v);
      };
      const req = httpRequest({
        host: '127.0.0.1',
        port,
        path: `${PET_ROUTE}/menu/events?owner=${encodeURIComponent(menuOwner)}&wait=${waitMs}`,
        method: 'GET',
        agent: false,
        headers: { connection: 'close' },
      }, (res) => {
        let s = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { s += c; });
        res.on('end', () => {
          try { finish(resolve, JSON.parse(s)); } catch (e) { finish(reject, e); }
        });
        res.on('error', (e) => finish(reject, e));
      });
      const onAbort = () => { try { req.destroy(new Error('aborted')); } catch { /* ignore */ } finish(reject, new Error('aborted')); };
      req.on('error', (e) => finish(reject, e));
      // 兜底：服务端卡死时别把整条 loop 挂住（长轮询 wait + 5s）
      req.setTimeout(waitMs + 5000, () => { try { req.destroy(new Error('timeout')); } catch { /* ignore */ } finish(reject, new Error('timeout')); });
      if (ac) {
        if (ac.signal.aborted) return onAbort();
        ac.signal.addEventListener('abort', onAbort, { once: true });
      }
      req.end();
    });
  }

  return {
    // 存活权威是 index.js 的 life（SPEC-C1）；桥接层不新增第二套判定，这里只做转发
    isActive: () => (life && typeof life.isActive === 'function' ? life.isActive() : true),
    fetch: petFetch,
    say,
    lock,
    unlock,
    animByName,
    animByUrl,
    moodAnim,
    animUrl,
    aftertasteUrl,
    guardUrl,
    discover,
    menuEventsOnce,
    getPetId: () => petId,
    getLockHandle: () => lockHandle,
    setLockHandle: (v) => { lockHandle = v ?? null; },
    setHoldLocked: (v) => { moodHoldLocked = !!v; },
    isHoldLocked: () => moodHoldLocked,
    getLastPetError: () => lastPetError,
    getLastLockRenew: () => lastLockRenew,
    setLastLockRenew: (v) => { lastLockRenew = Number(v) || 0; },
  };
}
