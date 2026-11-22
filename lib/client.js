/**
 * dsh-pet-games · 客户端：番茄钟 + 猪猪食堂（两个面板互斥，同一时间只显示一个）
 *
 * 入口：右键小猪 → 🍅 番茄钟 / 🐷 猪猪食堂（宿主设置 openPanel + openAt 一次性信号）
 * 面板位置：跟随小猪上侧居中；拖动小猪时隐藏
 * 食堂：选中物品 → 直接喂 / 放到桌面（此时面板关闭，点桌面投放，猪走过去吃）
 *
 * 契约：window.__ModuleLoader__.load({ id, factory })；require 是 factory 入参。
 * 任何异常都兜底成空插件，绝不影响 DSH 启动。
 */
;(() => {
  const API = '/sharkpig-games';
  const PET_NAME = '鲨猪';
  const PANEL_W = 208;
  const PANEL_H_EST = 190;

  // 多宠物：记住最后交互的那只，面板跟着它走（而不是永远第一只）
  let lastPetRoot = null;
  let petElCache = null;
  try {
    document.addEventListener('pointerdown', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('.dsh-pet-root') : null;
      if (t) { lastPetRoot = t; petElCache = t; }
    }, true);
  } catch { /* ignore */ }

  function build(require) {
    const React = require('react');
    const { useState, useEffect, useRef } = React;
    const h = React.createElement;

    const fmt = (ms) => {
      const t = Math.max(0, Math.round(ms / 1000));
      return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    // 食材插图（静态资源，由宿主 /pic/ 提供）；加载失败回退到 emoji
    const foodPic = (key) => API + '/pic/' + key + '.png';
    const foodImg = (key, size, emoji) =>
      h(
        'span',
        { style: { position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size, height: size } },
        h('img', {
          key: key,            // 换食材时强制重建节点，避免上一次 onError 留下的 display:none 被复用
          src: foodPic(key),
          alt: '',
          draggable: false,
          onError: (e) => {
            e.currentTarget.style.display = 'none';
            const sib = e.currentTarget.nextSibling;
            if (sib) sib.style.display = 'inline';
          },
          style: { width: '100%', height: '100%', padding: '14%', objectFit: 'contain', display: 'block', mixBlendMode: 'multiply' },
        }),
        h('span', { style: { display: 'none', fontSize: size * 0.8, lineHeight: 1 } }, emoji),
      );

    function findPetRect() {
      // 缓存的节点还活着且可见，就继续用它：两只同名宠物之间不会来回跳
      if (petElCache && petElCache.isConnected) {
        const r0 = petElCache.getBoundingClientRect();
        if (r0 && r0.width >= 8 && r0.height >= 8) {
          return { top: r0.top, left: r0.left, w: r0.width, h: r0.height };
        }
      }
      if (lastPetRoot && lastPetRoot.isConnected) {
        const r1 = lastPetRoot.getBoundingClientRect();
        if (r1 && r1.width >= 8 && r1.height >= 8) {
          petElCache = lastPetRoot;
          return { top: r1.top, left: r1.left, w: r1.width, h: r1.height };
        }
      }
      const toRect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (!r || r.width < 8 || r.height < 8) return null;
        return { top: r.top, left: r.left, w: r.width, h: r.height };
      };
      // aria-label 挂在 .dsh-pet-hit 上，不在 .dsh-pet-root 上
      try {
        const hit = document.querySelector('.dsh-pet-hit[aria-label="' + PET_NAME + '"]');
        const got = toRect(hit && hit.closest ? hit.closest('.dsh-pet-root') : null);
        if (got) { petElCache = hit.closest('.dsh-pet-root'); return got; }
      } catch {
        /* ignore */
      }
      // 兜底：有多只宠物时优先挑标着名字的那只，而不是要求全局只有一只
      let all = [];
      try {
        all = Array.from(document.querySelectorAll('.dsh-pet-root'));
      } catch {
        all = [];
      }
      const named = all.filter((el) => el.querySelector('[aria-label="' + PET_NAME + '"]'));
      for (const el of named.length ? named : all) {
        const got = toRect(el);
        if (got) return got;
      }
      return null;
    }

    function createChime() {
      let ctx = null;
      const ensure = () => {
        if (ctx) return ctx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        return ctx;
      };
      const note = (freq, when, dur, gain) => {
        const ac = ensure();
        if (!ac) return;
        const osc = ac.createOscillator();
        const g = ac.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const t0 = ac.currentTime + when;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g).connect(ac.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      };
      return {
        unlock() {
          const ac = ensure();
          if (ac && ac.state === 'suspended') void ac.resume();
        },
        play() {
          const ac = ensure();
          if (!ac) return;
          if (ac.state === 'suspended') void ac.resume();
          note(880, 0, 0.55, 0.22);
          note(1318.5, 0.16, 0.7, 0.18);
        },
      };
    }

    const PANEL_CSS = `
/* ================= 鲨猪面板皮肤 v7 ================= */
.spg{position:fixed;z-index:2147483000;font-family:"Microsoft YaHei UI","Segoe UI",sans-serif;color:#3b2f28;
  pointer-events:auto;border-radius:18px;padding:0 0 13px;
  background:radial-gradient(130% 90% at 50% -10%,#fffdf8 0%,#fdf3e3 46%,#f4e2ca 100%);
  border:1px solid rgba(120,85,55,.24);
  box-shadow:0 20px 46px rgba(40,25,15,.32),inset 0 0 0 3px rgba(255,255,255,.45);
  animation:spgIn .18s cubic-bezier(.2,.9,.3,1.2);user-select:none;overflow:hidden}
@keyframes spgIn{from{opacity:0;transform:translate3d(0,4px,0)}to{opacity:1;transform:none}}

@media (prefers-reduced-motion: reduce){
  .spg,.spg *{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}
  .spg-idlechip,.spg-fill.low{animation:none!important}
}

/* —— 非饭点文字行 / 图标微调 —— */
.spg-mealtext{padding:8px 0;text-align:center;font-size:11px;font-weight:700;color:rgba(59,47,40,.7)}
.spg-mealeta{margin-top:2px;font-size:11px;color:rgba(59,47,40,.72);text-align:center}
.spg-qf-ico{display:inline-flex;align-items:center}
.spg-sv-ico{display:inline-flex;align-items:center;margin-right:2px}
.spg-idlechip.still{animation:none!important}
.spg-eta{font-style:normal}

/* —— 宠物不在时的悬浮胶囊 —— */
.spg-mini-fixed{left:auto!important;top:auto!important;transform:none!important;right:18px;bottom:18px}

/* —— 矮视口紧凑模式 —— */
.spg.compact{padding-bottom:9px}
.spg.compact .spg-head{padding:7px 13px 12px;margin-bottom:8px}
.spg.compact .spg-legend{display:none}
.spg.compact .spg-gridwrap{margin:8px 13px;padding:4px}
.spg.compact .spg-grid{gap:6px}
.spg.compact .spg-mealhint{display:none}
.spg.compact .spg-hint{display:none}
.spg.compact .spg-detail{margin-bottom:6px}
.spg.compact .spg-actions{display:flex;gap:8px;margin:10px 13px 0;padding-top:9px;border-top:1px solid rgba(120,85,55,.12)}

/* —— 离开提示 —— */
.spg-away{display:flex;align-items:center;gap:7px;margin:0 13px 9px;padding:6px 10px;border-radius:11px;
  font-size:10.5px;font-weight:700;color:#8a5a10;background:rgba(255,214,140,.28);border:1px solid rgba(200,150,40,.35)}
.spg-away-x{margin-left:auto;padding:2px 9px;border-radius:999px;border:1px solid rgba(200,150,40,.45);background:#fff;color:#7a5410;font-family:inherit;font-size:10px;font-weight:800;cursor:pointer}

/* —— 离线提示 —— */
.spg-offline{margin:0 13px 8px;padding:6px 10px;border-radius:10px;font-size:11px;font-weight:700;
  color:#8a4a12;background:rgba(255,196,120,.28);border:1px solid rgba(200,130,40,.35);text-align:center}

/* —— 里程碑 —— */
.spg-milestone{display:flex;align-items:center;justify-content:center;gap:8px;margin:0 13px 9px;
  padding:7px 10px;border-radius:11px;font-size:11px;font-weight:800;color:#7a5410;
  background:linear-gradient(180deg,#fff6dc,#fbe9bd);border:1px solid rgba(200,160,60,.45)}
.spg-milestone-ok{padding:2px 10px;border-radius:999px;border:1px solid rgba(200,160,60,.6);
  background:#fff;color:#7a5410;font-family:inherit;font-size:10px;font-weight:800;cursor:pointer}

/* —— 环形上方标签 / 免费说明 / 紧凑留白 —— */
.spg-diallabel{text-align:center;font-size:11px;font-weight:700;color:rgba(59,47,40,.55);margin:2px 0 6px}
.spg-freenote{margin:-4px 13px 8px;text-align:center;font-size:10.5px;color:rgba(59,47,40,.6)}
.spg.compact .spg-gridwrap{padding-bottom:4px;overflow:visible}
.spg.tiny .spg-gridwrap{overflow:visible}
.spg.compact .spg-freenote{display:none}
.spg.tiny .spg-freenote,.spg.tiny .spg-mealhint,.spg.tiny .spg-legend,.spg.tiny .spg-pity,.spg.tiny .spg-supervise{display:none}
.spg.tiny .spg-actions{padding-top:6px}
.spg.tiny{padding-bottom:8px}
.spg.tiny .spg-mealeta{display:none}
.spg.tiny .spg-gridwrap{margin:6px 13px;padding:4px}
.spg.tiny .spg-grid{gap:6px}

/* —— 面板纵向布局：网格滚动，操作栏常驻底部 —— */
.spg > *{flex:0 0 auto}
.spg-gridwrap{flex:1 1 auto;min-height:56px;overflow-y:auto}

/* —— 图例里的收集度 —— */
.spg-collect{padding:0 6px;border-radius:999px;background:rgba(120,85,55,.10);color:rgba(59,47,40,.72);font-weight:800}

/* —— 最近 7 天趋势 —— */
.spg-spark{display:flex;align-items:flex-end;justify-content:center;gap:5px;margin:9px 13px 0;min-height:50px}
.spg-spark-col{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:2px;width:16px}
.spg-spark-n{font-style:normal;font-size:10.5px;line-height:1;color:rgba(59,47,40,.55)}
.spg-spark-bar{display:block;width:16px;border-radius:3px 3px 1px 1px;background:#f0c9a3}
.spg-spark-bar.zero{background:#e6dccf}
.spg-spark-bar.today{background:linear-gradient(180deg,#ffa04e,#e8590c)}
.spg-spark-d{font-style:normal;text-decoration:none;font-size:10.5px;line-height:1;color:rgba(59,47,40,.72)}
.spg.tiny .spg-spark{display:none}

/* ══════════ 像素小店（手绘 SVG 场景 + DOM 木牌） ══════════ */
/* 强制状态遮罩：宠物本体点不动，改由我们接住点击/右键 */
.spg-shield{position:fixed;z-index:2147483000;background:transparent;cursor:default}
.spg-shield-menu{position:fixed;z-index:2147483001;min-width:132px;padding:4px;
  background:linear-gradient(180deg,#3a2410,#241708);border:2px solid #6b4526;border-radius:4px;
  box-shadow:0 6px 16px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:2px}
.spg-shield-menu button{font-family:inherit;font-size:11px;font-weight:800;color:#ffe9b8;text-align:left;
  padding:5px 8px;border:0;border-radius:3px;background:transparent;cursor:pointer}
.spg-shield-menu button:hover{background:rgba(255,233,184,.14)}

.spg-scene{position:relative;margin:6px 10px 0;height:196px;border-radius:12px;overflow:hidden;
  border:2px solid #2b1c12;box-shadow:inset 0 0 0 2px #6b4a2f,0 3px 0 rgba(60,35,15,.35);
  background:#1a1108;image-rendering:pixelated;flex:0 0 auto}
/* 背景整图 / 前景出餐台：两张内联 SVG，各自一层，厨师夹在中间 */
.spg-art{position:absolute;left:0;top:0;display:block;width:100%;height:100%;z-index:0;pointer-events:none}
.spg-frontart{position:absolute;left:0;bottom:0;display:block;width:100%;height:150px;z-index:6;pointer-events:none}
/* —— 竖木牌（参照店铺挂牌：两根绳 + 图案 + 竖排数量） —— */
.spg-signs{position:absolute;left:0;right:0;top:96px;z-index:8;display:flex;justify-content:flex-start;
  align-items:flex-start;gap:2px;pointer-events:none;padding:0 0 0 6px}
.spg-sign{position:relative;width:18px;padding:0;border:0;background:none;cursor:pointer;font-family:inherit;
  display:flex;flex-direction:column;align-items:center;pointer-events:auto;
  transition:filter .1s,transform .1s;transform-origin:50% 0}
.spg-sign:hover{filter:brightness(1.08)}
.spg-sign:active{transform:translateY(1px)}
.spg-sign-ropes{position:relative;display:flex;justify-content:space-between;width:12px;height:10px}
.spg-sign-ropes i{width:1px;height:10px;background:repeating-linear-gradient(180deg,#d8c39a 0 2px,#9d8963 2px 4px);
  box-shadow:1px 0 0 rgba(0,0,0,.2)}
.spg-sign-board{position:relative;width:18px;height:100%;border:1px solid #4a2f18;border-radius:1px;
  background:
    repeating-linear-gradient(180deg,rgba(96,58,26,.14) 0 1px,transparent 1px 8px),
    linear-gradient(180deg,#d9a865,#c08f52 62%,#ad7c42);
  box-shadow:inset 0 1px 0 #f2d2a0,inset 0 -3px 0 rgba(74,47,24,.25),0 2px 0 rgba(20,10,4,.4);
  display:flex;flex-direction:column;align-items:center;padding-top:3px;gap:0}
.spg-sign-board:before,.spg-sign-board:after{content:"";position:absolute;top:3px;width:3px;height:3px;
  border-radius:50%;background:#6b4526;box-shadow:inset 0 1px 0 rgba(255,220,170,.5)}
.spg-sign-board:before{left:3px}.spg-sign-board:after{right:3px}
.spg-sign-pic{display:flex;align-items:center;justify-content:center;height:30px;
  filter:drop-shadow(0 1px 0 rgba(60,30,10,.35))}
.spg-sign-stack{display:flex;flex-direction:column;align-items:center;line-height:11px;margin-top:2px}
.spg-sign-stack i{font-style:normal;font-size:11px;font-weight:900;color:#3a2410;
  text-shadow:0 1px 0 rgba(255,236,200,.75)}
.spg-sign-ch{display:block;font-family:'SimSun','宋体',serif;font-size:12px;line-height:13px;font-weight:400;letter-spacing:0;color:#3a2410;-webkit-font-smoothing:antialiased;text-rendering:optimizeSpeed;-webkit-text-stroke:.35px #3a2410;
  text-shadow:0 1px 0 rgba(255,236,200,.7)}\n/* 覆盖旧「长条菜单」遗留的宽度规则，保证 12 块窄牌能一排放下 */
.spg-signs .spg-sign{width:19px!important;min-width:0!important}
.spg-signs .spg-sign-board{width:19px!important;min-width:0!important;height:100%!important;padding:0!important;gap:0!important}
.spg-signs .spg-sign-name,.spg-signs .spg-sign-n,.spg-signs .spg-sign-pic{display:none!important}/* 领饭入口 / 转盘：像素面板里所有内容都是绝对定位，这两个也必须显式定位，否则被场景盖住 */
.spg.spg-pixel .spg-mealrow{position:absolute;left:0;right:0;bottom:96px;z-index:14;
  display:flex;justify-content:center;margin:0;padding:0 10px}
.spg.spg-pixel .spg-mealrow .spg-btn{box-shadow:inset 0 2px 0 rgba(255,240,210,.5),0 3px 0 #3a2113}
.spg.spg-pixel .spg-wheelclose{border-radius:2px}
.spg.spg-pixel .spg-wheelmsg{color:#ffe9b8}/* 桌上的布包便当盒（领饭入口） */
.spg-bento{position:absolute;left:50%;transform:translateX(-50%);bottom:62px;z-index:18;padding:0;border:0;background:none;
  cursor:pointer;line-height:0;pointer-events:auto;transition:transform .12s,filter .12s;
  filter:drop-shadow(0 2px 0 rgba(20,10,4,.35))}
.spg-bento:hover{transform:translateX(-50%) translateY(-2px) scale(1.05);filter:drop-shadow(0 4px 0 rgba(20,10,4,.3)) brightness(1.06)}
.spg-bento:active{transform:translateX(-50%) translateY(0) scale(.98)}
.spg-bento:focus-visible{outline:2px solid #ffe9a8;outline-offset:2px}
.spg-bento svg{display:block;image-rendering:pixelated}
/* 台面上的营业时间木牌 */
.spg-meal-sign{position:absolute;left:50%;transform:translateX(-50%);bottom:9px;z-index:20;
  display:flex;flex-direction:column;align-items:center;gap:1px;padding:4px 10px 5px;
  background:repeating-linear-gradient(180deg,rgba(96,58,26,.12) 0 1px,transparent 1px 6px),
             linear-gradient(180deg,#d9a865,#c08f52 62%,#ad7c42);
  border:1px solid #4a2f18;border-radius:1px;
  box-shadow:inset 0 1px 0 #f2d2a0,inset 0 -3px 0 rgba(74,47,24,.25),0 2px 0 rgba(20,10,4,.45)}
.spg-meal-sign:before,.spg-meal-sign:after{content:"";position:absolute;top:3px;width:3px;height:3px;border-radius:50%;
  background:#6b4526}
.spg-meal-sign:before{left:3px}.spg-meal-sign:after{right:3px}
.spg-meal-line{font-family:'SimSun','宋体',serif;font-size:9px;line-height:11px;color:#3a2410;
  -webkit-text-stroke:.3px #3a2410;white-space:nowrap}

.spg-sign.rare .spg-sign-board{box-shadow:inset 0 -3px 0 #6fb8e0,inset 0 1px 0 #f2d2a0,0 2px 0 rgba(20,10,4,.4)}
.spg-sign.epic .spg-sign-board{box-shadow:inset 0 -3px 0 #b98ce6,inset 0 1px 0 #f2d2a0,0 2px 0 rgba(20,10,4,.4)}
.spg-sign.legendary .spg-sign-board{box-shadow:inset 0 -3px 0 #ff8a1f,inset 0 -6px 0 rgba(255,138,31,.35),inset 0 1px 0 #f2d2a0,0 2px 0 rgba(20,10,4,.4)}
.spg-sign.sel .spg-sign-board{outline:2px solid #ffe9a8;outline-offset:1px}
.spg-sign{position:relative;width:50px;padding:0;border:0;background:none;cursor:pointer;font-family:inherit;
  display:flex;flex-direction:column;align-items:center;pointer-events:auto;transition:filter .1s,transform .1s}
.spg-sign:hover{filter:brightness(1.06)}
.spg-sign:active{transform:translateY(1px)}
.spg-sign-rope{position:relative;width:3px;margin:0 auto;flex:0 0 auto;
  background:repeating-linear-gradient(180deg,#d8c39a 0 2px,#9d8963 2px 4px);
  box-shadow:1px 0 0 rgba(0,0,0,.22)}
.spg-sign-rope:before{content:"";position:absolute;left:-3px;top:-1px;width:7px;height:5px;
  border:1px solid #57503f;border-bottom:0;border-radius:3px 3px 0 0;background:#8b8474;
  box-shadow:inset 0 1px 0 #c9c2ae}
.spg-sign-board{position:relative;width:46px;border:1px solid #4a2f18;border-radius:0;flex:0 0 auto;
  background:
    radial-gradient(circle at 5px 5px,#6b4526 1.5px,transparent 1.8px),
    radial-gradient(circle at 41px 5px,#6b4526 1.5px,transparent 1.8px),
    repeating-linear-gradient(180deg,rgba(96,58,26,.16) 0 1px,transparent 1px 7px),
    linear-gradient(180deg,#d8a662,#c08f52 60%,#b07f44);
  box-shadow:inset 0 1px 0 #f2d2a0,inset 0 -4px 0 rgba(74,47,24,.22),0 2px 0 rgba(20,10,4,.38);
  display:flex;align-items:center;justify-content:center}
.spg-sign-ch{display:block;font-family:'SimSun','宋体',serif;font-size:12px;line-height:13px;font-weight:400;letter-spacing:0;color:#3a2410;-webkit-font-smoothing:antialiased;text-rendering:optimizeSpeed;-webkit-text-stroke:.35px #3a2410;
  text-shadow:0 1px 0 rgba(255,236,200,.7)}\n/* 覆盖旧「长条菜单」遗留的宽度规则，保证 12 块窄牌能一排放下 */
.spg-signs .spg-sign{width:19px!important;min-width:0!important}
.spg-signs .spg-sign-board{width:19px!important;min-width:0!important;height:100%!important;padding:0!important;gap:0!important}
.spg-signs .spg-sign-name,.spg-signs .spg-sign-n,.spg-signs .spg-sign-pic{display:none!important}/* 领饭入口 / 转盘：像素面板里所有内容都是绝对定位，这两个也必须显式定位，否则被场景盖住 */
.spg.spg-pixel .spg-mealrow{position:absolute;left:0;right:0;bottom:96px;z-index:14;
  display:flex;justify-content:center;margin:0;padding:0 10px}
.spg.spg-pixel .spg-mealrow .spg-btn{box-shadow:inset 0 2px 0 rgba(255,240,210,.5),0 3px 0 #3a2113}
.spg.spg-pixel .spg-wheelclose{border-radius:2px}
.spg.spg-pixel .spg-wheelmsg{color:#ffe9b8}/* 桌上的布包便当盒（领饭入口） */

.spg-bento:hover{transform:translateX(-50%) translateY(-2px) scale(1.05);filter:drop-shadow(0 4px 0 rgba(20,10,4,.3)) brightness(1.06)}
.spg-bento:active{transform:translateX(-50%) translateY(0) scale(.98)}
.spg-bento:focus-visible{outline:2px solid #ffe9a8;outline-offset:2px}
.spg-bento svg{display:block;image-rendering:pixelated}
/* 台面上的营业时间木牌 */

.spg-meal-sign:before,.spg-meal-sign:after{content:"";position:absolute;top:3px;width:3px;height:3px;border-radius:50%;
  background:#6b4526}
.spg-meal-sign:before{left:3px}.spg-meal-sign:after{right:3px}


.spg-sign.rare .spg-sign-board{box-shadow:inset 0 -3px 0 #6fb8e0,inset 0 1px 0 #f2d2a0,0 2px 0 rgba(20,10,4,.38)}
.spg-sign.epic .spg-sign-board{box-shadow:inset 0 -3px 0 #b98ce6,inset 0 1px 0 #f2d2a0,0 2px 0 rgba(20,10,4,.38)}
.spg-sign.legendary .spg-sign-board{box-shadow:inset 0 -3px 0 #ff8a1f,inset 0 -6px 0 rgba(255,138,31,.35),inset 0 1px 0 #f2d2a0,0 2px 0 rgba(20,10,4,.38)}
.spg-sign.sel .spg-sign-board{outline:2px solid #ffe9a8;outline-offset:1px}
.spg-sign-pic{display:flex;align-items:center;justify-content:center;height:30px;
  filter:drop-shadow(0 1px 0 rgba(60,30,10,.4))}
.spg-sign-n{position:absolute;right:3px;bottom:1px;font-size:10px;font-weight:900;line-height:10px;
  color:#3a2410;text-shadow:0 1px 0 rgba(255,232,190,.7),1px 0 0 rgba(255,232,190,.4)}
.spg-sign-more{position:static;flex:0 0 auto;align-self:center;margin-top:19px;width:40px;height:28px;padding:0;
  border:1px solid #4a2f18;border-radius:0;background:linear-gradient(180deg,#3a2414,#241509);
  color:#ffecc8;font-family:inherit;font-size:12px;font-weight:900;cursor:pointer;pointer-events:auto;
  display:flex;align-items:center;justify-content:center;
  box-shadow:inset 0 1px 0 #7a5a34,inset 0 -2px 0 rgba(0,0,0,.4),0 2px 0 rgba(20,10,4,.4)}
.spg-sign-more:before{content:"";position:absolute;left:50%;top:-20px;margin-left:-1px;width:3px;height:20px;
  background:repeating-linear-gradient(180deg,#d8c39a 0 2px,#9d8963 2px 4px);
  box-shadow:1px 0 0 rgba(0,0,0,.22)}
.spg-sign-more:hover{filter:brightness(1.12)}
/* 无场景时（选中/空店）也保留店铺背景，别露出大块空白 */
.spg-detailbg{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none}
.spg-scene:after{content:"";position:absolute;inset:0;z-index:7;pointer-events:none;
  box-shadow:inset 0 0 22px 4px rgba(0,0,0,.42)}
.spg-chef{position:absolute;left:118px;bottom:58px;transform:translateX(-50%);z-index:4;pointer-events:none;
  filter:drop-shadow(0 2px 0 rgba(0,0,0,.35))}
.spg-allwrap{position:absolute;inset:0;z-index:9;background:rgba(20,14,8,.95);padding:8px 6px;
  display:flex;flex-direction:column;gap:6px;border-radius:10px;overflow-y:auto}
.spg-all-head{display:flex;align-items:center;justify-content:space-between;color:#f0dcc0;font-size:11px;font-weight:800}
.spg-all-x{padding:2px 8px;border-radius:3px;border:1px solid #8d7a55;background:#4a2f18;color:#f0dcc0;
  font-family:inherit;font-size:10px;font-weight:800;cursor:pointer}
.spg-px{display:block;image-rendering:pixelated}
/* ══════════ 整屏像素：食堂面板 = 那家店本身 ══════════ */
.spg.spg-pixel{
  height:392px;
  background:#241710;border:3px solid #4a2f18;border-radius:10px;
  box-shadow:inset 0 0 0 3px #6b4526,0 6px 0 rgba(30,18,8,.55),0 10px 22px rgba(0,0,0,.35);
  padding:0;overflow:hidden;position:fixed}
.spg.spg-pixel .spg-scene{
  position:absolute;inset:0;margin:0;height:auto;border:0;border-radius:0;box-shadow:none;z-index:0}
/* 顶部：木牌招牌 + 三个木质按钮 */
.spg.spg-pixel .spg-head{
  position:absolute;left:0;right:0;top:0;z-index:20;margin:0;padding:5px 9px 6px;
  background:
    repeating-linear-gradient(180deg,rgba(0,0,0,.10) 0 1px,transparent 1px 7px),
    linear-gradient(180deg,#7a4f2c,#5a3520 62%,#4a2b18);
  border-bottom:2px solid #2b1c12;box-shadow:inset 0 1px 0 #a8713e,0 3px 0 rgba(0,0,0,.4)}
.spg.spg-pixel .spg-title{color:#ffecc8;text-shadow:2px 2px 0 #3a2113;letter-spacing:1px}
.spg.spg-pixel .spg-head .spg-chip{
  background:#f0dcc0;border:2px solid #3f2712;color:#3a2410;border-radius:3px;
  text-shadow:none;box-shadow:inset 0 -2px 0 rgba(120,80,40,.35)}
.spg.spg-pixel .spg-pin,.spg.spg-pixel .spg-dnd,.spg.spg-pixel .spg-close{
  width:24px;height:24px;border-radius:3px;border:2px solid #2b1c12;
  background:linear-gradient(180deg,#d9b57e,#b78d55);
  box-shadow:inset 0 2px 0 rgba(255,240,210,.6),0 2px 0 #3a2113;color:#3a2113}
.spg.spg-pixel .spg-pin.on,.spg.spg-pixel .spg-dnd.on{background:linear-gradient(180deg,#ffd98a,#e8a63c)}
/* 状态条：两块小木牌并排挂在横梁下 */
.spg.spg-pixel .spg-gauges{
  position:absolute;left:40px;right:40px;top:55px;z-index:15;display:flex;flex-direction:row;gap:6px}
.spg.spg-pixel .spg-stat{
  flex:1 1 0;min-width:0;margin:0;padding:3px 6px 4px;border:2px solid #1c0f07;border-radius:0;
  background:linear-gradient(180deg,#3f2817,#2a170c);
  box-shadow:inset 0 1px 0 #8a5a34,inset 0 -2px 0 rgba(0,0,0,.5),0 2px 0 rgba(0,0,0,.45)}
.spg.spg-pixel .spg-stat-top{color:#f4dcb4;font-size:10px;line-height:12px;text-shadow:1px 1px 0 #1e120a;
  margin-bottom:4px;white-space:nowrap}
.spg.spg-pixel .spg-stat-top span{gap:3px}
.spg.spg-pixel .spg-stat-top b{color:#fff6e2;font-size:11px}
.spg.spg-pixel .spg-eta{display:none}
.spg.spg-pixel .spg-track{
  height:5px;background:#130b06;border:1px solid #5a3a1e;border-radius:0;margin-top:1px;
  box-shadow:inset 0 1px 0 rgba(0,0,0,.8),inset 0 -1px 0 rgba(255,220,170,.08);overflow:hidden}
.spg.spg-pixel .spg-fill{border-radius:0;box-shadow:none}
.spg.spg-pixel .spg-fill.food{background:repeating-linear-gradient(90deg,#e8792b 0 6px,#f09340 6px 12px)}
.spg.spg-pixel .spg-fill.drink{background:repeating-linear-gradient(90deg,#3d8fbf 0 6px,#5aa8d0 6px 12px)}
/* 底部：柜台前的两块木按钮（不再是奶油卡片） */
.spg.spg-pixel .spg-actions{
  position:absolute;left:0;right:0;bottom:0;z-index:20;margin:0;padding:7px 10px 8px;
  background:
    repeating-linear-gradient(90deg,rgba(0,0,0,.16) 0 1px,transparent 1px 22px),
    linear-gradient(180deg,#4a2f18,#2b1c12 70%,#22140b);
  border-top:2px solid #6b4526;box-shadow:inset 0 1px 0 rgba(255,200,140,.22),0 -2px 0 rgba(0,0,0,.4);gap:8px}
.spg.spg-pixel .spg-btn{
  height:32px;border-radius:2px;border:2px solid #2b1c12;background:linear-gradient(180deg,#4a2f18,#33200f);
  color:#ffecc8;text-shadow:1px 1px 0 #1e120a;box-shadow:inset 0 2px 0 rgba(255,220,170,.18),0 3px 0 #170e07}
.spg.spg-pixel .spg-btn.pri{
  background:linear-gradient(180deg,#f0a03d,#d9761f);color:#3a1c06;text-shadow:1px 1px 0 rgba(255,236,200,.5)}
.spg.spg-pixel .spg-detailwrap{
  position:absolute;left:8px;right:8px;bottom:58px;z-index:18;margin:0}
.spg.spg-pixel .spg-detail{
  background:linear-gradient(180deg,#f3e3c6,#e0c9a4);border:2px solid #3f2712;border-radius:3px;
  box-shadow:0 3px 0 #2b1c12}
.spg.spg-pixel .spg-empty{
  position:absolute;inset:94px 8px 58px;z-index:15;margin:0;
  background:rgba(20,14,8,.9);border:2px solid #4a2f18;border-radius:3px;justify-content:center}
.spg.spg-pixel .spg-empty-t,.spg.spg-pixel .spg-empty-d{color:#ffecc8}

/* —— 详情浮层：点招牌时原地展开，场景不消失 —— */
.spg-detailwrap-float{position:absolute;left:8px;right:8px;bottom:74px;z-index:19}
.spg-detailwrap-float .spg-detail{box-shadow:0 4px 0 rgba(20,10,4,.5),0 0 0 2px #4a2f18}

/* —— 可访问性：焦点环 / 触摸目标 / 降动效 —— */
.spg-idlechip,.spg-undo,.spg-mini,.spg-away-x,.spg-exchange,.spg-milestone-ok{min-height:24px;min-width:24px}
.spg-quickfeed button{min-height:30px}
.spg button:focus-visible{outline:2px solid #c74f0d;outline-offset:2px;border-radius:8px}
.spg-slot:focus-visible,.spg-step:focus-visible{outline:2px solid #c74f0d;outline-offset:2px}
.spg-close:focus-visible,.spg-pin:focus-visible,.spg-dnd:focus-visible{outline:2px solid #7a3f10;outline-offset:2px}
@media (prefers-reduced-motion: reduce){
  .spg-fill,.spg-fill.low,.spg-idlechip,.spg-spark-bar,
  .spg-toastfixed,.spg-toast,.spg-undo,.spg-mini,.spg-slot,.spg-note{animation:none!important;transition:none!important;animation-delay:0s!important}
}

/* —— 头部缎带 —— */
.spg-head{position:relative;margin:0 0 11px;padding:9px 13px 15px;
  background:linear-gradient(180deg,#f9b169,#e8792b);
  clip-path:polygon(0 0,100% 0,100% 100%,50% 84%,0 100%);
  display:flex;align-items:center;justify-content:space-between;
  box-shadow:0 2px 6px rgba(180,90,20,.22)}
.spg-title{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:800;letter-spacing:.7px;
  color:#fff;text-shadow:0 1px 2px rgba(150,60,0,.35)}
.spg-dot{width:21px;height:21px;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:12px;
  background:rgba(255,255,255,.26);box-shadow:inset 0 1px 0 rgba(255,255,255,.55)}
.spg-headright{display:flex;align-items:center;gap:6px}
.spg-badge{display:inline-flex;align-items:center;height:18px;padding:0 8px;border-radius:999px;
  font-size:10px;font-weight:800;letter-spacing:.4px;color:#a9571a;
  background:linear-gradient(180deg,#fffaf0,#ffeccd);border:1px solid rgba(255,255,255,.75);
  box-shadow:0 1px 2px rgba(120,60,10,.18)}
/* 状态徽章（P4）：好饱=橙 / 好饿=黄 / 好渴=蓝 / 昏迷=灰紫；ok 不渲染 */
.spg-badge.spg-mood{border:1px solid rgba(255,255,255,.85);color:#fff;text-shadow:0 1px 1px rgba(60,30,0,.35);
  box-shadow:0 1px 2px rgba(80,40,0,.22),inset 0 1px 0 rgba(255,255,255,.35)}
.spg-mood-full{background:linear-gradient(180deg,#f2a24a,#cf6a1c)}
.spg-mood-hungry{background:linear-gradient(180deg,#ffe07c,#e0ad25);color:#4a3208;text-shadow:0 1px 0 rgba(255,255,255,.45)}
.spg-mood-thirsty{background:linear-gradient(180deg,#82c9ef,#3888bd)}
.spg-mood-faint{background:linear-gradient(180deg,#c0b0da,#7b6899)}
/* 像素食堂标题栏窄：徽章缩一号，别把 10/12 和三个按钮挤出去 */
.spg.spg-pixel .spg-head .spg-badge{height:16px;padding:0 5px;font-size:9px;letter-spacing:.2px}
.spg.spg-pixel .spg-headright{gap:4px}
.spg-close{width:24px;height:24px;border-radius:999px;border:1.5px solid #fff;background:#fff;color:#8a4a12;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:transform .1s}
.spg-close:hover{background:rgba(255,255,255,.38)}
.spg-close:active{transform:scale(.92)}


/* —— 状态条 —— */
.spg-stat{margin:0 13px 8px}
.spg-stat-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;
  font-size:11px;font-weight:700;color:rgba(59,47,40,.68);letter-spacing:.3px}
.spg-stat-top span{display:inline-flex;align-items:center;gap:5px}
/* —— 饭点转盘 —— */
.spg-mealrow{margin:0 13px 9px}
.spg-mealtip{margin:0 13px 9px;padding:7px 10px;border-radius:11px;text-align:center;
  font-size:10.5px;font-weight:700;color:rgba(59,47,40,.72);
  background:rgba(120,85,55,.06);border:1px dashed rgba(120,85,55,.18)}
.spg-wheelwrap{display:flex;flex-direction:column;align-items:center;gap:5px;margin:0 13px 10px}
/* 中奖气泡：图 + 名字 + 稀有度 + 两个按钮 */
.spg-prize.on-wheel{position:relative;z-index:20;width:186px;min-height:186px;margin:0;padding:14px 10px 12px;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px}
  background:linear-gradient(180deg,#fff8e8,#f2e3c6);
  border:2px solid #8a5a2b;border-radius:10px;
  box-shadow:0 6px 0 rgba(20,10,4,.45),inset 0 1px 0 #fff;
  display:flex;flex-direction:column;align-items:center;gap:6px}
.spg-prize-tail{position:absolute;left:50%;top:-9px;transform:translateX(-50%);
  width:16px;height:9px;background:#fff8e8;border-left:2px solid #8a5a2b;border-top:2px solid #8a5a2b;
  transform:translateX(-50%) rotate(45deg);border-radius:2px 0 0 0}
.spg-prize-pic{width:70px;height:70px;border-radius:8px;background:#fff;border:2px solid #d9b57e;
  display:flex;align-items:center;justify-content:center;overflow:hidden}
.spg-prize-pic img{width:100%;height:100%;object-fit:contain;padding:6px}
.spg-prize-info{text-align:center;line-height:1.3}
.spg-prize-name{font-size:14px;font-weight:900;color:#3a2410}
.spg-prize-meta{font-size:10px;font-weight:700;color:#8a5a2b;margin-top:1px}
.spg-prize-btns{display:flex;gap:6px;margin-top:2px}
.spg-prize-eat,.spg-prize-x{font-family:inherit;font-size:11px;font-weight:900;cursor:pointer;
  padding:4px 12px;border-radius:6px;border:2px solid #8a5a2b}
.spg-prize-eat{background:linear-gradient(180deg,#f0a03d,#d9761f);color:#3a1c06;
  box-shadow:inset 0 1px 0 rgba(255,244,220,.7),0 2px 0 #7a4210}
.spg-prize-x{background:#f2e3c6;color:#6b4526;box-shadow:0 2px 0 rgba(20,10,4,.2)}
.spg-prize-eat:active,.spg-prize-x:active{transform:translateY(1px)}

/* 转盘悬浮层：透明，不遮店 */
.spg.spg-pixel .spg-wheelwrap{position:absolute;left:0;right:0;top:54px;bottom:84px;z-index:16;margin:0;
  background:none;border:0;box-shadow:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}.spg-wheelring.won{filter:brightness(.55) saturate(.85)}\n/* 转盘背板：一块钉在墙上的木板，转盘像被钉在板上 */
.spg-wheelboard{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;
  box-sizing:content-box;width:190px;padding:14px 13px;
  background:
    radial-gradient(circle at 0 0,rgba(46,25,10,.34),transparent 22px),
    radial-gradient(circle at 100% 0,rgba(46,25,10,.28),transparent 22px),
    radial-gradient(circle at 0 100%,rgba(46,25,10,.3),transparent 22px),
    radial-gradient(circle at 100% 100%,rgba(46,25,10,.34),transparent 22px),
    radial-gradient(circle at 9px 9px,#fff4d2 0 1.1px,#d8ae66 1.6px,#7c5327 2.8px,rgba(30,16,6,.6) 3.4px,transparent 3.8px),
    radial-gradient(circle at calc(100% - 9px) 9px,#fff4d2 0 1.1px,#d8ae66 1.6px,#7c5327 2.8px,rgba(30,16,6,.6) 3.4px,transparent 3.8px),
    radial-gradient(circle at 9px calc(100% - 9px),#fff4d2 0 1.1px,#d8ae66 1.6px,#7c5327 2.8px,rgba(30,16,6,.6) 3.4px,transparent 3.8px),
    radial-gradient(circle at calc(100% - 9px) calc(100% - 9px),#fff4d2 0 1.1px,#d8ae66 1.6px,#7c5327 2.8px,rgba(30,16,6,.6) 3.4px,transparent 3.8px),
    radial-gradient(ellipse 120px 30px at 24% 20%,rgba(122,76,36,.18),transparent 72%),
    radial-gradient(ellipse 90px 26px at 76% 78%,rgba(110,66,28,.16),transparent 72%),
    radial-gradient(ellipse 2.4px 1.8px at 88% 30%,rgba(66,38,14,.55) 0 60%,transparent 72%),
    linear-gradient(90deg,transparent calc(33.4% - .5px),rgba(58,34,14,.38) calc(33.4% - .5px) calc(33.4% + .5px),transparent calc(33.4% + .5px),transparent calc(66.6% - .5px),rgba(58,34,14,.38) calc(66.6% - .5px) calc(66.6% + .5px),transparent calc(66.6% + .5px)),
    repeating-linear-gradient(179deg,rgba(70,42,18,.16) 0 1px,transparent 1px 4px),
    repeating-linear-gradient(178.2deg,rgba(60,35,14,.08) 0 2px,transparent 2px 9px),
    repeating-linear-gradient(180.7deg,rgba(255,236,200,.1) 0 1px,transparent 1px 7px),
    linear-gradient(125deg,rgba(255,242,214,.22),rgba(255,242,214,0) 42%,rgba(50,28,10,.2)),
    linear-gradient(180deg,#bb8b52,#a97640 55%,#8f5d2d);
  border:2px solid #3a2412;border-radius:5px;
  box-shadow:inset 0 0 0 1px rgba(255,230,190,.35),inset 2px 0 0 rgba(255,235,200,.22),
    inset 0 -3px 5px rgba(50,28,10,.35),0 7px 13px rgba(10,6,2,.5),0 1px 0 rgba(0,0,0,.4)}
.spg-wheelboard:before{content:"";position:absolute;inset:3px;border-radius:3px;pointer-events:none;
  border:1px solid rgba(255,238,206,.3);
  box-shadow:0 0 0 1px rgba(58,34,14,.42),inset 0 0 12px rgba(40,22,8,.16)}

.spg-wheelring{position:relative;width:190px;height:190px;flex:0 0 auto;background:none;border:0;border-radius:0;box-shadow:none;
  filter:drop-shadow(0 4px 4px rgba(28,15,6,.38))}
.spg-wheeldisc{position:absolute;inset:0;background:none;border:0}
.spg-wheeldisc.spinning{transition:transform 1.8s cubic-bezier(.16,1,.3,1)}
/* 图标跟盘面一起转，但每个图标反向自转同样角度：静止时严格正向，旋转中不滞后 */
.spg-wheeldisc.spinning .spg-segpos{transition:transform 1.8s cubic-bezier(.16,1,.3,1)}
.spg-wheelfan{position:absolute;inset:0;border-radius:50%}
.spg-segwrap{position:absolute;inset:0;pointer-events:none}
.spg-segpos{position:absolute;left:50%;top:50%;
  width:28px;height:28px;display:flex;align-items:center;justify-content:center;
  background:radial-gradient(circle at 42% 30%,#fffdf7,#f8ead1 56%,#e7cfa8);
  border:1px solid #b28a58;border-radius:50%;
  box-shadow:0 2px 3px rgba(20,10,4,.3),inset 0 1px 1px rgba(255,255,255,.95),
    inset 0 -2px 3px rgba(150,105,60,.22),0 0 0 1px rgba(255,250,238,.35)}
.spg-segpos img{width:20px;height:20px;object-fit:contain}
.spg-pointer{position:absolute;left:50%;top:-15px;transform:translateX(-50%);width:18px;height:28px;
  z-index:6;clip-path:polygon(50% 100%,0 26%,17% 0,83% 0,100% 26%);
  background:
    linear-gradient(90deg,rgba(255,244,214,0) 36%,rgba(255,246,220,.45) 50%,rgba(255,244,214,0) 64%),
    linear-gradient(180deg,#d8b273 0 13%,#b98a4c 26%,#8f5f2f 64%,#5f3a1c 100%);
  box-shadow:inset 0 1px 0 rgba(255,240,206,.7),inset 1px 0 0 rgba(255,240,206,.24),
    inset -1px 0 0 rgba(50,26,8,.45),inset 0 -8px 10px rgba(50,26,8,.45);
  filter:drop-shadow(0 0 1px rgba(30,16,6,.95)) drop-shadow(0 3px 4px rgba(20,10,4,.5))}
.spg-pointer:before{content:"";position:absolute;left:50%;top:5px;width:6px;height:6px;
  transform:translateX(-50%) rotate(45deg);
  background:linear-gradient(135deg,#fff0c0,#d8ae63 45%,#9a6d29);
  box-shadow:0 1px 1px rgba(40,20,5,.55)}
.spg-hub{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
  width:58px;height:58px;border-radius:50%;border:0;cursor:pointer;z-index:4;
  background:
    repeating-radial-gradient(circle at 50% 50%,rgba(112,68,30,.10) 0 1px,transparent 1px 4px),
    radial-gradient(circle at 37% 27%,#fdf0d0 0%,#f0d3a1 32%,#d4a56b 62%,#a9763c 100%);
  color:#2f1a0a;font-family:inherit;font-size:18px;font-weight:900;letter-spacing:1px;
  text-shadow:0 1px 0 rgba(255,246,222,.72),0 -1px 0 rgba(58,30,10,.35);
  box-shadow:
    inset 0 2px 2px rgba(255,248,230,.6),
    inset 0 -5px 8px rgba(80,45,15,.42),
    0 0 0 1.5px #4a2c14,
    0 0 0 3.5px #ecd08e,
    0 0 0 4.5px #3a2110,
    0 3px 7px rgba(10,6,2,.45);
  transition:transform .1s,filter .12s,box-shadow .1s}
.spg-hub:hover{filter:brightness(1.06)}
.spg-hub:active{transform:translate(-50%,-50%) translateY(1px) scale(.97);
  box-shadow:
    inset 0 4px 5px rgba(80,45,15,.5),
    inset 0 -2px 2px rgba(255,248,230,.35),
    0 0 0 1.5px #4a2c14,
    0 0 0 3.5px #ecd08e,
    0 0 0 4.5px #3a2110,
    0 1px 2px rgba(10,6,2,.4)}
.spg-hub.busy{filter:saturate(.9) brightness(.97)}
.spg-hub:disabled{cursor:default}
.spg-wheelfoot{position:relative;display:flex;align-items:center;justify-content:center;gap:9px;
  max-width:100%;padding:3px 17px;border-radius:4px;
  background:linear-gradient(180deg,#58391d,#37200f 62%,#241407);
  border:1px solid #150c05;
  box-shadow:inset 0 1px 0 rgba(255,228,184,.28),inset 0 -2px 3px rgba(0,0,0,.45),0 2px 6px rgba(0,0,0,.45)}
.spg-wheelfoot:before,.spg-wheelfoot:after{content:"";position:absolute;top:50%;width:4px;height:4px;
  transform:translateY(-50%) rotate(45deg);
  background:linear-gradient(135deg,#ffe9b4,#c39a52 55%,#8a6025);
  box-shadow:0 1px 1px rgba(0,0,0,.55)}
.spg-wheelfoot:before{left:6px}.spg-wheelfoot:after{right:6px}
.spg-wheelmsg{font-size:11px;font-weight:800;color:#ffecc8;min-height:13px;line-height:13px;
  text-shadow:0 1px 1px rgba(8,4,1,.85);letter-spacing:.4px;white-space:nowrap}
.spg-wheelmsg.dim{color:rgba(255,236,200,.66);font-weight:600}
.spg-wheelclose{font-family:inherit;font-size:10px;font-weight:900;color:#3a2410;
  padding:1px 8px;border:1px solid #6b4526;border-radius:2px;
  background:linear-gradient(180deg,#f2d79f,#d6ac69 55%,#b8893f);cursor:pointer;letter-spacing:.5px;
  box-shadow:inset 0 1px 0 rgba(255,248,226,.7),0 1px 0 #3a2113;
  transition:filter .14s}
.spg-wheelclose:hover{filter:brightness(1.08)}
.spg-wheelclose:active{transform:translateY(1px);box-shadow:inset 0 1px 2px rgba(60,30,10,.4)}
.spg-stat-top b{font-weight:800;font-size:13px;color:#7a5a3c;font-variant-numeric:tabular-nums;
  text-shadow:0 1px 0 rgba(255,255,255,.7)}
.spg-track{height:10px;border-radius:999px;background:#ebdcc6;
  box-shadow:inset 0 2px 3px rgba(120,90,60,.35),0 1px 0 rgba(255,255,255,.7);overflow:hidden;position:relative}
.spg-fill{height:100%;border-radius:999px;position:relative;transition:width .32s cubic-bezier(.22,.9,.3,1)}
.spg-fill:after{content:"";position:absolute;left:2px;right:2px;top:1px;height:42%;border-radius:999px;
  background:linear-gradient(180deg,rgba(255,255,255,.6),rgba(255,255,255,0))}
.spg-fill.food{background:linear-gradient(180deg,#ffb470,#ef7e1e)}
.spg-fill.drink{background:linear-gradient(180deg,#7cc8f2,#2f7fc4)}
.spg-fill.low{background:linear-gradient(180deg,#ff8a72,#d62f2f);animation:spgPulse 1.1s ease-in-out infinite}
@keyframes spgPulse{0%,100%{filter:brightness(1)}50%{filter:brightness(1.18)}}

/* —— 道具格 —— */
.spg-gridwrap{margin:10px 13px;padding:5px;border-radius:14px;background:linear-gradient(180deg,rgba(255,255,255,.42),rgba(255,255,255,.16));box-shadow:inset 0 2px 6px rgba(120,90,60,.14)}
.spg-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.spg-slot{position:relative;aspect-ratio:1/1;border-radius:13px;cursor:pointer;padding:0;
  display:grid;place-items:center;overflow:visible;
  background:#fbf7ef;border:1px solid #e7dccb;
  box-shadow:inset 0 -3px 6px rgba(120,90,60,.10);
  transition:transform .13s cubic-bezier(.2,.9,.3,1.5),box-shadow .13s,background .15s,border-color .15s}
.spg-slot img{width:84%;height:84%;object-fit:contain;filter:drop-shadow(0 2px 3px rgba(60,40,25,.22));pointer-events:none}
.spg-slot:after{content:"";position:absolute;left:-30%;top:-60%;width:70%;height:180%;pointer-events:none;
  background:linear-gradient(105deg,rgba(255,255,255,0) 38%,rgba(255,255,255,.5) 50%,rgba(255,255,255,0) 62%);
  transform:rotate(8deg);opacity:0;transition:opacity .18s}
.spg-slot:hover{transform:translateY(-2px);box-shadow:inset 0 -3px 6px rgba(120,90,60,.10),0 8px 16px rgba(60,40,25,.20)}
.spg-slot:hover:after{opacity:1}
.spg-slot:active{transform:translateY(-1px) scale(.96)}
.spg-slot.rare{border-color:#8ec1ea;background:linear-gradient(180deg,#fbfdff,#eef6fd)}
.spg-slot.epic{border-color:#c4a6e8;background:linear-gradient(180deg,#fdfbff,#f4eefc)}
.spg-slot.legendary{border-color:#e3ae36;background:linear-gradient(180deg,#fffdf3,#fdf4dc)}
.spg-slot.legendary .spg-count{background:#fffdf6;border-color:rgba(200,160,60,.55);color:#8a5a10}
.spg-slot.sel{outline:2px solid #ee8a3c;outline-offset:3px;transform:translateY(-2px) scale(1.04)}
.spg-slot.sel:hover{transform:translateY(-3px) scale(1.04)}
.spg-slot.empty{cursor:default;border:2px solid #eadfcf;box-shadow:none;
  background:repeating-linear-gradient(45deg,#faf5ec 0 6px,#f5ecdc 6px 12px)}
.spg-slot.empty:before{content:'+';position:absolute;inset:0;display:grid;place-items:center;
  font-size:16px;font-weight:700;color:rgba(150,120,90,.22)}
.spg-slot.empty:after{display:none}
.spg-count{position:absolute;right:-3px;bottom:-3px;padding:1px 5px;font-weight:800;font-size:11px;line-height:1.3;color:#7a5410;background:#fffdf6;border:1px solid rgba(160,120,60,.35);border-radius:999px;box-shadow:0 1px 3px rgba(90,60,30,.2)}

.spg-slot.pop{animation:spgPop .18s cubic-bezier(.2,.8,.4,1) both}
@keyframes spgPop{from{opacity:0;transform:translateY(6px) scale(.92)}to{opacity:1;transform:none}}

/* —— 详情卡 —— */
/* —— 轻提示 / 引导 / 投放遮罩 —— */
.spg-toast{margin:9px 13px 0;padding:6px 10px;border-radius:10px;text-align:center;
  font-size:11px;font-weight:700;color:#2f7e3d;background:rgba(47,158,68,.10);
  border:1px solid rgba(47,158,68,.22);animation:spgIn .16s ease-out}
.spg-guide{margin:0 13px 10px;padding:9px 11px;border-radius:12px;line-height:1.6;
  font-size:10.5px;color:#6b5747;background:linear-gradient(180deg,#fffdf5,#fbf3e3);
  border:1px solid rgba(200,160,60,.30);box-shadow:inset 0 1px 0 #fff}
.spg-guide-t{font-size:11.5px;font-weight:800;color:#8a4b12;margin-bottom:4px}
.spg-guide-ok{margin-top:7px;width:100%;height:26px;border-radius:9px;cursor:pointer;
  border:1px solid rgba(200,160,60,.45);background:linear-gradient(180deg,#ffe6b0,#f7cf6b);
  color:#6b4708;font-family:inherit;font-size:11px;font-weight:800}
.spg-guide-ok:hover{filter:brightness(1.04)}
.spg-place{position:fixed;inset:0;z-index:2147483000;cursor:crosshair;background:rgba(0,0,0,.02)}
.spg-placehint{position:absolute;top:18px;left:50%;transform:translateX(-50%);
  display:flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;
  background:rgba(30,25,22,.82);color:#fff;font-size:13px;font-family:inherit;white-space:nowrap}
.spg-placecancel{padding:2px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.5);
  background:rgba(255,255,255,.16);color:#fff;font-family:inherit;font-size:12px;cursor:pointer}
.spg-placecancel:hover{background:rgba(255,255,255,.3)}
.spg-mealeta{margin-top:5px;font-size:10px;color:rgba(59,47,40,.72);text-align:center;line-height:1.4}

/* —— 空闲入口角标 / 奖励卡 —— */
.spg-idlechip.meal{background:linear-gradient(180deg,#8fd07a,#4fa83c);box-shadow:0 3px 9px rgba(79,168,60,.35),inset 0 1px 0 rgba(255,255,255,.45)}
.spg-idlechip{position:fixed;z-index:2147483000;pointer-events:auto;cursor:pointer;border:none;
  display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;
  font-family:inherit;font-size:11px;font-weight:800;color:#fff;
  background:linear-gradient(180deg,#ffa04e,#e8792b);
  box-shadow:0 3px 9px rgba(232,89,12,.35),inset 0 1px 0 rgba(255,255,255,.45);
  animation:spgNudge 2.4s ease-in-out infinite}
.spg-idlechip:hover{filter:brightness(1.05)}
.spg-idlechip-ico{font-size:12px;line-height:1}
@keyframes spgNudge{0%,100%{transform:translate(-50%,-100%) translateY(0)}50%{transform:translate(-50%,-100%) translateY(-3px)}}
.spg-reward{display:flex;align-items:center;gap:6px;margin:9px 13px 0;padding:6px 9px;border-radius:11px;
  background:linear-gradient(180deg,#fffdf5,#fbf2df);border:1px solid rgba(200,160,60,.28);
  box-shadow:inset 0 1px 0 #fff;font-size:11px;color:#6b5747}
.spg-reward-t{font-weight:800;color:#8a4b12;letter-spacing:.3px}
.spg-reward-n{font-weight:800;color:#3b2f28}
.spg-reward-go{margin-left:auto;font-size:10px;color:rgba(59,47,40,.72)}

/* —— 弱化按钮 / 快捷喂食 —— */
.spg-linkbtn{flex:0 0 auto;min-width:56px;height:36px;border-radius:12px;cursor:pointer;
  border:1px dashed rgba(120,85,55,.28);background:transparent;color:rgba(90,70,54,.72);
  font-family:inherit;font-size:11.5px;font-weight:700;padding:0 8px;
  transition:background .12s,color .12s,border-color .12s}
.spg-linkbtn:hover{background:rgba(120,85,55,.07);color:#8a5a30}
.spg-linkbtn.danger{border-style:solid;border-color:#d64545;color:#fff;background:linear-gradient(180deg,#e9605c,#d64545)}
.spg-quickfeed{display:flex;align-items:center;gap:6px;margin:8px 13px 0;padding:5px 10px;
  border-radius:10px;cursor:pointer;font-family:inherit;font-size:11px;font-weight:700;
  color:#6b5747;border:1px solid rgba(120,85,55,.18);background:rgba(255,255,255,.5)}
.spg-quickfeed:hover{background:#fff;border-color:rgba(120,85,55,.32)}
.spg-quickfeed-n{color:rgba(59,47,40,.72);font-weight:600}

/* —— 空食堂引导 —— */
.spg-empty{margin:0 13px 10px;padding:16px 12px;border-radius:14px;text-align:center;
  background:linear-gradient(180deg,#fffdf7,#f9f0e1);border:1px dashed rgba(150,120,90,.35)}
.spg-empty-emoji{font-size:26px;line-height:1;margin-bottom:6px;opacity:.85}
.spg-empty-t{font-size:12.5px;font-weight:800;color:#6b5747;margin-bottom:3px}
.spg-empty-d{font-size:10.5px;color:rgba(59,47,40,.74);line-height:1.5}
.spg-empty-btn{margin-top:9px;height:28px;padding:0 14px;border-radius:999px;cursor:pointer;
  border:1px solid #c74f0d;color:#fff;font-family:inherit;font-size:11px;font-weight:800;
  background:linear-gradient(180deg,#ffa04e,#e8792b);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 2px 6px rgba(232,89,12,.3)}
.spg-empty-btn:hover{filter:brightness(1.05)}

/* —— 图鉴：剪影 / NEW / 图例 —— */
.spg-slot.locked{background:rgba(255,255,255,.35);border:1px dashed rgba(150,120,90,.35);box-shadow:none;cursor:pointer}
.spg-slot.locked .spg-slot-emoji{font-size:22px;line-height:1;filter:grayscale(1);opacity:.28}
.spg-slot.locked.seen .spg-slot-emoji{opacity:.45}
.spg-slot.locked.sel{outline:2px solid #ee8a3c;outline-offset:3px}
.spg-slot-q{position:absolute;right:5px;bottom:4px;font-size:10.5px;font-weight:800;color:rgba(150,120,90,.6)}
.spg-new{position:absolute;left:-4px;top:-5px;padding:1px 4px;border-radius:5px;font-size:9.5px;font-weight:800;
  color:#fff;background:linear-gradient(180deg,#ff6b6b,#e03131);box-shadow:0 1px 3px rgba(200,40,40,.4);letter-spacing:.4px}
.spg-legend{display:flex;gap:9px;justify-content:center;margin:5px 13px 0;padding-top:7px;border-top:1px solid rgba(120,85,55,.14);font-size:11px;color:rgba(59,47,40,.7)}
.spg-legend-i{display:inline-flex;align-items:center;gap:3px;font-weight:700}
.spg-legend-dot{width:7px;height:7px;border-radius:50%;display:inline-block}
.spg-legend-dot.common{background:#b0a79c}
.spg-legend-dot.rare{background:#5ba3e0}
.spg-legend-dot.epic{background:#a678d8}
.spg-legend-dot.legendary{background:#e3ae36}

/* —— 全局浮动提示（两个面板都能看到） —— */
.spg-toastfixed{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483001;
  max-width:280px;padding:7px 14px;border-radius:999px;text-align:center;
  font-family:"Microsoft YaHei UI","Segoe UI",sans-serif;font-size:11.5px;font-weight:700;
  color:#2f7e3d;background:rgba(255,255,255,.96);border:1px solid rgba(47,158,68,.30);
  box-shadow:0 6px 18px rgba(40,25,15,.18);animation:spgToastIn .18s ease-out}
@keyframes spgToastIn{from{opacity:0;transform:translateX(-50%) translateY(6px)}to{opacity:1;transform:translateX(-50%) translateY(0)}}
.spg-chip.legendary{background:linear-gradient(180deg,#f7cf6b,#d19712);color:#4a3200}

.spg-quickfeed-row{display:flex;gap:6px;margin:8px 13px 0}
.spg-quickfeed-row .spg-quickfeed{margin:0;flex:1;justify-content:center;padding:5px 8px;gap:7px;min-width:0}
.spg-quickfeed-n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* —— 监督语状态条 —— */
.spg-supervise{display:flex;align-items:center;gap:6px;margin:9px 13px 0;padding:5px 8px;border-radius:9px;
  background:rgba(120,85,55,.06);font-size:10px;color:rgba(59,47,40,.55)}
.spg-supervise-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.spg-supervise-btn{flex:0 0 auto;padding:2px 8px;border-radius:999px;cursor:pointer;font-family:inherit;
  font-size:11px;font-weight:800;color:#8a5a30;background:rgba(255,255,255,.7);
  border:1px solid rgba(120,85,55,.22)}
.spg-supervise-btn.on{color:#5a6b8a;border-color:rgba(90,107,138,.35);background:rgba(90,107,138,.10)}

/* —— 钉住 / 撤销条 —— */
.spg-pin,.spg-dnd,.spg-close{width:24px;height:24px;border-radius:999px;border:1.5px solid #fff;background:rgba(255,255,255,.92);color:#8a4a12;cursor:pointer;display:flex;align-items:center;justify-content:center;margin:0;padding:0;box-shadow:0 1px 3px rgba(120,60,10,.22)}
.spg-pin.on,.spg-dnd.on{background:#fff;border-color:#fff;box-shadow:0 0 0 2px rgba(255,255,255,.5)}
.spg-undo{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483002;
  display:flex;align-items:center;gap:10px;padding:7px 12px;border-radius:999px;
  font-family:"Microsoft YaHei UI","Segoe UI",sans-serif;font-size:11.5px;font-weight:700;
  color:#6b5747;background:rgba(255,255,255,.97);border:1px solid rgba(120,85,55,.22);
  box-shadow:0 6px 18px rgba(40,25,15,.18);animation:spgToastIn .18s ease-out}
.spg-undo-btn{padding:3px 10px;border-radius:999px;cursor:pointer;font-family:inherit;
  font-size:11px;font-weight:800;color:#fff;border:none;
  background:linear-gradient(180deg,#ffa04e,#e8792b);box-shadow:0 2px 6px rgba(232,89,12,.3)}
.spg-undo-btn:hover{filter:brightness(1.05)}

/* —— 最近获得 —— */
.spg-hist{display:flex;align-items:center;gap:5px;margin:6px 13px 0;font-size:11px;color:rgba(59,47,40,.72)}
.spg-hist-t{font-weight:700}
.spg-hist-i{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;
  border-radius:5px;background:rgba(255,255,255,.6);border:1px solid rgba(120,85,55,.14)}

/* —— 暂停横幅 —— */
.spg-resume{display:flex;align-items:center;justify-content:center;gap:8px;margin:0 13px 9px;
  padding:6px 10px;border-radius:11px;font-size:11px;font-weight:700;color:#6b5747;
  background:linear-gradient(180deg,#f4f1ee,#ece7e1);border:1px solid rgba(120,85,55,.18)}
.spg-resume-btn{padding:3px 12px;border-radius:999px;border:none;cursor:pointer;font-family:inherit;
  font-size:11px;font-weight:800;color:#fff;background:linear-gradient(180deg,#ffa04e,#e8792b);
  box-shadow:0 2px 6px rgba(232,89,12,.3)}

/* —— 合成 / 成就 —— */
.spg-exchange{margin-top:6px;padding:3px 9px;border-radius:9px;cursor:pointer;font-family:inherit;
  font-size:10px;font-weight:800;color:#7a5410;background:linear-gradient(180deg,#fdf3d5,#f7e2b3);
  border:1px solid rgba(200,160,60,.45)}
.spg-exchange:hover{filter:brightness(1.04)}
.spg-achieve{margin:0 13px 10px;padding:10px 12px;border-radius:13px;text-align:center;
  background:linear-gradient(180deg,#fff8e6,#fdeecb);border:1px solid rgba(217,160,33,.45);
  box-shadow:0 4px 12px rgba(217,160,33,.18)}
.spg-achieve-t{font-size:12.5px;font-weight:800;color:#8a5a10;margin-bottom:4px}
.spg-achieve-d{font-size:10.5px;color:rgba(90,70,30,.7);line-height:1.5}
.spg-achieve-ok{margin-top:8px;padding:3px 14px;border-radius:999px;cursor:pointer;font-family:inherit;
  font-size:11px;font-weight:800;color:#4a3200;border:1px solid rgba(200,160,60,.5);
  background:linear-gradient(180deg,#f7cf6b,#e0b23c)}

/* —— 合成行 / 保底 —— */
.spg-exrow{display:flex;align-items:center;gap:8px;margin:0 13px 9px}
.spg-exnote{font-size:11px;color:rgba(59,47,40,.72)}
.spg-pity{margin:6px 13px 0;font-size:11px;color:rgba(200,120,20,.75);font-weight:700}

.spg-detailback{position:absolute;left:-4px;top:-6px;width:22px;height:22px;border-radius:999px;
  border:1px solid rgba(140,90,40,.28);background:#fff;color:#8a5a10;font-family:inherit;font-size:14px;font-weight:800;
  line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2}
.spg-detailwrap{margin:8px 8px 0;flex:0 0 auto}
.spg-detail{position:relative;display:flex;gap:11px;align-items:center;margin:0 13px;padding:10px;
  border-radius:14px;background:linear-gradient(180deg,#fffdf7,#f8eee0);
  border:1px solid rgba(120,85,55,.18);
  box-shadow:inset 0 1px 0 #fff,0 2px 6px rgba(60,40,25,.09)}
.spg-ribbon{position:absolute;top:-1px;left:10px;padding:2px 9px;border-radius:0 0 8px 8px;
  font-size:10.5px;font-weight:800;letter-spacing:.6px;color:#fff;
  background:linear-gradient(180deg,#bcb3a8,#8f857b);box-shadow:0 2px 4px rgba(0,0,0,.16)}
.spg-ribbon.rare{background:linear-gradient(180deg,#7cbdf0,#3b82c4)}
.spg-ribbon.epic{background:linear-gradient(180deg,#b98ce6,#8b56c9)}
.spg-ribbon.legendary{background:linear-gradient(180deg,#f7cf6b,#d19712);color:#4a3200}
.spg-frame{width:56px;height:56px;border-radius:13px;flex:0 0 auto;
  display:grid;place-items:center;background:radial-gradient(120% 120% at 50% 0%,#fff,#f7efe4);
  border:1px solid #dbcfc0;box-shadow:inset 0 2px 6px rgba(60,40,25,.14)}
.spg-frame img{width:46px;height:46px;object-fit:contain;filter:drop-shadow(0 2px 3px rgba(60,40,25,.18))}
.spg-name{font-size:15.5px;font-weight:800;color:#33291f;line-height:1.15;letter-spacing:.3px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:5px}
.spg-chips{display:flex;gap:6px;margin-top:5px;flex-wrap:wrap;align-items:center}
.spg-chip{font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;color:#fff;letter-spacing:.4px;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
.spg-chip.ghost{background:rgba(120,85,55,.12);color:#6b5747;box-shadow:none}
.spg-effect{font-size:11px;color:#6b5747}
.spg-effpill{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;
  font-size:11px;font-weight:800;color:#fff;background:linear-gradient(180deg,#ffa054,#e8590c);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
.spg-effpill.drink{background:linear-gradient(180deg,#6fc0f0,#2f7fc4)}

.spg-hint{margin:0 13px;padding:18px 6px;text-align:center;font-size:11.5px;color:rgba(59,47,40,.46);line-height:1.6}

/* —— 按钮托盘 —— */
.spg-actions{display:flex;gap:8px;margin:10px 13px 0;padding-top:9px;border-top:1px solid rgba(120,85,55,.12)}
.spg-btn{position:relative;flex:1;height:36px;border-radius:12px;border:1px solid rgba(120,85,55,.26);cursor:pointer;
  background:linear-gradient(180deg,#fffdf9,#f2e6d6);color:#5a4636;font-family:inherit;font-size:12.5px;font-weight:800;
  letter-spacing:.3px;box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 2px 5px rgba(60,40,25,.12);
  display:flex;align-items:center;justify-content:center;gap:6px;overflow:hidden;
  transition:transform .09s,box-shadow .13s,filter .13s}
.spg-btn.primary{flex:1.55;border-color:#c74f0d;color:#fff;background:linear-gradient(180deg,#ffa04e,#e8792b);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 3px 9px rgba(232,89,12,.36)}
.spg-btn:before{content:"";position:absolute;left:0;right:0;top:0;height:50%;pointer-events:none;
  background:linear-gradient(180deg,rgba(255,255,255,.5),rgba(255,255,255,0))}
.spg-btn:hover{filter:brightness(1.04)}
.spg-btn.primary:active{transform:translateY(2px);box-shadow:0 1px 0 #b85a12}
.spg-btn:disabled{opacity:.42;cursor:default;transform:none;filter:none;box-shadow:none}
.spg-note{margin:8px 13px 0;font-size:11px;color:#d62f2f;text-align:center;line-height:1.4}
.spg-foot{margin:9px 13px 0;font-size:11px;color:rgba(59,47,40,.66);text-align:center}

/* —— 番茄钟 —— */
.spg-big{text-align:center;font-variant-numeric:tabular-nums;font-weight:800;letter-spacing:2px;
  font-size:36px;line-height:1.08;margin:2px 0 10px;text-shadow:0 1px 0 rgba(255,255,255,.8)}
.spg-big.idle{color:#a2520f}
.spg-big.focus{color:#c2450a}
.spg-big.break{color:#2f9e44}
.spg-big.pausd{color:#7d7168}
.spg-stepper{display:flex;align-items:center;justify-content:center;gap:12px;margin:10px 0 12px}
.spg-step{width:32px;height:32px;border-radius:11px;border:1px solid rgba(120,85,55,.26);cursor:pointer;
  background:linear-gradient(180deg,#fffdf9,#f2e6d6);font-size:16px;font-weight:800;color:#5a4636;font-family:inherit;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 2px 5px rgba(60,40,25,.12)}
.spg-step:active{transform:translateY(1px)}
.spg-stepval{font-size:24px;font-weight:800;color:#33291f;min-width:84px;text-align:center;font-variant-numeric:tabular-nums}
.spg-dial{width:118px;height:118px;border-radius:50%;margin:4px auto 12px;padding:7px;position:relative;
  background:conic-gradient(var(--dial,#e8590c) calc(var(--p,0)*1%),rgba(120,85,55,.13) 0);
  box-shadow:0 3px 10px rgba(60,40,25,.14),inset 0 1px 0 rgba(255,255,255,.7)}
.spg-dial-in{width:100%;height:100%;border-radius:50%;display:flex;align-items:center;justify-content:center;
  background:radial-gradient(120% 120% at 50% 0%,#fffdf8,#f7ecdc);
  box-shadow:inset 0 3px 8px rgba(60,40,25,.14)}
.spg-dial .spg-big{margin:0;font-size:27px;letter-spacing:1px}
.spg-dial.break{--dial:#2f9e44}
.spg-dial.pausd{--dial:#9c8f86}

/* —— 收起态胶囊 —— */
.spg-mini{position:fixed;z-index:2147483000;pointer-events:auto;cursor:pointer;border:none;border-radius:999px;
  padding:2px 10px;display:inline-flex;align-items:center;gap:3px;font-family:inherit;font-size:12px;font-weight:800;
  font-variant-numeric:tabular-nums;color:#fff;
  box-shadow:0 3px 10px rgba(0,0,0,.24),inset 0 1px 0 rgba(255,255,255,.40);transition:transform .1s}
.spg-mini:hover{transform:translateY(-1px)}
.spg-mini.focus{background:linear-gradient(180deg,#ffa054,#e8590c)}
.spg-mini.break{background:linear-gradient(180deg,#63cd79,#2f9e44)}
.spg-mini.pausd{background:linear-gradient(180deg,#aea197,#7d7168)}

/* —— 图标已改为内联 SVG（见 Ico） —— */
`;

    /** 注入面板皮肤（页面只注入一次） */
    function ensurePanelCss() {
      try {
        if (document.getElementById('sharkpig-games-css')) return;
        const el = document.createElement('style');
        el.id = 'sharkpig-games-css';
        el.textContent = PANEL_CSS;
        document.head.appendChild(el);
      } catch {
        /* ignore */
      }
    }

    /** 内联 SVG 图标（不用 mask/data URI，避免被页面 CSP 拦掉） */
    const ICON_PATHS = {
      play: ['M8 5v14l11-7z'],
      pause: ['M6 5h4v14H6zM14 5h4v14h-4z'],
      close: ['M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z'],
      skip: ['M6 5l10 7-10 7zM18 5h2.5v14H18z'],
      pin: ['M12 2a7 7 0 0 0-7 7c0 5.1 7 13 7 13s7-7.9 7-13a7 7 0 0 0-7-7zm0 9.6A2.6 2.6 0 1 1 12 6.4a2.6 2.6 0 0 1 0 5.2z'],
  gift: ['M3 9.5h18V12H3zM4.5 12h15v9h-15zM10 9.5h4v11.5h-4zM12 9.5C10 9.5 7 9 7 6.8 7 5.5 8 4.5 9.3 4.5c2.2 0 2.7 3 2.7 5zm0 0c2 0 5-.5 5-2.7 0-1.3-1-2.3-2.3-2.3-2.2 0-2.7 3-2.7 5z'],
      bell: ['M12 3a5 5 0 0 0-5 5v3.6l-1.6 2.6a1 1 0 0 0 .85 1.5h11.5a1 1 0 0 0 .85-1.5L17 11.6V8a5 5 0 0 0-5-5Zm0 17a2.6 2.6 0 0 0 2.55-2h-5.1A2.6 2.6 0 0 0 12 20Z'],
      bellOff: ['M4 4l16 16', 'M9.5 8a2.5 2.5 0 0 1 5 0v2', 'M6.8 15.5 8 13.6V11', 'M9.5 18h5a2.6 2.6 0 0 1-5 0Z'],
      bowl: ['M3 11h18a9 9 0 0 1-18 0z', 'M8 6.2h2.2v3.4H8zM12.9 5.2h2.2v4.4h-2.2zM17 6.2h2v3.4h-2z'],
      drop: ['M12 2.6c3.5 4.3 6 7.4 6 10.4a6 6 0 0 1-12 0c0-3 2.5-6.1 6-10.4z'],
    };

    const Ico = (name, opts) => {
      const o = opts || {};
      const size = o.size || 14;
      const paths = ICON_PATHS[name] || [];
      return h(
        'svg',
        {
          key: o.key,
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'currentColor',
          style: { flex: '0 0 auto', display: 'block', color: o.color || 'inherit' },
          'aria-hidden': 'true',
        },
        ...paths.map((d, i) => h('path', { key: i, d })),
      );
    };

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
          // 分档降频：面板开着 1s；关着 2.5s；页面在后台 10s（原来恒定 1s，关面板也在跑）
          const nowQ = Date.now();
          const hot = Date.now() < pokeUntil.current;
          const gap = document.hidden ? 10000 : (whichRef.current || hot ? 1000 : 2500);
          if (nowQ - lastPullAt.current < gap - 60) return;
          lastPullAt.current = nowQ;
          try {
            const r = await fetch(API + '/state', { cache: 'no-store', signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined });
            if (!r.ok) return;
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
        pokePull.current = () => { lastPullAt.current = 0; void pull(); };
        const onPoke = (e) => {
          const root = e.target && e.target.closest ? e.target.closest('.dsh-pet-root') : null;
          const st0 = stRef.current;
          let forced = !!(st0 && st0.canteen && st0.canteen.mood && st0.canteen.mood.forced);
          if (!forced) {
            // 兜底：面板刚关、轮询还没回来时，用最近一次记住的强制状态（最多认 5 秒）
            const memo = window.__spgForcedMemo;
            if (memo && Date.now() - memo.at < 5000) forced = true;
          }
          // 强制状态（好饱 / 昏迷）：**只拦左键**，右键要留给宠物自己的菜单
          if (root && forced) {
            if (e.type === 'contextmenu') return;               // 右键菜单必须能用
            const btn = typeof e.button === 'number' ? e.button : 0;
            if (btn === 0 || e.type.startsWith('touch')) {
              e.stopPropagation();
              if (e.cancelable) e.preventDefault();
              // 拦住之后给个回应：让它说一句"撑着了 / 昏着"的台词（服务端 6 秒内只应一次）
              if (e.type === 'pointerdown') {
                fetch(API + '/mood/say', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ kind: 'click' }),
                }).catch(() => {});
              }
              return;
            }
          }
          const el = e.target && e.target.closest ? e.target.closest('.dsh-pet-root, .spg') : null;
          if (el && pokePull.current) pokePull.current();
        };
        // 挂 window 捕获阶段：比 document/元素上的监听更早，确保抢在 dsh-pet 前面
        const POKE_EVENTS = ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'contextmenu'];
        for (const ev of POKE_EVENTS) {
          window.addEventListener(ev, onPoke, true);
          document.addEventListener(ev, onPoke, true);
        }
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
    const onDrop = (e) => {
      const el = e.target && e.target.closest ? e.target.closest('.dsh-pet-root') : null;
      if (!el) return;
      window.setTimeout(() => {
        fetch(API + '/mood/resync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
          .catch(() => {});
      }, 260);
    };
    document.addEventListener('pointerup', onDrop, true);
        return () => {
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
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ key: 'snack.chips', mode: 'place', x: TX, y: TY }),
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
            headers: { 'content-type': 'application/json' },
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

      // ---------- 投放模式 ----------
      if (placing && selected) {
        const item = st.catalog[selected];
        return h(
          'div',
          {
            className: 'spg-place',
            onClick: async (e) => {
              const x = clamp(e.clientX / window.innerWidth, 0.02, 0.98);
              const y = clamp(e.clientY / window.innerHeight, 0.02, 0.98);
              setPlacing(false);
              setWhich(null);
              // 宠物坐标是中心点：把脚放到食物上方需要它的半高
              let halfH = 0.12;
              try {
                const el0 = (petElCache && petElCache.isConnected) ? petElCache : document.querySelector('.dsh-pet-root');
                if (el0) halfH = el0.getBoundingClientRect().height / 2 / window.innerHeight;
              } catch {
                /* ignore */
              }
              setFood({ emoji: item ? item.emoji : '🍽', pic: item ? foodPic(selected) : null, x: e.clientX, y: e.clientY, fading: false });
              // 附带宠物"当前真实位置"（比例坐标），避免宿主用旧坐标当起点导致瞬移
            let from = null;
            try {
              const el = (petElCache && petElCache.isConnected) ? petElCache : document.querySelector('.dsh-pet-root');
              if (el) {
                const rr = el.getBoundingClientRect();
                from = {
                  x: Math.max(0, Math.min(1, (rr.left + rr.width / 2) / window.innerWidth)),
                  y: Math.max(0, Math.min(1, (rr.top + rr.height / 2) / window.innerHeight)),
                };
              }
            } catch {
              from = null;
            }
            const res = await act('/feed', { key: selected, mode: 'place', x, y, from, halfH });
            if (res && res.ok === false) {
              setFood(null);
              setToast(
                res.reason === 'pet-busy'
                  ? '它正忙着专注，先暂停再喂吧'
                  : res.reason === 'too-full'
                    ? '它已经吃不下了'
                    : '没喂成，等它闲下来再试',
              );
              window.setTimeout(() => setToast(''), 3200);
              return;
            }
              // 已转身开始吃：食物淡出，而不是突然消失
              setFood((f) => (f ? { ...f, fading: true } : null));
              window.setTimeout(() => setFood(null), 450);
            },
            style: { position: 'fixed', inset: 0, zIndex: 2147483000, cursor: 'crosshair', background: 'rgba(0,0,0,0.02)' },
          },
          h(
            'div',
            {
              style: {
                position: 'absolute',
                top: 18,
                left: '50%',
                transform: 'translateX(-50%)',
                padding: '6px 14px',
                borderRadius: 999,
                background: 'rgba(30,25,22,0.82)',
                color: '#fff',
                fontSize: 13,
                fontFamily: 'inherit',
              },
            },
            h('span', null, '点击桌面任意位置放下 ' + (item ? item.emoji + item.name : '食物') + '（Esc 也可取消）'),
            h('button', {
              onClick: (ev) => { ev.stopPropagation(); setPlacing(false); },
              style: { marginLeft: 10, padding: '2px 10px', borderRadius: 999, border: '1px solid rgba(255,255,255,.5)',
                background: 'rgba(255,255,255,.16)', color: '#fff', fontFamily: 'inherit', fontSize: 12, cursor: 'pointer' },
            }, '取消'),
          ),
        );
      }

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
        return h(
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
              (st.streakDays > 1 ? ' · 连续 ' + st.streakDays + ' 天' : (st.streakLast > 1 ? ' · 上次连续 ' + st.streakLast + ' 天' + (st.streakRange ? '（' + st.streakRange.from + '–' + st.streakRange.to + '）' : '') : '')) +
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


// ══════════ 像素店：精灵生成（纯 SVG 方块，无外部图片） ══════════
const PIXEL_PALETTE = {
  corn: ['#f3c44e', '#d99a2b'], jianbing: ['#d98c3f', '#8a4a1a'], noodle: ['#e8552d', '#f7d9a0'],
  chips: ['#f0b429', '#c97a10'], rice: ['#f7ecd5', '#c09a5a'], chicken: ['#c0392b', '#e8a33d'],
  hotpot: ['#d63b2f', '#f0a03d'], water: ['#8fd0ef', '#3d8fbf'], tea: ['#8fbf6a', '#3f6a28'],
  mangopomelo: ['#f2a03d', '#e8542d'], chagee: ['#c9a06a', '#7a4f22'], luckin: ['#3a5fa0', '#efe6d2'],
};



/* 转盘几何：SVG 盘面与 HTML 图标层共用同一个圆心、同一套半径，禁止各自写死 */
const WHEEL_BOX = 190;          // .spg-wheelring / .spg-wheeldisc 的 CSS 边长
const WHEEL_VIEW = 200;         // wheelFaceSvg 的 viewBox 边长（渲染时等比填满 WHEEL_BOX）
const WHEEL_R_FACE = 86;        // 扇区分隔线外端（viewBox 单位）= 81.7px
const WHEEL_R_ICON = 65;        // 图标中心到圆心（CSS px），与盘面同一圆心

/** 木转盘盘面（纯 SVG）：车木外圈 + 黄铜内环 + 木刻扇区。整块只有一个 SVG，不会有第二层圆 */
function wheelFaceSvg(n) {
  const N = Math.max(1, n || 12);
  const seg = 360 / N;
  const C = WHEEL_VIEW / 2;
  const RF = WHEEL_R_FACE;
  const RRO = 96;
  const rad = (d) => (d * Math.PI) / 180;
  const pt = (r, d) => [(C + r * Math.cos(rad(d))).toFixed(2), (C + r * Math.sin(rad(d))).toFixed(2)];
  const arcPath = (r, a0, a1) => {
    const p0 = pt(r, a0), p1 = pt(r, a1);
    const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
    const sweep = a1 > a0 ? 1 : 0;
    return 'M' + p0[0] + ',' + p0[1] + ' A' + r + ',' + r + ' 0 ' + large + ' ' + sweep + ' ' + p1[0] + ',' + p1[1];
  };
  const noise = (i) => {
    const x = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
    return x - Math.floor(x);
  };
  let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + WHEEL_VIEW + ' ' + WHEEL_VIEW + '" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">';
  s += '<defs>';
  s += '<radialGradient id="wfFace" cx="38%" cy="28%" r="82%">';
  s += '<stop offset="0%" stop-color="#fffaf0"/><stop offset="52%" stop-color="#f8ecd3"/><stop offset="100%" stop-color="#ecd8b2"/>';
  s += '</radialGradient>';
  s += '<radialGradient id="wfSheen" cx="34%" cy="22%" r="86%">';
  s += '<stop offset="0%" stop-color="#fffdf7" stop-opacity=".55"/><stop offset="46%" stop-color="#fff6e4" stop-opacity=".10"/>';
  s += '<stop offset="78%" stop-color="#d9b57e" stop-opacity="0"/><stop offset="100%" stop-color="#8a5a2b" stop-opacity=".16"/>';
  s += '</radialGradient>';
  s += '<linearGradient id="wfRim" x1="0" y1="0" x2=".28" y2="1">';
  s += '<stop offset="0%" stop-color="#c99a5c"/><stop offset="42%" stop-color="#a9763c"/><stop offset="100%" stop-color="#7c4a20"/>';
  s += '</linearGradient>';
  s += '<linearGradient id="wfBrass" x1="0" y1="0" x2="1" y2="1">';
  s += '<stop offset="0%" stop-color="#f8e6b0"/><stop offset="32%" stop-color="#dcb877"/><stop offset="68%" stop-color="#a4762f"/><stop offset="100%" stop-color="#e8cc8a"/>';
  s += '</linearGradient>';
  s += '<radialGradient id="wfHubBase" cx="50%" cy="42%" r="52%">';
  s += '<stop offset="0%" stop-color="#5a3a1e" stop-opacity=".34"/><stop offset="70%" stop-color="#5a3a1e" stop-opacity=".16"/><stop offset="100%" stop-color="#5a3a1e" stop-opacity="0"/>';
  s += '</radialGradient>';
  s += '</defs>';
  // 最外暗边 + 外倒角
  s += '<circle cx="100" cy="100" r="99" fill="#3a2110"/>';
  s += '<circle cx="100" cy="100" r="98" fill="#8a5a2b"/>';
  s += '<circle cx="100" cy="100" r="' + RRO + '" fill="url(#wfRim)"/>';
  // 车木年轮（同心细线，明暗交替）
  const rings = [[97.2, '#e7c28c', .35, 1], [95.4, '#5f3c1c', .22, .8], [93.6, '#e7c28c', .18, .7], [91.8, '#5f3c1c', .2, .8], [90.2, '#e7c28c', .16, .7], [88.4, '#5f3c1c', .26, 1]];
  for (const rg of rings) s += '<circle cx="100" cy="100" r="' + rg[0] + '" fill="none" stroke="' + rg[1] + '" stroke-opacity="' + rg[2] + '" stroke-width="' + rg[3] + '"/>';
  // 木圈纹理：细密放射木丝
  for (let i = 0; i < 72; i++) {
    const g0 = noise(i + 1), g1 = noise(i + 31), g2 = noise(i + 67);
    const a = i * 5 + g0 * 2.6;
    const r0 = 87.4 + g1 * 2.2;
    const r1 = 94.6 + g2 * 1.2;
    const p0 = pt(r0, a), p1 = pt(r1, a);
    s += '<line x1="' + p0[0] + '" y1="' + p0[1] + '" x2="' + p1[0] + '" y2="' + p1[1] + '" stroke="#4d2d12" stroke-opacity="' + (0.07 + g2 * 0.1).toFixed(3) + '" stroke-width="' + (0.45 + g1 * 0.35).toFixed(2) + '"/>';
  }
  // 木圈上的两个小结疤
  for (const kn of [[38, 2.6, 1.5], [214, 2.0, 1.2]]) {
    const p = pt(91.6, kn[0]);
    s += '<g transform="rotate(' + (kn[0] + 90) + ' ' + p[0] + ' ' + p[1] + ')">';
    s += '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="' + kn[1] + '" ry="' + kn[2] + '" fill="#5a3517" fill-opacity=".55"/>';
    s += '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="' + (kn[1] * .52) + '" ry="' + (kn[2] * .52) + '" fill="#3a2110" fill-opacity=".5"/>';
    s += '</g>';
  }
  // 盘面底 + 交替扇区（两档暖白漆面）
  s += '<circle cx="100" cy="100" r="' + RF + '" fill="url(#wfFace)"/>';
  for (let i = 1; i < N; i += 2) {
    const a0 = i * seg - 90, a1 = (i + 1) * seg - 90;
    const p0 = pt(RF, a0), p1 = pt(RF, a1);
    s += '<path d="M100,100 L' + p0[0] + ',' + p0[1] + ' A' + RF + ',' + RF + ' 0 0 1 ' + p1[0] + ',' + p1[1] + ' Z" fill="#e7cb9c"/>';
  }
  // 贴边一道细漆线，起收边作用
  s += '<circle cx="100" cy="100" r="79.5" fill="none" stroke="#b98a52" stroke-opacity=".3" stroke-width=".9"/>';
  // 盘面中央的暖光／边缘压暗
  s += '<circle cx="100" cy="100" r="' + RF + '" fill="url(#wfSheen)"/>';
  // 木刻分隔槽：软影 + 暗槽 + 上侧高光
  for (let i = 0; i < N; i++) {
    const a = i * seg - 90;
    const end = pt(RF - 0.6, a);
    const ex = Number(end[0]), ey = Number(end[1]);
    s += '<line x1="100" y1="100" x2="' + end[0] + '" y2="' + end[1] + '" stroke="#5a3a1a" stroke-opacity=".22" stroke-width="4"/>';
    s += '<line x1="100" y1="100" x2="' + end[0] + '" y2="' + end[1] + '" stroke="#3d230d" stroke-opacity=".74" stroke-width="1.45"/>';
    const dx = Math.cos(rad(a)), dy = Math.sin(rad(a));
    let nx = -dy, ny = dx;
    if (ny > 0) { nx = -nx; ny = -ny; }
    const ox = nx * 1.15, oy = ny * 1.15;
    s += '<line x1="' + (100 + ox).toFixed(2) + '" y1="' + (100 + oy).toFixed(2) + '" x2="' + (ex + ox).toFixed(2) + '" y2="' + (ey + oy).toFixed(2) + '" stroke="#fff8e8" stroke-opacity=".66" stroke-width=".9"/>';
  }
  // 盘面边缘：内投影 + 内高光 + 黄铜细环
  s += '<circle cx="100" cy="100" r="' + RF + '" fill="none" stroke="#3f2412" stroke-width="1.6"/>';
  s += '<circle cx="100" cy="100" r="85" fill="none" stroke="#4a2c14" stroke-opacity=".32" stroke-width="2.4"/>';
  s += '<path d="' + arcPath(84.2, 195, 330) + '" fill="none" stroke="#fff8e8" stroke-opacity=".5" stroke-width="1.1"/>';
  s += '<circle cx="100" cy="100" r="86" fill="none" stroke="url(#wfBrass)" stroke-width="1.5"/>';
  // 木圈外沿倒角高光 / 暗边
  s += '<path d="' + arcPath(97.8, 185, 320) + '" fill="none" stroke="#f6dba9" stroke-opacity=".42" stroke-width="1.3"/>';
  s += '<path d="' + arcPath(97.8, 20, 150) + '" fill="none" stroke="#3a2110" stroke-opacity=".38" stroke-width="1.4"/>';
  // 每个分隔槽外端一颗黄铜钉
  for (let i = 0; i < N; i++) {
    const p = pt(91, i * seg - 90);
    s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="1.7" fill="url(#wfBrass)" stroke="#5b3a16" stroke-width=".6"/>';
    s += '<circle cx="' + (Number(p[0]) - 0.45).toFixed(2) + '" cy="' + (Number(p[1]) - 0.55).toFixed(2) + '" r=".55" fill="#fff6d8" fill-opacity=".8"/>';
  }
  // 中心承台阴影（按钮盖在上面）
  s += '<circle cx="100" cy="100" r="31.5" fill="url(#wfHubBase)"/>';
  s += '<circle cx="100" cy="100" r="33.2" fill="none" stroke="#7a4f28" stroke-opacity=".3" stroke-width="1.1"/>';
  s += '<circle cx="100" cy="100" r="34.2" fill="none" stroke="#fff8e8" stroke-opacity=".22" stroke-width=".8"/>';
  s += '<circle cx="100" cy="100" r="36" fill="none" stroke="#7a4f28" stroke-opacity=".16" stroke-width=".9"/>';
  s += '</svg>';
  return s;
}

/** 日式布包便当盒（像素风）：漆盒 + 包住四角的靛蓝布 + 小红绳结 */
function bentoBoxSvg(scale) {
  const sc = scale || 3;
  const W = 34;
  const H = 26;
  const g = Array.from({ length: H }, () => new Array(W).fill(null));
  const put = (y, x0, x1, c) => { for (let x = x0; x <= x1; x++) if (y >= 0 && y < H && x >= 0 && x < W) g[y][x] = c; };
  const BOX = '#e8d6b0', BOX_HI = '#f6ead0', BOX_SH = '#c2a67c', SEAM = '#a88554';
  const CLOTH = '#33507f', CLOTH_HI = '#4a6ba0', CLOTH_LO = '#20355a', STITCH = '#ece4d2';
  const KNOT = '#c9403a', KNOT_HI = '#e8705f';

  // ── 漆盒：底 + 身 + 盖沿
  for (let y = 15; y <= 21; y++) put(y, 5, 28, y === 15 ? BOX_HI : BOX);
  put(18, 5, 28, SEAM);                      // 盖缝
  put(22, 5, 28, BOX_SH);
  put(23, 7, 26, BOX_SH);
  for (let y = 15; y <= 22; y++) { put(y, 5, 5, BOX_SH); put(y, 28, 28, BOX_SH); }

  // ── 布：盖住顶部，两侧垂下来包住盒角
  put(8, 11, 22, CLOTH);
  for (let y = 9; y <= 12; y++) put(y, 7, 26, CLOTH);
  put(13, 6, 27, CLOTH_LO);
  put(14, 6, 27, CLOTH);
  // 左右垂布（包住盒子两侧，一直垂到盒底附近）
  for (let y = 11; y <= 20; y++) {
    put(y, 4, 7, CLOTH);
    put(y, 26, 29, CLOTH);
  }
  put(21, 4, 7, CLOTH_LO);
  put(21, 26, 29, CLOTH_LO);
  // 垂布褶皱
  put(15, 5, 5, CLOTH_LO); put(18, 5, 5, CLOTH_LO); put(15, 28, 28, CLOTH_LO); put(18, 28, 28, CLOTH_LO);
  // 布纹缝线
  for (let x = 10; x <= 23; x += 5) { put(9, x, x, STITCH); put(12, x, x, STITCH); }
  put(8, 14, 19, CLOTH_HI);

  // ── 小红绳结 + 两条带子
  put(4, 16, 17, KNOT);
  put(5, 15, 18, KNOT);
  put(6, 16, 17, KNOT_HI);
  put(7, 16, 17, KNOT);
  put(8, 15, 16, KNOT); put(9, 15, 16, KNOT);
  put(8, 18, 19, KNOT); put(9, 19, 20, KNOT);

  // ── 桌面阴影
  put(24, 7, 26, 'rgba(20,10,4,.28)');
  put(25, 10, 23, 'rgba(20,10,4,.16)');

  let body = '';
  g.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      if (!c) { x++; continue; }
      let w = 1;
      while (x + w < row.length && row[x + w] === c) w++;
      body += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="1" fill="' + c + '"/>';
      x += w;
    }
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + (W * sc) + '" height="' + (H * sc) + '" shape-rendering="crispEdges">' + body + '</svg>';
}

