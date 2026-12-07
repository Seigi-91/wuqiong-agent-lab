import { createHmac } from 'node:crypto';
import { query } from './db';
import type { User } from './catalog';

/** Coze Studio 单点登录：把本站账号映射为稳定的影子账号，自动注册/登录并拿回 session_key。 */

type CozeEnvelope<T> = { code: number; msg?: string; data?: T };
type CozeUser = { user_id_str?: string; email?: string; name?: string };
export type CozeSession = { value: string; maxAge: number; cozeUserId: string };

const cache = globalThis as unknown as {
  wqCozeCache?: Map<string, { session: CozeSession; expiresAt: number }>;
};

export class CozeUnavailableError extends Error {
  constructor(message = '智能体工作台暂时不可用') { super(message); }
}

export function cozeStudioUrl() {
  return (process.env.COZE_STUDIO_URL || 'http://localhost:8888').replace(/\/+$/, '');
}

/**
 * 按浏览器实际访问的主机名拼出工作台地址。
 * 平台用 localhost 打开时 Cookie 只在 localhost 生效，用 127.0.0.1 或局域网地址打开时同理，
 * 因此内嵌页必须与平台同主机，单点登录 Cookie 才能带进 iframe。
 */
export function cozeStudioUrlForHost(host: string) {
  const base = new URL(cozeStudioUrl());
  const hostname = (host.split(':')[0] || base.hostname);
  return `${base.protocol}//${hostname}:${base.port || '8888'}`;
}

function ssoSecret() {
  return process.env.COZE_SSO_SECRET || process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.AUTH_SECRET || 'wuqiong-coze-local';
}

export function cozeIdentity(user: Pick<User, 'id'>) {
  const local = (user.id.toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'user').slice(0, 40);
  const email = `${local}@wuqiong.local`;
  const digest = createHmac('sha256', ssoSecret()).update(`coze:${user.id}`).digest('base64url');
  return { email, password: `Wq-${digest.slice(0, 20)}` };
}

async function call(path: string, payload: Record<string, string>) {
  let res: Response;
  try {
    res = await fetch(`${cozeStudioUrl()}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new CozeUnavailableError();
  }
  const raw = await res.text();
  let json: CozeEnvelope<CozeUser> = { code: -1 };
  try { json = JSON.parse(raw); } catch { /* 非 JSON 响应按失败处理 */ }
  const cookie = res.headers.get('set-cookie') || '';
  const sessionKey = cookie.match(/session_key=([^;,\s]+)/)?.[1] || '';
  return { ok: res.ok && json.code === 0, code: json.code, msg: json.msg || '', sessionKey, userId: json.data?.user_id_str || '' };
}

function remember(userId: string, session: CozeSession) {
  const map = (cache.wqCozeCache ??= new Map());
  map.set(userId, { session, expiresAt: Date.now() + 10 * 60_000 });
}

async function postWithSession(path: string, payload: unknown, sessionKey: string) {
  try {
    await fetch(`${cozeStudioUrl()}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: `session_key=${sessionKey}` },
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
  } catch { /* 语言偏好写入失败不影响登录与对话 */ }
}

/** 把影子账号的语言偏好固定为简体中文（工作台会强制使用账号语言）。 */
export async function ensureCozeLocale(sessionKey: string) {
  await postWithSession('/api/user/update_profile', { locale: 'zh-CN' }, sessionKey);
}

/** 已缓存的 Coze 会话（仅内存，10 分钟内复用，避免每次进页面都打登录接口）。 */
export function cachedCozeSession(userId: string): CozeSession | null {
  const hit = cache.wqCozeCache?.get(userId);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) { cache.wqCozeCache?.delete(userId); return null; }
  return hit.session;
}

/** 清除缓存，用于强制重新登录（例如 Coze 数据被重置后）。 */
export function forgetCozeSession(userId: string) {
  cache.wqCozeCache?.delete(userId);
}

/** 确保该本站用户拥有可用的 Coze 登录态；不存在则自动注册，然后登录。 */
export async function ensureCozeSession(user: Pick<User, 'id'>): Promise<CozeSession> {
  const cached = cachedCozeSession(user.id);
  if (cached) return cached;
  const { email, password } = cozeIdentity(user);

  let login = await call('/api/passport/web/email/login/', { email, password });
  if (!login.sessionKey) {
    // 首次进入：自动开通影子账号。已存在时会返回非 0 错误码，忽略后重试登录。
    await call('/api/passport/web/email/register/v2/', { email, password });
    login = await call('/api/passport/web/email/login/', { email, password });
  }
  if (!login.sessionKey) throw new CozeUnavailableError('无法创建工作台登录态');

  const session: CozeSession = { value: login.sessionKey, maxAge: 30 * 24 * 3600, cozeUserId: login.userId };
  remember(user.id, session);
  await ensureCozeLocale(session.value);
  await query(
    `INSERT INTO coze_accounts(user_id,coze_email,coze_user_id,last_login_at) VALUES($1,$2,$3,now())
     ON CONFLICT(user_id) DO UPDATE SET coze_email=excluded.coze_email,coze_user_id=excluded.coze_user_id,last_login_at=now()`,
    [user.id, email, login.userId]
  ).catch(() => { /* 账号表尚未迁移时不影响登录本身 */ });
  return session;
}
