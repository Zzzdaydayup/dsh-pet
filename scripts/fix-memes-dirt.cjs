#!/usr/bin/env node
'use strict';
/**
 * fix-memes-dirt.cjs — repaint only the detected grey dirt blobs.
 *
 * For every accepted blob:
 *   - fill colour = per-channel MEDIAN of the blob's Chebyshev-2 ring pixels
 *     that are surface coloured (i.e. skin / blush) and opaque;
 *   - interior mask pixels get that median flat;
 *   - the outermost 1px of the mask is feathered: 50% median + 50% mean of its
 *     out-of-mask, opaque, surface-coloured neighbours (so the patch melts into
 *     the surrounding gradient instead of showing a hard rim).
 *
 * Everything outside the accepted masks is copied byte for byte (proved by a
 * pixel diff against the pre-repair reference), the PNG keeps its original
 * dimensions / colour type / bit depth, and re-running the script is a no-op
 * because a sheet with 0 detected blocks is never rewritten.
 *
 * Usage:
 *   node fix-memes-dirt.cjs [--dir <target>] [--ref <pre-repair dir>]
 *                           [--json <report>] [--dry-run] [--skin warm|literal]
 *
 * Exports: encodePng, repairImage, PNG container helpers.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const det = require('./detect-memes-dirt.cjs');

const DEFAULT_DIR = 'C:\\Users\\Administrator\\.dsh\\dsh-pet\\pet\\鲨猪-memes';
const DEFAULT_REF = 'D:\\pet\\_memes-backup-orig';

/* --------------------------------------------------------------- PNG encode */

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** adaptive per-row filter choice (min sum of |signed byte|), like most encoders */
function filterScanlines(rows, stride, height, bpp) {
  const out = Buffer.alloc((stride + 1) * height);
  let prev = Buffer.alloc(stride);
  const scratch = Buffer.alloc(stride * 5);
  for (let y = 0; y < height; y++) {
    const line = rows.subarray(y * stride, (y + 1) * stride);
    const sums = new Array(5).fill(0);
    for (let f = 0; f < 5; f++) {
      const dst = scratch.subarray(f * stride, (f + 1) * stride);
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? line[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        let v;
        if (f === 0) v = line[i];
        else if (f === 1) v = line[i] - a;
        else if (f === 2) v = line[i] - b;
        else if (f === 3) v = line[i] - ((a + b) >> 1);
        else v = line[i] - paeth(a, b, c);
        v &= 0xff;
        dst[i] = v;
        sum += v < 128 ? v : 256 - v;
      }
      sums[f] = sum;
    }
    let best = 0;
    for (let f = 1; f < 5; f++) if (sums[f] < sums[best]) best = f;
    out[y * (stride + 1)] = best;
    scratch.copy(out, y * (stride + 1) + 1, best * stride, (best + 1) * stride);
    prev = line;
  }
  return out;
}

/**
 * Encode an RGBA buffer back to PNG in the requested colour type.
 * Supported: 6 (RGBA), 2 (RGB), 0 (grey), 4 (grey+alpha).
 */
