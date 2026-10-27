'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { User } from '@/lib/catalog';
import { api } from './ui';
export function Login({users}:{users:User[]}) {
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);const router=useRouter();
  return <><div className="login-grid">{users.map(u=><button className="login-card" disabled={busy} key={u.id} onClick={async()=>{setBusy(true);try{await api('demo-login','POST',{userId:u.id});router.push(u.role==='admin'?'/admin':u.id==='reviewer'?'/reviews':'/studio');router.refresh();}catch(e){setError((e as Error).message);setBusy(false);}}}><span className="login-avatar">{u.name[0]}</span><strong>{u.name}</strong><small>{u.role==='admin'?'审核、冻结与结果管理':u.id==='reviewer'?'体验作品与提交评价':'团队创作与作品提交'}</small><span className="inline-link">进入演示 →</span></button>)}</div>{error&&<p role="alert" className="error">{error}</p>}</>;
}