/** 12×12 像素食物：按品类与名字散列到 4 种轮廓（碗/盘/瓶/罐） */
function foodSprite(key, kind) {
  const tail = String(key || '').split('.').pop();
  const pal = PIXEL_PALETTE[tail] || ['#e8a33d', '#a06020'];
  const h = tail.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const shape = kind === 'drink' ? (h % 2 ? 'bottle' : 'can') : ['bowl', 'plate', 'bag'][h % 3];
  const W = 12;
  const H = 12;
  const g = [];
  for (let y = 0; y < H; y++) g.push(new Array(W).fill(null));
  const put = (y, x0, x1, c) => { for (let x = x0; x <= x1; x++) if (y >= 0 && y < H && x >= 0 && x < W) g[y][x] = c; };

  if (shape === 'bowl') {
    put(3, 3, 8, pal[0]);              // 冒尖的食物
    put(4, 2, 9, pal[0]);
    put(5, 2, 9, pal[1]);
    put(6, 3, 8, pal[1]);
    g[4][4] = pal[1]; g[4][7] = pal[1];
  } else if (shape === 'plate') {
    put(4, 3, 8, pal[0]);
    put(5, 2, 9, pal[0]);
    put(6, 1, 10, pal[1]);             // 盘子边
    put(7, 2, 9, pal[1]);
    g[4][5] = pal[1]; g[5][6] = pal[1];
  } else if (shape === 'bag') {
    put(2, 4, 7, pal[1]);              // 封口
    put(3, 3, 8, pal[0]);
    put(4, 3, 8, pal[0]);
    put(5, 3, 8, pal[0]);
    put(6, 3, 8, pal[0]);
    put(7, 3, 8, pal[1]);
    put(8, 3, 8, pal[1]);
    put(5, 4, 7, pal[1]);
  } else if (shape === 'bottle') {
    put(0, 5, 6, pal[1]);             // 瓶盖
    put(1, 4, 7, pal[1]);
    put(2, 4, 7, pal[1]);
    put(3, 3, 8, pal[0]);
    put(4, 3, 8, pal[0]);
    put(5, 3, 8, pal[0]);
    put(6, 3, 8, pal[0]);
    put(7, 3, 8, pal[0]);
    put(8, 3, 8, pal[0]);
    put(9, 3, 8, pal[1]);
    put(5, 4, 7, pal[1]);             // 标签
  } else {                             // can
    put(2, 3, 8, pal[1]);             // 罐口
    put(3, 3, 8, pal[1]);
    put(4, 3, 8, pal[0]);
    put(5, 3, 8, pal[0]);
    put(6, 3, 8, pal[0]);
    put(7, 3, 8, pal[0]);
    put(8, 3, 8, pal[1]);
    put(9, 4, 7, pal[1]);
  }
  return g;
}

