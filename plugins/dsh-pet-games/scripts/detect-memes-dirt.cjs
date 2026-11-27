#!/usr/bin/env node
'use strict';
/**
 * detect-memes-dirt.cjs — zero-dependency PNG reader + "grey dirt blob" detector
 * for the 鲨猪 meme stickers (C:\Users\Administrator\.dsh\dsh-pet\pet\鲨猪-memes).
 *
 * PNG decoding is hand-rolled on top of zlib.inflateSync: chunks are walked,
 * IDAT is inflated, scanlines are rebuilt for filter types 0..4, and 8-bit
 * colour types 0 (grey), 2 (RGB), 3 (palette), 4 (grey+alpha) and 6 (RGBA) are
 * normalised to RGBA. Interlaced files and bit depths != 8 are rejected loudly.
 *
 * DIRT BLOCK DEFINITION (spec constants kept verbatim):
 *   grey core pixel : alpha >= 128, max-min <= 8, luminance (R+G+B)/3 in [160,190]
 *   candidate       : 4-connected grey core run with >= 12 pixels
 *   block extent    : the core PLUS its soft (airbrushed) fringe. The fringe is
 *                     recovered with an alpha-composite un-blend model: a
 *                     neighbouring pixel belongs to the block when it can be
 *                     explained as (1-a)*surface + a*dirtColour with a >= 0.15
 *                     and a residual <= 10. The dirt colour is the median of the
 *                     neutral core, the surface colour is an inverse-distance
 *                     estimate built from the ring's skin/blush pixels.
 *                     A plain 1px dilation is NOT enough here: these smudges are
 *                     airbrushed over ~3px, and those blend pixels are neither
 *                     "grey" (chroma ~30) nor distinguishable by a fixed
 *                     threshold from the paler skin next to the blush.
 *   ring test       : Chebyshev-2 shell around the block must be >= 60% surface
 *                     coloured (skin / blush), measured over opaque ring pixels.
 *                     Measured separation on these sheets: real smudges 85-99%,
 *                     the grey shark hood / tears / outlines <= 6.3%.
 *
 * NOTE [skin] — measured deviation from the literal spec:
 *   The task gives the skin predicate "R>200 && R-G>15 && G-B>10" together with
 *   the measured skin swatch rgb(245,215,213).  That swatch has G-B = 2, so it
 *   FAILS the G-B>10 clause: the literal rule matches 5 pixels in a whole 183k
 *   pixel sheet and finds 0 dirt blocks anywhere.  The artwork's surface is
 *   pink skin rgb(247,215,214) plus a deeper blush rgb(214,153,158) with the
 *   grey blob sitting on the blush, so the discriminator that actually works is
 *   "red, and clearly redder than blue":  R >= 175 && R-B >= 20.
 *   That is the default ('warm').  `--skin literal` reproduces the spec wording
 *   exactly for the record (it reports 0 blocks everywhere).
 *
 * Usage:
 *   node detect-memes-dirt.cjs [dir] [--json out.json] [--skin warm|literal] [--quiet]
 *
 * Exports: decodePng, loadPng, detectDirtyBlocks, maskFromBlocks,
 *          makeSurfaceEstimator, SURFACE, median, listPngs, scan, PARAMS
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/* --------------------------------------------------------------- PNG decode */

