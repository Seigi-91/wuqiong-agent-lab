import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { cozeStudioUrlForHost, ensureCozeLocale } from '@/lib/coze-studio';
import { CozeFrame } from '@/components/coze-frame';

export const dynamic = 'force-dynamic';

// 给工作台 HTML 加版本参数，避免浏览器沿用未注入主题的旧缓存。
const FRAME_VERSION = '20261207';

export default async function CozeStudioPage({ searchParams }: { searchParams: Promise<{ coze?: string; sso?: string }> }) {
  const u = await currentUser();
  if (!u) return <section className="wrap page-section empty">
    <h1>智能体工作台</h1>
    <p>请先登录，再进入站内智能体工作台。</p>
    <Link href="/login" className="button secondary">去登录</Link>
  </section>;

  const { coze, sso } = await searchParams;

  // 每次从平台进入工作台都强制重新登录一次：会话缓存在 Coze 重启后可能失效，
  // 失效时工作台会退回它自己的登录/注册页，这里从源头避免。
  if (!coze && sso !== '1') {
    redirect(`/api/coze/session?force=1&next=${encodeURIComponent('/studio/coze?sso=1')}`);
  }

  const host = (await headers()).get('host') || 'localhost';
  const url = `${cozeStudioUrlForHost(host)}/?wq=${FRAME_VERSION}`;
  const sessionKey = (await cookies()).get('session_key')?.value;

  // 已有会话也统一成简体中文，避免历史账号仍显示英文。
  if (sessionKey) await ensureCozeLocale(sessionKey);

  if (coze) return <section className="wrap page-section">
    <Link className="back-link" href="/studio">← 返回创作工作台</Link>
    <div className="eyebrow muted">AGENT WORKBENCH</div>
    <h1 className="page-title">暂时连不上智能体工作台</h1>
    <p className="page-desc">本站账号与工作台的自动登录没有完成。通常是本机工作台服务没有启动。</p>
    <div className="info-box">
      <h3>可以这样处理</h3>
      <p>确认 Docker Desktop 已运行，并执行 <code>docker compose up -d</code> 启动工作台服务；然后回到这里重试。</p>
    </div>
    <div className="button-row">
      <Link className="button primary" href={`/api/coze/session?force=1&next=${encodeURIComponent('/studio/coze?sso=1')}`} prefetch={false}>重新连接</Link>
      <a className="button secondary" href={url} target="_blank" rel="noopener noreferrer">直接打开工作台原始页面</a>
      <Link className="button secondary" href="/studio">返回创作工作台</Link>
    </div>
  </section>;

  return <section className="wrap coze-shell">
    <div className="coze-heading">
      <div>
        <Link className="back-link" href="/studio">← 返回创作工作台</Link>
        <div className="eyebrow muted">AGENT WORKBENCH</div>
        <h1 className="page-title">智能体工作台</h1>
        <p className="page-desc">创建智能体、编排工作流并发布。你的站内账号已经打通，进入后无需再次登录。</p>
      </div>
    </div>
    <CozeFrame url={url} userName={u.name} />
  </section>;
}