/** 把二维色块数组画成 SVG（crispEdges，保证像素边缘） */
function pixelSvg(grid, size) {
  const rows = grid.length;
  const cols = grid[0].length;
  const rects = [];
  grid.forEach((row, y) => row.forEach((c, x) => {
    if (c) rects.push({ x, y, c });
  }));
  return {
    rects,
    viewBox: '0 0 ' + cols + ' ' + rows,
    width: size,
    height: size,
    cols,
    rows,
  };
}

/** 厨师猪：18×26 手绘像素（帽檐阴影 / 耳朵 / 眼睛 / 猪鼻 / 围裙 / 双臂 / 鞋） */
let __lastPrizeKey = '';   // 最近一次抽中的食材 key（气泡用；模块级避免跨组件 state 不一致）
const CHEF_GRID = (() => {
  const W = 18;
  const H = 26;
  const g = [];
  const put = (y, x0, x1, c) => { for (let x = x0; x <= x1; x++) g[y][x] = c; };
  for (let y = 0; y < H; y++) g.push(new Array(W).fill(null));
  const HAT = '#fff4de', HAT_SH = '#e6d7bd', BRIM = '#c9b79a';
  const SKIN = '#f7b6bb', SKIN_SH = '#e59aa2', EAR = '#ec8f9b', EAR_SH = '#cd7482';
  const EYE = '#332722', SNOUT = '#f09aa5', NOSE = '#b0636f';
  const SHIRT = '#2f5f66', SHIRT_SH = '#254c52', APRON = '#f2e6d0', APRON_SH = '#dcc9a8';
  const PANTS = '#4a3626', SHOE = '#33241a', SHOE_SH = '#241a12';

  // —— 帽子：窄顶 → 蓬开 → 收口帽箍 → 箍下阴影 ——
  put(0, 6, 11, HAT);
  put(1, 5, 12, HAT);
  put(2, 3, 14, HAT);
  put(3, 2, 15, HAT);
  put(4, 2, 15, HAT);
  g[4][2] = HAT_SH; g[4][15] = HAT_SH;
  g[1][12] = HAT_SH; g[2][14] = HAT_SH; g[3][15] = HAT_SH;   // 右侧体积阴影
  put(5, 3, 14, HAT);                       // 帽箍（比帽身窄，形成外沿）
  put(6, 3, 14, BRIM);                      // 箍下阴影（压在额头上）

  // —— 耳朵（2 格宽，紧贴帽箍/脸侧，下端收尖） ——
  put(6, 1, 2, EAR); put(6, 15, 16, EAR);
  put(7, 1, 2, EAR); put(7, 15, 16, EAR);
  put(8, 1, 2, EAR_SH); put(8, 15, 16, EAR_SH);
  put(9, 2, 2, EAR_SH); put(9, 15, 15, EAR_SH);
  g[7][2] = EAR_SH; g[7][15] = EAR_SH;      // 耳窝

  // —— 脸 ——
  put(7, 3, 14, SKIN);
  put(8, 3, 14, SKIN);
  put(9, 3, 14, SKIN);
  put(10, 3, 14, SKIN);
  put(11, 3, 14, SKIN);
  g[8][5] = EYE; g[8][12] = EYE;            // 眼睛
  g[9][3] = SKIN_SH; g[9][14] = SKIN_SH;    // 腮
  put(9, 7, 10, SNOUT);                     // 猪鼻
  put(10, 7, 10, SNOUT);
  g[10][8] = NOSE; g[10][9] = NOSE;         // 鼻孔
  g[11][8] = SKIN_SH; g[11][9] = SKIN_SH;   // 嘴

  // —— 脖子 + 衬衫 + 围裙（领巾 / 围裙带） ——
  put(12, 5, 12, SKIN_SH);
  put(13, 4, 13, SHIRT); put(13, 7, 10, APRON);
  put(14, 3, 14, SHIRT); put(14, 5, 12, APRON); put(14, 1, 2, SHIRT_SH); put(14, 15, 16, SHIRT_SH);
  put(15, 3, 14, SHIRT); put(15, 4, 13, APRON); put(15, 1, 2, SHIRT_SH); put(15, 15, 16, SHIRT_SH);
  put(16, 3, 14, SHIRT); put(16, 4, 13, APRON); put(16, 1, 2, SHIRT); put(16, 15, 16, SHIRT);
  put(17, 3, 14, SHIRT); put(17, 4, 13, APRON); put(17, 1, 2, SHIRT); put(17, 15, 16, SHIRT);
  put(18, 3, 14, SHIRT_SH); put(18, 4, 13, APRON); put(18, 1, 2, SKIN); put(18, 15, 16, SKIN);
  put(19, 3, 14, SHIRT_SH); put(19, 4, 13, APRON); put(19, 1, 2, SKIN_SH); put(19, 15, 16, SKIN_SH);
  put(20, 4, 13, APRON); g[20][4] = APRON_SH; g[20][13] = APRON_SH;
  put(21, 4, 13, APRON_SH);                 // 围裙下摆
  g[15][4] = APRON_SH; g[15][13] = APRON_SH;  // 围裙两侧压暗
  // —— 裤腿 + 鞋 ——
  put(22, 4, 6, PANTS); put(22, 11, 13, PANTS);
  put(23, 4, 6, PANTS); put(23, 11, 13, PANTS);
  put(24, 3, 7, SHOE); put(24, 10, 14, SHOE);
  put(25, 3, 7, SHOE_SH); put(25, 10, 14, SHOE_SH);
  return g;
})();

