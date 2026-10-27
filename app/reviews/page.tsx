import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { tracks } from '@/lib/catalog';
export default async function Reviews() {
  const u=await currentUser();
  if(!u)return <section className="wrap page-section empty"><h1>你的体验，让作品更好</h1><p>登录后领取体验任务，完成试用再评价。</p><Link href="/login" className="button primary">登录参与评审 →</Link></section>;
  const assignments=await query<{project_id:string;title:string;summary:string;track:string;reviewed:boolean}>(`SELECT a.project_id,v.title,v.summary,p.track, EXISTS(SELECT 1 FROM reviews r WHERE r.user_id=$1 AND r.project_id=a.project_id) reviewed FROM assignments a JOIN targets t ON t.project_id=a.project_id JOIN versions v ON v.id=t.version_id JOIN projects p ON p.id=a.project_id WHERE a.user_id=$1`,[u.id]);
  return <section className="wrap page-section"><div className="eyebrow muted">TRY FIRST. REVIEW FAIRLY.</div><h1 className="page-title">我的体验评审</h1><p className="page-desc">你不需要是技术专家。一次认真体验，一条具体反馈，就很有价值。</p><div className="info-box">评分规则：任务完成12分、结果有用9分、操作清晰6分、再次使用意愿3分。不能自评；失败尝试也可以评价。实时排名在评审期隐藏。</div><div className="task-list">{assignments.map(a=><article className="task-card" key={a.project_id}><div><span className="tag">{tracks.find(t=>t.id===a.track)?.name}</span><h3>{a.title}</h3><p>{a.summary}</p></div><Link href={`/projects/${a.project_id}`} className={`button ${a.reviewed?'secondary':'primary'}`}>{a.reviewed?'已评价 · 再次体验':'开始体验 →'}</Link></article>)}</div>{!assignments.length&&<div className="empty"><h3>暂时没有分配的任务</h3><p>你也可以在作品广场自由探索。组织者将均衡分配体验。</p><Link href="/projects" className="button secondary">浏览作品</Link></div>}</section>;
}
