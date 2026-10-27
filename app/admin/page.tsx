import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { Admin } from '@/components/admin';
export default async function AdminPage() {
  const u=await currentUser();
  if(!u||u.role!=='admin')return <section className="wrap page-section empty"><h1>赛事管理区</h1><p>此页面仅赛事管理员可访问。</p><Link href="/login" className="button secondary">切换身份</Link></section>;
  return <section className="wrap page-section"><div className="eyebrow muted">COMPETITION CONTROL ROOM</div><h1 className="page-title">赛事管理后台</h1><p className="page-desc">让每一次创作被看见，让每一份评价有依据。</p><Admin/></section>;
}
