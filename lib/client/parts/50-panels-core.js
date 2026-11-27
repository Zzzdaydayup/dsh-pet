
    function Panels() {
      const [st, setSt] = useState(null);
      const [which, setWhich] = useState(null);
      const [minutes, setMinutes] = useState(25);
      const [busy, setBusy] = useState(false);
      const [dragging, setDragging] = useState(false);
      const [selected, setSelected] = useState(null);
      const [showAll, setShowAll] = useState(false);
      // 截图辅助：?sel=xxx 时自动选中（仅调试用）
      useEffect(() => {
        try {
          const ww = window.__wantWheel;
          if (ww) { window.setTimeout(() => { try { setWheelOpen(true); } catch (e) {} }, 500); }
          if (window.__forcePrize) { window.setTimeout(() => { try { window.__lastMeal = { ok: true, got: { key: window.__forcePrize, item: {} } }; setWheelOpen(true); setWheelMsg('领到 '); } catch (e) {} }, 600); }
          const w = window.__wantSel;
          if (w) { window.setTimeout(() => setSelected(w), 400); }
        } catch { /* ignore */ }
      }, []);
      const [placing, setPlacing] = useState(false);

      // 换选中项时退出投放态（否则上次残留的 placing 会让"点牌子=直接投放"）
      // 注意：不能依赖 which——点「放桌上」会先把面板关掉（which=null），依赖 which 会让投放态被自己取消
      useEffect(() => { setPlacing(false); }, [selected]);

      // ---------- 投放模式：不加任何覆盖层，只等下一次点击 ----------
      // （不新建全屏 div：用户明确不要遮罩；直接挂 window 捕获监听，点哪儿放哪儿）
      useEffect(() => {
        if (!placing || !selected) return;
        const item = st.catalog[selected];
        const prevCursor = document.body.style.cursor;
        document.body.style.cursor = 'crosshair';

        const doPlace = async (x0, y0) => {
          const x = Math.max(0.02, Math.min(0.98, x0 / window.innerWidth));
          const y = Math.max(0.02, Math.min(0.98, y0 / window.innerHeight));
          setPlacing(false);
          setWhich(null);
          let halfH = 0.12;
          let from = null;
          try {
            const el = (petElCache && petElCache.isConnected) ? petElCache : document.querySelector('.dsh-pet-root');
            if (el) {
              const rr = el.getBoundingClientRect();
              halfH = rr.height / 2 / window.innerHeight;
              from = {
                x: Math.max(0, Math.min(1, (rr.left + rr.width / 2) / window.innerWidth)),
                y: Math.max(0, Math.min(1, (rr.top + rr.height / 2) / window.innerHeight)),
              };
            }
          } catch { /* ignore */ }
          setFood({ emoji: item ? item.emoji : '🍽', pic: item ? foodPic(selected) : null, x: x0, y: y0, fading: false });
          const res = await act('/feed', { key: selected, mode: 'place', x, y, from, halfH });
          if (res && res.ok === false) {
            setFood(null);
            setToast(res.reason === 'pet-busy' ? '它正忙着专注，先暂停再喂吧' : res.reason === 'too-full' ? '它已经吃不下了' : '没喂成，等它闲下来再试');
            window.setTimeout(() => setToast(''), 3200);
            return;
          }
          setFood((f) => (f ? { ...f, fading: true } : null));
          window.setTimeout(() => setFood(null), 450);
        };

        const onDown = (e) => {
          // 点面板自己不投（否则取消/关闭按钮也被当成投放点）
          if (e.target && e.target.closest && e.target.closest('.spg')) return;
          e.preventDefault();
          e.stopPropagation();
          void doPlace(e.clientX, e.clientY);
        };
        const onKey = (e) => { if (e.key === 'Escape') setPlacing(false); };

        window.addEventListener('pointerdown', onDown, true);
        window.addEventListener('keydown', onKey, true);
        return () => {
          document.body.style.cursor = prevCursor;
          window.removeEventListener('pointerdown', onDown, true);
          window.removeEventListener('keydown', onKey, true);
        };
      }, [placing, selected]);

      const [food, setFood] = useState(null);
      const [notice, setNotice] = useState('');
      const [wheelOpen, setWheelOpen] = useState(false);
      const [wheelRot, setWheelRot] = useState(0);
      const [wheelSpin, setWheelSpin] = useState(false);
      const [wheelMsg, setWheelMsg] = useState('');
      const [confirmAbandon, setConfirmAbandon] = useState(false);
      const [toast, setToast] = useState('');
      const [showGuide, setShowGuide] = useState(false);
      const [lastClaimKey, setLastClaimKey] = useState('');
      const [confirmLegend, setConfirmLegend] = useState(false);
      const [offline, setOffline] = useState(false);
      const [awayMin, setAwayMin] = useState(0);   // 离开超过 3 分钟后回来，给一条可操作的提示
      const [pinned, setPinned] = useState(() => {
        try { return window.localStorage.getItem('sharkpig-games:pinned') === '1'; } catch { return false; }
      });
      const [undoMs, setUndoMs] = useState(0);
      const [undoShow, setUndoShow] = useState(false);
      const [, setTick] = useState(0);
      const petRef = useRef(null);
      const closedAt = useRef(0);
      const lastOpenAt = useRef((() => {
        try {
          return Number(window.localStorage.getItem('sharkpig-games:last-open') || 0) || 0;
        } catch {
          return 0;
        }
      })());
      const prevPhase = useRef('');
      const lastSelfAt = useRef(0);
      const chimeRef = useRef(null);
      const minutesTouched = useRef(false);
      const whichRef = useRef(null);   // interval 里读最新面板状态
      const draggingRef = useRef(false);
      const pinnedRef = useRef(false);
      const stRef = useRef(null);
      const hiddenAtRef = useRef(0);
      const pollSkip = useRef(0);
      const offlineRef = useRef(false);
      const pollFail = useRef(0);
      const inflightRef = useRef({});
      const firstSync = useRef(false);
      const pageLoadedAt = useRef(Date.now()).current;
      const tickSkip = useRef(0);
      const lastLocalAt = useRef(0);
      const lastPullAt = useRef(0);
      const pokePull = useRef(null);
      const forcePull = useRef(null);   // 面板打开瞬间强刷（跳过 250ms 硬地板）
      const pokeUntil = useRef(0);   // 交互后 5 秒内保持 1s 轮询   // 点宠物时立刻拉一次，抵消降频带来的延迟
      const lastPosSent = useRef({ x: 0, y: 0, at: 0 });
      const mealTimer = useRef(null);
      const wheelInitN = useRef(0);
      useEffect(() => {
        ensurePanelCss();
        try {
          if (!window.localStorage.getItem('sharkpig-games:seen-guide')) setShowGuide(true);
        } catch {
          /* ignore */
        }
      }, []);

      useEffect(() => {
          const onVis = () => {
            if (document.hidden) {
              hiddenAtRef.current = Date.now();
              return;
            }
            const away = Date.now() - (hiddenAtRef.current || 0);
            hiddenAtRef.current = 0;
            // 离开超过 3 分钟且正在专注：不擅自暂停（切标签查资料很常见），
            // 只在面板里给一条提示 + 一键暂停，把决定权交回用户
            if (away > 180000 && stRef.current && stRef.current.phase === 'focus') {
              setAwayMin(Math.round(away / 60000));
            }
          };
          document.addEventListener('visibilitychange', onVis);
          return () => document.removeEventListener('visibilitychange', onVis);
        }, []);

      useEffect(() => {
          if (!which) return undefined;
          const panelOutside = (e) => {
            const tgt = e.target;
            if (!tgt || !tgt.closest) return;
            if (tgt.closest('.spg') || tgt.closest('.dsh-pet-root')) return;
            if (pinnedRef.current) return;   // 钉住时点外面不关
            close();
          };
          document.addEventListener('mousedown', panelOutside, true);
          return () => document.removeEventListener('mousedown', panelOutside, true);
        }, [which]);

      useEffect(() => {
        let alive = true;
        const pull = async () => {
          // 分档降频：面板开着 1s；关着 800ms（菜单点击后最多 1 拍就能开面板，SPEC-A3）；页面在后台 10s
          const nowQ = Date.now();
          const hot = Date.now() < pokeUntil.current;
          const gap = document.hidden ? 10000 : (whichRef.current || hot ? 1000 : 800);
          if (nowQ - lastPullAt.current < gap - 60) return;
          lastPullAt.current = nowQ;
          try {
            const r = await fetch(API + '/state', { cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined });
            if (!r.ok) throw new Error('http ' + r.status);   // 交给 catch 计数；原来直接 return，失败被静默吞掉
            const j = await r.json();
            if (!alive) return;
            pollFail.current = 0;
            if (offlineRef.current) { offlineRef.current = false; setOffline(false); }
            // 本地操作后的 1.2s 内忽略轮询快照，避免旧数据把面板打回去
            stRef.current = j;                                 // 面板关着也更新：点击拦截依赖它判断强制状态
        try {
          const mf = j && j.canteen && j.canteen.mood;
          window.__spgForcedMemo = mf && mf.forced ? { at: Date.now(), code: mf.code } : null;
        } catch { /* ignore */ }
        if (Date.now() - lastLocalAt.current > 1200) setSt(j);
            // 首次同步：如果接管到一轮"进行中"的专注，明确告诉用户已恢复
            if (!firstSync.current) {
              firstSync.current = true;
              if (j.phase === 'focus' || j.phase === 'paused') {
                setToast('接上了刚才那轮，还剩 ' + Math.max(1, Math.ceil((j.phase === 'paused' ? j.remainMs : Math.max(0, j.endsAt - Date.now())) / 60000)) + ' 分钟');
                window.setTimeout(() => setToast(''), 4200);
              }
              if (j.lastExpired && j.lastExpired.at > pageLoadedAt) {
                setToast('刚才那轮隔太久了，这次不算奖励');
                window.setTimeout(() => setToast(''), 5000);
              }
            }
            // 只在用户没动过步进器时用服务端值初始化，否则 1s 轮询会把用户的选择打回去
            if (!minutesTouched.current && j.settings && j.settings.focusSec) {
              setMinutes(Math.round(j.settings.focusSec / 60));
            }
            if (prevPhase.current === 'focus' && j.phase === 'break') {
              try {
                if (!chimeRef.current) chimeRef.current = createChime();
                if (stRef.current && stRef.current.settings && stRef.current.settings.sound) chimeRef.current.play();
              } catch {
              // 休息结束也响一声，去接水的人不会错过下一轮
                /* ignore */
              }
            }
              if (prevPhase.current === 'break' && j.phase === 'idle') {
                try {
                  if (!chimeRef.current) chimeRef.current = createChime();
                  if (stRef.current && stRef.current.settings && stRef.current.settings.sound) chimeRef.current.play();
                } catch { /* ignore */ }
              }
            prevPhase.current = j.phase;
            // 每秒把宠物的真实位置报给宿主（它自己走动会偏离内部坐标，只有页面知道真实值）
            try {
              // 与面板一致：优先缓存/最后交互的那只，再按名字，最后才第一个
              const hitEl = document.querySelector('.dsh-pet-hit[aria-label="' + PET_NAME + '"]');
              const el = (petElCache && petElCache.isConnected) ? petElCache : (hitEl ? hitEl.closest('.dsh-pet-root') : (lastPetRoot && lastPetRoot.isConnected ? lastPetRoot : document.querySelector('.dsh-pet-root')));
            } catch {
              /* ignore */
            }
            if (j.selftestAt && j.selftestAt !== lastSelfAt.current) {
              lastSelfAt.current = j.selftestAt;
              void runSelfTest();
            }
            if (j.openAt && j.openAt !== lastOpenAt.current) {
            try { window.localStorage.setItem('sharkpig-games:lastseen', String(Date.now())); } catch { /* ignore */ }
              lastOpenAt.current = j.openAt;
              try {
                window.localStorage.setItem('sharkpig-games:last-open', String(j.openAt));
              } catch {
                /* ignore */
              }
            if (j.openPanel !== 'canteen') { try { window.localStorage.setItem('sharkpig-games:used-pomo', '1'); } catch { /* ignore */ } }
              if (j.openAt > closedAt.current) setWhich(j.openPanel === 'canteen' ? 'canteen' : 'pomodoro');
            }
          } catch {
            pollFail.current = (pollFail.current || 0) + 1;
            // 连续 3 次拉不到状态：多半是宿主/宠物端断了，给用户一个明确说法
            if (pollFail.current >= 3 && !offlineRef.current) { offlineRef.current = true; setOffline(true); }
            /* 宿主未就绪 */
          }
        };
        void pull();
        const id = window.setInterval(pull, 1000);
        // 点宠物/面板时立刻拉一次：降频后点开右键菜单最多等 2.5 秒，这里补上即时性
        pokePull.current = () => {
          if (Date.now() - lastPullAt.current < 250) return;   // 硬地板：再密也不超过 4 次/秒
          lastPullAt.current = 0;
          void pull();
        };
        // 面板刚打开时强刷一次：新面板不能拿上一拍的旧快照（否则按钮 disabled 判成不可点）
        forcePull.current = () => { lastPullAt.current = 0; void pull(); };
        const onPoke = (e) => {
          const root = e.target && e.target.closest ? e.target.closest('.dsh-pet-root') : null;
          const el = e.target && e.target.closest ? e.target.closest('.dsh-pet-root, .spg') : null;
          if (el && pokePull.current) pokePull.current();
        };
        // 挂 window 捕获阶段：比 document/元素上的监听更早，确保抢在 dsh-pet 前面
        // 只要"按下/右键"这两个时刻的即时刷新；pointermove(60Hz) 之类会打爆请求量。
        // 原来 window 和 document 各挂一遍 = 每次单击 ×2，这里只挂 window。
        const POKE_EVENTS = ['pointerdown', 'contextmenu'];
        for (const ev of POKE_EVENTS) window.addEventListener(ev, onPoke, true);
        // 长轮询：菜单里点「猪猪食堂 / 番茄钟」时立刻打开面板，不再等 1 秒轮询
    const waitOpen = async () => {
      let backoff = 400;
      while (alive) {
        try {
          const r = await fetch(API + '/wait-open?since=' + (lastOpenAt.current || 0), { cache: 'no-store' });
          if (!r.ok) throw new Error('wait-open ' + r.status);
          const j = await r.json();
          backoff = 400;
          if (j && j.openAt && j.openAt !== lastOpenAt.current && pokePull.current) pokePull.current();
        } catch {
          // 旧版宿主没有这个接口 / 网络抖动：退避，靠 1 秒轮询兜底
          backoff = Math.min(1500, backoff + 300);
        }
        await new Promise((res) => setTimeout(res, backoff));
      }
    };
    void waitOpen();
    // 拖拽（dsh-pet 自己的"悬空"动画）会绕过锁把姿态顶掉：松手后立刻让宿主把姿态重新按上
    // 拖拽（dsh-pet 自己的「悬空」动画）会绕过锁顶掉姿态：只有真的拖动过，松手后才让宿主重新按上
    // 只有按下后移动超过阈值才算「拖拽」（单击不触发 resync；白盒 BUG-13）
    let dragMoved = false;
    let dragFrom = null;
    const onDragDown = (e) => {
      const el = e.target && e.target.closest ? e.target.closest('.dsh-pet-root') : null;
      if (!el) return;
      dragMoved = false;
      dragFrom = { x: e.clientX, y: e.clientY };
      window.addEventListener('pointermove', onDragMove, true);
    };
    const onDragMove = (e) => {
      if (!dragFrom) return;
      if (Math.abs(e.clientX - dragFrom.x) + Math.abs(e.clientY - dragFrom.y) > 6) dragMoved = true;
    };
    const onDrop = () => {
      window.removeEventListener('pointermove', onDragMove, true);
      dragFrom = null;
      if (!dragMoved) return;   // 单击不算拖拽
      dragMoved = false;
      window.setTimeout(() => {
        fetch(API + '/mood/resync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
          .catch(() => {});
      }, 260);
    };
    document.addEventListener('pointerdown', onDragDown, true);
    document.addEventListener('pointerup', onDrop, true);
        return () => {
          document.removeEventListener('pointerup', onDrop, true);
          window.removeEventListener('pointermove', onDragMove, true);
          document.removeEventListener('pointerdown', onDragDown, true);
          document.removeEventListener('pointerup', onDrop, true);
          window.removeEventListener('pointermove', onDragMove, true);
          alive = false;
          for (const ev of POKE_EVENTS) {
        window.removeEventListener(ev, onPoke, true);
        document.removeEventListener(ev, onPoke, true);
      }
          window.clearInterval(id);
        };
      }, []);

      useEffect(() => {
        const id = window.setInterval(() => {
          // 页面在后台、或面板关着且没有倒计时时，不必 4 次/秒重算位置（省大量强制布局）
          const st0 = stRef.current;
          const needFast = !document.hidden && (whichRef.current || (st0 && st0.phase !== 'idle'));
          if (!needFast) {
            tickSkip.current = (tickSkip.current + 1) % 4;
            if (tickSkip.current !== 0) return;
          }
          petRef.current = findPetRect();
          setTick((n) => n + 1);
        }, 250);
        return () => window.clearInterval(id);
      }, []);

      useEffect(() => {
        let start = null;
        const petRoot = () => {
          try {
            // aria-label 在 .dsh-pet-hit 上：先按名字找，再退回缓存/第一个
            const hit2 = document.querySelector('.dsh-pet-hit[aria-label="' + PET_NAME + '"]');
            if (hit2 && hit2.closest) return hit2.closest('.dsh-pet-root');
            if (petElCache && petElCache.isConnected) return petElCache;
            return document.querySelector('.dsh-pet-root');
          } catch {
            return null;
          }
        };
        const down = (e) => {
          const root = petRoot();
          if (!root || !root.contains(e.target)) return;
          start = { x: e.clientX, y: e.clientY };
        };
        const move = (e) => {
          if (!start) return;
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) setDragging(true);
        };
        const up = () => {
          start = null;
          setDragging(false);
        };
        window.addEventListener('pointerdown', down, true);
        window.addEventListener('pointermove', move, true);
        window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', up, true);
        return () => {
          window.removeEventListener('pointerdown', down, true);
          window.removeEventListener('pointermove', move, true);
          window.removeEventListener('pointerup', up, true);
          window.removeEventListener('pointercancel', up, true);
        };
      }, []);

      useEffect(() => {
        const onKey = (e) => {
          if (e.key === 'Escape') {
          if (placing) setPlacing(false);
          else if (whichRef.current) close();   // Esc 关面板（键盘用户唯一的退出路径）
        }
        };
        // Ctrl+Alt+P：键盘用户的唯一入口。没开面板就开面板；开着就按相位 开始/暂停/继续
        const onHotkey = (e) => {
          if (!(e.ctrlKey && e.altKey && (e.key === 'p' || e.key === 'P'))) return;
          e.preventDefault();
          const cur = stRef.current;
          if (!whichRef.current) {
            setWhich('pomodoro');
            return;
          }
          const phase = cur && cur.phase;
          if (phase === 'focus') void act('/pause');
          else if (phase === 'paused') void act('/resume');
          else if (phase === 'idle') void act('/start', { focusSec: (parseInt(String(minutes), 10) || 25) * 60 });
          else if (phase === 'break') setToast('休息中，等这轮结束再开');
        };
        window.addEventListener('keydown', onKey);
        window.addEventListener('keydown', onHotkey);
        return () => {
          window.removeEventListener('keydown', onKey);
          window.removeEventListener('keydown', onHotkey);
        };
      }, [placing, minutes]);

      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

      /** 自测 v2：每 100ms 抓"用户看到的画面"（视频缩略图 + 矩形 + 视频源切换） */
      const runSelfTest = async () => {
        const out = { at: Date.now(), samples: [], events: [], feed: null };
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const petRoot = () => {
          try {
            return document.querySelector('.dsh-pet-root');
          } catch {
            return null;
          }
        };
        const frontVideo = () => {
          const root = petRoot();
          if (!root) return null;
          const vids = root.querySelectorAll('video.dsh-pet-video');
          for (const v of vids) if (v.classList.contains('is-front')) return v;
          return vids[0] ?? null;
        };
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        const ctx = canvas.getContext('2d');
        const snap = (t0) => {
          const n = Date.now();
          const root = petRoot();
          const v = frontVideo();
          const r = root ? root.getBoundingClientRect() : null;
          let thumb = '';
          const wantThumb = (window.__selfSample = (window.__selfSample || 0) + 1) % 5 === 1;
          try {
            if (wantThumb && v && v.readyState >= 2 && v.videoWidth > 0) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              thumb = canvas.toDataURL('image/jpeg', 0.7);
            }
          } catch {
            /* 跨域/未就绪 */
          }
          return {
            t: n - t0,
            x: r ? Math.round(r.left) : -1,
            y: r ? Math.round(r.top) : -1,
            src: v ? String(v.currentSrc || v.src || '').slice(-24) : '',
            vtime: v ? Math.round((v.currentTime || 0) * 1000) : -1,
            thumb,
          };
        };

        const root = petRoot();
        if (!root) {
          out.error = 'no-pet-root';
        } else {
          const t0 = Date.now();
          const before = root.getBoundingClientRect();
          const TX = before.left < window.innerWidth / 2 ? 0.85 : 0.15;
          const TY = before.top < window.innerHeight / 2 ? 0.8 : 0.2;
          out.target = { TX, TY, from: [Math.round(before.left), Math.round(before.top)], vw: window.innerWidth, vh: window.innerHeight };

          // 采样跑 9 秒；第 400ms 时才真正触发投喂，观察"投放前 / 移动中 / 到达后"三段
          for (let i = 0; i < 90; i++) {
            if (i === 4) {
              // 记录食物图标出现（我们自己的 DOM 节点）
              try {
                fetch(API + '/feed', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json', 'x-dsh-games-dev': '1' },
                  // 自测绝不能吃用户的库存：dryRun 让宿主只做数学校验
                  body: JSON.stringify({ key: 'snack.chips', mode: 'place', x: TX, y: TY, dryRun: true }),
                })
                  .then((x) => x.json())
                  .then((j) => {
                    out.feed = { ok: j.ok, reason: j.reason ?? null, at: Date.now() - t0 };
                  })
                  .catch((e) => {
                    out.feed = { ok: false, reason: String(e) };
                  });
              } catch (err) {
                out.feed = { ok: false, reason: String(err) };
              }
            }
            const s = snap(t0);
            const prev = out.samples[out.samples.length - 1];
            if (prev && s.src !== prev.src) out.events.push({ t: s.t, kind: 'src-change', from: prev.src, to: s.src });
            out.samples.push(s);
            await sleep(100);
          }
          // ---------- C. 动画探针：直接播滑行/待机，各抓 2 帧 ----------
          try {
            const grab = async () => {
              await sleep(2200); // 跳过两段动画共同的"正面站着"开头
              const v = frontVideo();
              if (!v || v.readyState < 2) return '';
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              return canvas.toDataURL('image/jpeg', 0.7);
            };
            out.animProbe = {};
            const slideUrl = new URL('/dsh-pet-7340/thumb/' + encodeURIComponent('鲨猪') + '/' + encodeURIComponent('移动-滑行') + '.webm', location.origin).href;
            await fetch('/dsh-pet-7340/anim?pet=sharkpig1&surface=web', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ url: slideUrl }),
            });
            out.animProbe.slide = [await grab(), (await sleep(500), await grab())];
            await fetch('/dsh-pet-7340/anim?pet=sharkpig1&surface=web', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ name: '待机' }),
            });
            out.animProbe.idle = [await grab(), (await sleep(500), await grab())];
          } catch (err) {
            out.animProbe = { error: String(err) };
          }

          // 位置汇总
          let maxJump = 0;
          let moved = 0;
          for (let i = 1; i < out.samples.length; i++) {
            const dx = out.samples[i].x - out.samples[i - 1].x;
            const dy = out.samples[i].y - out.samples[i - 1].y;
            const d = Math.hypot(dx, dy);
            if (d > maxJump) maxJump = d;
            moved += d;
          }
          out.summary = { moved: Math.round(moved), maxJump: Math.round(maxJump), count: out.samples.length };
        }

        // ---------- D. 面板探针（食堂开着时统计 DOM） ----------
        try {
          await sleep(300);
          const panel = document.querySelector('.spg');
          if (panel) {
            const slots = panel.querySelectorAll('.spg-slot');
            const emptySlots = panel.querySelectorAll('.spg-slot.empty');
            const btns = panel.querySelectorAll('.spg-btn');
            const nameEl = panel.querySelector('.spg-name');
            const dial = panel.querySelector('.spg-dial');
            const rect = panel.getBoundingClientRect();
            out.panel = {
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              slots: slots.length,
              emptySlots: emptySlots.length,
              buttons: btns.length,
              name: nameEl ? nameEl.textContent : null,
              dial: !!dial,
              imgs: panel.querySelectorAll('img').length,
              brokenImgs: [...panel.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0).length,
            };
          } else {
            out.panel = { present: false };
          }
        } catch (err) {
          out.panel = { error: String(err) };
        }

        try {
          await fetch(API + '/selftest', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-dsh-games-dev': '1' },   // 缺这个头会 403，样本全丢
            body: JSON.stringify(out),
          });
        } catch {
          /* ignore */
        }
      };

      const act = async (path, body) => {
        // 同一路径在飞行中就不再发第二次：连点/两个面板同时点都不会打架
        if (inflightRef.current[path]) return { ok: false, reason: 'inflight' };   // 明确失败，调用方不会误判成功
        inflightRef.current[path] = true;
        try {
          if (!chimeRef.current) chimeRef.current = createChime();
          chimeRef.current.unlock();
        } catch {
          /* ignore */
        }
        setBusy(true);
        try {
          const r = await fetch(API + path, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body || {}),
          });
          const j = await r.json();
          if (j) {
            lastLocalAt.current = Date.now();
            setSt(j);
          }
          return j;
        } catch {
          return null;
        } finally {
          inflightRef.current[path] = false;
          setBusy(false);
        }
      };

      const spinWheel = async () => {
        if (wheelSpin) return;
        setWheelMsg('');
        setWheelSpin(true);
      // 先空转一圈：慢网时盘也不会僵住
      setWheelRot((r) => r + 360);
        try {
          const r = await fetch(API + '/meal', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
          });
          const data = await r.json();
          if (!data.ok) {
            setWheelSpin(false);
            setWheelMsg(
              data.reason === 'no-token'
                ? '饭票用完了，等下一次发放'
                : data.reason === 'empty-pool'
                  ? '奖池空了'
                  : '等一会儿再来',
            );
            return;
          }
          window.__lastMeal = data;   // 调试用：记录最近一次 /meal 响应
        const items = (data.canteen && data.canteen.meal && data.canteen.meal.wheel) || [];
          const seg = 360 / Math.max(1, items.length);
          const idx = Number(data.index) || 0;
          // 终点（对 360 取模）严格等于 -(idx*seg + seg/2)，从当前角度加 5 圈以上，逐轮不累积误差
          const mid = idx * seg + seg / 2;
          const target = ((360 - mid) % 360 + 360) % 360;
          const curMod = ((wheelRot % 360) + 360) % 360;
          const delta = 360 * 5 + (((target - curMod) % 360) + 360) % 360;
          setWheelRot(wheelRot + delta);
          if (mealTimer.current) clearTimeout(mealTimer.current);
          mealTimer.current = setTimeout(() => {
            mealTimer.current = null;
            setWheelSpin(false);
            lastLocalAt.current = Date.now();
            setSt(data);
            __lastPrizeKey = data.got.key;
        setLastClaimKey(data.got.key);
            setWheelMsg((data.ate ? '领到并吃掉了 ' : '领到 ') + data.got.item.emoji + ' ' + data.got.item.name);
          }, 2600);   // 1.8s 动画 + 0.8s 停留：让人看清中奖扇区停在上方
        } catch {
          setWheelSpin(false);
          setWheelMsg('没转成，再来一次');
        }
      };

      // 首次拿到转盘食材时，把盘面转到“扇区中线朝上”的静止姿态（指针不压分隔线）
      useEffect(() => {
        const items = st && st.canteen && st.canteen.meal ? st.canteen.meal.wheel : null;
        const nn = items && items.length ? items.length : 0;
        if (!nn || wheelInitN.current === nn) return;
        wheelInitN.current = nn;
        setWheelRot(360 - 360 / nn / 2);
      }, [st]);

      useEffect(() => {
        whichRef.current = which;
      }, [which]);

      // 面板一打开立刻强刷一次 /state：否则新面板要等下一拍，拿着旧快照把按钮判成不可点
      useEffect(() => {
        if (!which) return;
        if (forcePull.current) forcePull.current();
      }, [which]);

      useEffect(() => {
        draggingRef.current = dragging;
      }, [dragging]);

      // 打开后把焦点移进面板：否则 Tab 要穿过整个 DSH 界面才能到按钮
      useEffect(() => {
        if (!which) return;
        const id = window.setTimeout(() => {
          const el = document.querySelector('.spg .spg-primary, .spg button');
          if (el && el.focus) el.focus();
        }, 60);
        return () => window.clearTimeout(id);
      }, [which]);

      const close = () => {
      if (mealTimer.current) { clearTimeout(mealTimer.current); mealTimer.current = null; }   // 别让过期的"领到…"留到下次打开
        closedAt.current = Date.now();
        setWhich(null);
        setWheelOpen(false);
        setWheelSpin(false);
        setWheelMsg('');
        setNotice('');
        setSelected(null);
      };

      if (dragging) return null;
      if (!st) return null;
      // 宠物不在画面上时，用右下角的"虚拟锚点"继续渲染完整面板：
      // 否则点胶囊只会 setWhich，仍落回 !pet 分支，暂停/放弃永远打不开
      let pet = petRef.current;
      if (!pet) {
        if (!which && st.phase === 'idle') return null;
        pet = { top: window.innerHeight - 290, left: window.innerWidth - 140, w: 120, h: 120 };
      }
      // 宠物节点消失（被关掉/重挂载）时不要把计时一起弄丢：降级成右下角悬浮胶囊
      if (!pet) {
        if (st.phase === 'idle' && !which) return null;
        const msx = st.phase === 'paused' ? st.remainMs : Math.max(0, st.endsAt - Date.now());
        return h('div', { className: 'spg-mini-fixed' },
          h('button', {
            className: 'spg-mini spg-mini-inline',
            title: '宠物不在画面里，计时仍在进行',
            onClick: () => setWhich('pomodoro'),
          }, Ico(st.phase === 'paused' ? 'pause' : 'play', { size: 10 }), ' ' + fmt(msx)),
        );
      }

      // 面板宽度随内容变化（食堂 280 / 番茄钟 252），定位按最宽的算，避免贴边溢出
      const PANEL_MAX_W = which === 'pomodoro' ? 252 : 280;   // 与 root() 的宽度一致，否则居中会偏 14px
      const left = clamp(pet.left + pet.w / 2 - PANEL_MAX_W / 2, 12, window.innerWidth - PANEL_MAX_W - 12);
      // 上下两侧都算一遍，哪边空间大就放哪边（原来"上方优先"在矮屏上会把面板压成一条缝）
      const petTop = pet.top + pet.h * 0.1;
      const petBottom = pet.top + pet.h * 0.9;
      const spaceAbove = Math.max(0, petTop - 10);
      const spaceBelow = Math.max(0, window.innerHeight - petBottom - 10);
      const flipDown = spaceBelow > spaceAbove;
      const avail = flipDown ? spaceBelow : spaceAbove;
      const aboveBottom = clamp(window.innerHeight - petTop + 6, 8, window.innerHeight - 8);
      const anchorTop = flipDown ? Math.min(petBottom + 8, Math.max(8, window.innerHeight - 60)) : 0;
      // 下限 240：再低吸底操作栏就会吃掉大半内容；宁可两侧取大的一边
      // 高度：先按"贴着宠物那一侧"算；那一侧实在放不下（矮窗口/宠物贴边），
      // 就退回"贴视口边"——宁可盖住宠物，也不能把操作栏裁出可视区。
      const sideCap = flipDown ? window.innerHeight - anchorTop - 22 : window.innerHeight - aboveBottom - 22;
      const fitViewport = window.innerHeight - 26;
      const tight = sideCap < 300;
      const maxH = Math.max(200, Math.min(tight ? fitViewport : sideCap, 470));
      const anchorBottom = tight ? 13 : aboveBottom;
      const anchorTopFinal = tight ? 13 : anchorTop;

      const dnd = !!(st.settings && st.settings.dnd);
      stRef.current = st;   // 供 interval / visibility 读最新状态
      const stInv = st.inventory || {};
      const stCat = st.catalog || {};
      const phase = st.phase;
      const ms = phase === 'paused' ? st.remainMs : Math.max(0, st.endsAt - Date.now());
      const color = phase === 'break' ? '#2f9e44' : phase === 'paused' ? '#9c8f86' : '#e8590c';

      const btn = (label, onClick, opts = {}) =>
        h(
          'button',
          {
            onClick,
            disabled: busy || opts.disabled,
            style: {
              flex: 1,
              padding: '6px 0',
              fontSize: 12,
              borderRadius: 8,
              border: '1px solid ' + (opts.primary ? (opts.color || color) : 'rgba(120,100,90,0.2)'),
              background: opts.primary ? opts.color || color : '#fff',
              color: opts.primary ? '#fff' : '#3a322e',
              cursor: 'pointer',
              opacity: busy || opts.disabled ? 0.5 : 1,
              fontWeight: opts.primary ? 600 : 400,
            },
          },
          label,
        );

      const header = (title, tint) =>
        h(
          'div',
          { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 } },
          h('div', { style: { fontSize: 12, fontWeight: 700, color: tint } }, title),
          h(
            'button',
            {
              onClick: close,
              style: { border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 15, color: 'rgba(58,50,46,0.5)', padding: 0 },
            },
            '×',
          ),
        );

      const shell = (children, width = PANEL_W) =>
        h(
          'div',
          {
            style: {
              position: 'fixed',
              left,
              top,
              width,
              padding: 12,
              borderRadius: 14,
              background: 'rgba(252,250,247,0.97)',
              border: '1px solid rgba(120,100,90,0.18)',
              boxShadow: '0 10px 30px rgba(60,40,30,0.18)',
              pointerEvents: 'auto',
              color: '#3a322e',
              fontFamily: 'inherit',
              zIndex: 2147483000,
              userSelect: 'none',
            },
          },
          children,
        );


      // ---------- 桌上的食物 ----------
      const foodNode = food
        ? h(
            'div',
            {
              style: {
                position: 'fixed',
                left: food.x,
                top: food.y,
                transform: 'translate(-50%, -60%) scale(' + (food.fading ? 0.7 : 1) + ')',
                opacity: food.fading ? 0 : 1,
                transition: 'opacity .35s ease, transform .35s ease',
                fontSize: 30,
                zIndex: 39, // 低于宠物（宠物是 40）：站过去就能把它挡住
                pointerEvents: 'none',
                filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.25))',
              },
            },
            food.pic
              ? h('img', {
                  src: food.pic,
                  alt: '',
                  draggable: false,
                  style: { width: 44, height: 44, objectFit: 'contain', display: 'block' },
                })
              : food.emoji,
          )
        : null;

      // 投放态提示：点「放桌上」会立刻关掉面板（which=null），所以提示必须独立浮在桌面上
      const placingNode = placing
        ? h('div', { className: 'spg-placehint', role: 'status', 'aria-live': 'polite' }, '点桌面任意位置放下食物（Esc 取消）')
        : null;

      // ---------- 收起态小胶囊 ----------
      if (!which) {
        if (phase === 'idle') {
          let used = false;
          try { used = !!window.localStorage.getItem('sharkpig-games:used-pomo'); } catch { /* ignore */ }
          // 还没用过番茄钟时，在它头顶挂一个小角标，否则用户根本不知道入口在哪
          const mealState = (st.canteen && st.canteen.meal) || {};
          const mealReady = !!(st.settings && st.settings.devUnlimitedWheel) || Number(mealState.tokens) > 0;
          return h(React.Fragment, null,
            foodNode,
            placingNode,
            mealReady
              ? h('button', {
                  className: 'spg-idlechip meal' + (dnd ? ' still' : ''),
                  title: '有饭票，去转一次',
                  onClick: () => setWhich('canteen'),
                  style: { left: pet.left + pet.w / 2, top: pet.top + pet.h * 0.08, transform: 'translate(-50%, -100%)' },
                }, h('span', { className: 'spg-idlechip-ico' }, '🍚'), h('span', null, '领饭'))
              : (used ? null : h('button', {
                  className: 'spg-idlechip' + (dnd ? ' still' : ''),
                  onClick: () => { try { window.localStorage.setItem('sharkpig-games:used-pomo', '1'); } catch { /* ignore */ } setWhich('pomodoro'); },
                  style: { left: pet.left + pet.w / 2, top: pet.top + pet.h * 0.08, transform: 'translate(-50%, -100%)' },
                }, h('span', { className: 'spg-idlechip-ico' }, '🍅'), h('span', null, '开始专注'))),
          );
        }
        const chipCls = phase === 'break' ? 'break' : phase === 'paused' ? 'pausd' : 'focus';
        return h(React.Fragment, null,
          h(
            'button',
            {
              className: 'spg-mini ' + chipCls,
              onClick: () => setWhich('pomodoro'),
              style: {
                left: pet.left + pet.w / 2,
                top: pet.top + pet.h * 0.08,
                transform: 'translate(-50%, -100%)',
              },
            },
            phase === 'paused'
              ? h(React.Fragment, null, Ico('pause', { size: 10 }), ' 已暂停 ' + fmt(ms))
              : h(React.Fragment, null, Ico(phase === 'break' ? 'pause' : 'play', { size: 10 }), ' ' + fmt(ms)),
          ),
          placingNode,
        );
      }

      // ---------- 通用小部件 ----------
      const offlineBar = offline
        ? h('div', { className: 'spg-offline' }, '⚠ 小猪没应声，我再喊两声…')
        : null;

      // ---- P4 状态徽章：只显示异常状态（ok 不显示）----
      const MOOD_UI = {
        full: { label: '好饱', cls: 'full' },
        hungry: { label: '好饿', cls: 'hungry' },
        thirsty: { label: '好渴', cls: 'thirsty' },
        faint: { label: '昏迷', cls: 'faint' },
      };
      const moodNow = (st && st.canteen && st.canteen.mood) || null;
      const moodUi = moodNow && MOOD_UI[moodNow.code] ? MOOD_UI[moodNow.code] : null;
      const moodBadgeNode = moodUi
        ? h('span', {
            className: 'spg-badge spg-mood spg-mood-' + moodUi.cls,
            'data-mood': moodNow.code,
            title: '当前状态：' + (moodNow.label || moodUi.label),
            'aria-label': '当前状态：' + (moodNow.label || moodUi.label),
          }, moodUi.label)
        : null;

      const head = (emoji, title, badge, moodNode) =>
        h('div', { className: 'spg-head' },
          h('div', { className: 'spg-title' }, h('span', { className: 'spg-dot' }, emoji), title),
          h('div', { className: 'spg-headright' },
            moodNode || null,
            badge ? h('span', { className: 'spg-badge' }, badge) : null,
            h('button', {
              className: 'spg-dnd' + (dnd ? ' on' : ''),
              type: 'button',
              'aria-label': dnd ? '勿扰已开启，点击恢复提醒' : '开启勿扰',
              'aria-pressed': dnd,
              title: dnd ? '勿扰已开：不出声、不弹面板' : '开启勿扰（不出声、不自动弹面板）',
              onClick: () => act('/settings', { dnd: !dnd }),
            }, Ico(dnd ? 'bellOff' : 'bell', { size: 12, color: '#8a4a12' })),
            h('button', {
              className: 'spg-pin' + (pinned ? ' on' : ''),
              type: 'button',
              'aria-label': pinned ? '已钉住面板，点击取消' : '钉住面板',
              'aria-pressed': pinned,
              title: pinned ? '已钉住：点别处不会关' : '钉住面板（点别处不关）',
              onClick: () => {
                const v = !pinned;
                pinnedRef.current = v;   // 立刻生效，别等 effect
                setPinned(v);
                try { window.localStorage.setItem('sharkpig-games:pinned', v ? '1' : '0'); } catch { /* ignore */ }
              },
            }, Ico('pin', { size: 12, color: '#8a4a12' })),
            h('button', { className: 'spg-close', type: 'button', 'aria-label': '关闭面板', onClick: close, onPointerDown: (e) => e.stopPropagation() }, Ico('close', { size: 12, color: '#8a4a12' })),
          ),
        );

      const fmtEta = (minutes) => {
        if (!Number.isFinite(minutes) || minutes <= 0) return '已空';
        if (minutes < 60) return '≈' + Math.round(minutes) + ' 分钟';
        const hh = Math.floor(minutes / 60);
        const mm = Math.round(minutes % 60);
        return '≈' + hh + ' 个' + (mm >= 30 ? '半' : '') + '小时后见底';
      };

      const statRow = (label, value, kind) => {
        const fillCls = kind === 'bowl' ? 'food' : 'drink';
        const dm = (c.decayMin || {})[kind === 'bowl' ? 'satiety' : 'thirst'] || 22;
        return h(
          'div',
          { className: 'spg-stat' },
          h('div', { className: 'spg-stat-top' },
            h('span', null, Ico(kind, { size: 12, color: kind === 'drop' ? '#2f7fc4' : '#b5651d' }), label),
            h('span', { style: { display: 'inline-flex', alignItems: 'baseline', gap: 4 } },
              h('b', null, Math.round(value)),
            ),
          ),
          h('div', { className: 'spg-track', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(value), 'aria-valuetext': Math.round(value) + '%' },
            h('div', { className: 'spg-fill ' + fillCls + (value < 30 ? ' low' : ''), style: { width: clamp(value, 0, 100) + '%' } }),
          ),
        );
      };

      const actionBtn = (icon, label, onClick, opts) =>
        h('button', {
          className: 'spg-btn' + (opts && opts.primary ? ' primary' : ''),
          onClick,
          disabled: !!(opts && opts.disabled),
        },
          Ico(icon, { size: 14 }),
          h('span', null, label),
        );

      // 食物要放在面板外层：.spg 有 z-index 会建层叠上下文，写在内层压不住宠物
      const root = (children, width) =>
        h(React.Fragment, null,
          h('div', {
            className: 'spg' + (which === 'canteen' ? ' spg-pixel' : '') + (dnd ? ' dnd' : '') + ((window.innerHeight < 680 || maxH < 430) ? ' compact' : '') + (maxH < 360 ? ' tiny' : ''),
            role: 'dialog',
            'aria-label': which === 'canteen' ? '猪猪食堂' : '番茄钟',
            'aria-modal': false,
            style: (() => {
              // 像素食堂是整屏场景：高度取可用空间，最少 300，最多 400（原来写死 392 会被 maxH 压成一条）
              const pxH = Math.min(400, Math.max(300, maxH));
              const base = flipDown
                ? { left, top: anchorTop, width, maxHeight: maxH, overflowY: 'auto' }
                : { left, bottom: anchorBottom, width, maxHeight: maxH, overflowY: which === 'pomodoro' ? 'auto' : 'hidden', display: 'flex', flexDirection: 'column' };
              if (which === 'canteen') { base.height = pxH; base.minHeight = pxH; }
              return base;
            })(),
          }, children),
          foodNode,
        toast
          ? h('div', { className: 'spg-toastfixed', role: 'status', 'aria-live': 'polite' }, toast)
          : null,
          undoShow
            ? h('div', { className: 'spg-undo' },
                h('span', null, '已放弃 · 已专注 ' + Math.max(1, Math.round(Math.max(0, ((st.focusSec || 0) * 1000 - undoMs)) / 60000)) + ' 分钟'),
                h('button', {
                  className: 'spg-undo-btn',
                  onClick: async () => {
                    setUndoShow(false);
                    await act('/undo', { remainMs: undoMs });
                    setToast('已恢复这一轮');
                    window.setTimeout(() => setToast(''), 3000);
                  },
                }, '撤销'),
              )
            : null,
        );

