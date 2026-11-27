      // ---------- 猪猪食堂 ----------
      const c = st.canteen || {};
      // 状态可能缺字段（旧档/损坏），统一兜底，避免面板显示 NaN
      const sat = Number.isFinite(Number(c.satiety)) ? Number(c.satiety) : 80;
      const thi = Number.isFinite(Number(c.thirst)) ? Number(c.thirst) : 80;
      const fullGuard = Number.isFinite(Number(c.fullGuard)) ? Number(c.fullGuard) : 95;
      const owned = Object.entries(stInv || {}).filter(([k, n]) => n > 0 && stCat[k]);
      // 选中的食材可能已经喂完了：只有库存里还有才算（否则详情卡残留、按钮可点但会 out-of-stock）
      const sel = selected ? stCat[selected] : null;   // 未拥有也能看详情
      const mealNow = c.meal || {};
      const unlimitedWheel = !!(st.settings && st.settings.devUnlimitedWheel);
      const mealTokens = Math.max(0, Math.round(Number(mealNow.tokens) || 0));
      const canSpinNow = unlimitedWheel || mealTokens > 0;   // 只看饭票（dev 开关不限次数）
      // 无票时按钮上的倒计时：用服务端给的 nextAt，跟随现有 tick 刷新，不额外起定时器
      // 只报"几点发"，不写"还有多久"——原来那行太长会被面板裁掉
      const nextMealText = () => {
        const at = Number(mealNow.nextAt) || 0;
        if (!at) return '饭票已发完';
        const d = new Date(at);
        const atLabel = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        return '饭点 ' + atLabel + ' 发饭票';
      };
      const selOwned = selected ? (stInv[selected] || 0) : 0;
      const RAR = {
        common: { cls: 'common', label: '普通' },
        rare: { cls: 'rare', label: '稀有' },
        epic: { cls: 'epic', label: '史诗' },
        legendary: { cls: 'legendary', label: '传说' },
      };
      const rarOf = (it) => RAR[(it && it.rarity) || 'common'] || RAR.common;

      // 固定 12 格图鉴：没获得的显示剪影，吃过也留下永久记录
      const allKeys = Object.keys(stCat || {});
      let lastSeen = 0;
      try { lastSeen = Number(window.localStorage.getItem('sharkpig-games:lastseen') || 0) || 0; } catch { /* ignore */ }
      const unlockedMap = st.unlocked || {};
      const slots = allKeys.map((k, idx) => {
        const it2 = stCat[k];
        const n = stInv[k] || 0;
        const r2 = rarOf(it2);
        const unlockedAt = Number(unlockedMap[k] || 0);
        const isNew = unlockedAt > lastSeen && Date.now() - unlockedAt < 7 * 24 * 3600 * 1000;
        if (!n) {
          // 没有库存：未解锁显示 "?"，已解锁只显示灰色剪影
          return h('button', {
            key: k,
            className: 'spg-slot locked' + (unlockedAt ? ' seen' : '') + (selected === k ? ' sel' : ''),
            title: it2.name + (unlockedAt ? '（已解锁 · 现在没有）' : '（还没见过）'),
            onClick: () => setSelected(selected === k ? null : k),
          },
            h('span', { className: 'spg-slot-emoji' }, it2.emoji),
            unlockedAt ? null : h('span', { className: 'spg-slot-q' }, '?'),
            !dnd && isNew ? h('span', { className: 'spg-new' }, 'NEW') : null,
          );
        }
        const cls = 'spg-slot pop' + (r2.cls !== 'common' ? ' ' + r2.cls : '') + (selected === k ? ' sel' : '');
        return h('button', {
          key: k,
          className: cls,
          title: it2.name + ' × ' + n + '（' + r2.label + '）',
          onClick: () => setSelected(selected === k ? null : k),
          style: { animationDelay: (idx * 22) + 'ms' },
        }, foodImg(k, 44, it2.emoji), h('span', { className: 'spg-count' }, n),
          !dnd && isNew ? h('span', { className: 'spg-new' }, 'NEW') : null);
      });

      const detail = sel
        ? h('div', { className: 'spg-detail pop' },
            h('button', {
              className: 'spg-detailback',
              'aria-label': '返回食材列表',
              onClick: () => setSelected(null),
            }, '‹'),
            h('span', { className: 'spg-ribbon ' + rarOf(sel).cls }, rarOf(sel).label),
            h('div', { className: 'spg-frame' }, foodImg(selected, 46, sel.emoji)),
            h('div', { style: { minWidth: 0, flex: 1 } },
              h('div', { className: 'spg-name' }, sel.name),
              h('div', { className: 'spg-chips' },
                h('span', { className: 'spg-chip ghost' },
                  (sel.kind === 'snack' ? '零食' : '饮料') + ' · ' +
                  ((stInv[selected] || 0) > 0 ? '有 ' + (stInv[selected] || 0) + ' 份' : ((st.unlocked || {})[selected] ? '解锁了但吃完了' : '还没见过'))),
                h('span', { className: 'spg-effpill' + (sel.kind === 'drink' ? ' drink' : '') },
                  Ico(sel.kind === 'drink' ? 'drop' : 'bowl', { size: 11, color: '#fff' }),
                  (sel.kind === 'snack' ? '饱食' : '水分') + ' +' + (sel.value != null ? sel.value : 18),
                ),
              ),
            ),
          )
        : h('div', { className: 'spg-hint' }, owned.length ? '点一个图标，看看它有多香' : '还没有食材，去做一轮番茄钟吧');

      // ---------- 像素小店：整图 SVG 场景 + 木牌 + 厨师 + 出餐台 ----------
      // 面板高度由 root() 的内联样式决定，这里用同一算法（300~400）生成场景图
      const sceneH = Math.min(400, Math.max(300, maxH));
      const chefSize = sceneH >= 392 ? 108 : sceneH >= 356 ? 96 : 80;
      const signItems = owned.slice(0, 12);   // 12 种全部挂出来（窄牌放得下）
      const moreCount = Math.max(0, owned.length - signItems.length);
      // 竖木牌：只写名字（竖排逐字），窄到能一排挂满 12 块
      const signBoard = (k, it2, cnt, i) => {
        const tilt = 0;   // 不倾斜：斜角会让文字落在半像素上，导致同字号粗细不一
        const chars = Array.from(String(it2.name));
        return h('button', {
          key: k,
          className: 'spg-sign' + (selected === k ? ' sel' : '') + (rarOf(it2).cls !== 'common' ? ' ' + rarOf(it2).cls : ''),
          title: it2.name + ' × ' + cnt,
          style: { height: (chars.length * 13 + 16) + 'px' },
          onClick: () => setSelected(selected === k ? null : k),
        },
          h('span', { className: 'spg-sign-ropes' }, h('i'), h('i')),
          h('span', { className: 'spg-sign-board' },
            ...chars.map((c, j) => h('span', { key: j, className: 'spg-sign-ch' }, c)),
          ),
        );
      };

      // 木牌只写发放时间点（不再有"可领窗口"）
      const mealIssueText = (() => {
        const list = (c.meal && Array.isArray(c.meal.issueAt) && c.meal.issueAt.length)
          ? c.meal.issueAt
          : ((st.settings && Array.isArray(st.settings.mealIssueAt)) ? st.settings.mealIssueAt : []);
        const clean = list.map((x) => String(x || '')).filter(Boolean);
        return clean.length ? clean.join(' / ') : '12:00 / 17:30';
      })();
      const mealSign = () => h('div', { className: 'spg-meal-sign' },
        h('span', { className: 'spg-meal-line' }, '发饭票：' + mealIssueText),
      );

      // 背景整图（木梁 / 纸灯笼 / 木板墙 / 两层酒架）→ 木牌 → 厨师 → 前景出餐台
      const sceneView = h('div', { className: 'spg-scene' },
        h('div', { className: 'spg-art', dangerouslySetInnerHTML: { __html: canteenArtSvg(sceneH) } }),
        h('div', { className: 'spg-signs' },
          ...signItems.map(([k, cnt], i) => signBoard(k, stCat[k], cnt, i)),
          moreCount ? h('button', {
            key: '__more',
            className: 'spg-sign-more',
            onClick: () => setShowAll(true),
            'aria-label': '查看全部食材',
            title: '还有 ' + moreCount + ' 种食材，点开看全部',
          }, '+' + moreCount) : null,
        ),
        h('div', { className: 'spg-chef' }, renderSprite(CHEF_GRID, chefSize, 'chef')),
        mealSign(),
        h('div', { className: 'spg-frontart', dangerouslySetInnerHTML: { __html: canteenCounterSvg() } }),
      );

      // 详情 / 空店时用的静态背景（不叫 spg-scene，选中态仍满足"场景被详情替换"的契约）
      const shopBackdrop = h('div', { className: 'spg-detailbg', 'aria-hidden': 'true' },
        h('div', { className: 'spg-art', dangerouslySetInnerHTML: { __html: canteenArtSvg(sceneH) } }),
        mealSign(),
        h('div', { className: 'spg-frontart', dangerouslySetInnerHTML: { __html: canteenCounterSvg() } }),
      );
      const emptyBackdrop = h('div', { className: 'spg-detailbg', 'aria-hidden': 'true' },
        h('div', { className: 'spg-art', dangerouslySetInnerHTML: { __html: canteenArtSvg(sceneH) } }),
        h('div', { className: 'spg-frontart', dangerouslySetInnerHTML: { __html: canteenCounterSvg(true) } }),
      );

      return root([
              (() => {
                if (!st.achievedAll) return null;
                let seen = 0;
                try { seen = Number(window.localStorage.getItem('sharkpig-games:achieved-seen') || 0) || 0; } catch { /* ignore */ }
                if (seen >= st.achievedAll) return null;
                return h('div', { className: 'spg-achieve' },
                  h('div', { className: 'spg-achieve-t' }, '🎉 图鉴集齐 12/12'),
                  h('div', { className: 'spg-achieve-d' }, '所有食材都见过啦，它现在是只见过世面的猪。'),
                  h('button', {
                    className: 'spg-achieve-ok',
                    onClick: () => {
                      try { window.localStorage.setItem('sharkpig-games:achieved-seen', String(st.achievedAll)); } catch { /* ignore */ }
                      setTick((v) => v + 1);
                    },
                  }, '知道了'),
                );
              })(),
        head('🐷', '猪猪食堂', Object.keys(st.unlocked || {}).length + '/' + Object.keys(stCat || {}).length, moodBadgeNode),
              (() => {
                const ms = Array.isArray(st.milestones) ? st.milestones : [];
                if (!ms.length) return null;
                const top = ms[ms.length - 1];
                let seenM = 0;
                try { seenM = Number(window.localStorage.getItem('sharkpig-games:milestone-seen') || 0) || 0; } catch { /* ignore */ }
                if (seenM >= top) return null;
                return h('div', { className: 'spg-milestone' },
                  h('span', null, '🏅 累计完成 ' + top + ' 轮'),
                  h('button', {
                    className: 'spg-milestone-ok',
                    onClick: () => {
                      try { window.localStorage.setItem('sharkpig-games:milestone-seen', String(top)); } catch { /* ignore */ }
                      setTick((v) => v + 1);
                    },
                  }, '收下'),
                );
              })(),
        offlineBar,
        showGuide && window.innerHeight >= 680
          ? h('div', { className: 'spg-guide' },
              h('div', { className: 'spg-guide-t' }, '第一次用？'),
              h('div', null, '🍅 做番茄钟赚食材 · 🐷 饭点转盘'),
              h(
                'button',
                {
                  className: 'spg-guide-ok',
                  onClick: () => {
                    try { window.localStorage.setItem('sharkpig-games:seen-guide', '1'); } catch { /* ignore */ }
                    setShowGuide(false);
                  },
                },
                '知道啦',
              ),
            )
          : null,
        h('div', { className: 'spg-gauges' },
          statRow('饱食', sat, 'bowl'),
          statRow('水分', thi, 'drop'),
        ),
        (() => {
          const items = (c.meal && c.meal.wheel) || [];
          const canSpin = canSpinNow;
          const seg = 360 / Math.max(1, items.length);
          const ICON_COLORS = ['#fdf1df', '#fbe3c4', '#fdf1df', '#fbe3c4', '#fdf1df', '#fbe3c4', '#fdf1df', '#fbe3c4'];
          const disc = h('div', {
            className: 'spg-wheeldisc' + (wheelSpin ? ' spinning' : ''),
            style: { transform: 'rotate(' + wheelRot + 'deg)' },
          },
            h('div', { style: { width: '100%', height: '100%' }, dangerouslySetInnerHTML: { __html: wheelFaceSvg(items.length) } }),
            ...items.map((k, i) =>
              h('div', { key: k, className: 'spg-segwrap', style: { transform: 'rotate(' + (i * seg + seg / 2) + 'deg)' } },
                h('div', { className: 'spg-segpos', style: { transform: 'translate(-50%,-50%) translateY(-' + WHEEL_R_ICON + 'px) rotate(' + (-(wheelRot + i * seg + seg / 2)) + 'deg)' } }, foodImg(k, 30, (stCat[k] || {}).emoji)),
              ),
            ),
          );

          if (!wheelOpen) return null;   // 领饭入口在底部按钮栏，不画在桌上

          // 面板矮时整体缩小木牌，避免上下被裁
          const availH = Math.max(120, sceneH - 54 - 84);
          const boardScale = Math.min(1, availH / 252);
          return h('div', { className: 'spg-wheelwrap' },
            h('div', { className: 'spg-wheelboard', style: boardScale < 0.999 ? { transform: 'scale(' + boardScale.toFixed(3) + ')', transformOrigin: 'center center' } : null },
              (!(wheelMsg.indexOf('领到') === 0 && (window.__lastMeal && window.__lastMeal.got ? window.__lastMeal.got.key : ''))) ? h('div', { className: 'spg-wheelring' + (wheelSpin ? ' busy' : ''), style: { width: WHEEL_BOX + 'px', height: WHEEL_BOX + 'px' } },
                disc,
                h('div', { className: 'spg-pointer' }),
                h('button', {
                  className: 'spg-hub' + (wheelSpin ? ' busy' : ''),
                  onClick: spinWheel,
                  disabled: wheelSpin || !canSpin,
                }, wheelSpin ? '…' : canSpin ? '转' : '×'),
              ) : null,
              // 中奖卡片：绝对定位盖在转盘正中
              (wheelMsg.indexOf('领到') === 0 && (window.__lastMeal && window.__lastMeal.got ? window.__lastMeal.got.key : ''))
                ? (() => {
                    const pk = (window.__lastMeal && window.__lastMeal.got ? window.__lastMeal.got.key : '');
                    const it = (st && st.catalog && st.catalog[pk]) || {};
                    const col = { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说' }[it.rarity] || '普通';
                    return h('div', {
                      className: 'spg-prize',
                      style: {
                        position: 'relative', width: '176px', padding: '14px 12px 12px', zIndex: 30,
                        background: 'radial-gradient(120% 80% at 34% 18%,#fffdf7,#fbf0d9 58%,#f0dfc0)',
                        border: '2px solid #4a2c14', borderRadius: '8px',
                        boxShadow: '0 0 0 1px #d8b170,0 10px 18px rgba(10,6,2,.5),inset 0 1px 0 #fff',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px',
                      },
                    },
                      h('div', { style: { fontSize: '10px', fontWeight: 900, letterSpacing: '3px', color: '#9a6428', marginTop: '-2px' } }, '抽到啦'),
                      h('div', {
                        style: {
                          width: '68px', height: '68px', borderRadius: '10px',
                          background: 'radial-gradient(circle at 42% 30%,#fffefb,#fdf6e8 56%,#f1e2c4)',
                          border: '2px solid #c09a5c', overflow: 'hidden', display: 'flex',
                          alignItems: 'center', justifyContent: 'center',
                          boxShadow: 'inset 0 1px 1px rgba(255,255,255,.95),inset 0 -2px 3px rgba(150,105,60,.14),0 2px 4px rgba(120,80,40,.14)',
                        },
                      }, foodImg(pk, 64, it.emoji)),
                      h('div', { style: { fontSize: '15px', fontWeight: 900, color: '#3a2410', textShadow: '0 1px 0 rgba(255,255,255,.65)' } }, it.name),
                      h('div', { style: { fontSize: '10px', fontWeight: 700, color: '#8a5a2b', letterSpacing: '.3px' } },
                        col + ' · ' + (it.kind === 'snack' ? '饱食' : '水分') + ' +' + (it.value || 0)),
                      h('button', {
                        style: {
                          marginTop: '3px', padding: '4px 18px', fontFamily: 'inherit', fontSize: '11px',
                          fontWeight: 900, cursor: 'pointer', borderRadius: '3px', border: '1px solid #6b4526',
                          background: 'linear-gradient(180deg,#f2d79f,#d6ac69 55%,#b8893f)', color: '#3a2410',
                          boxShadow: 'inset 0 1px 0 rgba(255,248,226,.7),0 2px 0 #3a2113',
                        },
                        onClick: () => { window.__lastMeal = null; setWheelMsg(''); },   // 只关弹窗，转盘留着
                      }, '收下'),
                    );
                  })()
                : null,
            ),
            // 底部标签条：提示文字 + 收起（挂在木牌下方）
              (wheelMsg.indexOf('领到') === 0 && (window.__lastMeal && window.__lastMeal.got ? window.__lastMeal.got.key : ''))
                ? null
                : h('div', { className: 'spg-wheelfoot' },
                    wheelMsg
                      ? h('div', { className: 'spg-wheelmsg' }, wheelMsg)
                      : h('div', { className: 'spg-wheelmsg dim' },
                          h('span', { className: 'spg-wheelmsg-l1' },
                            unlimitedWheel ? '不限次数（调试）' : '饭票 ×' + mealTokens),
                          h('span', { className: 'spg-wheelmsg-l2' },
                            canSpin ? '点中间转一次' : nextMealText())),
                    h('button', {
                      className: 'spg-wheelclose',
                      onClick: () => { setWheelOpen(false); setWheelMsg(''); },
                    }, '收起'),
                  ),
          );
        })(),
        sel
          ? [sceneView, h('div', { className: 'spg-detailwrap spg-detailwrap-float' }, detail)]
          : owned.length
          ? [
              sceneView,
              showAll
                ? h('div', { className: 'spg-allwrap' },
                    h('div', { className: 'spg-all-head' },
                      h('span', null, '全部食材（点一个看详情）'),
                      h('button', { className: 'spg-all-x', onClick: () => setShowAll(false) }, '收起'),
                    ),
                    h('div', { className: 'spg-grid' }, ...slots),
                  )
                : null,
            ]
          : [emptyBackdrop, h('div', { className: 'spg-empty' },
              h('div', { className: 'spg-empty-emoji' }, '🍽'),
              h('div', { className: 'spg-empty-t' }, '食堂空空的'),
              h('div', { className: 'spg-empty-d' }, '做一轮番茄钟就能换来一份食材'),
              h('button', { className: 'spg-empty-btn', onClick: () => setWhich('pomodoro') }, '去赚第一份 →'),
            )],
        (() => {
          if (!sel) return null;
          const owned2 = selOwned;
          const order = ['common', 'rare', 'epic', 'legendary'];
          // 同类里必须存在更高稀有度的目标（例如传说没有饮料，就别显示）
          const ri = order.indexOf(sel.rarity);
          const hasTarget = Object.keys(stCat).some((k) => stCat[k].kind === sel.kind && order.indexOf(stCat[k].rarity) > ri);
          if (owned2 < 3 || ri < 0 || ri >= order.length - 1 || !hasTarget) return null;
          const nextLabel = { common: '稀有', rare: '史诗', epic: '传说' }[sel.rarity];
          return h('div', { className: 'spg-exrow' },
            h('button', {
              disabled: !!inflightRef.current['/exchange'],
              style: { opacity: inflightRef.current['/exchange'] ? 0.55 : 1 },
              className: 'spg-exchange',
              title: '消耗 3 份同类，合成 1 份更高稀有度',
              onClick: async () => {
                const res = await act('/exchange', { key: selected });
                setToast(res && res.ok ? '合成成功：' + res.got.item.name : '合不了');
                window.setTimeout(() => setToast(''), 3000);
              },
            }, '3 份换 1 份 → ' + nextLabel),
            h('span', { className: 'spg-exnote' }, '有 ' + owned2 + ' 份，可合成'),
          );
        })(),
        h('div', { className: 'spg-actions' },
          actionBtn('bowl',
            !sel ? (canSpinNow
              ? ('饭点转盘' + (unlimitedWheel ? '' : ' ×' + mealTokens))
              : nextMealText())
              : (moodNow && moodNow.code === 'faint' ? '喂它醒过来'
                : (sel.rarity === 'legendary' && !confirmLegend ? '喂给它（传说）' : '喂给它')),
            async () => {
              if (!sel) { if (!canSpinNow) return; setWheelMsg(''); setWheelOpen(true); return; }   // 未选中时这个按钮是转盘入口
              if (!sel) return;
              // 传说只有一份时先确认，避免点错把收藏喂掉
              if (sel.rarity === 'legendary' && (st.inventory[selected] || 0) <= 1 && !confirmLegend) {
                setConfirmLegend(true);
                window.setTimeout(() => setConfirmLegend(false), 4000);
                setToast('这是传说食材，只有一份，确定喂掉？再点一次确认');
                window.setTimeout(() => setToast(''), 4000);
                return;
              }
              setConfirmLegend(false);
              const it = sel;
              const guard = fullGuard;
              // 好饱（full）状态允许喂食：用户明确否决了「好饱禁止喂食」的方案
              const fullNow = !!(moodNow && moodNow.code === 'full');
              if (it && it.kind === 'snack' && sat >= guard && !fullNow) { setNotice('它吃撑了，等消化一下再喂零食（先喝点东西吧）'); return; }
              if (it && it.kind === 'drink' && thi >= guard) { setNotice('它喝不下了，等会儿再喝'); return; }
              setNotice('');
              const res = await act('/feed', { key: selected, mode: 'direct' });
              if (res && res.ok === false) {
                setNotice(
                  res.reason === 'too-full' ? '它已经吃不下了，等会儿再喂'
                    : res.reason === 'busy-eating' ? '它还在嚼上一口，等一下'
                      : res.reason === 'out-of-stock' ? '这份已经吃完了'
                        : '现在喂不了，等它闲下来',
                );
                return;
              }
              // 成功才关详情回列表（SPEC-A3：用户点了「喂给它」界面立刻响应）；失败保持详情并显示原因
              setSelected(null);
              const ap = (res && res.applied) || {};
              setToast(
                '饱食 +' + (ap.food || 0) + (ap.drink ? ' · 水分 +' + ap.drink : '') +
                (ap.overflow > 0 ? '（溢出 ' + ap.overflow + '）' : ''),
              );
              window.setTimeout(() => setToast(''), 3200);
            },
            { primary: true, disabled: sel ? selOwned <= 0 : !canSpinNow }),   // 未选中时是转盘入口，没票就禁用
          sel ? actionBtn('pin', placing ? '点桌面放下 →' : '放桌上', () => {
            if (!sel) return;
            const it = sel;
            const guard = fullGuard ?? 95;
            if (it && it.kind === 'snack' && sat >= guard) { setNotice('吃撑了，等消化一下再喂零食（先喝点东西吧）'); return; }
            if (it && it.kind === 'drink' && thi >= guard) { setNotice('喝不下了，等会儿再喝'); return; }
            setNotice('');
            // 唯一一份传说：放桌上也是喂掉，必须再确认一次
            if (it.rarity === 'legendary' && (stInv[selected] || 0) <= 1 && !confirmLegend) {
              setConfirmLegend(true);
              window.setTimeout(() => setConfirmLegend(false), 4000);
              setNotice('这是唯一一份传说，真要放桌上喂掉？再点一次确认');
              return;
            }
            // 同一拍就关面板并进入投放态：用户点了就得立刻看到界面响应（SPEC-A3）
            setWhich(null);
            setPlacing(true);
          }, { disabled: !sel || selOwned <= 0 }) : null,
        ),
        notice ? h('div', { className: 'spg-note' }, notice) : null,
          placing ? h('div', { className: 'spg-note' }, '现在点桌面任意位置放下食物（按 Esc 取消）') : null,
      ], 280);
    }

