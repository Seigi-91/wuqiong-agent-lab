import { assertSafeOutboundUrl } from './net-guard';

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export class ModelError extends Error {
  constructor(public code: string) { super(code); this.name = 'ModelError'; }
}

export function chatEndpoint(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  return /\/chat\/completions$/.test(trimmed) ? trimmed : `${trimmed}/chat/completions`;
}

type ChatOptions = {
  baseUrl: string;
  apiKey?: string;
  model: string;
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
  signal?: AbortSignal;
};

// OpenAI 兼容 /chat/completions 调用。上游错误只返回稳定错误码，不回传响应体，避免泄露提示词或凭据。
export async function chatCompletion(options: ChatOptions): Promise<{ text: string; tokens: number }> {
  let url: URL;
  try { url = await assertSafeOutboundUrl(options.baseUrl); } catch (e) { throw new ModelError((e as Error).message); }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  const forward = () => controller.abort();
  options.signal?.addEventListener('abort', forward, { once: true });
  try {
    const response = await fetch(chatEndpoint(url.href), {
      method: 'POST',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: options.model,
        messages: options.messages,
        temperature: options.temperature,
        max_tokens: options.maxTokens,
        stream: false,
      }),
    });
    if (!response.ok) {
      const code = response.status === 401 || response.status === 403 ? 'MODEL_AUTH'
        : response.status === 429 ? 'MODEL_LIMIT'
        : response.status === 400 || response.status === 422 ? 'MODEL_INPUT'
        : 'MODEL_UNAVAILABLE';
      throw new ModelError(code);
    }
    const raw = await response.text();
    if (raw.length > 2_000_000) throw new ModelError('MODEL_RESPONSE_TOO_LARGE');
    let data: unknown;
    try { data = JSON.parse(raw); } catch { throw new ModelError('MODEL_INVALID_RESPONSE'); }
    const payload = data as { choices?: Array<{ message?: { content?: unknown } }>; usage?: { total_tokens?: unknown } };
    const text = payload.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || !text.trim()) throw new ModelError('MODEL_INVALID_RESPONSE');
    const tokens = Number.isInteger(payload.usage?.total_tokens) ? Number(payload.usage?.total_tokens) : 0;
    return { text: text.trim(), tokens };
  } catch (e) {
    if (e instanceof ModelError) throw e;
    if ((e as Error).name === 'AbortError') throw new ModelError('MODEL_TIMEOUT');
    throw new ModelError('MODEL_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', forward);
  }
}

export function modelErrorMessage(code: string) {
  const messages: Record<string, string> = {
    MODEL_URL_INVALID: '模型接口地址不是合法 URL，请作者检查连接配置。',
    MODEL_URL_INSECURE: '模型接口必须使用 HTTPS（本机演示可用 http://localhost）。',
    MODEL_HOST_PRIVATE: '模型接口指向内网地址，平台已拒绝访问。',
    MODEL_HOST_UNRESOLVED: '无法解析模型接口域名，请检查地址或网络。',
    MODEL_AUTH: '模型密钥无效或无权访问，请作者重新保存 API Key。',
    MODEL_LIMIT: '模型额度或频率已达上限，请稍后再试。',
    MODEL_INPUT: '模型服务拒绝了本次输入，请缩短问题或检查模型配置。',
    MODEL_TIMEOUT: '模型响应超时，请稍后重试。',
    MODEL_INVALID_RESPONSE: '模型未返回有效回复，请检查接口是否为 OpenAI 兼容格式。',
    MODEL_RESPONSE_TOO_LARGE: '模型返回内容过大，请稍后重试。',
    MODEL_UNAVAILABLE: '模型服务暂不可用，请检查接口地址与网络。',
  };
  return messages[code] || '站内智能体暂时无法回答，请稍后重试。';
}
