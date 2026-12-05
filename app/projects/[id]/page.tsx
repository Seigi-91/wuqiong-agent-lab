import Link from 'next/link';
import { usesDify } from '@/lib/dify';
import { TrackIcon } from '@/components/track-icon';
import { notFound } from 'next/navigation';
import { projects } from '@/lib/data';
import { tracks } from '@/lib/catalog';
import { currentUser } from '@/lib/auth';
import { ExternalTrial } from '@/components/external-trial';
import { WorkflowDiagram } from '@/components/workflow-diagram';
import { Trial } from '@/components/trial';
export default async function Detail({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  const p=(await projects()).find(p=>p.id===id);
  if(!p) notFound();
  const external=p.runtime==='agentverse-link';
  const wf=p.workflow;
  const realAgent=!external&&usesDify(p.id);
  const t=tracks.find(t=>t.id===p.track)!;const u=await currentUser();
  return <section className="wrap page-section"><Link href="/projects" className="back-link">← 返回作品广场</Link><div className="detail-heading"><div><span className={`tag ${t.color}`}>{t.name} / {t.label}</span><h1 className="page-title">{p.title}</h1><p className="page-desc">{p.summary}</p><span className="muted">{p.team_name} · v{p.number}.0 · {external?'AgentVerse · 外部体验':realAgent?'Dify 真实对话 · 本机联调':'本地规则演示'}</span></div><span className={`detail-symbol ${t.color}`}><TrackIcon track={t.id} size={38}/></span></div><div className="detail-grid"><aside className="detail-info" id="about"><h3>它能帮你做什么</h3><p>{p.scenario}</p><h3>试试这样提问</h3><div className="example-text">{p.example}</div><h3>能力与使用边界</h3><p>{realAgent?'已连接外部 Dify 服务，输入会发送至配置的模型服务。回答由 AI 生成，请核验。当前连接仅供本机联调，尚未冻结真实应用版本。':p.limitations}</p><h3>资料来源</h3><p>{realAgent?'知识来源取决于 Dify 应用配置；原示例作品资料说明不代表真实应用能力。':p.sources}</p><h3>体验任务</h3><p>{t.task}</p><span className="tag">{external?'提交资料与链接已固定 · 外部配置未冻结':realAgent?'联调连接 · 不作为冻结评审版本':p.frozen?'评审版本已固定':'等待正式冻结'}</span></aside>{p.paused?<div className="empty">该作品已暂停体验，请等待维护完成。</div>:u?external?<ExternalTrial project={p}/>:<Trial project={p} realAgent={realAgent}/>:<div className="empty" id="try"><h3>登录后，体验这位智能伙伴</h3><p>完成真实尝试后，你的反馈才能成为有效评价。</p><Link className="button primary" href="/login">登录并体验 →</Link></div>}</div>{wf&&<div className="editor-panel workflow-panel"><h3>智能体结构</h3><p className="muted">来自作者导出的 AgentVerse 工作流文件，仅展示节点与连线，不包含提示词、知识库内容或任何密钥。</p><WorkflowDiagram workflow={wf}/></div>}</section>;
}
