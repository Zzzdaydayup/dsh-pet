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

/* ══════════ 像素小店（潜水员戴夫风格） ══════════ */
.spg-scene{position:relative;margin:6px 10px 0;height:196px;border-radius:12px;overflow:hidden;
  border:2px solid #2b1c12;box-shadow:inset 0 0 0 2px #6b4a2f,0 3px 0 rgba(60,35,15,.35);
  background:#14243a;image-rendering:pixelated;flex:0 0 auto}
.spg-scene-sky{position:absolute;inset:0;background:
  linear-gradient(180deg,#0d1c30 0%,#16324d 42%,#1f4a63 68%,#2a6072 100%)}
.spg-scene-sky:after{content:"";position:absolute;inset:0;
  background-image:radial-gradient(#cfe3f2 1px,transparent 1px),radial-gradient(#9fc0d8 1px,transparent 1px);
  background-size:26px 22px,17px 15px;background-position:3px 5px,11px 9px;opacity:.5}
.spg-scene-beam{position:absolute;left:0;right:0;top:0;height:14px;background:#5a3520;
  box-shadow:inset 0 -3px 0 #3a2113,0 2px 0 #2b1c12}
.spg-scene-lamp{position:absolute;top:2px;width:9px;height:9px;border-radius:50%;background:#ffd88a;
  box-shadow:0 0 10px 4px rgba(255,196,90,.45)}
.spg-scene-lamp.l{left:24px}.spg-scene-lamp.r{right:24px}
.spg-signs{position:absolute;left:0;right:0;top:16px;display:flex;flex-wrap:wrap;
  justify-content:center;align-content:flex-start;gap:4px 7px;padding:0 6px;top:104px;height:96px;overflow:hidden}
.spg-sign{position:relative;padding:0;border:0;background:none;cursor:pointer;font-family:inherit;
  display:flex;flex-direction:column;align-items:center;width:52px}
.spg-sign-rope{width:2px;height:7px;background:#c9b48a;box-shadow:1px 0 0 #8d7a55}
.spg-sign-board{position:relative;width:46px;height:48px;border-radius:3px;
  background:
    repeating-linear-gradient(180deg,rgba(120,78,40,.16) 0 1px,transparent 1px 7px),
    linear-gradient(180deg,#d5a867,#bd8b4e);
  border:2px solid #6b4526;box-shadow:inset 0 0 0 2px #e0b878,inset 0 -6px 0 rgba(107,69,38,.18);
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px}
.spg-sign-board:before{content:"";position:absolute;left:50%;top:-5px;width:7px;height:5px;
  transform:translateX(-50%);background:linear-gradient(180deg,#b9a37c,#7d6a48);border-radius:1px;box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
.spg-sign.rare .spg-sign-board{box-shadow:inset 0 0 0 2px #7fd0ff,inset 0 -6px 0 rgba(107,69,38,.18)}
.spg-sign.epic .spg-sign-board{box-shadow:inset 0 0 0 2px #c79bff,inset 0 -6px 0 rgba(107,69,38,.18)}
.spg-sign.legendary .spg-sign-board{box-shadow:inset 0 0 0 2px #ffcf5a,inset 0 -6px 0 rgba(107,69,38,.18)}
.spg-sign.sel .spg-sign-board{outline:2px solid #ffe9a8;outline-offset:1px}
.spg-pixnum{display:block;image-rendering:pixelated}
.spg-sign-n{position:absolute;right:2px;bottom:2px;padding:1px 2px;background:#3a2410;border:1px solid #1e120a;border-radius:1px;line-height:0;min-width:16px;height:14px;padding:0 3px;border-radius:2px;
  background:#f4e3c2;border:1.5px solid #5a3a1e;color:#3a2410;font-size:9.5px;font-weight:900;line-height:11px;
  text-align:center;z-index:3}
.spg-sign-more{align-self:center;height:20px;padding:0 8px;border-radius:3px;background:#6b4526;color:#f0dcc0;
  font-weight:900;font-size:11px;display:flex;align-items:center}
.spg-scene-sea{position:absolute;left:0;right:0;bottom:64px;height:58px;display:none;
  background:linear-gradient(180deg,rgba(120,190,210,.35),rgba(30,70,95,.85));z-index:1}
.spg-lightpool{position:absolute;bottom:44px;width:96px;height:26px;z-index:5;pointer-events:none;
  background:radial-gradient(closest-side,rgba(255,204,128,.5),transparent 72%);border-radius:50%}
.spg-lightpool.lp1{left:28px}.spg-lightpool.lp2{right:28px}
.spg-bulbs{position:absolute;left:0;right:0;bottom:68px;height:6px;z-index:7;pointer-events:none;
  display:flex;justify-content:space-around;align-items:flex-start;
  background:linear-gradient(180deg,transparent 2px,rgba(60,36,16,.9) 2px 3px,transparent 3px)}
.spg-bulbs i{width:4px;height:5px;border-radius:50%;background:#ffd88a;box-shadow:0 0 5px 2px rgba(255,196,90,.55);margin-top:2px}
.spg-backwall{position:absolute;left:0;right:0;top:150px;bottom:64px;z-index:1;
  background:repeating-linear-gradient(180deg,rgba(90,58,30,.35) 0 2px,transparent 2px 14px),
             linear-gradient(180deg,#243a44,#1a2c34)}
.spg-backwall:after{content:"";position:absolute;left:0;right:0;top:0;height:4px;background:#5a3a1e}
.spg-lampcone{position:absolute;top:52px;width:42px;height:96px;z-index:1;pointer-events:none;
  background:linear-gradient(180deg,rgba(255,200,120,.26),rgba(255,190,110,.05) 62%,transparent);
  clip-path:polygon(38% 0,62% 0,100% 100%,0 100%)}
.spg-lampcone.l{left:26px}.spg-lampcone.c{left:50%;transform:translateX(-50%)}.spg-lampcone.r{right:26px}
.spg-scene-glow{position:absolute;left:50%;top:-18px;transform:translateX(-50%);width:150px;height:110px;z-index:2;
  background:radial-gradient(closest-side,rgba(255,196,110,.42),rgba(255,170,80,.12) 55%,transparent 72%);pointer-events:none}
.spg-scene:after{content:"";position:absolute;inset:0;z-index:7;pointer-events:none;
  box-shadow:inset 0 0 26px 6px rgba(0,0,0,.45)}
.spg-scene-hint{position:absolute;left:0;right:0;bottom:54px;text-align:center;z-index:7;
  font-size:10px;font-weight:700;color:rgba(255,236,200,.82);text-shadow:0 1px 0 rgba(0,0,0,.6)}
.spg-scene-hill{position:absolute;left:-10%;right:-10%;bottom:92px;height:54px;z-index:2;display:none;
  background:#122a35;clip-path:polygon(0 100%,8% 60%,18% 84%,28% 44%,38% 78%,50% 38%,62% 76%,74% 48%,86% 80%,95% 56%,100% 100%)}
.spg-scene-floor{position:absolute;left:0;right:0;bottom:0;height:64px;background:#3a2a1c;
  box-shadow:inset 0 6px 0 #4a3524}
.spg-chef{position:absolute;left:38%;bottom:46px;transform:translateX(-50%);z-index:4;
  filter:drop-shadow(0 3px 0 rgba(0,0,0,.35))}
.spg-counter{position:absolute;left:0;right:0;bottom:0;height:64px;z-index:6}
.spg-counter-top{height:14px;background:#8a5a34;box-shadow:inset 0 2px 0 #e0b078,inset 0 -2px 0 #5e3a1e}
.spg-counter-face{height:50px;background:
  repeating-linear-gradient(90deg,#6d4526 0 14px,#7a4f2c 14px 28px);
  box-shadow:inset 0 3px 0 rgba(0,0,0,.25)}
.spg-allwrap{position:absolute;inset:0;z-index:9;background:rgba(20,14,8,.95);padding:8px 6px;
  display:flex;flex-direction:column;gap:6px;border-radius:10px;overflow-y:auto}
.spg-all-head{display:flex;align-items:center;justify-content:space-between;color:#f0dcc0;font-size:11px;font-weight:800}
.spg-all-x{padding:2px 8px;border-radius:3px;border:1px solid #8d7a55;background:#4a2f18;color:#f0dcc0;
  font-family:inherit;font-size:10px;font-weight:800;cursor:pointer}
.spg-px{display:block;image-rendering:pixelated}
/* 灯笼 */
.spg-lantern{position:absolute;top:50px;width:11px;height:13px;border-radius:3px 3px 5px 5px;z-index:3;
  background:linear-gradient(180deg,#f05a3c,#c9341f);box-shadow:inset 0 -3px 0 rgba(0,0,0,.25),0 0 10px 3px rgba(240,120,60,.35);
  pointer-events:none}
.spg-lantern.l{left:8px}.spg-lantern.r{right:8px}
.spg-lantern:after{content:"";position:absolute;left:50%;bottom:-3px;transform:translateX(-50%);width:3px;height:3px;background:#f0c060}
.spg-lantern-str{position:absolute;left:50%;top:-8px;transform:translateX(-50%);width:1px;height:8px;background:#8d7a55}
/* 酒架 + 瓶子 */
.spg-shelf{position:absolute;left:24px;right:24px;top:158px;height:18px;z-index:2;pointer-events:none;
  border-bottom:3px solid #4a2f18;background:linear-gradient(180deg,transparent,rgba(74,47,24,.35))}
.spg-bottle{position:absolute;bottom:2px;width:6px;border-radius:1px 1px 0 0;background:#5aa06a;
  box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)}
.spg-bottle.b0{left:2px;height:13px;background:#5aa06a}
.spg-bottle.b1{left:11px;height:10px;background:#c9a04a}
.spg-bottle.b2{left:20px;height:15px;background:#8f5ab0}
.spg-bottle.b3{right:20px;height:11px;background:#c95a5a}
.spg-bottle.b4{right:11px;height:14px;background:#5a90c9}
.spg-bottle.b5{right:2px;height:9px;background:#8d7a55}
/* 筷子筒 */
.spg-crate{position:absolute;top:-22px;left:8px;width:24px;height:22px;
  background:repeating-linear-gradient(90deg,#a8763f 0 5px,#8a5a2b 5px 10px);
  border:2px solid #4a2f18;box-shadow:inset 0 2px 0 rgba(255,220,170,.25);pointer-events:none}
.spg-bell{position:absolute;top:-14px;right:8px;width:12px;height:12px;border-radius:6px 6px 2px 2px;
  background:linear-gradient(180deg,#ffd88a,#c9971f);border:2px solid #4a2f18;pointer-events:none}
.spg-steamer{position:absolute;top:-16px;left:14px;width:26px;height:16px;border-radius:2px;
  background:repeating-linear-gradient(180deg,#d9b57e 0 3px,#c49a5e 3px 6px);border:2px solid #5a3a1e;pointer-events:none}
.spg-bowlprop{position:absolute;top:-12px;right:16px;width:22px;height:12px;border-radius:0 0 9px 9px;
  background:#e8dcc8;border:2px solid #5a3a1e;pointer-events:none}
.spg-chop{position:absolute;top:-9px;left:50%;transform:translateX(-50%);width:7px;height:11px;border-radius:1px;
  background:#d9c7a8;box-shadow:inset 0 0 0 1px rgba(90,58,30,.5);pointer-events:none}
.spg-chop:after{content:"";position:absolute;left:2px;top:-7px;width:1px;height:8px;background:#b9a37c;
  box-shadow:2px 0 0 #b9a37c}
/* 热气 */
.spg-steam{position:absolute;top:-16px;width:5px;height:5px;border-radius:50%;background:rgba(255,255,255,.5);
  animation:spg-steam 2.6s ease-in-out infinite;pointer-events:none}
.spg-steam.s1{left:22px}
.spg-steam.s2{right:22px;animation-delay:1.1s}
@keyframes spg-steam{0%{opacity:0;transform:translateY(4px) scale(.8)}40%{opacity:.75}100%{opacity:0;transform:translateY(-12px) scale(1.4)}}
.spg-plate{position:absolute;top:-2px;width:26px;height:8px;border-radius:2px;background:#e8dcc8;
  box-shadow:0 2px 0 #b9a888,inset 0 -2px 0 #cfc0aa;z-index:6}
.spg-plate:after{content:"";position:absolute;left:4px;right:4px;top:-4px;height:6px;border-radius:2px;background:#e0733f}
.spg-plate.p1{left:22px}.spg-plate.p2{right:22px}
.spg-chef-shadow{position:absolute;left:50%;bottom:2px;transform:translateX(-50%);width:44px;height:10px;
  border-radius:50%;background:radial-gradient(rgba(0,0,0,.45),transparent 70%)}
.spg-tray{position:absolute;left:50%;bottom:-6px;transform:translateX(-50%);width:30px;height:5px;
  background:#c9b48a;border-radius:2px;box-shadow:0 2px 0 #7d6a48,inset 0 -1px 0 #a89372}
.spg-plate.p2:after{background:#7fb069}

  display:flex;align-items:center;justify-content:center}
  padding:6px 14px;border-radius:4px;border:2px solid #2b1c12;
  background:linear-gradient(180deg,#d9b57e,#b78d55);color:#3a2113;
  font-family:inherit;font-size:12px;font-weight:900;cursor:pointer;
  box-shadow:inset 0 2px 0 rgba(255,240,210,.6),0 2px 0 #3a2113}

/* ══════════ 整屏像素：食堂面板 = 那家店本身 ══════════ */
.spg.spg-pixel{
  height:392px;
  background:#241710;border:3px solid #4a2f18;border-radius:10px;
  box-shadow:inset 0 0 0 3px #6b4526,0 6px 0 rgba(30,18,8,.55),0 10px 22px rgba(0,0,0,.35);
  padding:0;overflow:hidden;position:relative}
.spg.spg-pixel .spg-scene{
  position:absolute;inset:0;margin:0;height:auto;border:0;border-radius:0;box-shadow:none;z-index:0}
.spg.spg-pixel .spg-signs{top:104px;height:64px;flex-wrap:nowrap}
/* 顶部：木牌招牌 + 三个木质按钮 */
.spg.spg-pixel .spg-head{
  position:absolute;left:0;right:0;top:0;z-index:20;margin:0;padding:7px 9px 8px;
  background:linear-gradient(180deg,#7a4f2c,#5a3520);
  border-bottom:3px solid #2b1c12;box-shadow:0 2px 0 rgba(0,0,0,.35)}
.spg.spg-pixel .spg-title{color:#ffecc8;text-shadow:2px 2px 0 #3a2113;letter-spacing:1px}
.spg.spg-pixel .spg-head .spg-chip{
  background:#f0dcc0;border:2px solid #3f2712;color:#3a2410;border-radius:3px;
  text-shadow:none;box-shadow:inset 0 -2px 0 rgba(120,80,40,.35)}
.spg.spg-pixel .spg-pin,.spg.spg-pixel .spg-dnd,.spg.spg-pixel .spg-close{
  width:26px;height:26px;border-radius:3px;border:2px solid #2b1c12;
  background:linear-gradient(180deg,#d9b57e,#b78d55);
  box-shadow:inset 0 2px 0 rgba(255,240,210,.6),0 2px 0 #3a2113;color:#3a2113}
.spg.spg-pixel .spg-pin.on,.spg.spg-pixel .spg-dnd.on{background:linear-gradient(180deg,#ffd98a,#e8a63c)}
/* 状态条：墙上的两块木质刻度板 */
.spg.spg-pixel .spg-gauges{
  position:absolute;left:8px;right:8px;top:44px;z-index:15;display:flex;flex-direction:column;gap:3px}
.spg.spg-pixel .spg-stat{
  margin:0;padding:2px 6px;border-radius:2px;background:rgba(36,23,16,.86);
  border:2px solid #4a2f18;box-shadow:inset 0 0 0 1px rgba(255,220,170,.12)}
.spg.spg-pixel .spg-stat-top{color:#ffecc8;font-size:10px;line-height:1.1;text-shadow:1px 1px 0 #2b1c12}
.spg.spg-pixel .spg-stat-top b{color:#fff6e2;font-size:11px}
.spg.spg-pixel .spg-eta{display:none}
.spg.spg-pixel .spg-track{
  height:5px;background:#120c07;border:1px solid #4a2f18;border-radius:0;margin-top:2px;
  box-shadow:inset 0 0 0 1px rgba(0,0,0,.6);overflow:hidden}
.spg.spg-pixel .spg-fill{border-radius:0;box-shadow:none}
.spg.spg-pixel .spg-fill.food{background:repeating-linear-gradient(90deg,#e8792b 0 6px,#f09340 6px 12px)}
.spg.spg-pixel .spg-fill.drink{background:repeating-linear-gradient(90deg,#3d8fbf 0 6px,#5aa8d0 6px 12px)}
/* 底部：柜台前的两块木按钮（不再是奶油卡片） */
.spg.spg-pixel .spg-actions{
  position:absolute;left:0;right:0;bottom:0;z-index:20;margin:0;padding:9px 10px 11px;
  background:linear-gradient(180deg,rgba(74,47,24,.92),#2b1c12);
  border-top:3px solid #6b4526;box-shadow:0 -2px 0 rgba(0,0,0,.35);gap:8px}
.spg.spg-pixel .spg-btn{
  border-radius:3px;border:2px solid #2b1c12;background:linear-gradient(180deg,#4a2f18,#33200f);
  color:#ffecc8;text-shadow:1px 1px 0 #1e120a;box-shadow:inset 0 2px 0 rgba(255,220,170,.18),0 3px 0 #170e07}
.spg.spg-pixel .spg-btn.pri{
  background:linear-gradient(180deg,#f0a03d,#d9761f);color:#3a1c06;text-shadow:1px 1px 0 rgba(255,236,200,.5)}
.spg.spg-pixel .spg-detailwrap{
  position:absolute;left:8px;right:8px;bottom:64px;z-index:18;margin:0}
.spg.spg-pixel .spg-detail{
  background:linear-gradient(180deg,#f3e3c6,#e0c9a4);border:2px solid #3f2712;border-radius:3px;
  box-shadow:0 3px 0 #2b1c12}
.spg.spg-pixel .spg-empty{
  position:absolute;inset:46px 8px 64px;z-index:15;margin:0;
  background:rgba(20,14,8,.86);border:2px solid #4a2f18;border-radius:3px;justify-content:center}
.spg.spg-pixel .spg-empty-t,.spg.spg-pixel .spg-empty-d{color:#ffecc8}
/* 场景内细节：像素硬边 */
.spg.spg-pixel .spg-sign-board{border-radius:0}
.spg.spg-pixel .spg-sign-n{border-radius:0}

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
.spg-wheelwrap{display:flex;flex-direction:column;align-items:center;gap:9px;margin:0 13px 10px}
.spg-wheelring{position:relative;width:168px;height:168px;border-radius:50%;
  box-shadow:0 8px 18px rgba(90,60,30,.20),inset 0 0 0 5px #fffaf1,inset 0 0 0 7px rgba(214,160,90,.45)}
.spg-wheeldisc{position:absolute;inset:0;border-radius:50%;overflow:hidden;
  box-shadow:inset 0 0 0 1px rgba(180,130,80,.25)}
.spg-wheeldisc.spinning{transition:transform 1.8s cubic-bezier(.16,1,.3,1)}
.spg-wheelfan{position:absolute;inset:0;border-radius:50%}
.spg-segwrap{position:absolute;inset:0;pointer-events:none}
.spg-segpos{position:absolute;left:50%;top:7px;transform:translateX(-50%);
  width:26px;height:26px;display:flex;align-items:center;justify-content:center;
  background:rgba(255,255,255,.72);border-radius:50%;box-shadow:0 1px 3px rgba(120,80,40,.22)}
.spg-segpos img{width:22px;height:22px;object-fit:contain}
.spg-pointer{position:absolute;left:50%;top:-7px;transform:translateX(-50%);width:0;height:0;
  border-left:9px solid transparent;border-right:9px solid transparent;border-top:14px solid #e8590c;
  filter:drop-shadow(0 2px 2px rgba(150,60,10,.35));z-index:3}
.spg-hub{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
  width:56px;height:56px;border-radius:50%;border:3px solid #fffaf1;cursor:pointer;z-index:4;
  background:linear-gradient(180deg,#ffa04e,#e8792b);color:#fff;font-family:inherit;
  font-size:16px;font-weight:800;letter-spacing:1px;
  box-shadow:0 4px 10px rgba(200,100,20,.40),inset 0 1px 0 rgba(255,255,255,.5);
  transition:transform .1s,filter .12s}
.spg-hub:hover{filter:brightness(1.05)}
.spg-hub:active{transform:translate(-50%,-50%) scale(.94)}
.spg-hub.busy{filter:grayscale(.15) brightness(.95)}
.spg-hub:disabled{cursor:default}
.spg-wheelmsg{font-size:11px;font-weight:800;color:#b5651d;min-height:15px}
.spg-wheelmsg.dim{color:rgba(59,47,40,.42);font-weight:600}
.spg-wheelclose{border:none;background:transparent;color:rgba(59,47,40,.72);font-family:inherit;
  font-size:10.5px;font-weight:700;cursor:pointer;padding:2px 8px;border-radius:8px}
.spg-wheelclose:hover{background:rgba(120,85,55,.08);color:#8a5a30}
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
          const el = e.target && e.target.closest ? e.target.closest('.dsh-pet-root, .spg') : null;
          if (el && pokePull.current) pokePull.current();
        };
        document.addEventListener('pointerdown', onPoke, true);
        return () => {
          alive = false;
          document.removeEventListener('pointerdown', onPoke, true);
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
          setBusy(false);
        }
        inflightRef.current[path] = false;
      };

      // 下一次开饭时间（本地时区），用于饭点关闭时的提示
      const mealSlotText = () => {
        const list = (st && st.settings && st.settings.mealSlots) || [];
        const starts = list.map((x) => x && x.start).filter(Boolean);
        return starts.length ? starts.join(' / ') : '按你设的饭点';
      };

      const nextMealText = () => {
        const now = new Date();
        const mins = now.getHours() * 60 + now.getMinutes();
        // 跟随 settings.mealSlots，默认 11:30 / 17:30
        const raw = (st.settings && Array.isArray(st.settings.mealSlots) && st.settings.mealSlots.length)
          ? st.settings.mealSlots
          : [{ start: '11:30', end: '13:30' }, { start: '17:30', end: '19:30' }];
        const parse = (s) => {
          const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
          return m ? Number(m[1]) * 60 + Number(m[2]) : null;
        };
        const starts = raw.map((x) => parse(x && x.start)).filter((v) => v !== null).sort((a, b2) => a - b2);
        if (!starts.length) return '暂未设置饭点';
        const next = starts.find((v) => v > mins);
        const left = next !== undefined ? next - mins : 24 * 60 - mins + starts[0];
        const hh = Math.floor(left / 60);
        const mm = left % 60;
        // 只说时长，不用今天/明天（夜猫子的'今天'和日历不同步）
        const eta = hh > 0 ? hh + ' 小时' + (mm > 0 ? ' ' + mm + ' 分钟' : '') : Math.max(1, mm) + ' 分钟';
        // 带上"几点开饭"：原来只有时长，改了 mealSlots 也看不出来
        const nextAt = next !== undefined ? next : starts[0];
        const atLabel = String(Math.floor(nextAt / 60)).padStart(2, '0') + ':' + String(nextAt % 60).padStart(2, '0');
        return '还有 ' + eta + '到饭点（' + atLabel + '）';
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
              data.reason === 'claimed'
                ? '这顿已经吃过啦'
                : data.reason === 'not-meal-time'
                  ? ('还没到饭点（' + mealSlotText() + '）')
                  : '等一会儿再来',
            );
            return;
          }
          const items = (data.canteen && data.canteen.gift && data.canteen.gift.wheel) || [];
          const seg = 360 / Math.max(1, items.length);
          const idx = Number(data.index) || 0;
          const base = wheelRot - (wheelRot % 360);
          setWheelRot(base + 360 * 5 + (360 - (idx * seg + seg / 2)));
          if (mealTimer.current) clearTimeout(mealTimer.current);
          mealTimer.current = setTimeout(() => {
            mealTimer.current = null;
            setWheelSpin(false);
            lastLocalAt.current = Date.now();
            setSt(data);
            setLastClaimKey(data.got.key);
            setWheelMsg((data.ate ? '领到并吃掉了 ' : '领到 ') + data.got.item.emoji + ' ' + data.got.item.name);
          }, 1900);   // 跟随 1.8s 动画，别空转 0.7 秒
        } catch {
          setWheelSpin(false);
          setWheelMsg('没转成，再来一次');
        }
      };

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
          const mealReady = !!(st.canteen && st.canteen.gift && st.canteen.gift.meal && !st.canteen.gift.mealClaimed);
          return h(React.Fragment, null,
            foodNode,
            mealReady
              ? h('button', {
                  className: 'spg-idlechip meal' + (dnd ? ' still' : ''),
                  title: '饭点到了，去领一份',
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

      const head = (emoji, title, badge) =>
        h('div', { className: 'spg-head' },
          h('div', { className: 'spg-title' }, h('span', { className: 'spg-dot' }, emoji), title),
          h('div', { className: 'spg-headright' },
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
          head('🍅', '番茄钟'),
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

/** 3×5 像素字：数字与 ×，用于木牌数量（系统字体在像素场景里很出戏） */
const PX_FONT = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  'x': ['000', '101', '010', '101', '000'],
};

/** 把 "×12" 画成像素（返回 svg，高 5 单位，宽 3*字符数+间隔） */
function pixelText(str, px, color) {
  const chars = String(str).toLowerCase().split('');
  const glyphs = chars.map((ch) => PX_FONT[ch]).filter(Boolean);
  if (!glyphs.length) return null;
  const gw = 3;
  const gap = 1;
  const totalW = glyphs.length * gw + (glyphs.length - 1) * gap;
  let body = '';
  glyphs.forEach((g, gi) => {
    const ox = gi * (gw + gap);
    g.forEach((row, y) => {
      for (let x = 0; x < gw; x++) {
        if (row[x] === '1') body += '<rect x="' + (ox + x) + '" y="' + y + '" width="1" height="1" fill="' + color + '"/>';
      }
    });
  });
  return h('svg', {
    className: 'spg-pixnum',
    viewBox: '0 0 ' + totalW + ' 5',
    width: totalW * px,
    height: 5 * px,
    shapeRendering: 'crispEdges',
    dangerouslySetInnerHTML: { __html: body },
  });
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

/** 厨师猪：白帽 + 围裙，14×18 */
const CHEF_GRID = (() => {
  const W = 14;
  const H = 18;
  const g = [];
  const put = (y, x0, x1, c) => { for (let x = x0; x <= x1; x++) g[y][x] = c; };
  for (let y = 0; y < H; y++) g.push(new Array(W).fill(null));
  const HAT = '#fdf7ea', SKIN = '#f4b8bd', SKIN2 = '#e39aa1', APRON = '#f2e6d2', BODY = '#c9603f', EYE = '#3b2f28';
  put(0, 4, 9, HAT); put(1, 3, 10, HAT); put(2, 3, 10, HAT);          // 厨师帽
  put(3, 4, 9, SKIN);                                                // 额头
  put(4, 4, 9, SKIN);
  g[4][4] = EYE; g[4][5] = SKIN2; g[4][8] = EYE; g[4][9] = SKIN2;     // 眼睛
  put(5, 4, 9, SKIN); g[5][6] = SKIN2; g[5][7] = SKIN2;
  put(6, 5, 8, SKIN2);
  g[6][6] = '#c9838c'; g[6][7] = '#c9838c';                                               // 鼻子
  put(7, 4, 9, SKIN);                                                // 下巴
  put(8, 4, 9, BODY); put(9, 3, 10, BODY);                           // 上身
  put(10, 4, 9, APRON); put(11, 4, 9, APRON); put(12, 4, 9, APRON);  // 围裙
  put(13, 3, 10, BODY);
  put(14, 4, 5, BODY); put(14, 8, 9, BODY);                          // 手
  put(15, 4, 5, SKIN); put(15, 8, 9, SKIN);
  put(16, 4, 5, BODY); put(16, 8, 9, BODY);
  put(17, 4, 5, '#3b2f28'); put(17, 8, 9, '#3b2f28');   // 脚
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

      // ---------- 猪猪食堂 ----------
      const c = st.canteen || {};
      // 状态可能缺字段（旧档/损坏），统一兜底，避免面板显示 NaN
      const sat = Number.isFinite(Number(c.satiety)) ? Number(c.satiety) : 80;
      const thi = Number.isFinite(Number(c.thirst)) ? Number(c.thirst) : 80;
      const fullGuard = Number.isFinite(Number(c.fullGuard)) ? Number(c.fullGuard) : 95;
      const owned = Object.entries(stInv || {}).filter(([k, n]) => n > 0 && stCat[k]);
      // 选中的食材可能已经喂完了：只有库存里还有才算（否则详情卡残留、按钮可点但会 out-of-stock）
      const sel = selected ? stCat[selected] : null;   // 未拥有也能看详情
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

      // ---------- 像素小店：木牌 + 厨师 + 出餐台 ----------
      const signItems = owned.slice(0, 5);          // 单行最多 5 块，其余走 +N
      const SIGN_SIZE = [[46, 50], [46, 46], [46, 52], [46, 48], [46, 44]];
      const moreCount = Math.max(0, owned.length - signItems.length);
      const signBoard = (k, it2, cnt) =>
        h('button', {
          key: k,
          className: 'spg-sign' + (selected === k ? ' sel' : '') + (rarOf(it2).cls !== 'common' ? ' ' + rarOf(it2).cls : ''),
          title: it2.name + ' × ' + cnt,
          onClick: () => setSelected(selected === k ? null : k),
        },
          h('span', { className: 'spg-sign-rope' }),
          h('span', { className: 'spg-sign-board' },
            h('span', { className: 'spg-sign-pic' }, renderSprite(foodSprite(k, it2.kind), 24, 'food')),
            h('span', { className: 'spg-sign-n' }, String(cnt)),
          ),
        );

      // 木牌只挂"有货"的食材；场景：夜空 + 吊灯 + 厨师 + 出餐台
      const sceneView = h('div', { className: 'spg-scene' },
        h('div', { className: 'spg-scene-sky' }),
        h('div', { className: 'spg-scene-sea' }),
        h('div', { className: 'spg-scene-glow' }),
        h('div', { className: 'spg-lampcone l', 'aria-hidden': 'true' }),
        h('div', { className: 'spg-lampcone c', 'aria-hidden': 'true' }),
        h('div', { className: 'spg-lampcone r', 'aria-hidden': 'true' }),
        h('div', { className: 'spg-scene-lamp l' }),
        h('div', { className: 'spg-scene-lamp r' }),
        h('div', { className: 'spg-scene-beam' }),
        h('div', { className: 'spg-signs' },
          ...signItems.map(([k, cnt]) => signBoard(k, stCat[k], cnt)),
          moreCount ? h('span', { key: '__more', className: 'spg-sign-more' }, '+' + moreCount) : null,
        ),
        moreCount ? h('button', { className: 'spg-sign-more', onClick: () => setShowAll(true), 'aria-label': '查看全部食材' }, '+' + moreCount) : null,
        h('div', { className: 'spg-lantern l', 'aria-hidden': 'true' }, h('i', { className: 'spg-lantern-str' })),
        h('div', { className: 'spg-lantern r', 'aria-hidden': 'true' }, h('i', { className: 'spg-lantern-str' })),
        h('div', { className: 'spg-shelf', 'aria-hidden': 'true' },
          ...[0, 1, 2, 3, 4, 5].map((i) => h('i', { key: i, className: 'spg-bottle b' + i })),
        ),
        h('div', { className: 'spg-backwall', 'aria-hidden': 'true' }),
        h('div', { className: 'spg-scene-hill' }),
        h('div', { className: 'spg-lightpool lp1', 'aria-hidden': 'true' }),
        h('div', { className: 'spg-lightpool lp2', 'aria-hidden': 'true' }),
        h('div', { className: 'spg-bulbs', 'aria-hidden': 'true' }, ...[0, 1, 2, 3, 4, 5].map((i) => h('i', { key: i }))),
        h('div', { className: 'spg-scene-floor' }),
        h('div', { className: 'spg-chef' }, h('span', { className: 'spg-chef-shadow' }), renderSprite(CHEF_GRID, 96, 'chef'),
          h('span', { className: 'spg-tray' })),
        h('div', { className: 'spg-counter' },
          h('div', { className: 'spg-counter-top' }),
          h('div', { className: 'spg-counter-face' }),
          h('span', { className: 'spg-plate p1' }),
          h('span', { className: 'spg-plate p2' }),
        ),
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
        head('🐷', '猪猪食堂', Object.keys(st.unlocked || {}).length + '/' + Object.keys(stCat || {}).length),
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
          const g = c.gift || {};
          const w = g.meal;
          const items = g.wheel || [];
          const canSpin = !!w && !g.mealClaimed;
          const seg = 360 / Math.max(1, items.length);
          const ICON_COLORS = ['#fdf1df', '#fbe3c4', '#fdf1df', '#fbe3c4', '#fdf1df', '#fbe3c4', '#fdf1df', '#fbe3c4'];
          const disc = h('div', {
            className: 'spg-wheeldisc' + (wheelSpin ? ' spinning' : ''),
            style: { transform: 'rotate(' + wheelRot + 'deg)' },
          },
            h('div', {
              className: 'spg-wheelfan',
              style: {
                background:
                  'conic-gradient(' +
                  items.map((_, i) => ICON_COLORS[i % ICON_COLORS.length] + ' ' + (i * seg) + 'deg ' + ((i + 1) * seg) + 'deg').join(',') +
                  ')',
              },
            }),
            ...items.map((k, i) =>
              h('div', { key: k, className: 'spg-segwrap', style: { transform: 'rotate(' + (i * seg + seg / 2) + 'deg)' } },
                h('div', { className: 'spg-segpos' }, foodImg(k, 26, '')),
              ),
            ),
          );

          if (!wheelOpen) {
            const inGrace = canSpin && g.mealOpen === false;   // 饭点已过但在 30 分钟宽限内
            const label = canSpin
              ? (inGrace ? '晚到也能领' : '') + (w === 'lunch' ? '午饭' : '晚饭') + ' · 转盘'
              : null;
            if (!canSpin) return null;
            return h('div', { className: 'spg-mealrow' },
              canSpin
                ? actionBtn('bowl', label, () => { setWheelMsg(''); setWheelOpen(true); }, { primary: true })
                : h('div', { className: 'spg-mealtext' }, label),
              canSpin ? null : h('div', { className: 'spg-mealeta' },
                g.mealClaimed ? '这顿已经吃过啦' : '到点我叫你',
              ),
            );
          }

          return h('div', { className: 'spg-wheelwrap' },
            h('div', { className: 'spg-wheelring' },
              disc,
              h('div', { className: 'spg-pointer' }),
              h('button', {
                className: 'spg-hub' + (wheelSpin ? ' busy' : ''),
                onClick: spinWheel,
                disabled: wheelSpin || !canSpin,
              }, wheelSpin ? '…' : canSpin ? '转' : '×'),
            ),
            wheelMsg
              ? h('div', { className: 'spg-wheelmsg' }, wheelMsg)
              : h('div', { className: 'spg-wheelmsg dim' }, canSpin ? '点中间转一次' : (g.mealClaimed ? '这顿已经吃过啦' : ('还没到饭点（' + mealSlotText() + '）'))),
            wheelMsg.indexOf('领到') === 0 && lastClaimKey
                ? actionBtn('bowl', '现在就喂给它', async () => {
                    const res = await act('/feed', { key: lastClaimKey, mode: 'direct' });
                    if (res && res.ok) { setWheelMsg(''); setWheelOpen(false); close(); }
                  }, { primary: true })
                : null,
            h('button', {
              className: 'spg-wheelclose',
              onClick: () => { setWheelOpen(false); setWheelMsg(''); },
            }, '收起'),
          );
        })(),
        sel
          ? h('div', { className: 'spg-detailwrap' }, detail)
          : owned.length
          ? [
              sceneView,
              sel ? h('div', { className: 'spg-detailwrap' }, detail) : null,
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
          : h('div', { className: 'spg-empty' },
              h('div', { className: 'spg-empty-emoji' }, '🍽'),
              h('div', { className: 'spg-empty-t' }, '食堂空空的'),
              h('div', { className: 'spg-empty-d' }, '做一轮番茄钟就能换来一份食材'),
              h('button', { className: 'spg-empty-btn', onClick: () => setWhich('pomodoro') }, '去赚第一份 →'),
            ),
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
            !sel ? '先点一块木牌' : (sel.rarity === 'legendary' && !confirmLegend ? '喂给它（传说）' : '喂给它'),
            async () => {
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
              if (it && it.kind === 'snack' && sat >= guard) { setNotice('它吃撑了，等消化一下再喂零食（先喝点东西吧）'); return; }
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
            { primary: true, disabled: !sel || selOwned <= 0 }),
          actionBtn('pin', '放桌上', () => {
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
          }, { disabled: !sel || selOwned <= 0 }),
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

    function apply(ctx) {
      try {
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
