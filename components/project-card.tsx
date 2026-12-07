import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, FileText, UsersRound } from 'lucide-react';
import { tracks, type Project } from '@/lib/catalog';
const illustrations: Record<string, string> = { learn: '/images/project-learning.png', life: '/images/project-life.png' };

export function ProjectCard({ project: p }: { project: Project }) {
  const track = tracks.find(t => t.id === p.track)!;
  const external = p.runtime === 'coze-agent' || p.runtime === 'agentverse-link';
  const builtin = p.runtime === 'builtin-agent';
  const platform = p.runtime === 'agentverse-link' ? '历史外部链接' : '站内智能体历史版';
  return <article className={`project-card ${track.color}`}>
    <Link href={`/projects/${p.id}`} className="card-art" aria-label={`查看${p.title}`} tabIndex={-1}><Image src={illustrations[p.track]} alt="" fill sizes="(max-width: 760px) 100vw, (max-width: 1100px) 50vw, 33vw" /></Link>
    <div className="card-body">
      <div className="card-title-row"><h3><Link href={`/projects/${p.id}`}>{p.title}</Link></h3><span className="tag track-tag">{track.name}</span></div>
      <p className="card-summary">{p.summary}</p>
      <div className="card-bottom"><span className="card-team"><UsersRound size={15} /> {p.team_name}</span><span>v{p.number}.0</span></div>
      <div className="card-actions">{p.paused ? <span className="button primary disabled" aria-disabled="true">暂停体验</span> : <Link href={`/projects/${p.id}#try`} className="button primary">{external?'外部体验':'在线体验'} <ArrowRight size={15} /></Link>}<Link href={`/projects/${p.id}#about`} className="button secondary"><FileText size={14} /> {external?'作品说明':'示例作品'}</Link></div>
      <p className="card-runtime"><span className="status-dot" />{p.paused ? '维护中，暂不开放体验' : external?`${platform} · 跳转体验后返回评分` : builtin ? '站内智能体 · 在线对话后评分' : '规则演示 · 非真实 AI 服务'}</p>
    </div>
  </article>;
}
