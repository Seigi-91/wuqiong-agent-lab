export type LinkProbe = { status: 'reachable' | 'login-required' | 'unreachable'; httpStatus: number | null; note: string };

const COZE_HOSTS = ['www.coze.cn', 'coze.cn', 'www.coze.com', 'coze.com'];
const BLOCKED_SEGMENTS = ['console', 'login', 'logout', 'signin', 'signup', 'space', 'workspace', 'auth', 'admin', 'settings', 'api'];
const SENSITIVE_PARAM = /key|token|secret|password|cookie|auth|code/i;

function cozeHosts(): string[] {
  const hosts = [...COZE_HOSTS];
  const base = process.env.COZE_BASE_URL;
  if (base) {
    try { hosts.push(new URL(base).hostname.toLowerCase()); } catch { /* 非法配置在 config 校验中处理 */ }
  }
  return hosts;
}

function isLocal(hostname: string) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

// Coze（扣子）作品分享链接校验。自部署地址通过 COZE_BASE_URL 的主机名加入白名单。
export function validateCozeUrl(value: string): string {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('请输入有效的外部作品 HTTPS 链接'); }
  if (url.username || url.password || url.hash) throw new Error('链接不能包含账号、密码或片段标识');
  const host = url.hostname.toLowerCase();
  const httpsOk = url.protocol === 'https:' || (url.protocol === 'http:' && isLocal(host));
  if (!httpsOk) throw new Error('外部链接必须使用 HTTPS');
  if (url.port && url.port !== '443' && url.port !== '80') throw new Error('链接不能使用非标准端口');
  if (!cozeHosts().includes(host)) throw new Error(`仅接受受信任的平台链接：${cozeHosts().join('、')}`);
  let path: string;
  try { path = decodeURIComponent(url.pathname); } catch { throw new Error('链接路径编码无效'); }
  const segments = path.split('/').filter(Boolean);
  if (!segments.length) throw new Error('链接必须指向具体作品，不能是平台首页');
  if (BLOCKED_SEGMENTS.includes(segments[0].toLowerCase())) throw new Error('不接受控制台、登录、空间管理或接口地址');
  if (/%(?:2f|5c|2e)|\\/i.test(url.pathname)) throw new Error('链接路径包含不允许的字符');
  if ([...url.searchParams.keys()].some(key => SENSITIVE_PARAM.test(key))) throw new Error('链接不能携带密钥或登录凭据参数');
  return url.href;
}

export async function probeCozeUrl(value: string): Promise<LinkProbe> {
  let href: string;
  try { href = validateCozeUrl(value); } catch (e) { return { status: 'unreachable', httpStatus: null, note: (e as Error).message }; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(href, { method: 'GET', redirect: 'manual', signal: controller.signal, headers: { 'user-agent': 'wuqiong-agent-lab/2.0 link-probe' } });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location') || '';
      if (/login|signin|auth|sso|passport/i.test(location)) return { status: 'login-required', httpStatus: res.status, note: '跳转到登录页，需要登录账号' };
      return { status: 'unreachable', httpStatus: res.status, note: `跳转到其他地址：${location.slice(0, 120)}` };
    }
    if (res.status >= 200 && res.status < 300) return { status: 'reachable', httpStatus: res.status, note: '服务可达。单页应用普通路径也可能返回 200，仍须人工确认作品已发布' };
    return { status: 'unreachable', httpStatus: res.status, note: `HTTP ${res.status}` };
  } catch (e) {
    const err = e as Error;
    return { status: 'unreachable', httpStatus: null, note: err.name === 'AbortError' ? '探测超时（5 秒）' : err.message };
  } finally { clearTimeout(timer); }
}

// 历史 AgentVerse 数据只读兼容。新建作品不再提供该选项。
export function validateAgentVerseUrl(value: string): string {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('请输入有效的历史作品 HTTPS 链接'); }
  let decodedPath: string;
  try { decodedPath = decodeURIComponent(url.pathname); } catch { throw new Error('链接路径编码无效'); }
  const segments = decodedPath.split('/').filter(Boolean);
  if (url.protocol !== 'https:' || url.hostname !== 'www.xiaoda.tsinghua.edu.cn' || url.username || url.password || url.port || url.hash ||
      !segments.length || ['console', 'login', 'logout', 'space', 'auth', 'admin'].includes(segments[0].toLowerCase()) ||
      /%(?:2f|5c|2e)|\\/i.test(url.pathname) ||
      [...url.searchParams.keys()].some(key => SENSITIVE_PARAM.test(key))) {
    throw new Error('仅接受原平台作品 HTTPS 地址');
  }
  return url.href;
}

export async function probeAgentVerseUrl(value: string): Promise<LinkProbe> {
  let href: string;
  try { href = validateAgentVerseUrl(value); } catch (e) { return { status: 'unreachable', httpStatus: null, note: (e as Error).message }; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(href, { method: 'GET', redirect: 'manual', signal: controller.signal, headers: { 'user-agent': 'wuqiong-agent-lab/2.0 link-probe' } });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location') || '';
      if (/login|auth|sso|cas|passport/i.test(location)) return { status: 'login-required', httpStatus: res.status, note: '跳转到登录页，需要校内身份' };
      return { status: 'unreachable', httpStatus: res.status, note: `跳转到其他地址：${location.slice(0, 120)}` };
    }
    if (res.status >= 200 && res.status < 300) return { status: 'reachable', httpStatus: res.status, note: '服务可达。单页应用普通路径也可能返回 200，仍需人工确认作品已发布' };
    return { status: 'unreachable', httpStatus: res.status, note: `HTTP ${res.status}` };
  } catch (e) {
    const err = e as Error;
    return { status: 'unreachable', httpStatus: null, note: err.name === 'AbortError' ? '探测超时（5 秒）' : err.message };
  } finally { clearTimeout(timer); }
}
