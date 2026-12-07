'use client';
import { useEffect, useState } from 'react';
import type { Project } from '@/lib/catalog';
import { api } from './ui';
import { StarRating } from './star-rating';
import { rubricFor } from '@/lib/rubrics';

type Evidence={id:string;project_id:string;test_query:string;test_result:string;feedback:string;completed:boolean};
export function ExternalTrial({project:p}:{project:Project}) {
  const rubric=rubricFor(p.track);
  const platform=p.runtime==='agentverse-link'?'历史外部链接':'站内智能体历史版';
  const [trial,setTrial]=useState(''),[query,setQuery]=useState(''),[result,setResult]=useState(''),[feedback,setFeedback]=useState('');
  const [confirmed,setConfirmed]=useState(false),[scores,setScores]=useState([3,3,3,3]),[comment,setComment]=useState('');
  const [busy,setBusy]=useState(false),[restoring,setRestoring]=useState(true),[error,setError]=useState(''),[saved,setSaved]=useState(false),[fallback,setFallback]=useState('');
  useEffect(()=>{
    let disposed=false;
    const tid=new URL(window.location.href).searchParams.get('externalTrial');
    async function restore(){
      try {
        if(tid){const t=await api<Evidence>(`external-trials/${encodeURIComponent(tid!)}`,'GET');
          if(t.project_id!==p.id)throw new Error('该体验记录不属于当前作品');
          if(!disposed){setTrial(t.id);setQuery(t.test_query);setResult(t.test_result);setFeedback(t.feedback);}
        }
      }catch(e){if(!disposed)setError((e as Error).message);}finally{if(!disposed)setRestoring(false);}
    }
    void restore();return()=>{disposed=true;};
  },[p.id]);
  async function launch(){
    // Open synchronously from the user's click to avoid asynchronous popup blocking.
    const tab=window.open('about:blank','_blank');
    if(tab)tab.opener=null;
    setBusy(true);setError('');setSaved(false);
    try {
      const t=await api<{id:string;url:string}>('external-trials','POST',{projectId:p.id});
      setTrial(t.id);setQuery('');setResult('');setFeedback('');setConfirmed(false);setFallback(t.url);
      const url=new URL(window.location.href);url.searchParams.set('externalTrial',t.id);url.hash='try';window.history.replaceState(null,'',url);
      if(tab)tab.location.replace(t.url);
    }catch(e){tab?.close();setError((e as Error).message);}finally{setBusy(false);}
  }
  async function submit(){
    setBusy(true);setError('');setSaved(false);
    try {
      await api(`trials/${trial}/feedback`,'POST',{testQuery:query,testResult:result,feedback,completed:true,externalConfirmed:confirmed});
      await api('reviews','PUT',{projectId:p.id,trialId:trial,scores,comment});
      setSaved(true);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <div id="try">
    <div className="editor-panel"><span className="tag">{platform} 外部体验</span><h2>先体验，再把反馈带回来。</h2>
      <p>访问要求：{p.login_requirement}</p><p>提交版本：{p.external_version}</p>
      <p>将打开{platform}页面，请使用你自己的账号。保留本页，体验后切回填写评价；刷新本页可恢复体验记录。</p>
      <p className="hint">本站只登记跳转意向，不能确认外部对话是否完成，也不能冻结外部智能体配置。访问失败同样可以如实反馈。</p>
      <button className="button primary" disabled={busy||restoring} onClick={launch}>{busy?'处理中…':trial?'重新开始外部体验':`前往 ${platform} 体验 ↗`}</button>
      {fallback&&<p><a href={fallback} target="_blank" rel="noopener noreferrer">若新窗口未打开，点击此前往体验 ↗</a></p>}
    </div>
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="review-panel"><h3>返回后填写体验与评分</h3><p className="muted">外部评价先进入待复核状态，经管理员核查后才计入有效分数。</p>
      {restoring?<p role="status">正在恢复体验记录…</p>:!trial?<p className="hint">请先点击“前往 {platform} 体验”建立本人的体验记录。</p>:null}
      <fieldset disabled={!trial||busy||restoring}>
        <label>实际测试的问题<textarea value={query} onChange={e=>{setQuery(e.target.value);setSaved(false);}} maxLength={2000} rows={3} placeholder="至少5字，请填写你实际提出的问题"/></label>
        <label>实际结果或失败情况<textarea value={result} onChange={e=>{setResult(e.target.value);setSaved(false);}} maxLength={3000} rows={3} placeholder="至少10字；如访问失败，请说明错误和操作过程"/></label>
        <label>核对反馈<textarea value={feedback} onChange={e=>{setFeedback(e.target.value);setSaved(false);}} maxLength={2000} rows={3} placeholder="至少10字，说明哪些符合预期、哪些有问题"/></label>
        <label className="external-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> 我已返回，并如实填写了本次尝试（含访问失败）的结果。</label>
        <div className="score-inputs">{rubric.dimensions.map((d,i)=><div key={d.key} className="score-row"><span title={d.desc}>{d.name}</span><StarRating label={d.name} value={scores[i]} onChange={n=>setScores(a=>a.map((x,j)=>j===i?n:x))}/></div>)}</div>
        <label>总体评价<textarea value={comment} onChange={e=>{setComment(e.target.value);setSaved(false);}} maxLength={2000} rows={2}/></label>
        <button className="button dark" disabled={!confirmed||query.trim().length<5||result.trim().length<10||feedback.trim().length<10||!comment.trim()} onClick={submit}>{busy?'保存中…':'提交 / 更新外部评价'}</button>
      </fieldset>
      {saved&&<p className="success" role="status">评价已提交，待管理员复核；尚未计入有效分数。</p>}
    </div>
  </div>;
}
