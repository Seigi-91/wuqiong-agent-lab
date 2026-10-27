import { projects } from '@/lib/data';
import { Gallery } from '@/components/gallery';
export default async function Projects({searchParams}:{searchParams:Promise<{track?:string}>}) {
  const params=await searchParams;
  return <section className="wrap page-section"><div className="eyebrow muted">THE AGENT GALLERY</div><h1 className="page-title">探索，身边的可能</h1><p className="page-desc">从同学的一个想法开始，找到你的下一位智能伙伴。</p><Gallery projects={await projects()} initial={params.track}/></section>;
}
