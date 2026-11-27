/**
 * 插件模块加载自检（快速门禁，秒级、不碰网络、不碰存档）
 *
 * 为什么需要它：`node --check` 只验语法，验不出"import 写错 / 引用了未定义的标识符"。
 * 2026-11-27 就踩过：一次批量改 import 的正则跨到了别的 import 块，把 node:fs、fileURLToPath、
 * Lifecycle 一起吞了 —— `node --check` 全绿，但插件在 DSH 里根本激活不了（/state 404）。
 * 这个脚本用桩 ctx 真的调一次 `apply()`，把这类错误在部署前打出来。
 *
 * 用法：node test/load-plugin.mjs [入口文件]
 * 退出码：0 通过；1 失败（会打印异常栈）
 */

const entry = process.argv[2] || new URL('../lib/index.js', import.meta.url).pathname;
const target = String(entry).replace(/^\/+/, '').replace(/^([A-Za-z]:)/, '$1');
const url = new URL('file:///' + target.replace(/\\/g, '/'));

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); };

const registered = [];
const ctx = {
  webServer: {
    port: 0,
    register(opts) {
      registered.push(opts);
      return { dispose() {} };
    },
  },
  on() {},
  effect(fn) { try { return fn(); } catch { return () => {}; } },
};

let mod;
try {
  mod = await import(url.href);
} catch (e) {
  console.error('✗ 模块导入失败：' + (e && e.message ? e.message : e));
  console.error(String(e && e.stack || '').split('\n').slice(0, 6).join('\n'));
  process.exit(1);
}

check(typeof mod.apply === 'function', '模块没有导出 apply()');
check(typeof mod.name === 'string' && mod.name.length > 0, '模块没有导出 name');
check(Array.isArray(mod.inject) && mod.inject.includes('webServer'), 'inject 里没有 webServer');

if (!failures.length) {
  try {
    const out = mod.apply(ctx);
    if (out && typeof out.then === 'function') await out;
  } catch (e) {
    console.error('✗ apply() 抛异常：' + (e && e.message ? e.message : e));
    console.error(String(e && e.stack || '').split('\n').slice(0, 8).join('\n'));
    process.exit(1);
  }
  check(registered.length >= 1, 'apply() 没有调用 ctx.webServer.register');
  const paths = registered.map((r) => r && r.path).filter(Boolean);
  check(paths.includes('/sharkpig-games'), '注册的路由前缀不是 /sharkpig-games（实际：' + paths.join(',') + '）');
}

if (failures.length) {
  for (const f of failures) console.error('✗ ' + f);
  process.exit(1);
}

console.log('✓ 模块加载自检通过（apply 可执行，路由前缀 /sharkpig-games）');
// apply() 会起定时器（tick/menu/长轮询），这里直接退出，不要等它们
process.exit(0);
