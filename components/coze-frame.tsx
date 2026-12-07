'use client';
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';

/**
 * 站内智能体工作台容器。
 * 账号由 /api/coze/session 自动打通，这里只负责承载页面、展示连接状态，
 * 并接收工作台内部桥接脚本发来的路由/登录失效消息。
 */
export function CozeFrame({ url, userName }: { url: string; userName: string }) {
  const [frameKey, setFrameKey] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const [route, setRoute] = useState('');
  const reauthing = useRef(false);

  useEffect(() => {
    setLoaded(false);
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), 9000);
    return () => clearTimeout(timer);
  }, [frameKey]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const data = event.data;
      if (!data || data.source !== 'wuqiong-coze') return;
      if (data.event === 'route' && typeof data.path === 'string') setRoute(data.path);
      if (data.event === 'signin-required' && !reauthing.current) {
        reauthing.current = true;
        // 需要让浏览器重新走一次服务端重定向，不能用客户端路由
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = `/api/coze/session?force=1&next=${encodeURIComponent('/studio/coze')}`;
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return <div className="coze-workbench">
    <div className="coze-workbench-bar">
      <div className="coze-workbench-id">
        <span className={`status-dot ${loaded ? 'live' : ''}`} />
        <strong>智能体工作台</strong>
        <span className="muted">已用「{userName}」的站内账号自动登录</span>
      </div>
      <div className="button-row">
        {route && <span className="coze-route" title={route}>{route}</span>}
        <button className="button secondary" onClick={() => setFrameKey(k => k + 1)}><RefreshCw size={14} /> 刷新</button>
        <a className="button secondary" href={url} target="_blank" rel="noopener noreferrer">新窗口 <ExternalLink size={14} /></a>
      </div>
    </div>
    {slow && !loaded && <p className="hint coze-slow">首次进入需要初始化工作区。若长时间空白，请确认本机工作台服务已经启动。</p>}
    <iframe
      key={frameKey}
      className="coze-workbench-frame"
      src={url}
      title="智能体工作台"
      onLoad={() => setLoaded(true)}
      allow="clipboard-read; clipboard-write; fullscreen"
    />
  </div>;
}
