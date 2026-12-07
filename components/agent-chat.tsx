'use client';
import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, RotateCcw, CheckCircle2, Infinity as InfinityIcon } from 'lucide-react';
import type { Project } from '@/lib/catalog';
import { api } from './ui';
import { StarRating } from './star-rating';
import { rubricFor } from '@/lib/rubrics';

type ChatMessage = { role: 'user' | 'assistant'; content: string };

export function AgentChat({ project: p, greeting, ready }: { project: Project; greeting: string; ready: boolean }) {
  const rubric = rubricFor(p.track);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState(p.example || '');
  const [trial, setTrial] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [scores, setScores] = useState([3, 3, 3, 3]);
  const [comment, setComment] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const exchanged = messages.some(m => m.role === 'assistant');
  const threadRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  function reset() {
    setMessages([]); setTrial(''); setError(''); setSaved(false); setInput(p.example || '');
    setFeedback(''); setComment(''); setScores([3, 3, 3, 3]);
  }

  async function send() {
    const message = input.trim();
    if (!message || busy || !ready) return;
    setBusy(true); setError(''); setSaved(false);
    setMessages(prev => [...prev, { role: 'user', content: message }]);
    setInput('');
    try {
      const res = await api<{ reply: string; trialId: string }>('agent/chat', 'POST', { projectId: p.id, message, trialId: trial || undefined });
      setTrial(res.trialId);
      setMessages(prev => [...prev, { role: 'assistant', content: res.reply }]);
    } catch (e) {
      setMessages(prev => prev.slice(0, -1));
      setInput(message);
      setError((e as Error).message);
    } finally { setBusy(false); }
  }

  async function review() {
    setSaving(true); setError('');
    try {
      await api(`trials/${trial}/feedback`, 'POST', { feedback, completed: true });
      await api('reviews', 'PUT', { projectId: p.id, trialId: trial, scores, comment });
      setSaved(true);
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  }

  return <div id="try">
    <div className="trial-panel">
      <div className="panel-heading"><span><MessageCircle size={18} /> 智能体</span><span className="tag">在线对话 · 智能体工作台</span></div>
      {!ready ? <div className="trial-content"><div className="trial-welcome"><span className="trial-logo"><InfinityIcon size={48} /></span><h3>作者还在关联智能体。</h3><p>需要先在智能体工作台创建智能体并关联到作品，才能开始对话。</p></div></div>
        : messages.length ? <div className="chat-thread" ref={threadRef} aria-live="polite">
          {messages.map((m, i) => <div key={i} className={`chat-bubble ${m.role}`}><span className="chat-role">{m.role === 'user' ? '我' : p.title}</span>{m.content}</div>)}
          {busy && <div className="chat-bubble assistant"><span className="chat-role">{p.title}</span>正在思考…</div>}
        </div>
          : <div className="trial-content"><div className="trial-welcome"><span className="trial-logo"><InfinityIcon size={48} /></span><h3>{greeting || '你好，让我们从一个问题开始。'}</h3><p>对话由作者在智能体工作台搭建的智能体生成。回答由 AI 生成，请核验关键信息。</p></div></div>}
      <div className="trial-input">
        <label htmlFor="agent-message">你的问题</label>
        <textarea id="agent-message" value={input} onChange={e => setInput(e.target.value)} maxLength={2000} rows={3} disabled={busy || !ready} placeholder="输入你想问的问题" onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
        <div className="input-actions">
          <button className="text-button" disabled={busy || !messages.length} onClick={reset}><RotateCcw size={14} /> 新的对话</button>
          <button className="button primary" disabled={busy || !ready || !input.trim()} onClick={send}>{busy ? '等待回复…' : <>发送 <Send size={14} /></>}</button>
        </div>
        <p className="hint">对话由作者在智能体工作台搭建的智能体生成，平台不做内容担保。请勿输入个人敏感信息；Enter 发送，Shift+Enter 换行。</p>
      </div>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="review-panel">
      <h3>让它变得更好</h3>
      <p className="muted">完成至少一轮对话后再评分。回答失败或不准确，也值得被记录。</p>
      <fieldset disabled={!exchanged || !trial || busy || saving}>
        <label>任务核对反馈<textarea value={feedback} onChange={e => setFeedback(e.target.value)} placeholder="回答是否准确？哪些步骤有帮助，哪些需要改进？" required rows={2} /></label>
        <div className="score-inputs">{rubric.dimensions.map((d, i) => <div key={d.key} className="score-row"><span title={d.desc}>{d.name}</span><StarRating label={d.name} value={scores[i]} onChange={n => setScores(v => v.map((x, j) => j === i ? n : x))} /></div>)}</div>
        <label>总体评价<textarea value={comment} onChange={e => setComment(e.target.value)} placeholder="给创作者留下一条具体建议" rows={2} /></label>
        <button className="button dark" disabled={!feedback.trim() || !comment.trim() || saving} onClick={review}>{saving ? '保存中…' : saved ? <><CheckCircle2 size={15} /> 评价已保存</> : '提交 / 更新评价'}</button>
      </fieldset>
      {!exchanged && <p className="hint">先发起一轮对话，收到回复后即可解锁评分。</p>}
    </div>
  </div>;
}
