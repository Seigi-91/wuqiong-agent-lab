'use client';
import { useEffect, useMemo, useState } from 'react';
import { StarRating } from './star-rating';
import { api } from './ui';
import { rubricFor } from '@/lib/rubrics';

type Dim = { key: string; name: string; stars: number; reason: string; signals: string[] };
type Item = {
  project_id: string; title: string; summary: string; track: string; number: number;
  scenario: string; example: string; limitations: string; sources: string;
  agent_dimensions: Dim[] | null; agent_total: number | null; agent_evidence: string[] | null; agent_confidence: number | null;
  initial_score: number | null; rank: number | null;
  review_id: string | null; review_stars: number[] | null; review_total: number | null; review_comment: string | null;
};
type Judge = { id: string; name: string; track: string; title: string; org: string };

export function JudgePanel() {
  const [judge, setJudge] = useState<Judge | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [active, setActive] = useState('');
  const [stars, setStars] = useState<number[]>([0, 0, 0, 0]);
  const [comment, setComment] = useState('');
  const [conflict, setConflict] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  const current = items.find(i => i.project_id === active) || null;
  const rubric = useMemo(() => rubricFor(judge?.track || 'learn'), [judge]);

  useEffect(() => {
    api<{ judge: Judge; items: Item[] }>('judge/dashboard', 'GET')
      .then(d => { setJudge(d.judge); setItems(d.items); if (d.items[0]) select(d.items[0]); })
      .catch(e => setErr(e.message))
      .finally(() => setLoading(false));
  }, []);

  function select(item: Item) {
    setActive(item.project_id);
    setStars(item.review_stars?.length === 4 ? item.review_stars : [0, 0, 0, 0]);
    setComment(item.review_comment || '');
    setConflict(!!item.review_id);
    setMsg(''); setErr('');
  }

  async function submit() {
    setErr(''); setMsg('');
    try {
      const res = await api<{ total: number }>('judge/reviews', 'POST', { projectId: active, stars, comment, conflict });
      setItems(prev => prev.map(i => i.project_id === active ? { ...i, review_total: res.total, review_stars: stars, review_comment: comment } : i));
      setMsg(`已保存，本项折算 ${res.total} 分`);
    } catch (e) { setErr((e as Error).message); }
  }

  if (loading) return <p className="muted">正在载入评审任务…</p>;
  if (err && !items.length) return <p className="error" role="alert">{err}</p>;
  if (!judge) return null;

  return <div className="judge-grid">
    <aside className="judge-card">
      <h3 style={{ marginTop: 0 }}>{judge.name}</h3>
      <p className="muted" style={{ marginTop: 4 }}>{judge.title || '评委'} · {judge.org || '无穹书院'}</p>
      <p className="tag" style={{ display: 'inline-block', marginBottom: 12 }}>{rubric.name}</p>
      {items.length === 0 && <p className="hint">暂时没有分配给你的作品。初审筛选完成后，管理员会按赛道分配。</p>}
      <div className="judge-list">
        {items.map(i => <button key={i.project_id} className={i.project_id === active ? 'active' : ''} onClick={() => select(i)}>
          <strong>{i.title}</strong>
          <small>{i.review_id ? `已评 ${i.review_total ?? '—'} 分` : '待评'} · 初审 {i.initial_score ?? '—'} 分</small>
        </button>)}
      </div>
    </aside>

    <section className="judge-card">
      {!current ? <p className="muted">选择左侧作品开始复审。</p> : <>
        <div className="eyebrow muted">复审 · {current.track === 'learn' ? '问学赛道' : '知行赛道'} · 第 {current.number} 版</div>
        <h2 style={{ margin: '6px 0 8px' }}>{current.title}</h2>
        <p style={{ marginTop: 0 }}>{current.summary}</p>
        <dl>
          <dt>使用场景</dt><dd>{current.scenario}</dd>
          <dt>示例输入</dt><dd>{current.example}</dd>
          <dt>能力边界</dt><dd>{current.limitations}</dd>
          <dt>资料来源</dt><dd>{current.sources}</dd>
        </dl>

        {current.agent_dimensions && <details open style={{ margin: '14px 0' }}>
          <summary>评审 Agent 初审（{current.agent_total ?? '—'} 分，置信度 {current.agent_confidence ?? '—'}）</summary>
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {current.agent_dimensions.map(d => <div key={d.key} className="score-row">
              <span>{d.name}</span>
              <div><StarRating label={d.name} value={d.stars} readOnly size="sm" /><small className="muted"> {d.reason}</small></div>
            </div>)}
          </div>
          {current.agent_evidence && <ul className="muted" style={{ fontSize: 13, marginTop: 8 }}>{current.agent_evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>}
        </details>}

        <h3>你的评分</h3>
        <div>
          {rubric.dimensions.map((d, i) => <div key={d.key} className="score-row">
            <span title={d.desc}>{d.name}<br /><small className="muted">{d.weight}%</small></span>
            <StarRating label={d.name} value={stars[i]} onChange={n => setStars(v => v.map((x, j) => j === i ? n : x))} />
          </div>)}
        </div>
        <label style={{ display: 'block', marginTop: 12 }}>复审意见
          <textarea value={comment} onChange={e => setComment(e.target.value)} rows={4} placeholder="写明判断依据、需要补强的证据，以及是否建议进入终审。" />
        </label>
        <label className="external-confirm">
          <input type="checkbox" checked={conflict} onChange={e => setConflict(e.target.checked)} />
          我确认与该项目无利益冲突，且未参与该团队作品创作。
        </label>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="button dark" disabled={stars.some(s => s < 1) || !comment.trim() || !conflict} onClick={submit}>提交 / 更新复审</button>
          <span className="hint">四项均为 1—5 星，意见不少于 10 字。</span>
        </div>
        {msg && <p className="hint" role="status">{msg}</p>}
        {err && <p className="error" role="alert">{err}</p>}
      </>}
    </section>
  </div>;
}
