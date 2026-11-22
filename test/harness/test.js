/* 真机测试：挂载面板 → 模拟点击 → 断言（不使用 $ 记号，避免脚本转义问题） */
(function () {
  var out = [];
  function pass(name, extra) { out.push('PASS  ' + name + (extra ? '  [' + extra + ']' : '')); }
  function fail(name, extra) { out.push('FAIL  ' + name + (extra ? '  [' + extra + ']' : '')); }
  function check(name, cond, extra) { (cond ? pass : fail)(name, extra); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function one(sel) { return document.querySelector(sel); }
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function click(el) {
    if (!el) return false;
    ['pointerdown', 'mousedown', 'mouseup', 'click'].forEach(function (type) {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    });
    return true;
  }
  function calls(path) { return window.__calls.filter(function (c) { return c.url.indexOf(path) >= 0; }); }
  function text(el) { return el ? String(el.textContent || '') : '无'; }
  function rotOf(t) {
    var m = /matrix\(([^)]+)\)/.exec(t || '');
    if (!m) return 0;
    var v = m[1].split(',').map(Number);
    return Math.atan2(v[1], v[0]) * 180 / Math.PI;
  }
  function normAng(a) { return ((a % 360) + 540) % 360 - 180; }
  function maxAbs(a) { return a.reduce(function (m, x) { return Math.max(m, Math.abs(x)); }, 0); }

  function finish() {
    var errs = window.__errors.slice();
    out.push('');
    out.push('--- 控制台错误 ---');
    out.push(errs.length ? errs.join('\n') : '(无)');
    var failed = out.filter(function (l) { return l.indexOf('FAIL') === 0; }).length;
    out.unshift('===== ' + (failed ? failed + ' 项失败' : '全部通过') + ' =====');
    document.getElementById('results').textContent = out.join('\n');
    document.title = failed ? 'FAILED' : 'DONE';
  }

  function deselect() {
    var b = document.querySelector('.spg-detailback');
    if (b) b.click();
  }

  function poke() {
    var el = document.querySelector('.dsh-pet-root') || document.body;
    try { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); } catch (e) { /* ignore */ }
  }

  async function main() {
    try { localStorage.clear(); } catch (e) { /* ignore */ }

    if (!window.__factory) { fail('模块 factory 存在'); return finish(); }
    var mod;
    try {
      mod = window.__factory(function (n) { return n === 'react' ? window.React : undefined; });
    } catch (e) {
      fail('factory 执行', e.message);
      return finish();
    }
    check('factory 返回 apply', typeof mod.apply === 'function');

    var Comp = null;
    var ctx = {
      slots: {
        inject: function (name, gen) { var it = gen(); it.next(); },
        register: function (opts, comp) { Comp = comp; return function () {}; },
      },
    };
    try { mod.apply(ctx); } catch (e) { fail('apply 执行', e.message); }
    check('槽位组件已捕获', typeof Comp === 'function');
    if (!Comp) return finish();

    var root = window.ReactDOM.createRoot(document.getElementById('mount'));
    root.render(window.React.createElement(Comp));
    await wait(400);
    check('皮肤 CSS 已注入', !!document.getElementById('sharkpig-games-css'));

    // ---------- 食堂基础 ----------
    window.__state = window.__mkState({ openAt: Date.now(), openPanel: 'canteen' });
    poke();
    await wait(1400);
    check('食堂面板出现', !!one('.spg'));
    check('标题为猪猪食堂', text(one('.spg-title')).indexOf('猪猪食堂') >= 0, text(one('.spg-title')));
    check('两条状态条', all('.spg-stat').length === 2, String(all('.spg-stat').length));
    check('木牌只挂有货的（≤12 且窄牌一排）', all('.spg-sign').length > 0 && all('.spg-sign').length <= 12, String(all('.spg-sign').length));
    check('稀有度 class 齐全',
      all('.spg-sign.rare, .spg-sign.epic, .spg-sign.legendary').length > 0,
      'rare=' + all('.spg-sign.rare').length + ' epic=' + all('.spg-sign.epic').length + ' legendary=' + all('.spg-sign.legendary').length);
    var noTokenBtn = all('.spg-actions .spg-btn')[0];
    check('无票时主按钮不可点', !!noTokenBtn && noTokenBtn.disabled === true, noTokenBtn ? text(noTokenBtn) : '无');
    check('无票提示含发放时间（12:00/17:30）', !!noTokenBtn && (text(noTokenBtn).indexOf('12:00') >= 0 || text(noTokenBtn).indexOf('17:30') >= 0), noTokenBtn ? text(noTokenBtn) : '无');

    // ---------- 选中 ----------
    click(all('.spg-sign')[0]);
    await wait(300);
    check('选中后出现详情卡', !!one('.spg-detail'));
    check('详情卡显示名称', text(one('.spg-name')).length > 0, text(one('.spg-name')));
    check('详情卡有稀有度缎带', !!one('.spg-ribbon'), text(one('.spg-ribbon')));
    check('详情卡有效果胶囊', !!one('.spg-effpill'), text(one('.spg-effpill')));
    check('选中后场景常驻+详情浮层', !!one('.spg-scene') && !!one('.spg-detailwrap-float'), 'scene=' + all('.spg-scene').length + ' float=' + all('.spg-detailwrap-float').length);

    // ---------- 喂食成功 ----------
    var feedBtn = all('.spg-actions .spg-btn').filter(function (b) { return text(b).indexOf('喂给它') >= 0; })[0];
    check('选中后出现按钮栏', all('.spg-actions .spg-btn').length === 2, String(all('.spg-actions .spg-btn').length));
    check('找到喂给它按钮', !!feedBtn);
    if (feedBtn) {
      click(feedBtn);
      await wait(600);
      check('点击喂食触发 POST /feed', calls('/feed').length === 1, JSON.stringify(calls('/feed')[0] ? calls('/feed')[0].body : null));
      check('喂食后面板保持打开', !!one('.spg'));
      check('喂食显示实际增量', text(one('.spg-toastfixed')).indexOf('+') >= 0, 'toast=' + text(one('.spg-toastfixed')) + ' calls=' + JSON.stringify(window.__calls.slice(-1)));
    }

    // ---------- 饭票：0 张 ----------
    deselect();
    window.__state = window.__mkState({ openAt: Date.now() + 10, openPanel: 'canteen' });
    window.__state.canteen.meal.tokens = 0;
    poke();
    await wait(1400);
    check('面板重新打开', !!one('.spg'));
    var zeroBtn = all('.spg-actions .spg-btn')[0];
    check('0 张票：主按钮不可点', !!zeroBtn && zeroBtn.disabled === true, zeroBtn ? text(zeroBtn) : '无');
    check('0 张票：提示写下一次发放时间', !!zeroBtn && (text(zeroBtn).indexOf('12:00') >= 0 || text(zeroBtn).indexOf('17:30') >= 0), zeroBtn ? text(zeroBtn) : '无');
    if (zeroBtn) {
      click(zeroBtn);
      await wait(300);
      check('0 张票点不开转盘', !one('.spg-wheelring'));
    }

    // ---------- devUnlimitedWheel：无票也能转、不显示票数 ----------
    deselect();
    window.__state = window.__mkState({ openAt: Date.now() + 15, openPanel: 'canteen' });
    window.__state.settings.devUnlimitedWheel = true;
    window.__state.canteen.meal.tokens = 0;
    poke();
    await wait(2800);
    var devBtn = all('.spg-actions .spg-btn').filter(function (b) { return text(b).indexOf('转盘') >= 0; })[0];
    check('devUnlimitedWheel 无票按钮仍可用', !!devBtn && devBtn.disabled === false, devBtn ? text(devBtn) : '无');
    check('devUnlimitedWheel 不显示票数限制', !!devBtn && text(devBtn).indexOf('×') < 0, devBtn ? text(devBtn) : '无');

    // ---------- 转盘：1 张票转一次 ----------
    deselect();
    window.__state = window.__mkState({ openAt: Date.now() + 20, openPanel: 'canteen' });
    window.__state.canteen.meal.tokens = 1;
    poke();
    await wait(3000);
    var mealBtn = all('.spg-actions .spg-btn').filter(function (b) { return text(b).indexOf('转盘') >= 0; })[0];
    check('有票时按钮文案含 ×N', !!mealBtn && text(mealBtn).indexOf('×1') >= 0, mealBtn ? text(mealBtn) : '无');
    if (mealBtn) {
      click(mealBtn);
      await wait(300);
      var hub = one('.spg-hub');
      check('有票时中心按钮可用', !!hub && hub.disabled === false, hub ? 'disabled=' + hub.disabled : '无');
      check('转盘面板显示剩余饭票', text(one('.spg-wheelfoot') || document.body).indexOf('还有 1 张饭票') >= 0, text(one('.spg-wheelfoot')));

      // ---------- 转盘几何：图标必须落在扇区中线、同一半径、正向，且与 SVG 盘面同心 ----------
      var ring = one('.spg-wheelring');
      if (ring) {
        var disc = one('.spg-wheeldisc');
        var svg = ring.querySelector('svg');
        var rr = ring.getBoundingClientRect();
        var cx = rr.left + rr.width / 2, cy = rr.top + rr.height / 2;
        var scale = rr.width / (ring.clientWidth || 190);
        var discRot = rotOf(disc ? getComputedStyle(disc).transform : '');
        var wraps = all('.spg-segwrap');
        var seg = 360 / Math.max(1, wraps.length);
        var geoItems = wraps.map(function (w, i) {
          var el = w.querySelector('.spg-segpos');
          var b = el ? el.getBoundingClientRect() : { left: cx, top: cy, width: 0, height: 0 };
          var ix = b.left + b.width / 2, iy = b.top + b.height / 2;
          return {
            i: i, ang: Math.atan2(ix - cx, -(iy - cy)) * 180 / Math.PI,
            r: Math.sqrt(Math.pow(ix - cx, 2) + Math.pow(iy - cy, 2)),
            net: normAng(discRot + rotOf(getComputedStyle(w).transform) + rotOf(getComputedStyle(el).transform))
          };
        });
        var radii = geoItems.map(function (t) { return t.r; });
        check('转盘图标同一半径', radii.length > 0 && maxAbs(radii.map(function (r) { return r - 65 * scale; })) <= 0.6,
          'r=' + radii.map(function (r) { return r.toFixed(1); }).join('/') + ' 期望=' + (65 * scale).toFixed(1));
        var angErrs = geoItems.map(function (t) { return normAng(t.ang - (t.i * seg + seg / 2 + discRot)); });
        check('转盘图标落在扇区中线', angErrs.length > 0 && maxAbs(angErrs) <= 0.6, 'err=' + maxAbs(angErrs).toFixed(2) + '°');
        check('转盘图标静止正向（无残留旋转）', geoItems.length > 0 && maxAbs(geoItems.map(function (t) { return t.net; })) <= 0.6,
          'net=' + geoItems.map(function (t) { return t.net.toFixed(1); }).join('/'));
        var ctm = svg ? svg.getScreenCTM() : null;
        var lineEls = svg ? svg.querySelectorAll('line[stroke="#3d230d"]') : [];
        var lineAngs = [];
        if (ctm) {
          Array.prototype.forEach.call(lineEls, function (l) {
            var pt = new DOMPoint(+l.getAttribute('x2'), +l.getAttribute('y2')).matrixTransform(ctm);
            lineAngs.push(Math.atan2(pt.x - cx, -(pt.y - cy)) * 180 / Math.PI);
          });
        }
        var midErrs = geoItems.map(function (t) {
          return lineAngs[t.i] === undefined ? 999 : normAng(t.ang - (lineAngs[t.i] + seg / 2));
        });
        check('转盘图标与扇区分隔线同圆心', midErrs.length === geoItems.length && maxAbs(midErrs) <= 0.6,
          'lines=' + lineAngs.length + ' err=' + maxAbs(midErrs).toFixed(2) + '°');
        check('转盘 SVG 铺满木盒（190 不是 200）', !!svg && svg.clientWidth === ring.clientWidth && svg.clientHeight === ring.clientHeight,
          svg ? svg.clientWidth + 'x' + svg.clientHeight + ' / ' + ring.clientWidth + 'x' + ring.clientHeight : '无 svg');
        var sb = svg ? svg.getBoundingClientRect() : null;
        check('木外圈与盘面同心', !!sb && Math.abs(sb.left + sb.width / 2 - cx) <= 0.6 && Math.abs(sb.top + sb.height / 2 - cy) <= 0.6,
          sb ? 'svg中心=' + (sb.left + sb.width / 2 - cx).toFixed(2) + ',' + (sb.top + sb.height / 2 - cy).toFixed(2) : '无 svg');
        var ptr = one('.spg-pointer'), hubEl = one('.spg-hub');
        var pr = ptr ? ptr.getBoundingClientRect() : null, hr = hubEl ? hubEl.getBoundingClientRect() : null;
        check('指针与中心钮对齐圆心', !!pr && !!hr && Math.abs(pr.left + pr.width / 2 - cx) <= 0.6 && Math.abs(hr.left + hr.width / 2 - cx) <= 0.6 && Math.abs(hr.top + hr.height / 2 - cy) <= 0.6,
          pr && hr ? '指针dx=' + (pr.left + pr.width / 2 - cx).toFixed(2) + ' 钮dx=' + (hr.left + hr.width / 2 - cx).toFixed(2) + ' 钮dy=' + (hr.top + hr.height / 2 - cy).toFixed(2) : '无');
      } else {
        check('转盘几何（找到 .spg-wheelring）', false, 'no ring');
      }

      if (hub && !hub.disabled) {
        click(hub);
        await wait(3600);
        check('点击转盘触发 POST /meal', calls('/meal').length === 1, JSON.stringify(calls('/meal')[0] ? calls('/meal')[0].body : null));
        check('中奖时只显示气泡（单层，转盘隐藏）', !!one('.spg-prize') && !one('.spg-wheelring'), 'prize=' + !!one('.spg-prize') + ' ring=' + !!one('.spg-wheelring'));
        var pz = one('.spg-prize');
        var pzPos = pz ? getComputedStyle(pz).position : 'none';
        check('气泡在木板内', !!pz && !!one('.spg-wheelboard'), 'inBoard=' + !!(pz && one('.spg-wheelboard')));
        check('气泡显示食材图片', !!(one('.spg-prize') && one('.spg-prize').querySelector('img')), 'img=' + !!(one('.spg-prize') && one('.spg-prize').querySelector('img')));
        var pzBtns = one('.spg-prize') ? one('.spg-prize').querySelectorAll('button') : [];
        check('气泡只有一个按钮且是「收下」', pzBtns.length === 1 && text(pzBtns[0]).indexOf('收下') >= 0, 'btns=' + pzBtns.length + ' txt=' + (pzBtns[0] ? text(pzBtns[0]) : '-'));
        var pzClose = one('.spg-prize') ? one('.spg-prize').querySelector('button') : null;
        if (pzClose) { click(pzClose); await wait(300); }
        else if (one('.spg-wheelclose')) { click(one('.spg-wheelclose')); await wait(300); }
        check('点收下后转盘还在（只关弹窗）', !!one('.spg-wheelring') && !one('.spg-prize'), 'ring=' + !!one('.spg-wheelring') + ' prize=' + !!one('.spg-prize'));
        check('转完票数扣除（还有 0 张）', text(one('.spg-wheelfoot') || document.body).indexOf('还有 0 张饭票') >= 0, text(one('.spg-wheelfoot')));
      }
    } else {
      fail('饭点状态下的领饭按钮');
    }

    // ---------- 番茄钟 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 40, openPanel: 'pomodoro' });
    poke();
    await wait(1600);
    check('番茄钟面板出现', !!one('.spg-stepper'), text(one('.spg-title')));
    var startBtn = all('.spg-actions .spg-btn')[0];
    check('找到开始专注按钮', !!startBtn);
    if (startBtn) {
      click(startBtn);
      await wait(500);
      check('点击开始专注触发 POST /start', calls('/start').length === 1, JSON.stringify(calls('/start')[0] ? calls('/start')[0].body : null));
    }

    // ---------- 步进器不被轮询打回 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 60, openPanel: 'pomodoro' });
    poke();
    await wait(2800);
    var step = all('.spg-step')[1];
    check('找到步进器按钮', !!step, 'step=' + all('.spg-step').length);
    if (step) {
      click(step);
      await wait(200);
      var afterClick = text(one('.spg-stepval'));
      await wait(1600);
      var afterPoll = text(one('.spg-stepval'));
      check('步进器点击后生效', afterClick.indexOf('30') >= 0, afterClick);
      check('步进器不被轮询打回', afterClick === afterPoll, afterClick + ' → ' + afterPoll);
    }

    // ---------- 专注中环形进度 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 80, openPanel: 'pomodoro', phase: 'focus', endsAt: Date.now() + 600000, remainMs: 600000 });
    poke();
    await wait(1600);
    check('专注中显示环形进度', !!one('.spg-dial'));
    check('环形盘有百分比变量', !!one('.spg-dial') && /--p:\s*\d+/.test(one('.spg-dial').getAttribute('style') || ''));

    // ---------- 喂食失败要能看到原因 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 100, openPanel: 'canteen' });
    poke();
    window.__failFeed = true;
    await wait(2800);
    var stockedSlot = all('.spg-slot').filter(function (el) { return el.querySelector('.spg-count'); })[0];
    if (stockedSlot) {
      click(stockedSlot);
      await wait(250);
      if (!one('.spg-detail')) { click(stockedSlot); await wait(250); }
      check('失败用例已选中食材', !!one('.spg-detail'));
      var fb = all('.spg-actions .spg-btn').filter(function (b) { return text(b).indexOf('喂给它') >= 0; })[0];
      if (fb) {
        click(fb);
        await wait(700);
        check('喂食失败后提示可见', !!one('.spg-note'), 'note=' + text(one('.spg-note')) + ' toast=' + text(one('.spg-toastfixed')) + ' calls=' + JSON.stringify(window.__calls.slice(-2)) + ' panel=' + text(one('.spg')).slice(0, 60));
        check('喂食失败后面板不关闭', !!one('.spg'));
      } else {
        fail('找到喂给它按钮（失败用例）');
      }
    }
    window.__failFeed = false;

    // ---------- 空库存 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 120, openPanel: 'canteen' });
    poke();
    window.__state.inventory = {};
    window.__state.canteen.satiety = 0;
    window.__state.canteen.thirst = 0;
    deselect();
    poke();
    await wait(2800);
    check('空库存时面板仍渲染', !!one('.spg'));
    check('空库存显示提示文案', !!one('.spg-empty-d'), text(one('.spg-empty-d')));
    check('空库存显示引导卡', !!one('.spg-empty'), text(one('.spg-empty-t')));
    if (one('.spg-empty-btn')) {
      click(one('.spg-empty-btn'));
      await wait(500);
      check('空状态按钮能切到番茄钟', !!one('.spg-stepper') || !!one('.spg-big') || text(one('.spg-title')).indexOf('番茄钟') >= 0, text(one('.spg-title')));
    } else {
      fail('空状态有引导按钮');
    }
    window.__state = window.__mkState({ openAt: Date.now() + 130, openPanel: 'canteen' });
    poke();
    window.__state.inventory = {};
    window.__state.canteen.satiety = 0;
    window.__state.canteen.thirst = 0;
    await wait(2800);
    check('0 值进度条不报错', all('.spg-fill').length === 2);
    check('未选中时只剩转盘入口（无喂食按钮）', all('.spg-actions .spg-btn').length === 1 && !all('.spg-actions .spg-btn').some(function (b) { return text(b).indexOf('喂给它') >= 0; }), String(all('.spg-actions .spg-btn').length));
    if (false) check('喂给它按钮被禁用', (all('.spg-actions .spg-btn')[0] || {}).disabled === true);

    // ---------- 脏数据 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 140, openPanel: 'canteen' });
    poke();
    window.__state.inventory = { 'snack.ghost': 3, 'snack.corn': 1 };
    deselect();
    poke();
    await wait(2800);
    check('脏库存 key 被过滤', all('.spg-sign').length === 1, '木牌=' + all('.spg-sign').length);
    check('页面上只有一个面板', all('.spg').length === 1, String(all('.spg').length));

    // ---------- 宠物在上半屏时面板不出视口 ----------
    var petEl = document.querySelector('.dsh-pet-root');
    petEl.style.top = '6px';
    window.__state = window.__mkState({ openAt: Date.now() + 160, openPanel: 'canteen' });
    poke();
    await wait(2800);
    var box = one('.spg') ? one('.spg').getBoundingClientRect() : null;
    check('面板顶部不出视口', !!box && box.top >= -1, box ? 'top=' + Math.round(box.top) : '无面板');
    check('面板底部不出视口', !!box && box.bottom <= window.innerHeight + 2, box ? 'bottom=' + Math.round(box.bottom) + ' vh=' + window.innerHeight : '无面板');
    petEl.style.top = '420px';


    // ---------- 无票倒计时文案 ----------
    deselect();
    window.__state = window.__mkState({ openAt: Date.now() + 180, openPanel: 'canteen' });
    window.__state.canteen.meal.tokens = 0;
    poke();
    await wait(2800);
    var chipBtn = all('.spg-actions .spg-btn')[0];
    check('无票时按钮提示含倒计时', !!chipBtn && text(chipBtn).indexOf('还有') >= 0 && (text(chipBtn).indexOf('12:00') >= 0 || text(chipBtn).indexOf('17:30') >= 0), chipBtn ? text(chipBtn) : '无');

    // ---------- 关闭后重开：转盘不应自动展开 ----------
    if (one('.spg-close')) {
      click(one('.spg-close'));
      await wait(300);
      window.__state = window.__mkState({ openAt: Date.now() + 200, openPanel: 'canteen' });
    poke();
      await wait(2800);
      check('重开后不残留转盘', !one('.spg-wheelring'));
    } else {
      fail('找到关闭按钮（关闭重开用例）');
    }

    // ---------- 脏 canteen：缺字段不崩 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 220, openPanel: 'canteen' });
    poke();
    window.__state.canteen = { satiety: undefined, thirst: undefined, meal: { wheel: WHEEL } };
    await wait(2800);
    check('canteen 缺字段仍渲染', !!one('.spg'));
    check('缺字段不显示 NaN', text(one('.spg')).indexOf('NaN') < 0, text(one('.spg')).slice(0, 40));


    // ---------- 空闲入口角标（没用过番茄钟时）----------
    try { localStorage.removeItem('sharkpig-games:used-pomo'); } catch (e) { /* ignore */ }
    if (one('.spg-close')) { click(one('.spg-close')); await wait(300); }
    window.__state = window.__mkState({ openAt: 0, openPanel: 'pomodoro', phase: 'idle' });
    poke();
    await wait(2800);
    check('空闲时出现入口角标', !!one('.spg-idlechip'), text(one('.spg-idlechip')));
    if (one('.spg-idlechip')) {
      click(one('.spg-idlechip'));
      await wait(400);
      check('点角标能打开番茄钟', !!one('.spg-stepper') || !!one('.spg-big'));
    }

    // ---------- 本轮奖励卡片 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 240, openPanel: 'pomodoro' });
    poke();
    window.__state.lastReward = { type: 'item', key: 'snack.noodle', item: CATALOG['snack.noodle'], at: Date.now() };
    await wait(2800);
    check('番茄钟显示本轮奖励', !!one('.spg-reward'), text(one('.spg-reward')));


    // ---------- 钉住 / 撤销 / 奖励历史 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 260, openPanel: 'pomodoro' });
    poke();
    window.__state.rewardHistory = [
      { key: 'snack.corn', at: Date.now() - 2000 },
      { key: 'snack.noodle', at: Date.now() - 1000 },
    ];
    await wait(2800);
    check('面板有勿扰按钮', !!one('.spg-dnd'));
    check('面板有钉住按钮', !!one('.spg-pin'));
    check('最近获得有记录', !!one('.spg-hist'), text(one('.spg-hist')));
    var pinBtn = one('.spg-pin');
    if (pinBtn) {
      click(pinBtn);
      await wait(200);
      var pinAfter = one('.spg-pin');
      check('钉住后状态切换', !!pinAfter && pinAfter.className.indexOf('on') >= 0, pinAfter ? pinAfter.className : '无');
    }

    // 撤销条：模拟放弃后出现
    window.__state = window.__mkState({ openAt: Date.now() + 280, openPanel: 'pomodoro', phase: 'focus', endsAt: Date.now() + 300000, remainMs: 300000 });
    poke();
    await wait(2800);
    var giveUp = all('.spg-linkbtn')[0];
    if (giveUp) {
      click(giveUp);
      await wait(250);
      var giveUp2 = all('.spg-linkbtn')[0];
      click(giveUp2 || giveUp);
      await wait(700);
      check('放弃后出现撤销条', !!one('.spg-undo'), text(one('.spg-undo')));
      var undoBtn = one('.spg-undo-btn');
      if (undoBtn) {
        click(undoBtn);
        await wait(500);
        check('点撤销会调 /undo', calls('/undo').length === 1, JSON.stringify(calls('/undo')[0] ? calls('/undo')[0].body : null));
      } else {
        fail('找到撤销按钮');
      }
    } else {
      fail('找到放弃按钮');
    }


    // ---------- 可领饭时头顶角标 ----------
    if (one('.spg-close')) { click(one('.spg-close')); await wait(300); }
    window.__state = window.__mkState({ openAt: 0, openPanel: 'pomodoro', phase: 'idle' });
    poke();
    window.__state.canteen.meal.tokens = 1;
    deselect();   // 先取消选中，底部才会出现「领饭」而不是「喂给它」
    poke();
    await wait(2800);
    var mealChip = all('.spg-idlechip').filter(function (el) { return text(el).indexOf('领饭') >= 0; })[0];
    if (!mealChip) { poke(); await wait(3000); mealChip = all('.spg-idlechip').filter(function (el) { return text(el).indexOf('领饭') >= 0; })[0]; }
    check('关闭后面板不再渲染', !one('.spg'), one('.spg') ? '面板仍在' : 'ok');
    check('可领时头顶挂领饭角标', !!mealChip, mealChip ? mealChip.className : '无');
    if (mealChip) {
      click(mealChip);
      await wait(400);
      check('点领饭角标打开食堂', text(one('.spg-title')).indexOf('猪猪食堂') >= 0, text(one('.spg-title')));
    }


    // ---------- 合成 & 成就 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 300, openPanel: 'canteen' });
    poke();
    window.__state.inventory['snack.corn'] = 3;
    await wait(2800);
    var cornSlot = all('.spg-sign')[0];
    if (cornSlot) {
      click(cornSlot);
      await wait(250);
      if (!one('.spg-detail')) { click(cornSlot); await wait(250); }
      check('三合一面板按钮出现', !!one('.spg-exchange'), text(one('.spg-exchange')));
      if (one('.spg-exchange')) {
        click(one('.spg-exchange'));
        await wait(500);
        check('点击合成调用 /exchange', calls('/exchange').length === 1, JSON.stringify(calls('/exchange')[0] ? calls('/exchange')[0].body : null));
      }
    } else {
      fail('找到有库存的格子（合成用例）');
    }

    // 成就横幅
    window.__state = window.__mkState({ openAt: Date.now() + 320, openPanel: 'canteen' });
    poke();
    window.__state.achievedAll = Date.now();
    try { localStorage.removeItem('sharkpig-games:achieved-seen'); } catch (e) { /* ignore */ }
    await wait(2800);
    check('集齐成就横幅出现', !!one('.spg-achieve'), text(one('.spg-achieve-t')));


    // ---------- 宠物消失：计时不能一起消失 ----------
    window.__state = window.__mkState({ openAt: 0, openPanel: 'pomodoro', phase: 'focus', endsAt: Date.now() + 600000 });
    poke();
    await wait(2800);
    var petRoot = document.querySelector('.dsh-pet-root');
    if (petRoot) petRoot.style.display = 'none';
    await wait(3000);
    var noPetUI = one('.spg-mini-fixed') || one('.spg');
    check('宠物消失时计时仍可见', !!noPetUI, noPetUI ? text(noPetUI).slice(0, 40) : '无');
    if (petRoot) petRoot.style.display = '';
    await wait(600);


    // ---------- 断网：面板给出明确提示 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 340, openPanel: 'canteen' });
    poke();
    await wait(3000);
    window.__failState = true;
    await wait(4200);
    check('断网时出现离线提示', !!one('.spg-offline'), text(one('.spg-offline')));
    window.__failState = false;
    await wait(1600);
    check('恢复后离线提示消失', !one('.spg-offline'));


    // ---------- 数据可视化：趋势条 / 断签文案 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 360, openPanel: 'pomodoro', phase: 'idle' });
    poke();
    window.__state.dayStats7 = [
      { d: '2026-11-14', n: 3 }, { d: '2026-11-15', n: 0 }, { d: '2026-11-16', n: 5 },
      { d: '2026-11-17', n: 2 }, { d: '2026-11-18', n: 4 }, { d: '2026-11-19', n: 1 },
      { d: '2026-11-20', n: 2 },
    ];
    window.__state.streakDays = 0;
    window.__state.streakLast = 5;
    window.__state.streakRange = { from: '11/13', to: '11/17' };
    await wait(2800);
    check('7 天趋势条渲染', all('.spg-spark-bar').length === 7, '柱数=' + all('.spg-spark-bar').length);
    check('趋势条最后一天标记为今天', all('.spg-spark-bar').some(function (b) { return b.className.indexOf('today') >= 0; }));
    var footAll = all('.spg-foot').map(function (e) { return text(e); }).join(' | ');
    check('断签后显示上次连续天数', footAll.indexOf('上次连续 5 天') >= 0, footAll);
    check('断签区间一起显示', footAll.indexOf('11/13') >= 0, footAll);

    // 全 0 时不应该画趋势条
    window.__state = window.__mkState({ openAt: Date.now() + 380, openPanel: 'pomodoro', phase: 'idle' });
    poke();
    window.__state.dayStats7 = [{ d: '2026-11-20', n: 0 }];
    window.__state.streakDays = 0;
    await wait(2800);
    check('全 0 时不画趋势条', !one('.spg-spark'));


    // ---------- 可访问性 ----------
    window.__state = window.__mkState({ openAt: Date.now() + 400, openPanel: 'pomodoro', phase: 'idle' });
    poke();
    await wait(2800);
    var dlg = one('.spg');
    check('面板有 dialog 语义', !!dlg && dlg.getAttribute('role') === 'dialog', dlg ? dlg.getAttribute('role') : '无');
    check('面板有可读名称', !!dlg && !!dlg.getAttribute('aria-label'), dlg ? dlg.getAttribute('aria-label') : '无');
    check('关闭按钮有 aria-label', !!one('.spg-close') && !!one('.spg-close').getAttribute('aria-label'), one('.spg-close') ? one('.spg-close').getAttribute('aria-label') : '无');
    check('图标按钮都可聚焦', all('.spg-close, .spg-pin, .spg-dnd').every(function (b) { return b.tabIndex >= 0; }));
    // Esc 关面板
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(400);
    check('Esc 能关闭面板', !one('.spg'));


    // ---------- 键盘入口 / 焦点 / 语义 ----------
    if (one('.spg-close')) { click(one('.spg-close')); await wait(300); }
    window.__state = window.__mkState({ openAt: 0, openPanel: 'pomodoro', phase: 'idle' });
    poke();
    await wait(3000);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, altKey: true, bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, altKey: true, bubbles: true }));
    await wait(600);
    check('Ctrl+Alt+P 能打开面板', !!one('.spg'));
    var actEl = document.activeElement;
    check('打开后焦点在面板内', !!actEl && !!actEl.closest && !!actEl.closest('.spg'), actEl ? (actEl.className || actEl.tagName) : '无');
    // 状态条 / 小字号要看食堂面板
    window.__state = window.__mkState({ openAt: Date.now() + 600, openPanel: 'canteen', phase: 'idle' });
    poke();
    await wait(2800);
    check('状态条有 progressbar 语义', all('.spg-track[role="progressbar"]').length >= 2, String(all('.spg-track[role="progressbar"]').length));
    var tinyEl = one('.spg-stat-top');
    var fs2 = tinyEl ? parseFloat(getComputedStyle(tinyEl).fontSize) : 0;
    check('最小字号不低于 10px', fs2 >= 10, String(fs2));


    // ---------- 木牌跟随 settings.mealIssueAt ----------
    window.__state = window.__mkState({ openAt: Date.now() + 800, openPanel: 'canteen', phase: 'idle' });
    window.__state.settings.mealIssueAt = ['08:00', '20:00'];
    window.__state.canteen.meal.issueAt = ['08:00', '20:00'];
    window.__state.canteen.meal.tokens = 0;
    deselect();
    poke();
    await wait(2800);
    var mealLine = text(one('.spg-meal-sign'));
    check('木牌显示发放时间点（跟随 mealIssueAt）', mealLine.indexOf('08:00') >= 0 && mealLine.indexOf('20:00') >= 0, mealLine);


    // ---------- P4 状态徽章 / 昏迷按钮 / 好饱可喂 ----------
    function moodState(code, label, sat, thi) {
      window.__state = window.__mkState({ openAt: Date.now() + 900, openPanel: 'canteen', phase: 'idle' });
      window.__state.canteen.satiety = sat;
      window.__state.canteen.thirst = thi;
      window.__state.canteen.mood = { code: code, label: label, forced: code === 'full' || code === 'faint', sinceAt: Date.now() };
      poke();
    }
    deselect();
    moodState('faint', '昏迷', 10, 50);
    await wait(3000);
    var fbadge = one('.spg-mood');
    check('昏迷：食堂显示状态徽章', !!fbadge && text(fbadge).indexOf('昏迷') >= 0, fbadge ? fbadge.className + ' / ' + text(fbadge) : '无');
    check('昏迷徽章配色 class', !!fbadge && fbadge.className.indexOf('spg-mood-faint') >= 0, fbadge ? fbadge.className : '无');
    if (!one('.spg-detail')) { var fsig = all('.spg-sign')[0]; if (fsig) { click(fsig); await wait(400); } }
    var faintBtn = all('.spg-actions .spg-btn').filter(function (b) { return text(b).indexOf('喂它醒过来') >= 0; })[0];
    check('昏迷时主按钮文案为「喂它醒过来」', !!faintBtn, faintBtn ? text(faintBtn) : all('.spg-actions .spg-btn').map(text).join('/'));
    if (faintBtn) {
      var fBefore = calls('/feed').length;
      click(faintBtn);
      await wait(700);
      check('昏迷按钮仍走 /feed（行为不变）', calls('/feed').length === fBefore + 1, 'calls=' + calls('/feed').length);
    }
    // 好饱：允许喂食（不新增任何 mood 拦截）
    deselect();
    moodState('full', '好饱', 100, 50);
    await wait(3000);
    var fullBadge = one('.spg-mood');
    check('好饱：徽章为橙色 class', !!fullBadge && fullBadge.className.indexOf('spg-mood-full') >= 0, fullBadge ? fullBadge.className + ' / ' + text(fullBadge) : '无');
    if (!one('.spg-detail')) { var gsig = all('.spg-sign')[0]; if (gsig) { click(gsig); await wait(400); } }
    var fullBtn = all('.spg-actions .spg-btn').filter(function (b) { return text(b).indexOf('喂给它') >= 0 && b.disabled !== true; })[0];
    check('好饱时喂食按钮可用（不拦截）', !!fullBtn, fullBtn ? text(fullBtn) : '无可用按钮');
    if (fullBtn) {
      var gBefore = calls('/feed').length;
      click(fullBtn);
      await wait(700);
      check('好饱时点击仍发 /feed', calls('/feed').length === gBefore + 1, 'calls=' + calls('/feed').length);
    }
    // ok 不显示徽章
    deselect();
    window.__state = window.__mkState({ openAt: Date.now() + 950, openPanel: 'canteen', phase: 'idle' });
    window.__state.canteen.mood = { code: 'ok', label: '正常', forced: false, sinceAt: Date.now() };
    poke();
    await wait(3000);
    check('正常状态不显示徽章', !one('.spg-mood'));
    // 番茄钟显示同一个徽章
    window.__state = window.__mkState({ openAt: Date.now() + 980, openPanel: 'pomodoro', phase: 'focus', endsAt: Date.now() + 600000, remainMs: 600000 });
    window.__state.canteen.mood = { code: 'thirsty', label: '好渴', forced: false, sinceAt: Date.now() };
    poke();
    await wait(3000);
    check('番茄钟显示同一个状态徽章', !!one('.spg-mood.spg-mood-thirsty'), one('.spg-mood') ? one('.spg-mood').className + ' / ' + text(one('.spg-mood')) : '无');

    finish();
  }

  main().catch(function (e) { fail('测试异常', String((e && e.message) || e)); finish(); });
})();
