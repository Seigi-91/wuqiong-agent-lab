'use client';
import { useState, useRef } from 'react';
import { Send, RotateCcw, Square, MessageCircle, CheckCircle2, Infinity as InfinityIcon } from 'lucide-react';
import type { Project } from '@/lib/catalog';
import { api } from './ui';
import { TextImport } from './text-import';
export function Trial({project:p,realAgent=false}:{project:Project;realAgent?:boolean}) {
  const [input,setInput]=useState(p.example),[output,setOutput]=useState(''),[trial,setTrial]=useState(''),[busy,setBusy]=useState(false),[attempted,setAttempted]=useState(false),[error,setError]=useState('');
  const [feedback,setFeedback]=useState(''),[scores,setScores]=useState([3,3,3,3]),[comment,setComment]=useState(''),[saved,setSaved]=useState(false),[saving,setSaving]=useState(false);
  const runId=useRef('');
  async function run() {
    runId.current='';setBusy(true);setError('');setOutput('');setSaved(false);setAttempted(false);
    try {
      let tid=trial;if(!tid){tid=(await api<{id:string}>('trials','POST',{projectId:p.id})).id;setTrial(tid);}
      const res=await fetch('/api/runs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({trialId:tid,query:input,idem:crypto.randomUUID()})});
      if(!res.ok)throw new Error((await res.json()).error.message);
      const reader=res.body!.getReader(),decoder=new TextDecoder();let buffer='';
      while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const events=buffer.split('\n\n');buffer=events.pop()||'';for(const event of events){if(!event.startsWith('data: '))continue;const e=JSON.parse(event.slice(6));runId.current=e.runId;if(e.type==='text_delta')setOutput(prev=>prev+e.data.text);if(e.type==='completed')setAttempted(true);if(e.type==='failed'){setError(e.data.message);setAttempted(true);}}}
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function review() {
    setSaving(true);setError('');
    try{await api(`trials/${trial}/feedback`,'POST',{feedback,completed:true});await api('reviews','PUT',{projectId:p.id,trialId:trial,scores,comment});setSaved(true);}catch(e){setError((e as Error).message);}finally{setSaving(false);}
  }
  return <div id="try"><div className="trial-panel"><div className="panel-heading"><span><MessageCircle size={18}/> 在线体验</span><span className="tag">{realAgent?'Dify 真实对话':'规则演示'}</span></div><div className="trial-content">{output?<pre className="agent-output" aria-live="polite">{output}</pre>:<div className="trial-welcome"><span className="trial-logo"><InfinityIcon size={48}/></span><h3>你好，让我们从一个问题开始。</h3><p>{realAgent?'输入将发送至已配置的 Dify 应用。支持连续追问；新会话会清除上下文。':'这里的输出由固定规则生成，用于验证试用和评审流程。'}</p></div>}</div><div className="trial-input"><TextImport onText={setInput} disabled={busy}/><label htmlFor="query">你的任务</label><textarea id="query" value={input} onChange={e=>setInput(e.target.value)} maxLength={6000} rows={4} disabled={busy}/><div className="input-actions"><button className="text-button" disabled={busy} onClick={()=>{setTrial('');setOutput('');setAttempted(false);setSaved(false);setError('');}}><RotateCcw size={14}/> 新的会话</button>{busy?<button className="button secondary" onClick={()=>api('runs','DELETE',{runId:runId.current}).catch(e=>setError(e.message))}><Square size={13}/> 停止</button>:<button className="button primary" disabled={input.trim().length<3} onClick={run}>开始体验 <Send size={14}/></button>}</div></div></div>{error&&<p className="error" role="alert">{error}</p>}<div className="review-panel"><h3>让它变得更好</h3><p className="muted">完成一次任务尝试后再评分。失败体验也值得被记录。</p>{realAgent&&<p className="hint">当前为真实服务联调，暂不计入比赛评分。</p>}<fieldset disabled={realAgent||!attempted||busy||saving}><label>任务核对反馈<textarea value={feedback} onChange={e=>setFeedback(e.target.value)} placeholder="核对了哪些信息？哪些准确，哪些需要改进？" required rows={2}/></label><div className="score-inputs">{['任务完成度','结果有用性','操作清晰度','再次使用意愿'].map((name,i)=><label key={name}>{name}<select value={scores[i]} onChange={e=>setScores(v=>v.map((x,j)=>j===i?Number(e.target.value):x))}>{[0,1,2,3,4,5].map(n=><option key={n} value={n}>{n} 分{n===0?' · 未完成':n===5?' · 很好':''}</option>)}</select></label>)}</div><label>总体评价<textarea value={comment} onChange={e=>setComment(e.target.value)} placeholder="给创作者留下一条具体建议" rows={2}/></label><button className="button dark" disabled={!feedback.trim()||!comment.trim()} onClick={review}>{saving?'保存中…':saved?<><CheckCircle2 size={15}/> 评价已保存</>:'提交 / 更新评价'}</button></fieldset>{!attempted&&<p className="hint">先点击“开始体验”，完成一次任务尝试即可解锁。</p>}</div></div>;
}