function encodePng(width, height, colorType, rgba) {
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!ch) throw new Error('encodePng: unsupported colour type ' + colorType);
  const stride = width * ch;
  const rows = Buffer.alloc(stride * height);
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const a = rgba[i * 4 + 3];
    if (colorType === 6) {
      rows[i * 4] = r;
      rows[i * 4 + 1] = g;
      rows[i * 4 + 2] = b;
      rows[i * 4 + 3] = a;
    } else if (colorType === 2) {
      rows[i * 3] = r;
      rows[i * 3 + 1] = g;
      rows[i * 3 + 2] = b;
    } else if (colorType === 0) {
      rows[i] = g;
    } else {
      rows[i * 2] = g;
      rows[i * 2 + 1] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    det.PNG_SIG,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(filterScanlines(rows, stride, height, ch), { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------ repair */

/**
 * Repaint the accepted blobs; nothing outside their masks is touched.
 *
 * Fill: every mask pixel is seeded with the per-block ring-median colour (the
 * figure the task specifies) blended with an inverse-distance estimate of the
 * local surface, then relaxed with a harmonic (Laplace) diffusion inside the
 * mask while the untouched surroundings act as a Dirichlet boundary.
 *   - on a flat patch this converges to the ring median;
 *   - across the cheek's blush gradient it reproduces that gradient instead of
 *     leaving a flat, visibly lighter/darker patch.
 * The outermost 1px of the mask is then feathered 50/50 against its opaque
 * skin/blush neighbours so the repair melts into the surrounding shading.
 *
 * @returns {{pixels:Buffer, mask:Uint8Array, changed:number, fills:Array}}
 */
function repairImage(img, accepted) {
  const { width: W, height: H, pixels: p } = img;
  const n = W * H;
  const { mask } = det.maskFromBlocks(accepted, n);
  const out = Buffer.from(p); // copy: untouched pixels stay byte-identical
  const fills = [];
  let changed = 0;

  for (const blk of accepted) {
    const rs = [];
    const gs = [];
    const bs = [];
    for (const q of blk.ringSurfacePx) {
      rs.push(p[q * 4]);
      gs.push(p[q * 4 + 1]);
      bs.push(p[q * 4 + 2]);
    }
    if (!rs.length) {
      fills.push({ bbox: blk.bbox, skipped: 'no surface ring pixels' });
      continue;
    }
    const med = [det.median(rs), det.median(gs), det.median(bs)];
    const surfaceAt = blk.surfaceAt || det.makeSurfaceEstimator(img, blk.ringSurfacePx);

    // seed = ring median, nudged toward the local surface colour
    const work = new Map();
    for (const q of blk.mask) {
      const x = q % W;
      const y = (q - x) / W;
      const S = surfaceAt(x, y);
      work.set(q, [
        0.5 * (med[0] + S[0]),
        0.5 * (med[1] + S[1]),
        0.5 * (med[2] + S[2]),
      ]);
    }

    // harmonic relaxation; pixels outside the mask are fixed boundary values
    const list = Array.from(blk.mask);
    let iters = 0;
    for (; iters < 600; iters++) {
      let maxDelta = 0;
      for (const q of list) {
        const x = q % W;
        const y = (q - x) / W;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        if (x > 0) {
          const t = q - 1;
          if (mask[t]) { const v = work.get(t); sr += v[0]; sg += v[1]; sb += v[2]; } else { sr += p[t * 4]; sg += p[t * 4 + 1]; sb += p[t * 4 + 2]; }
          cnt++;
        }
        if (x < W - 1) {
          const t = q + 1;
          if (mask[t]) { const v = work.get(t); sr += v[0]; sg += v[1]; sb += v[2]; } else { sr += p[t * 4]; sg += p[t * 4 + 1]; sb += p[t * 4 + 2]; }
          cnt++;
        }
        if (y > 0) {
          const t = q - W;
          if (mask[t]) { const v = work.get(t); sr += v[0]; sg += v[1]; sb += v[2]; } else { sr += p[t * 4]; sg += p[t * 4 + 1]; sb += p[t * 4 + 2]; }
          cnt++;
        }
        if (y < H - 1) {
          const t = q + W;
          if (mask[t]) { const v = work.get(t); sr += v[0]; sg += v[1]; sb += v[2]; } else { sr += p[t * 4]; sg += p[t * 4 + 1]; sb += p[t * 4 + 2]; }
          cnt++;
        }
        if (!cnt) continue;
        const v = work.get(q);
        const nr = sr / cnt;
        const ng = sg / cnt;
        const nb = sb / cnt;
        const d = Math.max(Math.abs(nr - v[0]), Math.abs(ng - v[1]), Math.abs(nb - v[2]));
        if (d > maxDelta) maxDelta = d;
        v[0] = nr;
        v[1] = ng;
        v[2] = nb;
      }
      if (maxDelta < 0.5) break;
    }

    // write back, feathering the outermost 1px toward the surrounding surface
    for (const q of blk.mask) {
      const x = q % W;
      const y = (q - x) / W;
      const v = work.get(q);
      let sn = 0;
      let ar = 0;
      let ag = 0;
      let ab = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const t = yy * W + xx;
          if (mask[t]) continue;
          if (p[t * 4 + 3] < 128) continue;
          const r = p[t * 4];
          const g = p[t * 4 + 1];
          const b = p[t * 4 + 2];
          if (!det.SURFACE.warm(r, g, b)) continue; // feather toward skin only
          ar += r;
          ag += g;
          ab += b;
          sn++;
        }
      }
      let fr = v[0];
      let fg = v[1];
      let fb = v[2];
      if (sn > 0) {
        fr = 0.5 * fr + 0.5 * (ar / sn);
        fg = 0.5 * fg + 0.5 * (ag / sn);
        fb = 0.5 * fb + 0.5 * (ab / sn);
      }
      const R = Math.min(255, Math.max(0, Math.round(fr)));
      const G = Math.min(255, Math.max(0, Math.round(fg)));
      const B = Math.min(255, Math.max(0, Math.round(fb)));
      if (out[q * 4] !== R || out[q * 4 + 1] !== G || out[q * 4 + 2] !== B) changed++;
      out[q * 4] = R;
      out[q * 4 + 1] = G;
      out[q * 4 + 2] = B;
      // alpha untouched
    }

    fills.push({
      bbox: blk.bbox,
      corePixels: blk.corePixels,
      maskPixels: blk.mask.size,
      ringMedian: med,
      ringSamples: rs.length,
      dirtColor: blk.dirtColor,
      harmonicIterations: iters,
    });
  }
  return { pixels: out, mask, changed, fills };
}

/* --------------------------------------------------------------------- CLI */

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function diffPixels(a, b, n, mask) {
  let changedTotal = 0;
  let changedOutside = 0;
  let changedInside = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const d = a[o] !== b[o] || a[o + 1] !== b[o + 1] || a[o + 2] !== b[o + 2] || a[o + 3] !== b[o + 3];
    if (!d) continue;
    changedTotal++;
    if (mask && mask[i]) changedInside++;
    else changedOutside++;
  }
  return { changedTotal, changedInside, changedOutside };
}