function decodePng(buf) {
  if (buf.length < 8 || !buf.slice(0, 8).equals(PNG_SIG)) throw new Error('not a PNG (bad signature)');
  let off = 8;
  let ihdr = null;
  let plte = null;
  let trns = null;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.slice(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      ihdr = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        compression: data[10],
        filter: data[11],
        interlace: data[12],
      };
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (!ihdr) throw new Error('PNG missing IHDR');
  if (!idat.length) throw new Error('PNG missing IDAT');
  if (ihdr.bitDepth !== 8) throw new Error('unsupported bit depth ' + ihdr.bitDepth + ' (only 8-bit)');
  if (ihdr.interlace !== 0) throw new Error('interlaced PNG not supported');
  const ch = CHANNELS[ihdr.colorType];
  if (!ch) throw new Error('unsupported colour type ' + ihdr.colorType);

  const { width, height, colorType } = ihdr;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * ch;
  const need = (stride + 1) * height;
  if (raw.length < need) throw new Error('IDAT too short: ' + raw.length + ' < ' + need);

  // Filter reconstruction (0..4) in place into `out`.
  const out = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const f = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    switch (f) {
      case 0:
        line.copy(cur);
        break;
      case 1:
        for (let i = 0; i < stride; i++) cur[i] = (line[i] + (i >= ch ? cur[i - ch] : 0)) & 0xff;
        break;
      case 2:
        for (let i = 0; i < stride; i++) cur[i] = (line[i] + prev[i]) & 0xff;
        break;
      case 3:
        for (let i = 0; i < stride; i++) {
          const a = i >= ch ? cur[i - ch] : 0;
          cur[i] = (line[i] + ((a + prev[i]) >> 1)) & 0xff;
        }
        break;
      case 4:
        for (let i = 0; i < stride; i++) {
          const a = i >= ch ? cur[i - ch] : 0;
          const b = prev[i];
          const c = i >= ch ? prev[i - ch] : 0;
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          cur[i] = (line[i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
        }
        break;
      default:
        throw new Error('bad filter type ' + f + ' on row ' + y);
    }
    prev = cur;
  }

  const n = width * height;
  const pixels = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    let r, g, b;
    let a = 255;
    if (colorType === 0) {
      r = g = b = out[i];
    } else if (colorType === 4) {
      r = g = b = out[i * 2];
      a = out[i * 2 + 1];
    } else if (colorType === 2) {
      r = out[i * 3];
      g = out[i * 3 + 1];
      b = out[i * 3 + 2];
    } else if (colorType === 6) {
      r = out[i * 4];
      g = out[i * 4 + 1];
      b = out[i * 4 + 2];
      a = out[i * 4 + 3];
    } else {
      if (!plte) throw new Error('palette PNG without PLTE');
      const idx = out[i];
      r = plte[idx * 3];
      g = plte[idx * 3 + 1];
      b = plte[idx * 3 + 2];
      if (trns && idx < trns.length) a = trns[idx];
    }
    pixels[i * 4] = r;
    pixels[i * 4 + 1] = g;
    pixels[i * 4 + 2] = b;
    pixels[i * 4 + 3] = a;
  }
  return { ...ihdr, channels: ch, pixels };
}

function loadPng(file) {
  return { file, ...decodePng(fs.readFileSync(file)) };
}

/* ------------------------------------------------------------------ palette */

const PARAMS = {
  maxChroma: 8,
  lumMin: 160,
  lumMax: 190,
  minSize: 12,
  ringDilate: 2,
  minRingSkin: 0.6,
  minAlpha: 128,
  // soft-edge (un-blend) recovery of the airbrushed rim
  blendPad: 18,
  minBlend: 0.15,
  maxBlend: 1.06,
  blendResidual: 10,
  blendMinSurfaceDist: 10,
};

/** surface-colour predicates: the thing the blob is sitting on */
const SURFACE = {
  // measured fit for this artwork (pink skin + deeper blush)
  warm: (r, g, b) => r >= 175 && r - b >= 20,
  // literal wording of the task; self-contradictory w.r.t. rgb(245,215,213)
  literal: (r, g, b) => r > 200 && r - g > 15 && g - b > 10,
};

function median(values) {
  if (!values.length) return null;
  const s = values.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/* ---------------------------------------------------------------- detection */

const isGreyCore = (r, g, b, P) => {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx - mn > P.maxChroma) return false;
  const l = (r + g + b) / 3;
  return l >= P.lumMin && l <= P.lumMax;
};

/**
 * Inverse-distance estimate of the clean surface colour around a blob, built
 * from the opaque surface pixels of its ring. Used both to decide which soft
 * pixels belong to the smudge (un-blend) and to seed the inpainting fill.
 * @returns {(x:number, y:number) => [number,number,number]}
 */
