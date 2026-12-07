import Link from 'next/link';
import { currentUser } from '@/lib/auth';
import { judgeProfile } from '@/lib/data';
import { JudgePanel } from '@/components/judge';

export default async function JudgePage() {
  const u = await currentUser();
  if (!u || u.role !== 'judge') return <section className="wrap page-section empty">
    <h1>评委工作台</h1>
    <p>此页面仅授予评审权限的评委可访问。评委按赛道分配，只看到本赛道作品。</p>
    <Link href="/login" className="button secondary">切换身份</Link>
  </section>;
  const profile = await judgeProfile(u.id);
  if (!profile || !profile.active) return <section className="wrap page-section empty">
    <h1>评委资格未启用</h1>
    <p>你的账号尚未被加入评委名单，或当前已停用。</p>
  </section>;
  return <section className="wrap page-section">
    <div className="eyebrow muted">JUDGE WORKBENCH</div>
    <h1 className="page-title">评委复审</h1>
    <p className="page-desc">初审由大众评审与评审 Agent 共同完成；复审只看本赛道被分配作品，逐维打星并写明依据。</p>
    <JudgePanel />
  </section>;
}
