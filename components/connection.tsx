'use client';
import { useEffect, useState } from 'react';
import { api } from './ui';

type ProjectOption = { id: string; title: string };
type Connection = { provider: string; base_url: string; model: string; key_hint: string; hasKey: boolean } | null;

export function ModelApiForm({ projects, fixedProjectId, onSaved }: { projects: ProjectOption[]; fixedProjectId?: string; onSaved?: () => void }) {
  const [projectId, setProjectId] = useState(fixedProjectId || projects[0]?.id || '');
  const [provider, setProvider] = useState('openai-compatible');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [conn, setConn] = useState<Connection>(null);
  const [encryptionAvailable, setEncryptionAvailable] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (fixedProjectId) setProjectId(fixedProjectId); }, [fixedProjectId]);

  useEffect(() => {
    if (!projectId) return;
    setMsg(''); setErr(''); setApiKey('');
    api<{ connection: Connection; encryptionAvailable: boolean }>(`projects/${projectId}/connection`, 'GET')
      .then(d => {
        setEncryptionAvailable(d.encryptionAvailable);
        setConn(d.connection);
        setProvider(d.connection?.provider || 'openai-compatible');
        setBaseUrl(d.connection?.base_url || '');
        setModel(d.connection?.model || '');
      })
      .catch(e => setErr(e.message));
  }, [projectId]);

  async function save(clearKey = false) {
    setBusy(true); setMsg(''); setErr('');
    try {
      const res = await api<{ keyHint: string }>(`projects/${projectId}/connection`, 'PUT', { provider, baseUrl, model, apiKey: apiKey || undefined, clearKey });
      setConn({ provider, base_url: baseUrl, model, key_hint: res.keyHint, hasKey: !!res.keyHint });
      setApiKey('');
      setMsg(clearKey ? '已清除保存的密钥' : '已保存。密钥只以密文形式存储，页面不再回显。');
      onSaved?.();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  if (!projects.length) return <p className="hint">先创建团队与作品，再回来配置模型 API。</p>;
  if (!projectId) return <p className="hint">请先选择一个作品。</p>;

  return <div className="editor-panel" id="model-api">
    <h2>模型 API 连接</h2>
    <p className="muted">站内智能体直接调用你填写的 OpenAI 兼容接口。平台只加密保存连接信息，不代付模型费用。</p>
    <div className="form-grid">
      {!fixedProjectId && <label>作品<select value={projectId} onChange={e => setProjectId(e.target.value)}>{projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
      <label>供应商<select value={provider} onChange={e => setProvider(e.target.value)}>
        <option value="openai-compatible">OpenAI 兼容接口</option>
        <option value="custom">其他自建兼容服务</option>
        <option value="coze">兼容网关</option>
      </select></label>
      <label>接口地址<input value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1" maxLength={500} /></label>
      <label>模型标识<input value={model} onChange={e => setModel(e.target.value)} placeholder="例如 gpt-4.1-mini、deepseek-chat、qwen2.5" maxLength={120} /></label>
    </div>
    <label>API Key
      <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder={conn?.hasKey ? `已保存 ${conn.key_hint}，留空则不修改` : '仅保存密文，不会回显'} maxLength={500} autoComplete="off" />
    </label>
    {!encryptionAvailable && <p className="error" role="alert">服务器未配置 CREDENTIAL_ENCRYPTION_KEY，暂时不能保存密钥。请联系运维设置后重试。</p>}
    <div className="button-row">
      <button className="button primary" disabled={busy || !encryptionAvailable} onClick={() => save(false)}>{busy ? '保存中…' : '保存连接'}</button>
      {conn?.hasKey && <button className="button secondary" disabled={busy} onClick={() => save(true)}>清除密钥</button>}
    </div>
    {msg && <p className="hint" role="status">{msg}</p>}
    {err && <p className="error" role="alert">{err}</p>}
    <p className="hint">接口需兼容 <code>/chat/completions</code>。本机演示可用 http://localhost；正式环境只允许 HTTPS 公网地址。密钥使用 AES-256-GCM 加密后入库，接口只返回末四位掩码。</p>
  </div>;
}
