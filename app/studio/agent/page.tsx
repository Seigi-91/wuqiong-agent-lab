import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { query } from '@/lib/db';
import { cozeStudioUrl } from '@/lib/coze-studio';
import { AgentStudio } from '@/components/agent-studio';

export const dynamic = 'force-dynamic';

export default async function AgentStudioPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const u = await currentUser();
  if (!u) return <section className="wrap page-section empty">
    <h1>智能体工作台</h1>
    <p>请先登录，再把智能体关联到自己的作品。</p>
    <Link href="/login" className="button secondary">去登录</Link>
  </section>;
  const { project } = await searchParams;
  const projects = await query<{ id: string; title: string; runtime: string; status: string; bot_id?: string; workspace_id?: string; source_url?: string }>(
    `SELECT p.id,v.title,v.runtime,v.status,cb.bot_id,cb.workspace_id,cb.source_url
     FROM projects p
     JOIN members m ON m.team_id=p.team_id
     JOIN versions v ON v.project_id=p.id AND v.number=(SELECT max(number) FROM versions WHERE project_id=p.id)
     LEFT JOIN coze_bots cb ON cb.project_id=p.id
     WHERE m.user_id=$1 ORDER BY v.title`, [u.id]);
  return <section className="wrap page-section">
    <Link className="back-link" href="/studio">← 返回创作工作台</Link>
    <div className="eyebrow muted">AGENT WORKBENCH</div>
    <h1 className="page-title">把智能体关联到作品</h1>
    <p className="page-desc">站内智能体统一使用智能体工作台。你的本站账号已经打通，进工作台不需要再登录；创建好后把智能体链接粘贴到这里即可。搭建智能体时，模型请选择你在“我的模型 API”导入的模型（名称形如“gpt-4o-mini（你的昵称 导入）”）。</p>
    <AgentStudio projects={projects} initialProjectId={project} workspaceUrl={cozeStudioUrl()} />
  </section>;
}