/** 渲染一个精灵 */
function renderSprite(grid, size, cls) {
  let body = '';
  grid.forEach((row, y) => row.forEach((c, x) => {
    if (c) body += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + c + '"/>';
  }));
  return h('svg', {
    className: 'spg-px ' + (cls || ''),
    viewBox: '0 0 ' + grid[0].length + ' ' + grid.length,
    width: size,
    height: Math.round(size * grid.length / grid[0].length),
    shapeRendering: 'crispEdges',
    dangerouslySetInnerHTML: { __html: body },
  });
}

/** 食堂背景整图：木梁 + 纸灯笼暖光锥 + 竖木板墙 + 两层酒架
 *  纯 SVG 大色块（不逐像素），整图约 12KB，画面比例按面板实际高度生成 */
function canteenArtSvg(H) {
  const W = 280;
  const cTop = H - 100;
  const o = [];
  const R = (x, y, w, h, f, op) => {
    o.push('<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + f + '"' +
      (op == null ? '' : ' opacity="' + op + '"') + '/>');
  };
  const C = (cx, cy, r, f) => o.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + f + '" shape-rendering="auto"/>');

  // —— 后墙：一块块竖木板（明暗交替 + 接缝 + 木纹） ——
  const planks = ['#3f2c1e', '#45311f', '#39271a', '#483421', '#3d2a1c', '#422e1e'];
  for (let x = 0; x < W; x += 14) {
    R(x, 0, 14, H, planks[(x / 14) % planks.length]);
    R(x + 13, 0, 1, H, '#241509');
    if ((x / 14) % 3 === 1) R(x + 5, 50, 1, Math.max(0, H - 170), 'rgba(160,112,68,.10)');
  }
  o.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="url(#spgb-wall)"/>');

  // —— 顶部木梁 + 两侧立柱（梁身被招牌压住上半，露出的下沿带受光面） ——
  R(0, 30, W, 24, '#3a2113');
  R(0, 30, W, 2, '#5a3520');
  R(0, 38, W, 3, '#4a2c18');
  R(0, 41, W, 5, '#6b4526');
  R(0, 41, W, 1, '#8a5a34');
  R(0, 46, W, 2, '#2a170c');
  R(0, 48, W, 6, '#1c0f07');
  for (let x = 24; x < W; x += 56) R(x, 43, 2, 2, '#2a170c');
  R(0, 30, 6, H - 30, '#3a2113'); R(0, 30, 1, H - 30, '#5a3520');
  R(274, 30, 6, H - 30, '#3a2113'); R(279, 30, 1, H - 30, '#5a3520');

  // —— 两盏纸灯笼：吊绳 / 顶盖 / 纸面 / 灯芯 / 底盖 / 流苏 + 阶梯暖光锥 ——
  const cone = (cx) => {
    // 阶梯光锥：越往下越宽、越淡，保留像素台阶而不是一条硬边斜线
    const y0 = 84;
    const steps = 20;
    const stepH = Math.ceil((cTop - y0) / steps);
    for (let i = 0; i < steps; i++) {
      const y = y0 + i * stepH;
      const t = i / (steps - 1);
      const half = 6 + t * 62;
      const a = 0.16 * (1 - t * 0.86);
      R(Math.round(cx - half), y, Math.round(half * 2), stepH, '#ffd090', a.toFixed(3));
    }
  };
  const lantern = (cx) => {
    C(cx, 65, 28, 'url(#spgb-glow)');
    R(cx - 1, 49, 2, 7, '#6b4a2a');            // 吊绳
    R(cx - 6, 56, 12, 2, '#4a2c18');           // 顶盖
    R(cx - 7, 58, 14, 2, '#f7d79a');
    R(cx - 7, 60, 14, 2, '#ffdfa4');           // 纸面（上下收口）
    R(cx - 9, 62, 18, 8, '#ffdfa4');
    R(cx - 7, 70, 14, 2, '#ffdfa4');
    R(cx - 7, 60, 2, 2, '#f0b86a'); R(cx + 5, 60, 2, 2, '#f0b86a');
    R(cx - 9, 62, 2, 8, '#f0b86a');
    R(cx + 7, 62, 2, 8, '#f0b86a');
    R(cx - 7, 70, 2, 2, '#f0b86a'); R(cx + 5, 70, 2, 2, '#f0b86a');
    R(cx - 4, 62, 8, 6, '#fff3cc');            // 灯芯
    R(cx - 4, 60, 1, 12, '#e8b46a');           // 竹篾
    R(cx + 3, 60, 1, 12, '#e8b46a');
    R(cx - 7, 72, 14, 2, '#f0b86a');
    R(cx - 6, 74, 12, 2, '#4a2c18');           // 底盖
    R(cx - 1, 76, 2, 6, '#c9a24a');            // 流苏
    R(cx - 2, 82, 4, 2, '#b88a34');
  };
  cone(26); cone(254);
  lantern(26); lantern(254);

  // —— 挂木牌的横杆（铁木混搭，两端有墙座） ——
  R(2, 94, 276, 3, '#6b5a48');
  R(2, 94, 276, 1, '#a89578');
  R(2, 97, 276, 1, '#2a1d10');
  R(6, 91, 4, 8, '#8b8474'); R(270, 91, 4, 8, '#8b8474');
  R(6, 91, 4, 1, '#c9c2ae'); R(270, 91, 4, 1, '#c9c2ae');

  // —— 两层酒架 + 瓶形酒瓶（瓶身 / 肩 / 瓶口 / 软木塞 / 高光 / 标签） ——
  if (cTop >= 264) {
    const s1 = cTop - 96;
    const s2 = cTop - 54;
    const shelf = (y) => {
      R(4, y, 272, 9, '#5a3a20');
      R(4, y, 272, 2, '#8a5a34');
      R(4, y + 9, 272, 2, 'rgba(0,0,0,.4)');
      R(4, y + 11, 6, 10, '#2a170c');
      R(270, y + 11, 6, 10, '#2a170c');
    };
    R(4, s1 - 34, 272, 38, 'rgba(0,0,0,.16)');
    shelf(s1); shelf(s2);
    const bottle = (x, gy, bh, c, d, hi, lb) => {
      const t = gy - bh;
      R(x + 2, t - 6, 4, 2, '#c9a06a');        // 软木塞
      R(x + 2, t - 4, 4, 2, d);                // 瓶口
      R(x + 1, t - 2, 6, 2, c);                // 瓶肩
      R(x, t, 8, bh, c);                       // 瓶身
      R(x, t, 2, bh, d);                       // 左侧暗面
      R(x + 6, t, 2, bh, d);                   // 右侧暗面
      R(x + 2, t + 2, 1, bh - 6, hi);          // 高光
      R(x + 2, gy - 8, 4, 3, lb);              // 酒标
      R(x, gy - 1, 8, 1, 'rgba(0,0,0,.35)');   // 接触影
    };
    [
      [12, 22, '#4f8f5f', '#356a44', '#84c08c', '#e8dcb8'],
      [30, 18, '#b98a3e', '#8f6528', '#e8c07a', '#4a3524'],
      [48, 26, '#a84a4a', '#7f3333', '#d07a6a', '#f0e2c4'],
      [66, 20, '#7a4f9a', '#5a3672', '#a97fc4', '#e8dcb8'],
      [186, 24, '#4f7fa8', '#365d7f', '#8fb8d8', '#f0e2c4'],
      [204, 18, '#4f8f5f', '#356a44', '#84c08c', '#4a3524'],
      [222, 22, '#b98a3e', '#8f6528', '#e8c07a', '#e8dcb8'],
      [240, 26, '#a84a4a', '#7f3333', '#d07a6a', '#4a3524'],
      [258, 20, '#7a4f9a', '#5a3672', '#a97fc4', '#f0e2c4'],
    ].forEach((b) => bottle(b[0], s1 + 1, b[1], b[2], b[3], b[4], b[5]));
    [
      [16, 20, '#4f7fa8', '#365d7f', '#8fb8d8', '#e8dcb8'],
      [34, 16, '#b98a3e', '#8f6528', '#e8c07a', '#e8dcb8'],
      [52, 22, '#4f8f5f', '#356a44', '#84c08c', '#4a3524'],
      [70, 18, '#a84a4a', '#7f3333', '#d07a6a', '#f0e2c4'],
      [190, 20, '#7a4f9a', '#5a3672', '#a97fc4', '#e8dcb8'],
      [208, 16, '#c9b48a', '#9a8564', '#e8d8b8', '#4a3524'],
      [226, 22, '#4f7fa8', '#365d7f', '#8fb8d8', '#f0e2c4'],
      [244, 18, '#4f8f5f', '#356a44', '#84c08c', '#e8dcb8'],
      [262, 20, '#b98a3e', '#8f6528', '#e8c07a', '#4a3524'],
    ].forEach((b) => bottle(b[0], s2 + 1, b[1], b[2], b[3], b[4], b[5]));
  }

  return '<svg class="spg-art" viewBox="0 0 280 ' + H + '" width="280" height="' + H +
    '" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true"><defs>' +
    '<linearGradient id="spgb-wall" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#080e10" stop-opacity=".62"/><stop offset=".3" stop-color="#0a0f11" stop-opacity="0"/>' +
    '<stop offset="1" stop-color="#0e0804" stop-opacity=".5"/></linearGradient>' +
    '<radialGradient id="spgb-glow"><stop offset="0" stop-color="#ffe1a8" stop-opacity=".8"/>' +
    '<stop offset=".55" stop-color="#ffc070" stop-opacity=".28"/><stop offset="1" stop-color="#ffb060" stop-opacity="0"/></radialGradient>' +
    '</defs>' + o.join('') + '</svg>';
}