function makeSurfaceEstimator(img, ringPx) {
  const { pixels: p, width: W } = img;
  const m = ringPx.length;
  const xs = new Int32Array(m);
  const ys = new Int32Array(m);
  const rs = new Float64Array(m);
  const gs = new Float64Array(m);
  const bs = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const q = ringPx[i];
    const x = q % W;
    xs[i] = x;
    ys[i] = (q - x) / W;
    rs[i] = p[q * 4];
    gs[i] = p[q * 4 + 1];
    bs[i] = p[q * 4 + 2];
  }
  return (x, y) => {
    if (!m) return [0, 0, 0];
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sw = 0;
    for (let i = 0; i < m; i++) {
      const dx = x - xs[i];
      const dy = y - ys[i];
      const w = 1 / (dx * dx + dy * dy + 4);
      sr += rs[i] * w;
      sg += gs[i] * w;
      sb += bs[i] * w;
      sw += w;
    }
    return [sr / sw, sg / sw, sb / sw];
  };
}

/**
 * @param {object} img  {width,height,pixels(RGBA)}
 * @param {object} opts {skin:'warm'|'literal', ...PARAMS overrides}
 * @returns {{blocks:Array, accepted:Array, params:object, skinMode:string}}
 */
function detectDirtyBlocks(img, opts) {
  const o = opts || {};
  const P = Object.assign({}, PARAMS, o);
  const skinMode = o.skin || 'warm';
  const surface = SURFACE[skinMode];
  if (!surface) throw new Error('unknown skin mode ' + skinMode);
  const { width: W, height: H, pixels: p } = img;
  const n = W * H;

  // 1. grey core mask
  const core = new Uint8Array(n);
  let greyPixels = 0;
  for (let i = 0; i < n; i++) {
    if (p[i * 4 + 3] < P.minAlpha) continue;
    if (isGreyCore(p[i * 4], p[i * 4 + 1], p[i * 4 + 2], P)) {
      core[i] = 1;
      greyPixels++;
    }
  }

  // 2. 4-connected components
  const label = new Int32Array(n).fill(-1);
  const runs = [];
  const stack = [];
  for (let s = 0; s < n; s++) {
    if (!core[s] || label[s] !== -1) continue;
    const id = runs.length;
    const px = [];
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const q = stack.pop();
      px.push(q);
      const x = q % W;
      const y = (q - x) / W;
      if (x > 0) { const t = q - 1; if (core[t] && label[t] === -1) { label[t] = id; stack.push(t); } }
      if (x < W - 1) { const t = q + 1; if (core[t] && label[t] === -1) { label[t] = id; stack.push(t); } }
      if (y > 0) { const t = q - W; if (core[t] && label[t] === -1) { label[t] = id; stack.push(t); } }
      if (y < H - 1) { const t = q + W; if (core[t] && label[t] === -1) { label[t] = id; stack.push(t); } }
    }
    runs.push({ id, px });
  }

  // 3. per candidate: surface model -> un-blend expansion -> ring test
  const blocks = [];
  const accepted = [];

  const ringOf = (set, R) => {
    const ring = new Set();
    for (const q of set) {
      const x = q % W;
      const y = (q - x) / W;
      const x0 = Math.max(0, x - R);
      const x1 = Math.min(W - 1, x + R);
      const y0 = Math.max(0, y - R);
      const y1 = Math.min(H - 1, y + R);
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          const t = yy * W + xx;
          if (!set.has(t)) ring.add(t);
        }
      }
    }
    return ring;
  };

  const ringSurfaceOf = (ring) => {
    const surfacePx = [];
    let opaque = 0;
    for (const t of ring) {
      if (p[t * 4 + 3] < P.minAlpha) continue;
      opaque++;
      if (surface(p[t * 4], p[t * 4 + 1], p[t * 4 + 2])) surfacePx.push(t);
    }
    return { surfacePx, opaque, total: ring.size };
  };

  const bboxOf = (set) => {
    let minX = W;
    let minY = H;
    let maxX = -1;
    let maxY = -1;
    for (const q of set) {
      const x = q % W;
      const y = (q - x) / W;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  };

  for (const run of runs) {
    if (run.px.length < P.minSize) continue;
    const coreSet = new Set(run.px);

    // 3a. what the blob sits on: surface pixels in the ring of the neutral core
    const coreRingStats = ringSurfaceOf(ringOf(coreSet, P.ringDilate + 1));
    const surfaceAt = makeSurfaceEstimator(img, coreRingStats.surfacePx);

    // pure dirt colour = per-channel median of the neutral core
    const G0 = [
      median(run.px.map((q) => p[q * 4])),
      median(run.px.map((q) => p[q * 4 + 1])),
      median(run.px.map((q) => p[q * 4 + 2])),
    ];

    // 3b. un-blend expansion. A pixel that is (1-a)*surface + a*dirt, a >= 0.15,
    //     is part of the same smudge even when its absolute chroma is too high to
    //     be a "grey core" pixel. This is what recovers the airbrushed soft edge.
    const mask = new Set(coreSet);
    if (coreRingStats.surfacePx.length >= 8) {
      const bb0 = bboxOf(coreSet);
      const pad = P.blendPad;
      const lim = {
        x0: Math.max(0, bb0.x - pad),
        y0: Math.max(0, bb0.y - pad),
        x1: Math.min(W - 1, bb0.x + bb0.w - 1 + pad),
        y1: Math.min(H - 1, bb0.y + bb0.h - 1 + pad),
      };
      const queue = run.px.slice();
      while (queue.length) {
        const q = queue.pop();
        const x = q % W;
        const y = (q - x) / W;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < lim.x0 || xx > lim.x1 || yy < lim.y0 || yy > lim.y1) continue;
            const t = yy * W + xx;
            if (mask.has(t)) continue;
            if (p[t * 4 + 3] < P.minAlpha) continue;
            const v0 = p[t * 4];
            const v1 = p[t * 4 + 1];
            const v2 = p[t * 4 + 2];
            const S = surfaceAt(xx, yy);
            const d0 = G0[0] - S[0];
            const d1 = G0[1] - S[1];
            const d2 = G0[2] - S[2];
            const dd = d0 * d0 + d1 * d1 + d2 * d2;
            if (dd < P.blendMinSurfaceDist * P.blendMinSurfaceDist) continue;
            const a = ((v0 - S[0]) * d0 + (v1 - S[1]) * d1 + (v2 - S[2]) * d2) / dd;
            if (a < P.minBlend || a > P.maxBlend) continue;
            const res = Math.hypot(v0 - (S[0] + a * d0), v1 - (S[1] + a * d1), v2 - (S[2] + a * d2));
            if (res > P.blendResidual) continue;
            mask.add(t);
            queue.push(t);
          }
        }
      }
    }

    // 3c. ring test on the expanded block
    const ringArr = Array.from(ringOf(mask, P.ringDilate));
    const ringStats = ringSurfaceOf(new Set(ringArr));
    const ringSurfacePx = ringStats.surfacePx;
    const ratio = ringStats.opaque ? ringSurfacePx.length / ringStats.opaque : 0;

    const blk = {
      corePixels: run.px.length,
      maskPixels: mask.size,
      bbox: bboxOf(mask),
      dirtColor: G0,
      ringPixels: ringArr.length,
      ringOpaque: ringStats.opaque,
      ringSurface: ringSurfacePx.length,
      ringSurfaceRatio: Number(ratio.toFixed(4)),
      accepted: ratio >= P.minRingSkin,
      mask,
      ringSurfacePx,
      surfaceAt,
    };
    blocks.push(blk);
    if (blk.accepted) accepted.push(blk);
  }

  blocks.sort((a, b) => b.corePixels - a.corePixels);
  accepted.sort((a, b) => b.corePixels - a.corePixels);
  return { blocks, accepted, greyPixels, params: P, skinMode };
}

