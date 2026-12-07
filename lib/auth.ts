import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { query } from './db';
import type { User } from './catalog';
import { assertEnvironment } from './config';
export class AppError extends Error { constructor(public status: number, message: string, public code = 'INVALID_REQUEST') { super(message); } }
export async function currentUser(): Promise<User | null> {
  assertEnvironment();
  const token = (await cookies()).get('wq_session')?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(process.env.AUTH_SECRET), { issuer: 'wq-local', audience: 'wq-platform' });
    return (await query<User>('SELECT id,name,role FROM users WHERE id=$1',[payload.sub]))[0] || null;
  } catch { return null; }
}
export async function requireUser(admin = false) {
  const u = await currentUser();
  if (!u) throw new AppError(401,'请先登录后继续','UNAUTHENTICATED');
  if (admin && u.role !== 'admin') throw new AppError(403,'仅赛事管理员可以操作','FORBIDDEN');
  return u;
}
export async function requireRole(roles: User['role'][]) {
  const u = await requireUser();
  if (!roles.includes(u.role)) throw new AppError(403,'当前账号没有该操作权限','FORBIDDEN');
  return u;
}
export async function requireJudge() {
  const u = await requireRole(['judge']);
  const rows = await query<{ id: string; track: 'learn' | 'life'; active: boolean; title: string; org: string }>('SELECT id,track,active,title,org FROM judges WHERE user_id=$1', [u.id]);
  const judge = rows[0];
  if (!judge || !judge.active) throw new AppError(403,'评委资格未启用，请联系赛事管理员','FORBIDDEN');
  return { user: u, judge };
}
export async function signIn(user: User) {
  const token = await new SignJWT({}).setProtectedHeader({alg:'HS256'}).setSubject(user.id).setIssuer('wq-local').setAudience('wq-platform').setIssuedAt().setExpirationTime('8h').sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  (await cookies()).set('wq_session',token,{httpOnly:true,sameSite:'lax',secure:false,path:'/',maxAge:28800});
}
export async function ownTeam(user: User, teamId: string, leader = false) {
  const rows = await query<{owner_id:string}>('SELECT t.owner_id FROM teams t JOIN members m ON m.team_id=t.id WHERE t.id=$1 AND m.user_id=$2',[teamId,user.id]);
  if (!rows.length || (leader && rows[0].owner_id !== user.id)) throw new AppError(403,'没有该团队的操作权限','FORBIDDEN');
}
