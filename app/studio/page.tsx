import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { dashboard } from '@/lib/data';
import { Studio } from '@/components/studio';
export default async function StudioPage() {
  const u=await currentUser();
  if(!u)return <section className="wrap page-section empty"><h1>让你的想法在这里发生</h1><p>登录后创建团队、提交作品并跟踪审核。</p><Link href="/login" className="button primary">登录创作工作台 →</Link></section>;
  const d=await dashboard(u);
  return <section className="wrap page-section"><div className="eyebrow muted">YOUR CREATIVE SPACE</div><h1 className="page-title">创作工作台</h1><p className="page-desc">{u.name}，把一个真实问题，变成可以被使用的作品。</p><Studio {...d}/></section>;
}