/** union mask of accepted blocks -> Uint8Array(n) */
function maskFromBlocks(blocks, n) {
  const m = new Uint8Array(n);
  for (const b of blocks) for (const q of b.mask) m[q] = 1;
  let count = 0;
  for (let i = 0; i < n; i++) if (m[i]) count++;
  return { mask: m, count };
}

/* --------------------------------------------------------------------- CLI */

function listPngs(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.png'))
    .sort()
    .map((f) => path.join(dir, f));
}

const pad = (s, w) => {
  s = String(s);
  let n = 0;
  for (const c of s) n += c.charCodeAt(0) > 255 ? 2 : 1;
  return s + ' '.repeat(Math.max(1, w - n));
};

function scan(dir, opts) {
  const files = listPngs(dir);
  const report = {
    dir,
    generatedAt: new Date().toISOString(),
    skinMode: (opts && opts.skin) || 'warm',
    params: Object.assign({}, PARAMS),
    files: [],
  };
  let totBlocks = 0;
  let totPx = 0;
  for (const f of files) {
    const img = loadPng(f);
    const res = detectDirtyBlocks(img, opts);
    const blocks = res.accepted.map((b) => ({
      corePixels: b.corePixels,
      maskPixels: b.maskPixels,
      bbox: b.bbox,
      ringSurfaceRatio: b.ringSurfaceRatio,
      ringOpaque: b.ringOpaque,
    }));
    const px = blocks.reduce((s, b) => s + b.maskPixels, 0);
    totBlocks += blocks.length;
    totPx += px;
    report.files.push({
      file: path.basename(f),
      path: f,
      width: img.width,
      height: img.height,
      colorType: img.colorType,
      bitDepth: img.bitDepth,
      dirtyBlocks: blocks.length,
      dirtyPixels: px,
      blocks,
      candidateRuns: res.blocks.length,
      greyPixels: res.greyPixels,
    });
  }
  report.totals = { files: files.length, dirtyBlocks: totBlocks, dirtyPixels: totPx };
  return report;
}

