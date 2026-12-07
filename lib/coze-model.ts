import { ensureCozeSession, cozeStudioUrl } from './coze-studio';

export type CozeModelInput = { baseUrl: string; model: string; apiKey: string; modelClass: number; name: string };
export type CozeModelRef = { id: string; name: string };

export async function registerCozeModel(input: CozeModelInput): Promise<CozeModelRef> {
  let res: Response;
  try {
    const session = await ensureCozeSession({ id: 'admin' });
    res = await fetch(cozeStudioUrl() + '/api/admin/config/model/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `session_key=${session.value}` },
      body: JSON.stringify({
        model_class: input.modelClass,
        model_name: input.name,
        connection: { base_conn_info: { base_url: input.baseUrl, api_key: input.apiKey, model: input.model } },
        enable_base64_url: false,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(60000),
    });
  } catch (e) {
    const timeout = e instanceof Error && ['TimeoutError', 'AbortError'].includes(e.name);
    throw new Error(timeout ? '模型注册超时，请稍后重试' : '无法连接智能体工作台，请检查服务与网络后重试');
  }
  let json: Record<string, unknown> = {};
  try {
    const data: unknown = await res.json();
    if (data && typeof data === 'object' && !Array.isArray(data)) json = data as Record<string, unknown>;
  } catch {
    throw new Error(`模型注册失败（HTTP ${res.status}，返回内容不是有效 JSON）`);
  }
  if (!res.ok || (json.code !== undefined && json.code !== 0)) {
    throw new Error(String(json.msg || json.message || `模型注册失败（HTTP ${res.status}）`));
  }
  const id = json.id ?? json.ID;
  if ((typeof id !== 'string' && typeof id !== 'number') || !String(id).trim()) throw new Error('模型注册失败：未返回模型 ID');
  return { id: String(id), name: input.name };
}

export async function deleteCozeModel(id: string): Promise<void> {
  try {
    const session = await ensureCozeSession({ id: 'admin' });
    await fetch(cozeStudioUrl() + '/api/admin/config/model/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `session_key=${session.value}` },
      body: JSON.stringify({ id: String(id) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(60000),
    });
  } catch { /* 尽力删除，扣子不可用时不影响本地保存或清除密钥。 */ }
}
