import Link from 'next/link';
import { TrackIcon } from '@/components/track-icon';
import { tracks } from '@/lib/catalog';
import { rubricList } from '@/lib/rubrics';
import { ArrowUpRight } from 'lucide-react';

export default function Tracks() {
  return <section className="wrap page-section">
    <div className="eyebrow muted">TWO TRACKS. ONE QUESTION: DOES IT HELP?</div>
    <h1 className="page-title">从你关心的问题开始</h1>
    <p className="page-desc">两条赛道分别对应书院学习与校园生活。评审按赛道独立设计，不用同一把尺子量不同的作品。</p>
    <div className="track-guide">{tracks.map((t, i) => <article key={t.id} className={`guide-card ${t.color}`}>
      <span className="guide-number">0{i + 1}</span>
      <div>
        <span className="track-symbol"><TrackIcon track={t.id} /></span>
        <h2>{t.name} · {t.label}</h2>
        <p>{t.desc}</p>
        <h4>{t.id === 'learn' ? '结合书院课程' : '结合校园流程'}</h4>
        <p>{t.courses.join('、')}。课程映射可在管理后台调整，正式课程名以书院教学计划为准。</p>
        <h4>如何体验与核对</h4>
        <p>{t.task}</p>
        <h4>复审关注</h4>
        <p>{t.reviewFocus}。评分采用 1—5 星，不使用下拉分数。</p>
        <Link href={`/projects?track=${t.id}`} className="inline-link">发现这个赛道 <ArrowUpRight size={16} /></Link>
      </div>
    </article>)}</div>

    <h2 style={{ marginTop: 34 }}>评审怎么走</h2>
    <div className="info-box">
      <p><strong>初审</strong>：大众评审按星数打分，评审 Agent 按赛道评分表独立打星并给出证据，两者按权重合成初审分。</p>
      <p><strong>筛选</strong>：每个赛道单独排名，达到最低分且位于通过比例内才进入复审；大众样本不足时只采用 Agent 分并明确标记。</p>
      <p><strong>复审</strong>：本赛道评委只看被分配作品，按四维星数独立评分，最终分由复审与初审按权重合成。</p>
    </div>

    <div className="track-guide" style={{ marginTop: 22 }}>{rubricList.map(r => <article key={r.track} className="guide-card">
      <div>
        <h2>{r.name}</h2>
        <p className="muted">评分表版本 {r.version}</p>
        {r.dimensions.map(d => <p key={d.key}><strong>{d.name}（{d.weight}%）</strong>：{d.desc}</p>)}
      </div>
    </article>)}</div>

    <div className="info-box">参赛要求：找到至少 5 名真实用户，完成一个具体任务，保留失败测试，并说明赛后维护安排。正式时间和报名规则由组织者确认后发布。</div>
  </section>;
}
