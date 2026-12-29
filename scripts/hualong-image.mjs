import { mkdir, open, rm } from 'node:fs/promises';
import { dirname } from 'node:path';

const usage = 'node scripts/hualong-image.mjs models\nnode scripts/hualong-image.mjs generate <模型> <提示词> <新文件.png> [尺寸，默认 1:1]';
async function main() {
  const [action, model, prompt, output, size = '1:1'] = process.argv.slice(2);
  if (!action || action === '--help') return console.log(usage);
  if (action !== 'models' && !(action === 'generate' && model && prompt && output?.endsWith('.png'))) throw Error(usage);
  const key = process.env.HUALONG_API_KEY;
  if (!key) throw Error('请在本机设置生图专用环境变量 HUALONG_API_KEY。');
  const headers = { Authorization: 'Bearer ' + key };
  async function request(path, options = {}) {
    const response = await fetch('https://api.hualong-ai.com/v1/' + path, {
      ...options, headers: { ...headers, ...options.headers }, redirect: 'error', signal: AbortSignal.timeout(600000),
    });
    if (!response.ok) throw Error('中转站返回 HTTP ' + response.status + '，请核对密钥分组和用量记录。');
    return response.json();
  }
  if (action === 'models') return console.log(JSON.stringify(await request('image-models'), null, 2));
  await mkdir(dirname(output), { recursive: true });
  const file = await open(output, 'wx');
  let complete = false;
  try {
    const result = await request('images/generations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, size, n: 1,
        prompt: prompt + '\n游戏素材统一规范：物件、建筑、车辆使用正交正前方 3/4 俯视，横边水平，纵深沿画面竖轴。严禁斜角等距、透视消失点和菱形底面。侧视图保持相机俯角和比例，仅将主体转向九十度。',
      }),
    });
    const encoded = result.data?.[0]?.b64_json;
    if (!encoded) throw Error('响应中没有图片，请先查看用量记录。');
    const bytes = Buffer.from(encoded, 'base64');
    if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw Error('模型返回的图片格式不是 PNG。');
    await file.writeFile(bytes);
    complete = true;
    console.log('图片已保存到 ' + output);
  } finally {
    await file.close();
    if (!complete) await rm(output);
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