function printReport(report) {
  const flags = Object.keys(SURFACE);
  console.log('grey dirt detection — ' + report.dir);
  console.log(
    'core: max-min<=' + PARAMS.maxChroma + ', lum ' + PARAMS.lumMin + '..' + PARAMS.lumMax +
      ', 4-conn >=' + PARAMS.minSize + 'px, ring(' + PARAMS.ringDilate + 'px) surface >=' + PARAMS.minRingSkin * 100 + '%'
  );
  console.log('surface predicate: ' + report.skinMode + '  [' + flags.join(' | ') + ']');
  console.log('');
  console.log(
    pad('file', 24) + pad('size', 12) + pad('ct', 4) + pad('blocks', 8) + pad('dirtPx', 8) + pad('cands', 7) + 'greyPx'
  );
  console.log('-'.repeat(76));
  for (const r of report.files) {
    console.log(
      pad(r.file, 24) + pad(r.width + 'x' + r.height, 12) + pad(r.colorType, 4) +
        pad(r.dirtyBlocks, 8) + pad(r.dirtyPixels, 8) + pad(r.candidateRuns, 7) + r.greyPixels
    );
  }
  console.log('-'.repeat(76));
  console.log(pad('TOTAL  (' + report.totals.files + ' files)', 24) + pad('', 16) + pad(report.totals.dirtyBlocks, 8) + report.totals.dirtyPixels);
}

function main(argv) {
  const args = argv.slice(2);
  let dir = 'C:\\Users\\Administrator\\.dsh\\dsh-pet\\pet\\鲨猪-memes';
  let jsonOut = null;
  let quiet = false;
  let skin = 'warm';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json') jsonOut = args[++i];
    else if (args[i] === '--quiet') quiet = true;
    else if (args[i] === '--skin') skin = args[++i];
    else dir = args[i];
  }
  const report = scan(dir, { skin });
  if (jsonOut) {
    fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
    fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2));
  }
  if (!quiet) {
    printReport(report);
    if (skin === 'literal') {
      console.log('\nNOTE: literal skin predicate R>200 && R-G>15 && G-B>10 cannot match the');
      console.log('      measured skin rgb(245,215,213) (G-B = 2), so 0 blocks are found.');
      console.log('      Default mode is --skin warm (R>=175 && R-B>=20).');
    }
    if (jsonOut) console.log('\nJSON -> ' + jsonOut);
  }
  return report;
}

module.exports = {
  decodePng,
  loadPng,
  detectDirtyBlocks,
  maskFromBlocks,
  makeSurfaceEstimator,
  median,
  listPngs,
  scan,
  SURFACE,
  PARAMS,
  PNG_SIG,
  CHANNELS,
};

if (require.main === module) main(process.argv);
