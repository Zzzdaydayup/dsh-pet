#!/usr/bin/env node
/**
 * 生成「昏迷」10 秒母片（固定机位，禁止推拉摇移），供 make-faint-clips.ps1 切成三段。
 *
 * 用法：
 *   $env:ARK_API_KEY = "你的 key"
 *   node scripts/gen-faint-clip.mjs
 *   可选：--model doubao-seedance-2-0-fast-260128   （更便宜）
 *         --out D:\pet\来料\faint-10s.mp4
 *
 * 依赖：Node 22+（自带 fetch）。不装任何 SDK。
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'https://ark.cn-beijing.volces.com/api/v3';
const KEY = process.env.ARK_API_KEY;
const args = process.argv.slice(2);
const argOf = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};

const MODEL = argOf('--model', 'doubao-seedance-2-0-260128');
const OUT = argOf('--out', 'D:\\pet\\来料\\faint-10s.mp4');

const PROMPT = [
  '一只戴着灰色鲨鱼帽的粉色小胖猪，侧躺在地上昏迷不醒，双眼紧闭、四肢松软摊开，只有肚子随呼吸非常轻微地起伏；',
  '镜头完全固定，不推近、不拉远、不平移、不摇移；',
  '小猪在画面中的大小从头到尾保持完全一致，不要放大也不要缩小；',
  '全身完整入画、水平居中，猪身占画面高度约三分之二；',
  '纯浅色干净背景，无文字、无水印、无其他物体；',
  '卡通软萌风格，粉色皮肤、灰色鲨鱼帽和白色锯齿边缘清晰可见。',
].join('');

if (!KEY) {
  console.error('[x] 缺少 ARK_API_KEY。先在同一个终端里执行：');
  console.error('      $env:ARK_API_KEY = "你的 key"');
  console.error('    然后重跑本脚本。');
  process.exit(2);
}

const api = async (p, init = {}) => {
  const r = await fetch(BASE + p, {
    ...init,
    headers: {
      authorization: `Bearer ${KEY}`,
      'content-type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 400) }; }
  if (!r.ok) throw new Error(`HTTP ${r.status} ${JSON.stringify(body).slice(0, 400)}`);
  return body;
};

const create = await api('/contents/generations/tasks', {
  method: 'POST',
  body: JSON.stringify({
    model: MODEL,
    content: [{ type: 'text', text: PROMPT }],
    ratio: '16:9',
    duration: 10,
    resolution: '720p',
    watermark: false,
    generate_audio: false,
  }),
});

console.log('task:', create.id, '状态:', create.status || '(pending)');

let result = null;
for (let i = 0; i < 120; i++) {
  await new Promise((r) => setTimeout(r, 10_000));
  const t = await api(`/contents/generations/tasks/${create.id}`);
  process.stdout.write(`  [${(i + 1) * 10}s] ${t.status}\n`);
  if (t.status === 'succeeded') { result = t; break; }
  if (t.status === 'failed') {
    console.error('生成失败:', JSON.stringify(t.error || t).slice(0, 500));
    process.exit(1);
  }
}

const url = result?.content?.video_url || result?.content?.url;
if (!url) {
  console.error('任务成功但没有拿到视频地址:', JSON.stringify(result).slice(0, 500));
  process.exit(1);
}
console.log('视频地址:', url);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const bin = Buffer.from(await (await fetch(url)).arrayBuffer());
fs.writeFileSync(OUT, bin);
console.log(`已保存: ${OUT} (${(bin.length / 1024 / 1024).toFixed(1)} MB)`);
console.log('');
console.log('下一步：');
console.log(`  powershell -File D:\\pet\\dsh-pet-games\\scripts\\make-faint-clips.ps1 -In "${OUT}" -Version 7`);
