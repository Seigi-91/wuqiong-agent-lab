import Link from 'next/link';
import { TrackIcon } from '@/components/track-icon';
import { tracks } from '@/lib/catalog';
import { ArrowUpRight } from 'lucide-react';
export default function Tracks() {
  return <section className="wrap page-section"><div className="eyebrow muted">FOUR TRACKS. ENDLESS IDEAS.</div><h1 className="page-title">从你关心的问题开始</h1><p className="page-desc">厚基础、强交叉、重实践。让技术回应生活，让创意找到用处。</p><div className="track-guide">{tracks.map((t,i)=><article key={t.id} className={`guide-card ${t.color}`}><span className="guide-number">0{i+1}</span><div><span className="track-symbol"><TrackIcon track={t.id}/></span><h2>{t.name} · {t.label}</h2><p>{t.desc}</p><h4>如何体验与核对</h4><p>{t.task}</p><Link href={`/projects?track=${t.id}`} className="inline-link">发现这个赛道 <ArrowUpRight size={16}/></Link></div></article>)}</div><div className="info-box">参赛要求：找到至少5名真实用户，完成一个具体任务，保留失败测试，并说明赛后维护安排。正式时间和报名规则由组织者确认后发布。</div></section>;
}
