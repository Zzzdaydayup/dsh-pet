#!/usr/bin/env node
'use strict';
/**
 * make-memes-before-after.cjs — build labelled 2x "before | after" sheets for the
 * dirt repair, using the hand-rolled PNG codec (no dependencies).
 *
 * Picks the 3 sheets with the most dirty pixels (one per distinct pose group),
 * renders BEFORE (from the pre-repair reference dir) and AFTER (current file)
 * side by side at 2x, marks every dirt block with a red box on the BEFORE panel,
 * and prints the "dirty pixels before -> after" line per image.
 *
 * Usage:
 *   node make-memes-before-after.cjs [--dir <after>] [--ref <before>]
 *                                    [--out <dir>] [--scale 2] [--top 3]
 */

const fs = require('fs');
const path = require('path');
const det = require('./detect-memes-dirt.cjs');
const fix = require('./fix-memes-dirt.cjs');

/* --------------------------------------------------------------- 5x7 font */
// each glyph: 7 rows of 5 chars ('#' = ink)
const F = {
  A: [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  B: ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '],
  C: [' ####', '#    ', '#    ', '#    ', '#    ', '#    ', ' ####'],
  D: ['#### ', '#   #', '#   #', '#   #', '#   #', '#   #', '#### '],
  E: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
  F: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#    '],
  G: [' ####', '#    ', '#    ', '#  ##', '#   #', '#   #', ' ####'],
  H: ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  I: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '#####'],
  J: ['  ###', '   # ', '   # ', '   # ', '#  # ', '#  # ', ' ##  '],
  K: ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'],
  L: ['#    ', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'],
  M: ['#   #', '## ##', '# # #', '# # #', '#   #', '#   #', '#   #'],
  N: ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'],
  O: [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  P: ['#### ', '#   #', '#   #', '#### ', '#    ', '#    ', '#    '],
  Q: [' ### ', '#   #', '#   #', '#   #', '# # #', '#  # ', ' ## #'],
  R: ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #'],
  S: [' ####', '#    ', '#    ', ' ### ', '    #', '    #', '#### '],
  T: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  '],
  U: ['#   #', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  V: ['#   #', '#   #', '#   #', '#   #', '#   #', ' # # ', '  #  '],
  W: ['#   #', '#   #', '#   #', '# # #', '# # #', '## ##', '#   #'],
  X: ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'],
  Y: ['#   #', '#   #', ' # # ', '  #  ', '  #  ', '  #  ', '  #  '],
  Z: ['#####', '    #', '   # ', '  #  ', ' #   ', '#    ', '#####'],
  0: [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '],
  1: ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  2: [' ### ', '#   #', '    #', '   # ', '  #  ', ' #   ', '#####'],
  3: ['#####', '   # ', '  #  ', '   # ', '    #', '#   #', ' ### '],
  4: ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '],
  5: ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  6: ['  ## ', ' #   ', '#    ', '#### ', '#   #', '#   #', ' ### '],
  7: ['#####', '    #', '   # ', '  #  ', ' #   ', ' #   ', ' #   '],
  8: [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
  9: [' ### ', '#   #', '#   #', ' ####', '    #', '   # ', ' ##  '],
  '#': [' # # ', ' # # ', '#####', ' # # ', '#####', ' # # ', ' # # '],
  '%': ['##  #', '##  #', '   # ', '  #  ', ' #   ', '#  ##', '#  ##'],
  '-': ['     ', '     ', '     ', '#####', '     ', '     ', '     '],
  ':': ['     ', '  #  ', '     ', '     ', '     ', '  #  ', '     '],
  '/': ['    #', '    #', '   # ', '  #  ', ' #   ', '#    ', '#    '],
  '.': ['     ', '     ', '     ', '     ', '     ', ' ##  ', ' ##  '],
  ' ': ['     ', '     ', '     ', '     ', '     ', '     ', '     '],
};

/* -------------------------------------------------------------- tiny canvas */

function makeCanvas(w, h) {
  return { w, h, px: Buffer.alloc(w * h * 4, 255) };
}

function putPx(c, x, y, rgb) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h) return;
  const i = (y * c.w + x) * 4;
  c.px[i] = rgb[0];
  c.px[i + 1] = rgb[1];
  c.px[i + 2] = rgb[2];
  c.px[i + 3] = 255;
}

function fillRect(c, x0, y0, w, h, rgb) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) putPx(c, x, y, rgb);
}

function strokeRect(c, x0, y0, w, h, rgb, thick) {
  const t = thick || 1;
  for (let k = 0; k < t; k++) {
    for (let x = x0; x < x0 + w; x++) {
      putPx(c, x, y0 + k, rgb);
      putPx(c, x, y0 + h - 1 - k, rgb);
    }
    for (let y = y0; y < y0 + h; y++) {
      putPx(c, x0 + k, y, rgb);
      putPx(c, x0 + w - 1 - k, y, rgb);
    }
  }
}

function textWidth(text, scale) {
  return text.length * 6 * scale - scale;
}

function drawText(c, x0, y0, text, scale, rgb) {
  let cx = x0;
  for (const chRaw of text) {
    const ch = chRaw.toUpperCase();
    const glyph = F[ch] || F[' '];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] !== '#') continue;
        fillRect(c, cx + col * scale, y0 + row * scale, scale, scale, rgb);
      }
    }
    cx += 6 * scale;
  }
}

