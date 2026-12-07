'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowUpRight, Check, Link2, Unlink } from 'lucide-react';
import { api } from './ui';

type AgentProject = {
  id: string;
  title: string;
  runtime: string;
  status: string;
  bot_id?: string;
  workspace_id?: string;
  source_url?: string;
};

export function AgentStudio({ projects, initialProjectId, workspaceUrl }: { projects: AgentProject[]; initialProjectId?: string; workspaceUrl: string }) {
  const router = useRouter();
  const [selected, setSelected] = useState(initialProjectId && projects.some(p => p.id === initialProjectId) ? initialProjectId : projects[0]?.id || '');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const current = useMemo(() => projects.find(p => p.id === selected), [projects, selected]);
  const editable = current && (current.runtime === 'coze-studio' || !current.runtime);

  async function save() {
    if (!current) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`projects/${current.id}/coze-bot`, 'PUT', { ref });
      setRef(''); setNotice('已保存，作品页会直接使用这个智能体对话。');
      router.refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  async function clear() {
    if (!current) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api(`projects/${current.id}/coze-bot`, 'PUT', { clear: true });
      setNotice('已解除关联。'); router.refresh();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return <>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="info-box agent-link-box">
      <h3>先在工作台创建智能体</h3>
      <p>站内智能体工作台已经用你的本站账号自动登录。创建并调试好智能体后，复制浏览器地址栏的完整链接，回到这里粘贴。</p>
      <ol className="steps">
        <li>点“打开智能体工作台”，在左侧创建智能体</li>
        <li>进入智能体后，复制地址栏 <code>…/space/&lt;空间&gt;/bot/&lt;bot_id&gt;</code></li>
        <li>回到本页选择作品，粘贴链接并保存</li>
        <li>提交审核，通过后同学在作品页直接对话</li>
      </ol>
      <div className="button-row">
        <Link className="button primary" href="/studio/coze" target="_blank">打开智能体工作台 <ArrowUpRight size={15} /></Link>
        <span className="muted">工作台地址：{workspaceUrl}</span>
      </div>
    </div>

    {!projects.length ? <div className="empty">
      <h3>还没有作品</h3>
      <p>先回创作工作台新建一个作品，再来关联智能体。</p>
      <Link className="button secondary" href="/studio">返回创作工作台</Link>
    </div> : <div className="agent-link-panel">
      <div className="form-grid">
        <label>选择作品
          <select value={selected} onChange={e => { setSelected(e.target.value); setRef(''); setNotice(''); setError(''); }}>
            {projects.map(p => <option key={p.id} value={p.id}>{p.title}{p.bot_id ? '（已关联）' : ''}</option>)}
          </select>
        </label>
        <label>当前状态
          <input readOnly value={current?.bot_id ? `已关联 bot ${current.bot_id}` : '未关联'} />
        </label>
      </div>

      {current && !editable && <p className="hint">这是历史作品（{current.runtime}），只保留只读兼容；新建作品统一使用智能体工作台。</p>}

      {editable && <>
        <label>智能体链接或 bot_id
          <input value={ref} onChange={e => setRef(e.target.value)} placeholder="粘贴形如 http://localhost:8888/space/…/bot/… 的链接，或直接填 bot_id" maxLength={500} />
        </label>
        <div className="button-row">
          <button className="button primary" disabled={busy || !ref.trim() || !current} onClick={save}><Link2 size={15} /> {busy ? '保存中…' : '保存关联'}</button>
          {current?.bot_id && <button className="button secondary" disabled={busy} onClick={clear}><Unlink size={15} /> 解除关联</button>}
          {current?.source_url && <a className="inline-link" href={current.source_url} target="_blank" rel="noopener noreferrer">打开已关联的智能体 <ArrowUpRight size={14} /></a>}
        </div>
        {notice && <p className="hint ok-hint"><Check size={15} /> {notice}</p>}
      </>}
    </div>}
  </>;
}
