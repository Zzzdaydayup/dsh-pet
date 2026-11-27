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
.spg-wheelmsg{display:flex;flex-direction:column;align-items:center;gap:1px;line-height:1.25;font-size:11px;font-weight:800;color:#ffecc8;min-height:13px;line-height:13px;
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
/* 投放态提示：面板已收起，提示要独立浮在桌面上（否则跟着面板一起消失） */
.spg-placehint{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483002;
  max-width:300px;padding:7px 14px;border-radius:999px;text-align:center;pointer-events:none;
  font-family:"Microsoft YaHei UI","Segoe UI",sans-serif;font-size:11.5px;font-weight:800;
  color:#7a3d06;background:rgba(255,247,231,.97);border:1px solid rgba(200,150,80,.55);
  box-shadow:0 6px 18px rgba(40,25,15,.20)}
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
