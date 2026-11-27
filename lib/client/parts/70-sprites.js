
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

