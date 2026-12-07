import { readFile, mkdir, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';

type Upstream = { id: string; url: string };

async function main() {
  const root = process.cwd();
  const manifest = JSON.parse(await readFile(join(root, 'agent-skills/manifest.json'), 'utf8')) as {
    upstreams: Upstream[];
    upstreamPolicy: { allowedHosts: string[]; maxBytes: number; targetDir: string };
  };
  const { allowedHosts, maxBytes, targetDir } = manifest.upstreamPolicy;
  if (!manifest.upstreams.length) {
    console.log('manifest.upstreams 为空，未执行下载。内置技能已在本仓库内，可直接使用。');
    return;
  }
  await mkdir(join(root, targetDir), { recursive: true });
  for (const item of manifest.upstreams) {
    const url = new URL(item.url);
    if (url.protocol !== 'https:' || !allowedHosts.includes(url.hostname)) {
      console.error(`跳过 ${item.id}：仅允许从 ${allowedHosts.join('、')} 下载 HTTPS 文件`);
      continue;
    }
    const target = join(root, targetDir, `${item.id}.md`);
    try { await access(target); console.error(`跳过 ${item.id}：目标已存在，不覆盖本地内容`); continue; } catch { /* 不存在，继续 */ }
    const res = await fetch(url, { redirect: 'error' });
    if (!res.ok) { console.error(`跳过 ${item.id}：HTTP ${res.status}`); continue; }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) { console.error(`跳过 ${item.id}：超过 ${maxBytes} 字节`); continue; }
    await writeFile(target, buf);
    console.log(`已下载 ${item.id} → ${target}（仅作参考，不自动执行）`);
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
