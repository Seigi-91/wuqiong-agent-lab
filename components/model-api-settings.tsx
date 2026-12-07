'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './ui';

type Initial = { provider: string; baseUrl: string; model: string; keyHint: string; updatedAt: string; modelClass: number; cozeModelName: string } | null;
type CozeModel = { id: string; name: string };
const registeredNotice = (name: string) => `已保存，并已注册为工作台模型「${name}」。在智能体工作台搭建智能体时，请在模型下拉里选择它。`;
export function ModelApiSettings({ initial, encryptionAvailable }: { initial: Initial; encryptionAvailable: boolean }) {
  const router = useRouter();
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl || ''), [model, setModel] = useState(initial?.model || ''), [apiKey, setApiKey] = useState('');
  const [modelClass, setModelClass] = useState(initial?.modelClass ?? 1), [cozeModelName, setCozeModelName] = useState(initial?.cozeModelName || '');
  const [keyHint, setKeyHint] = useState(initial?.keyHint || ''), [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [error, setError] = useState('');
  async function save(clearKey = false) {
    setBusy(true); setNotice(''); setError('');
    try {
      const result = await api<{ keyHint: string; cozeModel: CozeModel | null; warning?: string }>('me/model-api', 'PUT', { provider: 'openai-compatible', baseUrl, model, modelClass: Number(modelClass), apiKey: apiKey || undefined, clearKey });
      setKeyHint(result.keyHint); setApiKey(''); setCozeModelName(result.cozeModel?.name || '');
      if (result.warning) setError(result.warning);
      else setNotice(result.cozeModel ? registeredNotice(result.cozeModel.name) : clearKey ? '已清除 API Key。' : '已保存。');
      router.refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function register() {
    setBusy(true); setNotice(''); setError('');
    try {
      const result = await api<{ cozeModel: CozeModel }>('me/model-api/register', 'POST');
      setCozeModelName(result.cozeModel.name); setNotice(registeredNotice(result.cozeModel.name)); router.refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function test() {
    setBusy(true); setNotice(''); setError('');
    try { const result = await api<{ ok: boolean; sample?: string; message?: string }>('me/model-api/test', 'POST', { baseUrl, model, apiKey: apiKey || undefined }); if (!result.ok) throw new Error(result.message || '连接测试失败'); setNotice(`连接成功：${result.sample || '模型已返回回复'}`); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="editor-panel"><p className="info-box">导入模型接口后，平台会把它注册为工作台可用模型。请在智能体工作台搭建智能体时选择你导入的模型；发布后，大众评审可在作品页直接对话，无需自己配置接口。</p>
    {!encryptionAvailable && <p className="error">未配置 CREDENTIAL_ENCRYPTION_KEY，暂时无法安全保存 API Key。</p>}
    <label>接口地址<input value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://api.example.com/v1" /></label>
    <label>模型标识<input value={model} onChange={e => setModel(e.target.value)} placeholder="gpt-4o-mini" /></label>
    <label>模型协议<select value={modelClass} onChange={e => setModelClass(Number(e.target.value))}>
      <option value={1}>OpenAI 兼容（推荐）</option><option value={19}>DeepSeek</option><option value={15}>通义千问 Qwen</option><option value={11}>Gemini</option><option value={3}>Claude</option><option value={20}>Llama</option><option value={2}>豆包 SEED</option>
    </select></label>
    <label>API Key<input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={keyHint || '输入后加密保存，留空保留原密钥'} /></label>
    {keyHint && <p className="hint">当前密钥：{keyHint}</p>}
    {cozeModelName && <p className="hint">已注册工作台模型：{cozeModelName}</p>}
    {notice && <p className="hint">{notice}</p>}{error && <p className="error" role="alert">{error}</p>}
    <div className="button-row"><button className="button primary" disabled={busy || !encryptionAvailable} onClick={() => save()}>{busy ? '处理中…' : '保存'}</button>{!cozeModelName && keyHint && <button className="button secondary" disabled={busy} onClick={register}>重新注册到工作台</button>}<button className="button secondary" disabled={busy || !baseUrl || !model} onClick={test}>测试连接</button>{keyHint && <button className="button secondary" disabled={busy} onClick={() => save(true)}>清除密钥</button>}</div>
  </div>;
}
