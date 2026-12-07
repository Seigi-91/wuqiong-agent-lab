/** Coze 智能体引用解析：支持粘贴工作台链接或直接填 bot_id。 */

export type CozeBotRef = { botId: string; workspaceId: string; sourceUrl: string };

const HOST_ALLOWLIST = new Set(['localhost', '127.0.0.1', '[::1]', 'www.coze.cn', 'coze.cn', 'www.coze.com', 'coze.com']);

function cozeHost() {
  try { return new URL(process.env.COZE_STUDIO_URL || 'http://localhost:8888').hostname; } catch { return 'localhost'; }
}

export function parseCozeBot(input: string): CozeBotRef {
  const raw = input.trim();
  if (!raw) throw new Error('请粘贴智能体链接或 bot_id');
  if (raw.length > 500) throw new Error('智能体链接过长');

  if (/^\d{6,}$/.test(raw)) return { botId: raw, workspaceId: '', sourceUrl: '' };

  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('请填写完整的智能体链接，或直接填 bot_id'); }
  if (url.username || url.password) throw new Error('链接不能包含账号或密码');
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('链接必须是 http 或 https');
  if (!HOST_ALLOWLIST.has(url.hostname) && url.hostname !== cozeHost()) throw new Error('链接不是本站部署的智能体工作台地址');

  const segments = url.pathname.split('/').filter(Boolean);
  const botIndex = segments.indexOf('bot');
  const botId = botIndex >= 0 ? segments[botIndex + 1] : '';
  if (!botId || !/^\d{6,}$/.test(botId)) throw new Error('链接里没有识别到 bot_id，请打开智能体后复制地址栏完整链接');
  const spaceIndex = segments.indexOf('space');
  const workspaceId = spaceIndex >= 0 ? segments[spaceIndex + 1] || '' : '';
  return { botId, workspaceId, sourceUrl: url.toString() };
}
