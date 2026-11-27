#!/usr/bin/env node
/**
 * build-client.mjs —— 由 lib/client/parts/*.js 拼出 lib/client.js
 *
 * 为什么要有这一步：
 *   DSH 运行时只加载 lib/client.js 一个文件（宿主只认 package.json 的 exports["./client"]），
 *   而且本仓库没有构建工具链（package.json 无 scripts、无 bundler）。
 *   所以「把 3.2k 行的 client.js 按职责拆开」只能做成“源码在 parts/、产物在 client.js”：
 *   parts 是**片段**（不是 ESM 模块，不能被 import），按文件名序**逐字节**拼接，
 *   拼出来的 client.js 必须是可运行的那一份。
 *
 * 用法：
 *   node scripts/build-client.mjs            # 生成 lib/client.js
 *   node scripts/build-client.mjs --check    # 只校验「产物 == 由 parts 生成的结果」，不一致就 exit 1
 *                                            # precommit 用它防止手改产物造成漂移
 *
 * 硬约束：
 *   1) parts 的顺序 = 文件名字典序，必须用两位数字前缀（00-、10-、20-…）。
 *   2) 拼接是纯文本相加，不加分隔符、不加生成头 —— 这样产物的字节完全由 parts 决定，
 *      可以拿 git 里手写版的 client.js 做逐字节比较（搬迁过程中每步都这么验）。
 *   3) 产物必须能被当作**脚本**解析（不是 ESM：client.js 是 IIFE，没有 import/export），
 *      用 vm.Script 编译一遍，语法错在这里就拦住，不留给 deploy。
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const partsDir = join(root, 'lib', 'client', 'parts');
const outFile = join(root, 'lib', 'client.js');
const checkOnly = process.argv.includes('--check');

function fail(msg) {
  console.error('[build-client] ✗ ' + msg);
  process.exit(1);
}

let names;
try {
  names = readdirSync(partsDir).filter((n) => n.endsWith('.js')).sort();
} catch (err) {
  fail('读不到 parts 目录：' + partsDir + '（' + err.message + '）');
}
if (!names.length) fail('parts 目录里没有任何 .js');

const parts = names.map((name) => {
  const file = join(partsDir, name);
  const text = readFileSync(file, 'utf8');
  if (text.charCodeAt(0) === 0xfeff) fail(name + ' 带 UTF-8 BOM；parts 一律不要 BOM（会拼进产物里）');
  return { name, text, lines: text.split('\n').length - 1 };
});

const src = parts.map((p) => p.text).join('');

// 产物必须是合法**脚本**（IIFE，非 ESM）。语法错在这里爆，别等到 deploy 的 node --check。
try {
  new vm.Script(src, { filename: 'lib/client.js' });
} catch (err) {
  const where = err.stack ? String(err.stack).split('\n').slice(0, 6).join('\n') : String(err);
  fail('拼出来的产物语法不合法：\n' + where);
}

if (checkOnly) {
  let cur = '';
  try {
    cur = readFileSync(outFile, 'utf8');
  } catch {
    fail('产物不存在：' + outFile);
  }
  if (cur !== src) {
    const a = cur.split('\n');
    const b = src.split('\n');
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
    fail(
      'lib/client.js 与 parts 生成的结果不一致（第 ' + (i + 1) + ' 行起不同）。\n' +
        '        产物该由 parts 生成，别手改产物：跑 node scripts/build-client.mjs',
    );
  }
  console.log('[build-client] ✓ 产物与 parts 一致（' + parts.length + ' 个片段，' + src.split('\n').length + ' 行）');
  process.exit(0);
}

writeFileSync(outFile, src);
console.log('[build-client] ✓ 已生成 lib/client.js ← ' + parts.length + ' 个片段');
for (const p of parts) console.log('    ' + p.name.padEnd(24) + String(p.lines).padStart(6) + ' 行');
console.log('    ' + '合计'.padEnd(22) + String(src.split('\n').length).padStart(6) + ' 行');