/** draw an image into the canvas at (dx,dy) scaled by s over a light checkerboard */
function blit(c, img, dx, dy, s, checker) {
  const { width: W, height: H, pixels: p } = img;
  for (let y = 0; y < H * s; y++) {
    for (let x = 0; x < W * s; x++) {
      const sx = (x / s) | 0;
      const sy = (y / s) | 0;
      const q = (sy * W + sx) * 4;
      const a = p[q + 3] / 255;
      const cell = 8 * s;
      const bg = checker ? ((Math.floor(x / cell) + Math.floor(y / cell)) % 2 ? 238 : 255) : 255;
      const r = Math.round(p[q] * a + bg * (1 - a));
      const g = Math.round(p[q + 1] * a + bg * (1 - a));
      const b = Math.round(p[q + 2] * a + bg * (1 - a));
      putPx(c, dx + x, dy + y, [r, g, b]);
    }
  }
}

/* --------------------------------------------------------------------- main */

function pick(entries, top) {
  // one entry per distinct pose group = distinct (width,height, block bbox) signature,
  // highest dirty pixels first
  const sorted = entries.filter((e) => e.dirtyPixelsBefore > 0).sort((a, b) => b.dirtyPixelsBefore - a.dirtyPixelsBefore);
  const out = [];
  const seen = new Set();
  for (const e of sorted) {
    const sig = e.blocks.map((b) => b.bbox.x + ',' + b.bbox.y + ',' + b.bbox.w + ',' + b.bbox.h).join('|') + '@' + e.width + 'x' + e.height;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(e);
    if (out.length >= top) break;
  }
  return out;
}

