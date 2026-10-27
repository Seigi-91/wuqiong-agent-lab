import { createHash } from 'node:crypto';

export function usesDify(projectId?: string) {
  return process.env.AGENT_PROVIDER === 'dify' && !!projectId && projectId === process.env.DIFY_PROJECT_ID;
}

export function difyConfig() {
  const base = process.env.DIFY_BASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.DIFY_API_KEY?.trim();
  if (!base || !key) throw new Error('DIFY_NOT_CONFIGURED');
  let url: URL;
  try { url = new URL(base); } catch { throw new Error('DIFY_INVALID_URL'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) throw new Error('DIFY_INVALID_URL');
  if (process.env.DIFY_APP_TYPE && process.env.DIFY_APP_TYPE !== 'chat') throw new Error('DIFY_CHAT_REQUIRED');
  let inputs: Record<string, unknown> = {};
  try {
    inputs = JSON.parse(process.env.DIFY_INPUTS_JSON || '{}');
    if (!inputs || Array.isArray(inputs) || typeof inputs !== 'object') throw new Error();
  } catch { throw new Error('DIFY_INVALID_INPUTS'); }
  // Changing the upstream app starts a new conversation instead of reusing another app's ID.
  const scope = createHash('sha256').update(`${base}|${key}|${process.env.DIFY_PROJECT_ID}`).digest('hex').slice(0, 16);
  return { base, key, inputs, scope };
}

export async function executeDify(input: {query:string; userId:string; conversation:string; signal:AbortSignal}) {
  const { base, key, inputs, scope } = difyConfig();
  const prefix = `dify:${scope}:`;
  const conversation = input.conversation.startsWith(prefix) ? input.conversation.slice(prefix.length) : undefined;
  const response = await fetch(`${base}/chat-messages`, {
    method: 'POST', redirect: 'error', signal: input.signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ inputs, query: input.query, user: `wuqiong:${input.userId}`, response_mode: 'blocking', ...(conversation ? {conversation_id: conversation} : {}) }),
  });
  if (!response.ok) {
    // Never expose upstream bodies: these can contain prompts, credentials or personal data.
    const code = response.status === 401 || response.status === 403 ? 'DIFY_AUTH' : response.status === 429 ? 'DIFY_LIMIT' : response.status === 400 ? 'DIFY_INPUT' : 'DIFY_UNAVAILABLE';
    throw new Error(code);
  }
  let data;
  try { data = await response.json(); } catch { throw new Error('DIFY_INVALID_RESPONSE'); }
  if (typeof data.answer !== 'string' || !data.answer.trim() || typeof data.conversation_id !== 'string' || !data.conversation_id) throw new Error('DIFY_INVALID_RESPONSE');
  return { text: data.answer, conversation: prefix + data.conversation_id };
}

export function agentErrorMessage(reason: string) {
  const messages: Record<string, string> = {
    DIFY_NOT_CONFIGURED: 'Dify 尚未配置：请在 .env.local 填写服务地址与应用 API Key，然后重启网站。',
    DIFY_INVALID_URL: 'Dify 地址无效：请使用 API 基础地址（通常以 /v1 结尾），远程服务需 HTTPS。',
    DIFY_CHAT_REQUIRED: '请选择 Dify Chatbot 或 Chatflow 对话应用，并设置 DIFY_APP_TYPE=chat。',
    DIFY_INVALID_INPUTS: 'DIFY_INPUTS_JSON 必须是 JSON 对象，请检查应用变量配置。',
    DIFY_AUTH: 'Dify 应用密钥无效或无权访问，请检查应用 API Key。',
    DIFY_LIMIT: 'Dify 额度或请求频率已达上限，请稍后重试或检查模型额度。',
    DIFY_INPUT: 'Dify 拒绝了输入，请检查必填变量、应用类型与发布状态；也可新建会话重试。',
    DIFY_UNAVAILABLE: 'Dify 服务暂不可用，请检查服务与模型提供商状态。',
    DIFY_INVALID_RESPONSE: 'Dify 未返回有效对话结果，请检查应用的回答节点和 API 类型。',
  };
  return messages[reason] || '运行未完成，请检查 Dify 地址、网络与模型配置后重试';
}
