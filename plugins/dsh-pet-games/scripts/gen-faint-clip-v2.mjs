#!/usr/bin/env node
/**
 * 第 2 版：用「待机」首帧做 reference_image（base64）+ 绿幕 + 2D 卡通提示词，
 * 生成 10 秒固定机位的「昏迷」母片。
 *
 *   $env:ARK_API_KEY=...
 *   node scripts/gen-faint-clip-v2.mjs [--model doubao-seedance-2-5-260628] [--out ...]
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'https://ark.cn-beijing.volces.com/api/v3';
const KEY = process.env.ARK_API_KEY;
const args = process.argv.slice(2);
const argOf = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const MODEL = argOf('--model', 'doubao-seedance-2-5-260628');
const OUT = argOf('--out', 'D:\\pet\\来料\\faint-10s-v2.mp4');
const REF = argOf('--ref', 'D:\\pet\\来料\\idle-frame.png');

const PROMPT = [
  '严格保持参考图片的角色形象与画风：一只戴着灰色鲨鱼帽的粉色小胖猪，2D 平面卡通插画，平涂色块 + 深色描边，赛璐璐上色，扁平无光影，与参考图完全同一画风；',
  '画面中只有这一只猪，侧躺倒在地上昏迷不醒，双眼紧闭、四肢松软摊开，只有肚子随呼吸轻微起伏；',
  '背景为纯绿色 #00FF00 绿幕，纯色均匀，无阴影、无渐变、无地面、无其他物体、无文字；',
  '镜头完全固定不动，不推近、不拉远、不平移、不旋转；猪在画面中的大小从头到尾保持完全一致；',
  '全身完整入画、水平居中；不要写实、不要 3D、不要毛绒材质。',
].join('');

if (!KEY) { console.error('缺少 ARK_API_KEY'); process.exit(2); }
if (!fs.existsSync(REF)) { console.error('缺少参考图: ' + REF); process.exit(2); }

const b64 = fs.readFileSync(REF).toString('base64');
const dataUrl = 'data:image/png;base64,' + b64;
console.log(`参考图: ${REF} (${(b64.length / 1024 / 1.37).toFixed(0)} KB base64)`);

const api = async (p, init = {}) => {
  const r = await fetch(BASE + p, {
    ...init,
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...(init.headers || {}) },
  });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 400) }; }
  if (!r.ok) throw new Error(`HTTP ${r.status} ${JSON.stringify(body).slice(0, 400)}`);
  return body;
};

const create = await api('/contents/generations/tasks', {
  method: 'POST',
  body: JSON.stringify({
    model: MODEL,
    content: [
      { type: 'text', text: PROMPT },
      { type: 'image_url', image_url: { url: dataUrl }, role: 'reference_image' },
    ],
    ratio: '16:9',
    duration: 10,
    resolution: '720p',
    watermark: false,
    generate_audio: false,
  }),
});
console.log('task:', create.id);

let done = null;
for (let i = 0; i < 120; i++) {
  await new Promise((r) => setTimeout(r, 10_000));
  const t = await api(`/contents/generations/tasks/${create.id}`);
  process.stdout.write(`  [${(i + 1) * 10}s] ${t.status}\n`);
  if (t.status === 'succeeded') { done = t; break; }
  if (t.status === 'failed') { console.error('失败:', JSON.stringify(t.error || t).slice(0, 400)); process.exit(1); }
}

const url = done?.content?.video_url || done?.content?.url;
if (!url) { console.error('无视频地址:', JSON.stringify(done).slice(0, 400)); process.exit(1); }
console.log('ok:', url.slice(0, 80) + '…');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, Buffer.from(await (await fetch(url)).arrayBuffer()));
console.log('saved:', OUT);
