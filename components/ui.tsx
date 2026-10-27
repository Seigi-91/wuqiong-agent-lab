'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
export async function api<T=Record<string,unknown>>(path:string,method='POST',body?:unknown):Promise<T> {
  const res=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok) throw new Error(data.error?.message||'操作未完成'); return data;
}
export function Action({path,body,children,confirm,className='button secondary'}:{path:string;body?:unknown;children:React.ReactNode;confirm?:string;className?:string}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('');const router=useRouter();
  return <><button className={className} disabled={busy} onClick={async()=>{if(confirm&&!window.confirm(confirm))return;setBusy(true);setError('');try{await api(path,'POST',body);router.refresh();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{busy?'处理中…':children}</button>{error&&<span role="alert" className="error">{error}</span>}</>;
}
