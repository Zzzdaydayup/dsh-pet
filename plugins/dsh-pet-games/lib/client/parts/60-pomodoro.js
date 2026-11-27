      // ---------- 番茄钟面板 ----------
      if (which === 'pomodoro') {
        const cls = phase === 'break' ? 'break' : phase === 'paused' ? 'pausd' : phase === 'focus' ? 'focus' : 'idle';

      return root([
          head('🍅', '番茄钟', null, moodBadgeNode),
          offlineBar,
          phase === 'paused'
            ? h('div', { className: 'spg-resume' },
                h('span', null, '已暂停 · 还剩 ' + fmt(ms)),
                h('button', { className: 'spg-resume-btn', onClick: () => act('/resume') }, '继续'),
              )
            : null,
          phase === 'idle'
            ? h('div', { className: 'spg-stepper' },
                h('button', { className: 'spg-step', onClick: () => { minutesTouched.current = true; setMinutes((m) => Math.max(5, m - 5)); } }, '−'),
                h('div', { className: 'spg-stepval' }, minutes + ' 分'),
                h('button', { className: 'spg-step', onClick: () => { minutesTouched.current = true; setMinutes((m) => Math.min(120, m + 5)); } }, '+'),
              )
            : (() => {
                const total = Math.max(1, Number(st.totalMs) || (Number(st.focusSec) || 1500) * 1000);
                const pct = Math.max(0, Math.min(100, Math.round((1 - Math.max(0, ms) / total) * 1000) / 10));
                // 标签放在圆环外面，否则会压在弧线上
                return h(React.Fragment, null,
                  h('div', { className: 'spg-diallabel' },
                    phase === 'break' ? '休息中 · 还剩' : phase === 'paused' ? '已暂停 · 还剩' : '专注中 · 还剩'),
                  h('div', { className: 'spg-dial ' + cls, style: { '--p': pct } },
                    h('div', { className: 'spg-dial-in' }, h('div', { className: 'spg-big ' + cls }, fmt(ms))),
                  ),
                );
              })(),
          h('div', { className: 'spg-actions' },
            phase === 'idle'
              ? actionBtn('play', busy ? '…' : '开始专注', async () => {
                  const res = await act('/start', { focusSec: minutes * 60 });
                  if (res && res.ok === false) {
                    setToast(res.reason === 'busy' ? '已经在专注啦' : '现在开不了新的');
                  } else {
                    minutesTouched.current = false;
                    setToast('已开始 ' + minutes + ' 分钟，它会站着陪你');
                  }
                  window.setTimeout(() => setToast(''), 3200);
                }, { primary: true, disabled: busy })
              : null,
            phase === 'focus' ? actionBtn('pause', '暂停', () => act('/pause')) : null,
            phase === 'paused' ? actionBtn('play', busy ? '…' : '继续', () => act('/resume'), { primary: true, disabled: busy }) : null,
            phase === 'break'
              ? actionBtn('play', st.breakLong ? '长休息 · 开始下一轮' : '开始下一轮', () => act('/start', { focusSec: minutes * 60 }), { primary: true })
              : null,
            phase === 'break' ? actionBtn('skip', '跳过休息', () => act('/skip')) : null,
            phase === 'focus' || phase === 'paused'
              ? h('button', {
                  className: 'spg-linkbtn' + (confirmAbandon ? ' danger' : ''),
                  onClick: () => {
                    if (!confirmAbandon) {
                      setConfirmAbandon(true);
                      window.setTimeout(() => setConfirmAbandon(false), 4000);
                      setNotice('放弃这一轮没有奖励，确定吗？再点一次确认');
                      return;
                    }
                    setConfirmAbandon(false);
                    void act('/abandon').then((r) => {
                      const left = (r && r.undoAbandon && r.undoAbandon.remainMs) || 0;
                      setUndoMs(left);
                      setUndoShow(true);
                      window.setTimeout(() => setUndoShow(false), 6000);
                    });
                  },
                }, confirmAbandon ? '真的放弃' : '放弃本轮')
                : null,
          ),
          (() => {
            if (phase !== 'focus' && phase !== 'paused') return null;
            const inv = st.inventory || {};
            const pickOf = (kind) => {
              const keys = Object.keys(inv).filter((k) => (inv[k] || 0) > 0 && st.catalog[k] && st.catalog[k].kind === kind);
              if (!keys.length) return null;
              const commons = keys.filter((k) => st.catalog[k].rarity === 'common');
              const pool = commons.length ? commons : keys;
              return pool.sort((a, b2) => (inv[b2] || 0) - (inv[a] || 0))[0];
            };
            const snackKey = pickOf('snack');
            const drinkKey = pickOf('drink');
            if (!snackKey && !drinkKey) return null;
            const doFeed = async (k) => {
              if (!k) return;
              const res = await act('/feed', { key: k, mode: 'direct' });
              const nm = (st.catalog[k] && st.catalog[k].name) || '';
              setToast(res && res.ok ? '边专注边吃了 ' + nm : '现在还喂不了');
              window.setTimeout(() => setToast(''), 3000);
            };
            return h('div', { className: 'spg-quickfeed-row' },
              drinkKey ? h('button', { className: 'spg-quickfeed', onClick: () => doFeed(drinkKey) },
                h('span', { className: 'spg-qf-ico' }, Ico('drop', { size: 11, color: '#2f7fb5' })), h('span', null, '喝一口'), h('span', { className: 'spg-quickfeed-n' }, st.catalog[drinkKey].name)) : null,
              snackKey ? h('button', { className: 'spg-quickfeed', onClick: () => doFeed(snackKey) },
                h('span', { className: 'spg-qf-ico' }, Ico('bowl', { size: 11, color: '#c25a1a' })), h('span', null, '吃一口'), h('span', { className: 'spg-quickfeed-n' }, st.catalog[snackKey].name)) : null,
            );
            })(),
            (() => {
            const lr = st.lastReward;
            if (!lr || !lr.item || !lr.at) return null;
            if (Date.now() - lr.at > 15 * 60000) return null;   // 只显示最近 15 分钟的
            const cat = st.catalog[lr.key] || {};
            return h('div', { className: 'spg-reward' },
              h('span', { className: 'spg-reward-t' }, '本轮奖励'),
              foodImg(lr.key, 20, lr.item.emoji),
              h('span', { className: 'spg-reward-n' }, lr.item.name),
              cat.rarityLabel ? h('span', { className: 'spg-chip ' + (cat.rarity || 'common') }, cat.rarityLabel) : null,
              h('span', { className: 'spg-reward-go' }, '放进去了'),
            );
          })(),
          (() => {
            const hist = (st.rewardHistory || []).slice(-6);
            if (hist.length < 2) return null;
            return h('div', { className: 'spg-hist' },
              h('span', { className: 'spg-hist-t' }, '最近获得'),
              ...hist.map((it, i) =>
                h('span', { key: i, className: 'spg-hist-i', title: (st.catalog[it.key] || {}).name || it.key },
                  foodImg(it.key, 16, (st.catalog[it.key] || {}).emoji || '🍽')),
              ),
            );
          })(),
          // 最近 7 天趋势：柱高按最大值归一（下限 4 轮），柱顶数字、柱底星期
          (() => {
            const days = Array.isArray(st.dayStats7) ? st.dayStats7 : [];
            if (!days.length) return null;
            if (!days.some((d) => d.n > 0)) return null;   // 一次都没做过就别占地方
            const WD = ['日', '一', '二', '三', '四', '五', '六'];
            const max = Math.max(4, ...days.map((d) => d.n));
            return h('div', { className: 'spg-spark' },
              ...days.map((d, i) => {
                const isToday = i === days.length - 1;
                const dt = new Date(d.d + 'T00:00:00');
                const wd = Number.isNaN(dt.getTime()) ? '' : WD[dt.getDay()];
                const hgt = d.n === 0 ? 3 : Math.max(6, Math.round((d.n / max) * 34));
                return h('span', { key: i, className: 'spg-spark-col', title: d.d.slice(5) + '：' + d.n + ' 轮' },
                  h('i', { className: 'spg-spark-n' }, String(d.n)),
                  h('b', { className: 'spg-spark-bar' + (isToday ? ' today' : '') + (d.n === 0 ? ' zero' : ''), style: { height: hgt + 'px' } }),
                  h('u', { className: 'spg-spark-d' }, isToday ? '今' : wd),
                );
              }),
            );
          })(),
          phase === 'idle' ? h('div', { className: 'spg-foot' }, '完成一轮必得一份食材') : null,
          true
            ? h('div', { className: 'spg-foot' }, '今日 ' + (st.roundsToday || 0) + ' 轮 · 累计 ' + Math.max(st.roundsTotal || 0, st.roundsToday || 0) + ' 轮（' + Math.round((st.focusTotalSec || 0) / 60) + ' 分钟）' +
              (st.streakDays > 1 ? ' · 连续 ' + st.streakDays + ' 天' : (st.streakLast > 1 ? ' · 上次连续 ' + st.streakLast + ' 天' + ((st.streakPrevRange || st.streakRange) ? '（' + (st.streakPrevRange || st.streakRange).from + '–' + (st.streakPrevRange || st.streakRange).to + '）' : '') : '')) +
              (st.weekRounds ? ' · 近 7 天 ' + st.weekRounds + ' 轮' + (st.weekBeforeRounds ? '（前 7 天 ' + st.weekBeforeRounds + '）' : '') : ''))
            : null,
            (() => {
              const left = Math.max(0, 10 - (st.pity || 0));
              if (!st.pity && st.pity !== 0) return null;
              return h('div', { className: 'spg-pity' }, left > 0 ? '再 ' + left + ' 轮必出史诗及以上' : '下一轮必出史诗及以上');
            })(),
            (() => {
              const sv = st.lastSupervise;
              const showSv = sv && sv.text && Date.now() - (sv.at || 0) < 6 * 60000;
              const quiet = !!(st.settings && st.settings.quiet);
              return h('div', { className: 'spg-supervise' },
                h('span', { className: 'spg-supervise-t' }, showSv ? '上次提醒：' + sv.text : '专注时每 5 分钟我吭一声'),
                h('button', {
                  className: 'spg-supervise-btn' + (quiet ? ' on' : ''),
                  onClick: () => act('/settings', { quiet: !quiet }),
                  title: quiet ? '当前：只在面板里提醒' : '当前：宠物会说两句'
                }, h('span', { className: 'spg-sv-ico' }, Ico(quiet ? 'bellOff' : 'bell', { size: 10 })), quiet ? ' 安静' : ' 说话'),
              );
            })(),
        ], 252);
      }

