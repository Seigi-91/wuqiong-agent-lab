import { existsSync,readFileSync,writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
if(!existsSync('.env.local')) {
  const example=readFileSync('.env.example','utf8').replace('replace-with-at-least-32-random-characters',randomBytes(32).toString('hex'));
  writeFileSync('.env.local',example);console.log('已生成本地配置及随机会话密钥；不会覆盖现有配置。');
} else console.log('本地配置已存在，保持不变。');
