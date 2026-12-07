'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Menu, X, Infinity as InfinityIcon } from 'lucide-react';
import { useState } from 'react';
import type { User } from '@/lib/catalog';
import { Action } from './ui';
export function Nav({user}:{user:User|null}) {
  const pathname=usePathname(),[open,setOpen]=useState(false);
  const links:[string,string][]=[['/','首页'],['/projects','探索作品'],['/tracks','赛道指南'],['/results','赛事榜单'],['/reviews','我的评审']];
  if(user?.role==='judge')links.push(['/judge','评委工作台']);
  return <header className="nav"><div className="nav-inner"><Link className="brand" href="/"><span className="brand-icon"><InfinityIcon size={31} strokeWidth={2}/></span><span>无穹<span className="brand-small">AGENT LAB</span></span></Link><nav className={open?'nav-links open':'nav-links'}>{links.map(([href,label])=><Link key={href} href={href} className={pathname===href?'active':''} onClick={()=>setOpen(false)}>{label}</Link>)}</nav><div className="nav-right">{user?<><span className="user-name">{user.name}</span>{user.role==='admin'&&<Link href="/admin" className="admin-link">管理后台</Link>}<Action path="logout" className="text-button">退出</Action></>:<Link href="/login" className="login-link">登录</Link>}<Link href="/studio" className="button dark nav-cta">创作工作台 <ArrowUpRight size={15}/></Link><button className="mobile-toggle" aria-label={open ? '收起导航' : '展开导航'} aria-expanded={open} onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button></div></div></header>;
}
