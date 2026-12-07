import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { tracks } from '@/lib/catalog';

type Task = { project_id: string; title: string; summary: string; track: string; reviewed: boolean };

export default async function Reviews() {
  const u = await currentUser();
  if (!u) return <section className="wrap page-section empty"><h1>你的体验，让作品更好</h1><p>登录后领取体验任务，完成试用再评价。</p><Link href="/login" className="button primary">登录参与评审 →</Link></section>;
  const cfg = (await query<{ public_review_mode: string; phase: string }>('SELECT public_review_mode,phase FROM settings WHERE id=1'))[0];
  const mode = cfg?.public_review_mode || 'assigned';
  const assigned = await query<Task>(`SELECT a.project_id,v.title,v.summary,p.track, EXISTS(SELECT 1 FROM reviews r WHERE r.user_id=$1 AND r.project_id=a.project_id) reviewed FROM assignments a JOIN targets t ON t.project_id=a.project_id JOIN versions v ON v.id=t.version_id JOIN projects p ON p.id=a.project_id WHERE a.user_id=$1`, [u.id]);
  const open = mode === 'open' ? await query<Task>(`SELECT p.id project_id,v.title,v.summary,p.track, EXISTS(SELECT 1 FROM reviews r WHERE r.user_id=$1 AND r.project_id=p.id) reviewed FROM projects p JOIN targets t ON t.project_id=p.id JOIN versions v ON v.id=t.version_id WHERE p.published_version IS NOT NULL AND NOT p.paused ORDER BY v.title`, [u.id]) : [];
  const list = mode === 'off' ? [] : mode === 'open' ? open : assigned;
  const modeLabel = mode === 'open' ? '自由评审：可评价任意已发布作品' : mode === 'off' ? '大众评审当前关闭' : '定向分配：只评价分配给你的作品';
  return <section className="wrap page-section">
    <div className="eyebrow muted">TRY FIRST. REVIEW FAIRLY.</div>
    <h1 className="page-title">我的体验评审</h1>
    <p className="page-desc">你不需要是技术专家。一次认真体验，一条具体反馈，就很有价值。</p>
    <div className="info-box">评分使用 1—5 星，四个维度按赛道评分表加权折算为百分制；不提供下拉分数。不能自评；失败尝试也可以评价，但需写明实际结果与核对过程。实时排名在评审期隐藏。</div>
    <p className="hint">当前模式：{modeLabel}{cfg?.phase !== 'review' && '（评审窗口未开启）'}</p>
    {mode === 'off' ? <div className="empty"><h3>大众评审已关闭</h3><p>本轮不开放大众评分，请等待管理员开启下一阶段。</p><Link href="/projects" className="button secondary">浏览作品</Link></div> : <div className="task-list">{list.map(a => <article className="task-card" key={a.project_id}><div><span className="tag">{tracks.find(t => t.id === a.track)?.name}</span><h3>{a.title}</h3><p>{a.summary}</p></div><Link href={`/projects/${a.project_id}`} className={`button ${a.reviewed ? 'secondary' : 'primary'}`}>{a.reviewed ? '已评价 · 再次体验' : '开始体验 →'}</Link></article>)}</div>}
    {mode !== 'off' && !list.length && <div className="empty"><h3>暂时没有分配的任务</h3><p>{mode === 'open' ? '当前没有可评价的已发布作品。' : '你也可以在作品广场自由探索。组织者将均衡分配体验。'}</p><Link href="/projects" className="button secondary">浏览作品</Link></div>}
  </section>;
}