/** 前景出餐台：台面高光 / 台沿 / 台身暗部 + 2 个出餐盘 + 1 个蒸笼
 *  独立一层（z-index 6）压在厨师前面，厨师只露出上半身 */
function canteenCounterSvg(empty) {
  const W = 280;
  const gy = 50;             // 台面高度（上方 50px 留给盘子/蒸笼/热气）
  const o = [];
  const R = (x, y, w, h, f) => o.push('<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + f + '"/>');

  // —— 台面：亮顶 + 台沿 + 台身 ——
  R(0, gy, W, 8, '#c28a52');
  R(0, gy, W, 1, '#f2c58c');
  R(0, gy + 1, W, 1, '#e0aa6e');
  R(0, gy + 6, W, 2, '#8a5a30');
  R(0, gy + 8, W, 4, '#6b4426');
  R(0, gy + 8, W, 1, '#d9a86a');
  R(0, gy + 11, W, 1, '#2a170c');
  R(0, gy + 12, W, 150 - gy - 12, '#4e321d');
  for (let i = 0; i * 22 < W; i++) {
    const x = i * 22;
    R(x, gy + 12, 20, 138 - gy, i % 2 ? '#5a3a22' : '#54351f');
    R(x + 20, gy + 12, 2, 138 - gy, '#33200f');
    R(x, gy + 12, 1, 138 - gy, 'rgba(255,200,140,.05)');
  }
  R(0, gy + 12, W, 7, 'rgba(0,0,0,.42)');
  R(0, gy + 19, W, 1, 'rgba(0,0,0,.18)');
  // 黄铜脚踏杆 + 支架
  R(0, gy + 36, W, 1, '#7a5a1e');
  R(0, gy + 37, W, 3, '#c9a24a');
  R(0, gy + 37, W, 1, '#f0d48a');
  for (let x = 18; x < W; x += 58) { R(x, gy + 40, 5, 9, '#8a6a2e'); R(x, gy + 40, 5, 1, '#c9a24a'); }
  // 台面暖光（两盏灯笼落下来的光斑）+ 底部压暗
  R(8, gy, 84, 8, 'rgba(255,206,140,.15)');
  R(190, gy, 90, 8, 'rgba(255,206,140,.15)');
  R(18, gy, 58, 4, 'rgba(255,226,170,.2)');
  R(214, gy, 62, 4, 'rgba(255,226,170,.2)');
  R(0, 128, W, 22, 'rgba(10,6,3,.55)');

  // —— 出餐盘 ——
  const plate = (cx, kind) => {
    const x = cx - 16;
    R(x + 1, gy, 30, 2, 'rgba(24,12,4,.35)');
    R(x, gy - 4, 32, 4, '#efe4d0');
    R(x, gy - 4, 32, 1, '#fffaf0');
    R(x + 2, gy - 3, 28, 2, '#dccdb4');
    R(x + 1, gy - 1, 30, 1, '#c3b296');
    if (kind === 'bun') {
      // 三个小笼包：中间高、两边低
      R(x + 4, gy - 9, 9, 5, '#f2d9ae');
      R(x + 4, gy - 9, 9, 1, '#fdf0d6');
      R(x + 4, gy - 5, 9, 1, '#d9b884');
      R(x + 12, gy - 11, 9, 7, '#f2d9ae');
      R(x + 12, gy - 11, 9, 1, '#fdf0d6');
      R(x + 12, gy - 5, 9, 1, '#d9b884');
      R(x + 15, gy - 13, 3, 2, '#f2d9ae');
      R(x + 15, gy - 13, 3, 1, '#fdf0d6');
      R(x + 20, gy - 9, 9, 5, '#f2d9ae');
      R(x + 20, gy - 9, 9, 1, '#fdf0d6');
      R(x + 20, gy - 5, 9, 1, '#d9b884');
      R(x + 3, gy - 8, 3, 2, '#7fb069');
    } else {
      R(x + 6, gy - 11, 20, 6, '#d97a52');
      R(x + 6, gy - 11, 20, 1, '#f0a074');
      R(x + 8, gy - 9, 16, 1, '#b85c3c');
      R(x + 10, gy - 13, 12, 2, '#e88a5c');
      R(x + 4, gy - 6, 4, 2, '#7fb069');
      R(x + 24, gy - 8, 3, 2, '#7fb069');
    }
  };
  if (!empty) {
    plate(38, 'bun');
    plate(206, 'fish');

    // —— 蒸笼：竹篾圈 + 盖 + 热气 ——
    const sx = 232;
    R(sx + 4, gy - 27, 24, 2, '#e8cfa4');
    R(sx + 12, gy - 30, 8, 3, '#c49a5e');
    R(sx + 13, gy - 31, 6, 1, '#e8cfa4');
    R(sx + 5, gy - 25, 22, 2, '#f4dcae');
    R(sx, gy - 23, 32, 3, '#d9b57e');
    R(sx, gy - 23, 32, 1, '#f4dcae');
    R(sx, gy - 20, 32, 6, '#cfa86e');
    R(sx, gy - 20, 32, 1, '#e8cfa4');
    R(sx, gy - 14, 32, 1, '#8a6236');
    R(sx, gy - 13, 32, 6, '#d9b57e');
    R(sx, gy - 13, 32, 1, '#f0d8ac');
    R(sx, gy - 7, 32, 1, '#8a6236');
    R(sx, gy - 6, 32, 6, '#c49a5e');
    R(sx, gy - 6, 32, 1, '#e0bd88');
    R(sx, gy, 32, 1, 'rgba(0,0,0,.3)');
    for (let i = 4; i < 30; i += 8) {
      R(sx + i, gy - 23, 1, 17, 'rgba(120,80,40,.25)');
      R(sx + i + 3, gy - 23, 1, 17, 'rgba(255,235,200,.18)');
    }
    R(sx + 8, gy - 38, 3, 7, 'rgba(255,255,255,.20)');   // 热气（静态，截图可见）
    R(sx + 15, gy - 42, 3, 6, 'rgba(255,255,255,.16)');
    R(sx + 22, gy - 39, 3, 8, 'rgba(255,255,255,.14)');
    R(sx + 11, gy - 33, 2, 4, 'rgba(255,255,255,.22)');
    R(sx + 19, gy - 34, 2, 5, 'rgba(255,255,255,.18)');
  }

  return '<svg viewBox="0 0 280 150" width="280" height="150" preserveAspectRatio="none" ' +
    'shape-rendering="crispEdges" aria-hidden="true">' + o.join('') + '</svg>';
}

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
      const nextMealText = () => {
        const at = Number(mealNow.nextAt) || 0;
        if (!at) return '饭票已领完，等下一次发放';
        const d = new Date(at);
        const atLabel = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        const mm = Math.ceil(Math.max(0, at - Date.now()) / 60000);
        const hh = Math.floor(mm / 60);
        const eta = hh > 0
          ? hh + ' 小时' + (mm % 60 > 0 && hh < 3 ? ' ' + (mm % 60) + ' 分' : '')
          : Math.max(1, mm) + ' 分钟';
        return '饭点 ' + atLabel + ' 发饭票 · 还有 ' + eta;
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
                          (unlimitedWheel ? '不限次数（调试）' : '还有 ' + mealTokens + ' 张饭票') +
                          (canSpin ? ' · 点中间转一次' : ' · ' + nextMealText())),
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
              const ap = (res && res.applied) || {};
              setToast(
                '饱食 +' + (ap.food || 0) + (ap.drink ? ' · 水分 +' + ap.drink : '') +
                (ap.overflow > 0 ? '（溢出 ' + ap.overflow + '）' : ''),
              );
              window.setTimeout(() => setToast(''), 3200);
            },
            { primary: true, disabled: sel ? selOwned <= 0 : !canSpinNow }),   // 未选中时是转盘入口，没票就禁用
          sel ? actionBtn('pin', '放桌上', () => {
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
            setPlacing(true);
          }, { disabled: !sel || selOwned <= 0 }) : null,
        ),
        notice ? h('div', { className: 'spg-note' }, notice) : null,
      ], 280);
    }

    /** 渲染出错时兜底：不要再让整个面板直接消失（之前 img 带子节点就整块挂了） */
    const BoundaryBase = React.Component || class {};
    class PanelBoundary extends BoundaryBase {
      constructor(props) {
        super(props);
        this.state = { error: '' };
      }
      static getDerivedStateFromError(err) {
        return { error: String((err && err.message) || err) };
      }
      componentDidCatch(err) {
        console.error('[sharkpig-games] 面板渲染出错：', err);
      }
      render() {
        if (this.state.error) {
          return h(
            'div',
            {
              style: {
                position: 'fixed',
                right: 16,
                bottom: 16,
                zIndex: 2147483000,
                padding: '6px 10px',
                borderRadius: 10,
                background: 'rgba(224,49,49,0.92)',
                color: '#fff',
                fontSize: 12,
                fontFamily: 'inherit',
                pointerEvents: 'auto',
              },
            },
            '面板出错了：' + this.state.error.slice(0, 60),
          );
        }
        return this.props.children;
      }
    }

    // ── 强制状态遮罩：宠物自己的点击响应我们拦不住（它的监听注册得比我们早），
    // 干脆在它上面盖一层我们自己的透明层：左键说话、右键弹我们自己的菜单。
    function mountPetShield() {
      let shield = null;
      let menu = null;
      let forced = false;

      const ensure = () => {
        if (shield && shield.isConnected) return;
        shield = document.createElement('div');
        shield.className = 'spg-shield';
        shield.style.display = 'none';
        shield.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
        }, true);
        shield.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          fetch(API + '/mood/say', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ kind: 'click' }),
          }).catch(() => {});
        });
        shield.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openMenu(e.clientX, e.clientY);
        });
        document.body.appendChild(shield);
      };

      const closeMenu = () => {
        if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
        menu = null;
      };

      const openMenu = (x, y) => {
        closeMenu();
        menu = document.createElement('div');
        menu.className = 'spg-shield-menu';
        menu.style.left = Math.min(x, window.innerWidth - 150) + 'px';
        menu.style.top = Math.min(y, window.innerHeight - 110) + 'px';
        const items = [
          ['🍅 番茄钟', '🍅 番茄钟'],
          ['🐷 猪猪食堂', '🐷 猪猪食堂'],
          ['🔔 勿扰开关', null],
        ];
        for (const [text, label] of items) {
          const btn = document.createElement('button');
          btn.textContent = text;
          btn.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            closeMenu();
            if (!label) {
              // 勿扰：读当前值再取反
              try {
                const s = await (await fetch(API + '/state', { cache: 'no-store' })).json();
                const on = !!(s.settings && s.settings.dnd);
                await fetch(API + '/menu/action', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ label: on ? '🔔 勿扰：关' : '🔕 勿扰：开' }),
                });
              } catch { /* ignore */ }
              return;
            }
            fetch(API + '/menu/action', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ label }),
            }).catch(() => {});
          }, true);
          menu.appendChild(btn);
        }
        document.body.appendChild(menu);
        setTimeout(() => {
          const off = () => { closeMenu(); document.removeEventListener('pointerdown', off, true); };
          document.addEventListener('pointerdown', off, true);
        }, 0);
      };

      const tick = async () => {
        try {
          const r = await fetch(API + '/state', { cache: 'no-store' });
          if (r.ok) {
            const j = await r.json();
            forced = !!(j && j.canteen && j.canteen.mood && j.canteen.mood.forced);
          }
        } catch { /* ignore */ }
        if (forced) {
          const rect = findPetRect();
          if (rect && rect.w > 8) {
            ensure();
            shield.style.left = rect.left + 'px';
            shield.style.top = rect.top + 'px';
            shield.style.width = rect.w + 'px';
            shield.style.height = rect.h + 'px';
            shield.style.display = 'block';
          } else if (shield) shield.style.display = 'none';
        } else {
          closeMenu();
          if (shield) shield.style.display = 'none';
        }
        window.setTimeout(tick, 700);
      };
      void tick();
    }

    function apply(ctx) {
      try {
        mountPetShield();
        ctx.slots.inject('shell.overlay', function* () {
          yield ctx.slots.register({ name: 'shell.overlay', id: 'sharkpig-games', order: 40 }, () =>
            h(PanelBoundary, null, h(Panels, null)),
          );
        });
      } catch (err) {
        console.error('[sharkpig-games] 槽位注册失败：', err);
      }
    }

    return { apply, inject: ['slots'], name: 'sharkpig-games' };
  }

  window.__ModuleLoader__.load({
    id: 'dsh-pet-games',
    factory: (require) => {
      try {
        return build(require);
      } catch (err) {
        console.error('[sharkpig-games] 客户端初始化失败，已降级：', err);
        return { name: 'sharkpig-games', inject: [], apply() {} };
      }
    },
  });
})();
