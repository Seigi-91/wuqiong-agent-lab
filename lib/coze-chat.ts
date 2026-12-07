import { cozeStudioUrl } from './coze-studio';

/** 服务端代理 Coze 工作台的对话接口，返回聚合后的文本。 */

export type CozeChatTurn = { role: 'user' | 'assistant'; content: string };

type ChunkMessage = {
  role?: string;
  type?: string;
  content_type?: string;
  content?: string;
  message_id?: string;
};
type Chunk = {
  message?: ChunkMessage;
  is_finish?: boolean;
  conversation_id?: string;
};

function historyMessage(turn: CozeChatTurn, index: number) {
  const assistant = turn.role === 'assistant';
  return {
    role: turn.role,
    type: assistant ? 'answer' : 'question',
    content_type: 'text',
    content: turn.content,
    message_id: `hist-${index}`,
    reply_id: `hist-${index}`,
    section_id: '',
    extra_info: {},
  };
}

export async function chatWithCozeBot(opts: {
  botId: string;
  sessionKey: string;
  message: string;
  history?: CozeChatTurn[];
}): Promise<{ reply: string; conversationId: string }> {
  const body = {
    bot_id: opts.botId,
    conversation_id: '0',
    local_message_id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    content_type: 'text',
    query: opts.message,
    user: '',
    extra: {},
    // 4 = Playground，用于调试未发布的智能体；已在工作台发布后同样可用
    scene: 4,
    stream: true,
    draft_mode: true,
    chat_history: (opts.history || []).map(historyMessage),
  };

  let res: Response;
  try {
    res = await fetch(`${cozeStudioUrl()}/api/conversation/chat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'XMLHttpRequest',
        cookie: `session_key=${opts.sessionKey}`,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(150000),
    });
  } catch {
    throw new Error('连接智能体工作台失败，请确认本机服务已启动');
  }
  if (!res.ok || !res.body) throw new Error(`工作台对话接口返回 ${res.status}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let conversationId = '';
  let all = '';
  const answers = new Map<string, string>();

  const consume = (block: string) => {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    const raw = dataLines.join('\n');
    if (event === 'error') {
      let msg = '智能体执行失败';
      try { msg = JSON.parse(raw)?.msg || JSON.parse(raw)?.error || msg; } catch { /* 保留默认文案 */ }
      throw new Error(msg);
    }
    if (event !== 'message') return;
    let chunk: Chunk;
    try { chunk = JSON.parse(raw) as Chunk; } catch { return; }
    if (chunk.conversation_id) conversationId = chunk.conversation_id;
    const m = chunk.message;
    if (!m || m.role !== 'assistant' || m.content_type !== 'text' || !m.content) return;
    // 只取最终回答；verbose / function_call 等中间消息不计入
    if (m.type && m.type !== 'answer') return;
    const key = m.message_id || 'answer';
    answers.set(key, (answers.get(key) || '') + m.content);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() || '';
    for (const block of blocks) consume(block);
  }
  if (buffer.trim()) consume(buffer);
  all = [...answers.values()].join('');

  if (!all.trim()) throw new Error('智能体没有返回文本内容');
  return { reply: all.trim(), conversationId };
}
