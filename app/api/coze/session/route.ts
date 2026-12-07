import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { ensureCozeSession, forgetCozeSession, CozeUnavailableError } from '@/lib/coze-studio';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 本站账号 → Coze Studio 会话的单点登录入口。
 * 首次访问自动开通影子账号，之后直接登录；成功后把 session_key 写到 localhost，
 * Coze 的 8888 端口可以直接读取，因此用户不需要再登录一次。
 */
export async function GET(req: NextRequest) {
  const rawNext = req.nextUrl.searchParams.get('next') || '/studio/coze';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/studio/coze';
  const force = req.nextUrl.searchParams.get('force') === '1';
  // Next 在开发模式下会把 req.url 归一成 localhost，这里必须用浏览器实际使用的 Host，
  // 否则 127.0.0.1 / 局域网地址访问时会跳到另一个主机，导致登录 Cookie 丢失。
  const host = req.headers.get('host') || req.nextUrl.host;
  const origin = `${req.nextUrl.protocol}//${host}`;

  const user = await currentUser();
  if (!user) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, origin));
  }

  if (force) forgetCozeSession(user.id);

  try {
    const session = await ensureCozeSession(user);
    const res = NextResponse.redirect(new URL(next, origin));
    res.cookies.set('session_key', session.value, {
      httpOnly: true,
      sameSite: 'lax',
      secure: (process.env.APP_URL || '').startsWith('https://'),
      path: '/',
      maxAge: session.maxAge,
    });
    return res;
  } catch (e) {
    const reason = e instanceof CozeUnavailableError ? 'offline' : 'error';
    return NextResponse.redirect(new URL(`/studio/coze?coze=${reason}`, origin));
  }
}
