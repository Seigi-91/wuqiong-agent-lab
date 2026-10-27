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
