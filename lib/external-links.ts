export function validateAgentVerseUrl(value: string): string {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('请输入有效的 AgentVerse HTTPS 体验链接'); }
  let decodedPath: string;
  try { decodedPath = decodeURIComponent(url.pathname); } catch { throw new Error('链接路径编码无效'); }
  const segments = decodedPath.split('/').filter(Boolean);
  if (url.protocol !== 'https:' || url.hostname !== 'www.xiaoda.tsinghua.edu.cn' || url.username || url.password || url.port || url.hash ||
      !segments.length || ['console','login','logout','space','auth','admin'].includes(segments[0].toLowerCase()) ||
      /%(?:2f|5c|2e)|\\/i.test(url.pathname) ||
      [...url.searchParams.keys()].some(key => /key|token|secret|password|cookie|auth|code/i.test(key))) {
    throw new Error('仅接受 www.xiaoda.tsinghua.edu.cn 的 HTTPS 作品体验链接；不接受控制台、登录、工作空间地址或含密钥的链接');
  }
  return url.href;
}

export type LinkProbe = { status: 'reachable' | 'login-required' | 'unreachable'; httpStatus: number | null; note: string };
// 可达性探测：仅作为管理员核查的参考信号，不证明作品已发布，不替代人工判断，也不参与计分。
// 该站是单页应用，多数路径都会返回 200，因此 2xx 只能说明服务可达。
export async function probeAgentVerseUrl(value: string): Promise<LinkProbe> {
  let href: string;
  try { href = validateAgentVerseUrl(value); } catch (e) { return { status: 'unreachable', httpStatus: null, note: (e as Error).message }; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(href, { method: 'GET', redirect: 'manual', signal: controller.signal, headers: { 'user-agent': 'wuqiong-agent-lab/1.0 link-probe' } });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location') || '';
      if (/login|auth|sso|cas|passport/i.test(location)) return { status: 'login-required', httpStatus: res.status, note: '跳转到登录页，需校内身份才能打开' };
      return { status: 'unreachable', httpStatus: res.status, note: `跳转到其他地址：${location.slice(0, 120)}` };
    }
    if (res.status >= 200 && res.status < 300) return { status: 'reachable', httpStatus: res.status, note: '服务可达。该站为单页应用，普通路径也可能返回 200，仍须人工确认作品已发布' };
    return { status: 'unreachable', httpStatus: res.status, note: `HTTP ${res.status}` };
  } catch (e) {
    const err = e as Error;
    return { status: 'unreachable', httpStatus: null, note: err.name === 'AbortError' ? '探测超时（5 秒）' : err.message };
  } finally { clearTimeout(timer); }
}