function main(argv) {
  const args = argv.slice(2);
  const opt = {
    dir: fix.DEFAULT_DIR,
    ref: fix.DEFAULT_REF,
    out: 'D:\\pet\\dsh-pet-games\\test\\out\\memes-before-after',
    scale: 2,
    top: 3,
    skin: 'warm',
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--dir') opt.dir = args[++i];
    else if (a === '--ref') opt.ref = args[++i];
    else if (a === '--out') opt.out = args[++i];
    else if (a === '--scale') opt.scale = +args[++i];
    else if (a === '--top') opt.top = +args[++i];
    else if (a === '--skin') opt.skin = args[++i];
  }
  fs.mkdirSync(opt.out, { recursive: true });

  // measure before (reference) and after (current)
  const entries = [];
  for (const f of det.listPngs(opt.ref)) {
    const name = path.basename(f);
    const afterPath = path.join(opt.dir, name);
    if (!fs.existsSync(afterPath)) continue;
    const beforeImg = det.loadPng(f);
    const afterImg = det.loadPng(afterPath);
    const rb = det.detectDirtyBlocks(beforeImg, { skin: opt.skin });
    const ra = det.detectDirtyBlocks(afterImg, { skin: opt.skin });
    entries.push({
      name,
      beforeImg,
      afterImg,
      width: beforeImg.width,
      height: beforeImg.height,
      blocks: rb.accepted.map((b) => ({ bbox: b.bbox, px: b.maskPixels })),
      dirtyBlocksBefore: rb.accepted.length,
      dirtyPixelsBefore: rb.accepted.reduce((s, b) => s + b.maskPixels, 0),
      dirtyBlocksAfter: ra.accepted.length,
      dirtyPixelsAfter: ra.accepted.reduce((s, b) => s + b.maskPixels, 0),
    });
  }

  const chosen = pick(entries, opt.top);
  const S = opt.scale;
  const HEAD = 36;
  const GAP = 14;
  const MARGIN = 14;
  const manifest = [];

  chosen.forEach((e, idx) => {
    const pW = e.width * S;
    const pH = e.height * S;
    const cw = MARGIN * 2 + pW * 2 + GAP;
    const chh = MARGIN * 2 + HEAD + pH;
    const c = makeCanvas(cw, chh);
    fillRect(c, 0, 0, cw, chh, [255, 255, 255]);

    const p1x = MARGIN;
    const p2x = MARGIN + pW + GAP;
    const py = MARGIN + HEAD;

    blit(c, e.beforeImg, p1x, py, S, true);
    blit(c, e.afterImg, p2x, py, S, true);

    strokeRect(c, p1x - 1, py - 1, pW + 2, pH + 2, [200, 200, 200], 1);
    strokeRect(c, p2x - 1, py - 1, pW + 2, pH + 2, [200, 200, 200], 1);

    // red boxes around every dirt block on the BEFORE panel
    for (const b of e.blocks) {
      strokeRect(c, p1x + b.bbox.x * S - 3, py + b.bbox.y * S - 3, b.bbox.w * S + 6, b.bbox.h * S + 6, [220, 30, 40], 3);
    }

    drawText(c, p1x, MARGIN + 6, 'BEFORE', 3, [30, 30, 30]);
    drawText(c, p1x + textWidth('BEFORE', 3) + 14, MARGIN + 6, 'DIRT ' + e.dirtyPixelsBefore + ' PX', 3, [190, 30, 40]);
    drawText(c, p2x, MARGIN + 6, 'AFTER', 3, [30, 30, 30]);
    drawText(c, p2x + textWidth('AFTER', 3) + 14, MARGIN + 6, 'DIRT ' + e.dirtyPixelsAfter + ' PX', 3, [20, 130, 60]);
    drawText(c, p2x + pW - textWidth('X' + S + ' ' + (idx + 1) + '/' + chosen.length, 2), MARGIN + 6, 'X' + S + ' ' + (idx + 1) + '/' + chosen.length, 2, [120, 120, 120]);

    const outPath = path.join(opt.out, 'before-after-' + (idx + 1) + '.png');
    const buf = fix.encodePng(cw, chh, 6, c.px);
    fs.writeFileSync(outPath, buf);
    manifest.push({
      index: idx + 1,
      source: e.name,
      out: outPath,
      width: cw,
      height: chh,
      scale: S,
      dirtyBlocksBefore: e.dirtyBlocksBefore,
      dirtyPixelsBefore: e.dirtyPixelsBefore,
      dirtyBlocksAfter: e.dirtyBlocksAfter,
      dirtyPixelsAfter: e.dirtyPixelsAfter,
      blocks: e.blocks,
    });
    console.log(
      'before-after-' + (idx + 1) + '.png  <- ' + e.name + '  dirty px ' +
        e.dirtyPixelsBefore + ' -> ' + e.dirtyPixelsAfter + '   ' + cw + 'x' + chh
    );
  });

  const manifestPath = path.join(opt.out, 'before-after-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify({ generatedAt: new Date().toISOString(), scale: S, images: manifest }, null, 2));
  console.log('\nmanifest -> ' + manifestPath);
  return manifest;
}

module.exports = { makeCanvas, blit, drawText, strokeRect, main };

if (require.main === module) main(process.argv);
