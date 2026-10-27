'use client';
import { useRef,useState } from 'react';
import { Paperclip } from 'lucide-react';
export function TextImport({onText,disabled}:{onText:(text:string)=>void;disabled:boolean}) {
  const ref=useRef<HTMLInputElement>(null),[error,setError]=useState('');
  return <div><input ref={ref} type="file" accept=".txt,.md,text/plain,text/markdown" style={{display:'none'}} aria-label="导入文本文件" onChange={async e=>{
    setError('');const f=e.target.files?.[0];if(!f)return;
    try{
      if(!/\.(txt|md)$/i.test(f.name)||f.size>24000)throw new Error('仅支持24KB以内的 UTF-8 TXT / Markdown 文本');
      const value=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
      if(value.includes('\0')||value.length>6000)throw new Error('内容须为纯文本且不超过6000字');
      onText(value);
    }catch(err){setError((err as Error).message);}finally{e.target.value='';}
  }}/><button type="button" className="text-button" disabled={disabled} onClick={()=>ref.current?.click()}><Paperclip size={13}/> 导入 TXT / Markdown</button>{error&&<p className="error" role="alert">{error}</p>}</div>;
}
