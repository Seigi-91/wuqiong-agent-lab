import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { tracks } from '@/lib/catalog';
import { projects } from '@/lib/data';
import { ProjectCard } from '@/components/project-card';

const steps = [
  { title: '发现问题', text: '从学习、科研和校园生活中，找到一个值得解决的真实问题。', image: '/images/project-learning.png' },
  { title: '动手共创', text: '用 AI 和同学的力量，把想法做成可以使用的智能体。', image: '/images/project-collab.png' },
  { title: '体验打磨', text: '在真实使用中收集反馈，不断改进，让好作品留下来。', image: '/images/campus-path.png' },
];

export default async function Home() {
  const all = await projects();
  const featured = ['learn', 'life', 'collab'].flatMap(track => {
    const project = all.find(item => item.track === track);
    return project ? [project] : [];
  });
  return <>
    <section className="hero wrap" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="eyebrow">WUQIONG AGENT LAB <span className="hero-edition">学生共创 · 首届筹备</span></p>
        <h1 id="hero-title">从身边的问题，<br />做出有用的<span>智能体</span>。</h1>
        <p className="hero-desc">把观察到的真实需求，变成一个可以被使用、被分享、持续改进的 AI 智能体，让好的想法在校园发生。</p>
        <div className="hero-actions">
          <Link href="/projects" className="button primary">探索智能体 <ArrowRight size={17} /></Link>
          <Link href="/studio" className="button secondary">开始我的创作 <ArrowUpRight size={17} /></Link>
        </div>
      </div>
      <div className="hero-illustration"><Image src="/images/workshop-hero.png" alt="三位同学在书院工坊围坐讨论，一起用电脑打磨项目" fill sizes="(max-width: 760px) 100vw, 50vw" priority /></div>
    </section>
    <section className="track-directory wrap" aria-label="四个共创赛道">
      {tracks.map(track => <Link href={`/projects?track=${track.id}`} key={track.id} className={`track-entry ${track.color}`}>
        <div className="track-entry-title"><span className="track-marker" /><h2>{track.name}</h2></div>
        <p className="track-entry-label">{track.label}</p><p className="track-entry-desc">{track.desc}</p>
      </Link>)}
    </section>
    <section className="section works-section wrap" aria-labelledby="works-title">
      <div className="section-head">
        <div><p className="eyebrow">EXPLORE PROJECTS</p><h2 id="works-title">在这里，找到你的智能伙伴。</h2><p>来自同学们的真实创作，解决身边的小问题，也启发更多可能。</p></div>
        <Link href="/projects" className="inline-link">探索更多作品 <ArrowRight size={16} /></Link>
      </div>
      {featured.length > 0 ? <div className="project-grid">{featured.map(project => <ProjectCard key={project.id} project={project} />)}</div> : <div className="empty"><h3>好作品，正在路上</h3><p>带着你的第一个问题，加入共创。</p><Link href="/studio" className="button secondary">开始我的创作</Link></div>}
    </section>
    <section className="wrap" aria-labelledby="join-title">
      <div className="join-workshop">
        <div className="join-intro"><p className="eyebrow">JOIN US</p><h2 id="join-title">从一个问题开始，<br />把想法变成作品。</h2><p>不必从宏大的改变开始。解决一件小事，就是了不起的开始。</p><Link href="/studio" className="inline-link">加入这场共创 <ArrowUpRight size={16} /></Link></div>
        <ol className="join-steps">{steps.map((step, i) => <li key={step.title}><div className="step-heading"><span className="step-number">{i + 1}</span><h3>{step.title}</h3></div><p>{step.text}</p><div className="step-image"><Image src={step.image} alt="" fill sizes="(max-width: 760px) 28vw, 200px" /></div></li>)}</ol>
      </div>
    </section>
  </>;
}
