import { difyConfig } from './dify';

export function isDemo() { return process.env.APP_MODE === 'demo'; }
export function assertEnvironment() {
  if (!['demo', 'real'].includes(process.env.APP_MODE || '')) throw new Error('请设置 APP_MODE=demo 或 real');
  if ((process.env.AUTH_SECRET || '').length < 32) throw new Error('AUTH_SECRET 至少需要32字符');
  if (isDemo()) {
    const url = new URL(process.env.APP_URL || 'http://localhost:3000');
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('演示模式仅允许本机地址');
  } else {
    throw new Error('正式模式尚未接入校方身份提供方，拒绝启用。请先完成正式认证集成与验收。');
  }
}

// 启动前/部署前的全量配置体检：返回问题列表，空数组表示通过。
// 只校验，不抛错；assertEnvironment 仍是启动硬门槛。规则与运行时（lib/dify.ts）保持同源。
export function validateConfig(): string[] {
  const problems: string[] = [];
  const mode = process.env.APP_MODE || '';
  if (!['demo', 'real'].includes(mode)) problems.push('APP_MODE 必须是 demo 或 real');
  if ((process.env.AUTH_SECRET || '').length < 32) problems.push('AUTH_SECRET 至少需要 32 字符');
  const appUrl = process.env.APP_URL || '';
  if (!appUrl) problems.push('APP_URL 未设置');
  else {
    try {
      const u = new URL(appUrl);
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
      if (mode === 'demo' && !local) problems.push('演示模式 APP_URL 仅允许本机地址');
      if (mode === 'real' && local) problems.push('正式模式 APP_URL 不能是 localhost/127.0.0.1');
    } catch { problems.push('APP_URL 不是合法 URL'); }
  }
  for (const [k, min] of [['DAILY_RUN_LIMIT', 1], ['MAX_CONCURRENT_RUNS', 1], ['RUN_TIMEOUT_MS', 5000]] as const) {
    const v = process.env[k];
    if (v !== undefined && v !== '') {
      const n = Number(v);
      if (!Number.isInteger(n) || n < min) problems.push(`${k} 必须是 ≥ ${min} 的整数`);
    }
  }
  if (process.env.AGENT_PROVIDER === 'dify') {
    if (!process.env.DIFY_PROJECT_ID?.trim()) problems.push('AGENT_PROVIDER=dify 时 DIFY_PROJECT_ID 必填');
    try { difyConfig(); } catch (e) {
      const code = (e as Error).message;
      const map: Record<string, string> = {
        DIFY_NOT_CONFIGURED: 'DIFY_BASE_URL 与 DIFY_API_KEY 必填',
        DIFY_INVALID_URL: 'DIFY_BASE_URL 无效（需 HTTPS 或本机地址，不能含凭据/查询/片段）',
        DIFY_CHAT_REQUIRED: 'DIFY_APP_TYPE 当前仅支持 chat',
        DIFY_INVALID_INPUTS: 'DIFY_INPUTS_JSON 必须是 JSON 对象',
      };
      problems.push(map[code] || `Dify 配置错误：${code}`);
    }
  }
  return problems;
}
