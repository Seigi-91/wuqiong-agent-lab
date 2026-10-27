import type { Metadata } from 'next';
import Link from 'next/link';
import { Infinity as InfinityIcon } from 'lucide-react';
import { Nav } from '@/components/nav';
import { currentUser } from '@/lib/auth';
import { isDemo } from '@/lib/config';
import './globals.css';
export const metadata:Metadata={title:{default:'无穹 Agent Lab · 让想法发生',template:'%s · 无穹 Agent Lab'},description:'无穹书院智能体创意大赛 · 从真实需求出发，让智能体走进书院生活'};
export const dynamic='force-dynamic';
export default async function Layout({children}:{children:React.ReactNode}) {
  const user=await currentUser();
  return <html lang="zh-CN"><body><a className="skip-link" href="#main-content">跳到主要内容</a><Nav user={user}/>{isDemo()&&<div className="demo-banner"><span className="status-dot"/> 本地开发预览 · 使用示例身份，智能体服务状态以作品详情为准</div>}<main id="main-content">{children}</main><footer><Link href="/" className="footer-brand"><InfinityIcon size={20}/> 无穹 Agent Lab</Link><span>从一个想法，到一种可能。</span><span>无穹智能体创意大赛 · 筹备版</span></footer></body></html>;
}