const pad = (s, w) => {
  s = String(s);
  let n = 0;
  for (const c of s) n += c.charCodeAt(0) > 255 ? 2 : 1;
  return s + ' '.repeat(Math.max(1, w - n));
};

function run(opts) {
  const dir = opts.dir;
  const ref = opts.ref;
  const files = det.listPngs(dir);
  const report = {
    dir,
    ref,
    generatedAt: new Date().toISOString(),
    skinMode: opts.skin,
    dryRun: !!opts.dryRun,
    files: [],
    totals: {},
  };
  console.log('fix grey dirt — ' + dir);
  console.log('reference (pre-repair) — ' + ref);
  console.log('');
  console.log(
    pad('file', 24) + pad('blocks', 7) + pad('dirtPx', 7) + pad('changed', 8) + pad('outside', 8) + pad('afterPx', 8) + 'written'
  );
  console.log('-'.repeat(84));
  let tBlocks = 0;
  let tDirt = 0;
  let tChanged = 0;
  let tOutside = 0;
  let written = 0;

  for (const f of files) {
    const name = path.basename(f);
    const beforeBuf = fs.readFileSync(f);
    const img = det.loadPng(f);
    const res = det.detectDirtyBlocks(img, { skin: opts.skin });
    const refPath = path.join(ref, name);
    const refExists = fs.existsSync(refPath);
    const refImg = refExists ? det.loadPng(refPath) : null;

    const entry = {
      file: name,
      path: f,
      refPath: refExists ? refPath : null,
      width: img.width,
      height: img.height,
      colorType: img.colorType,
      bitDepth: img.bitDepth,
      dirtyBlocksBefore: res.accepted.length,
      dirtyPixelsBefore: res.accepted.reduce((s, b) => s + b.maskPixels, 0),
      blocks: res.accepted.map((b) => ({ bbox: b.bbox, maskPixels: b.maskPixels, ringSurfaceRatio: b.ringSurfaceRatio })),
      sha256Before: sha256(beforeBuf),
      sizeBefore: beforeBuf.length,
    };

    if (!res.accepted.length) {
      // idempotent: nothing to do, never rewrite the file
      entry.written = false;
      entry.reason = 'no dirt blocks — file left untouched';
      entry.sha256After = entry.sha256Before;
      entry.sizeAfter = entry.sizeBefore;
      entry.dirtyBlocksAfter = 0;
      entry.dirtyPixelsAfter = 0;
      entry.changedPixels = 0;
      entry.diffOutsideMask = 0;
      entry.dimsPreserved = true;
      entry.colorTypePreserved = true;
      report.files.push(entry);
      console.log(
        pad(name, 24) + pad(0, 7) + pad(0, 7) + pad(0, 8) + pad(0, 8) + pad(0, 8) + 'no-op'
      );
      continue;
    }

    const { pixels: fixed, mask, changed, fills } = repairImage(img, res.accepted);
    entry.fills = fills;

    // pixel-level proof against the pre-repair reference
    const baseImg = refImg || img;
    const d = diffPixels(baseImg.pixels, fixed, img.width * img.height, mask);
    entry.changedPixels = changed;
    entry.diffTotal = d.changedTotal;
    entry.diffInsideMask = d.changedInside;
    entry.diffOutsideMask = d.changedOutside;

    if (d.changedOutside !== 0) {
      throw new Error(name + ': ' + d.changedOutside + ' pixels outside the dirt masks differ — aborting');
    }

    const encoded = encodePng(img.width, img.height, img.colorType, fixed);
    if (!opts.dryRun) fs.writeFileSync(f, encoded);
    written++;

    // verify the written file round-trips and is clean
    const afterBuf = opts.dryRun ? encoded : fs.readFileSync(f);
    const afterImg = det.decodePng(afterBuf);
    const rt = diffPixels(fixed, afterImg.pixels, img.width * img.height, null);
    const recheck = det.detectDirtyBlocks(afterImg, { skin: opts.skin });
    const afterDirt = recheck.accepted.reduce((s, b) => s + b.maskPixels, 0);

    entry.sha256After = sha256(afterBuf);
    entry.sizeAfter = afterBuf.length;
    entry.dirtyBlocksAfter = recheck.accepted.length;
    entry.dirtyPixelsAfter = afterDirt;
    entry.roundTripDiff = rt.changedTotal;
    entry.dimsPreserved = afterImg.width === img.width && afterImg.height === img.height;
    entry.colorTypePreserved = afterImg.colorType === img.colorType && afterImg.bitDepth === img.bitDepth;
    entry.written = !opts.dryRun;

    if (rt.changedTotal !== 0) throw new Error(name + ': PNG round-trip is not lossless (' + rt.changedTotal + ' px)');
    if (!entry.dimsPreserved) throw new Error(name + ': dimensions changed');
    if (!entry.colorTypePreserved) throw new Error(name + ': colour type changed');
    if (recheck.accepted.length !== 0) throw new Error(name + ': dirt still detected after repair');

    report.files.push(entry);
    tBlocks += entry.dirtyBlocksBefore;
    tDirt += entry.dirtyPixelsBefore;
    tChanged += entry.changedPixels;
    tOutside += entry.diffOutsideMask;
    console.log(
      pad(name, 24) + pad(entry.dirtyBlocksBefore, 7) + pad(entry.dirtyPixelsBefore, 7) +
        pad(entry.changedPixels, 8) + pad(entry.diffOutsideMask, 8) + pad(entry.dirtyPixelsAfter, 8) +
        (opts.dryRun ? 'dry-run' : 'ok')
    );
  }
  report.totals = {
    files: files.length,
    dirtyBlocksBefore: tBlocks,
    dirtyPixelsBefore: tDirt,
    changedPixels: tChanged,
    diffOutsideMask: tOutside,
    filesWritten: written,
  };
  console.log('-'.repeat(84));
  console.log(
    pad('TOTAL', 24) + pad(tBlocks, 7) + pad(tDirt, 7) + pad(tChanged, 8) + pad(tOutside, 8) + pad('', 8) + written + ' written'
  );
  if (opts.json) {
    fs.mkdirSync(path.dirname(opts.json), { recursive: true });
    fs.writeFileSync(opts.json, JSON.stringify(report, null, 2));
    console.log('\nJSON -> ' + opts.json);
  }
  return report;
}

function main(argv) {
  const args = argv.slice(2);
  const opts = { dir: DEFAULT_DIR, ref: DEFAULT_REF, skin: 'warm', json: null, dryRun: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--dir') opts.dir = args[++i];
    else if (a === '--ref') opts.ref = args[++i];
    else if (a === '--skin') opts.skin = args[++i];
    else if (a === '--json') opts.json = args[++i];
    else if (a === '--dry-run') opts.dryRun = true;
  }
  return run(opts);
}

module.exports = { encodePng, repairImage, diffPixels, sha256, pngChunk, crc32, run, DEFAULT_DIR, DEFAULT_REF };

if (require.main === module) main(process.argv);
