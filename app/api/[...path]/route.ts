import { validateAgentVerseUrl, validateCozeUrl, probeCozeUrl, probeAgentVerseUrl, type LinkProbe } from '@/lib/external-links';
import { usesDify } from '@/lib/dify';
import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { z, ZodError } from 'zod';
import { currentUser, requireUser, requireJudge, signIn, ownTeam, AppError } from '@/lib/auth';
import { db, query, id, audit } from '@/lib/db';
import { isDemo } from '@/lib/config';
import { demoUsers, type User } from '@/lib/catalog';
import { dashboard, projects, results, settings, publicResults, screeningRows, judgeRows, judgeQueue } from '@/lib/data';
import { csvCell, combineInitial, type Weights } from '@/lib/scores';
import { parseWorkflow } from '@/lib/workflow';
import { rubricFor, starsToScore, validateStars } from '@/lib/rubrics';
import { scoreProject } from '@/lib/review-agent';
import { encryptSecret, decryptSecret, maskKey, encryptionAvailable, CredentialKeyError } from '@/lib/crypto';
import { agentProfileSchema, BUILTIN_RUNTIME, STATION_RUNTIME, isExternalRuntime, isStationRuntime } from '@/lib/agent-profile';
import { parseCozeBot } from '@/lib/coze-bot';
import { chatWithCozeBot } from '@/lib/coze-chat';
import { ensureCozeSession } from '@/lib/coze-studio';
import { registerCozeModel, deleteCozeModel } from '@/lib/coze-model';
import { chatCompletion, modelErrorMessage, ModelError } from '@/lib/model-client';
import { loadUserModelApi, resolveCompatibleCredential, compatibleReady } from '@/lib/user-model-api';
import { cookies } from 'next/headers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const externalRuntime = isExternalRuntime;
const text = (max = 3000) => z.string().trim().min(1).max(max);
const versionSchema = z.object({title:text(80),summary:text(200),scenario:text(),example:text(),limitations:text(),sources:text(),runtime:z.enum(['coze-studio','builtin-agent','mock-v1','coze-agent','agentverse-link']).default('coze-studio'),external_url:z.string().max(2000).default(''),login_requirement:z.string().trim().max(300).default(''),external_version:z.string().trim().max(200).default('')}).superRefine((v,ctx)=>{
  if(externalRuntime(v.runtime)) {
    try {
      if(v.runtime==='coze-agent') validateCozeUrl(v.external_url);
      else validateAgentVerseUrl(v.external_url);
    } catch(e) { ctx.addIssue({code:'custom',path:['external_url'],message:(e as Error).message}); }
    if(!v.login_requirement)ctx.addIssue({code:'custom',path:['login_requirement'],message:'请说明访问者的登录要求'});
    if(!v.external_version)ctx.addIssue({code:'custom',path:['external_version'],message:'请填写外部版本标识与提交日期'});
  }
});
const connectionSchema = z.object({
  provider: z.enum(['coze','openai-compatible','custom']),
  baseUrl: z.string().trim().max(500).default(''),
  model: z.string().trim().max(120).default(''),
  apiKey: z.string().trim().max(500).optional(),
  clearKey: z.boolean().optional(),
}).superRefine((v,ctx)=>{
  if(!v.baseUrl)ctx.addIssue({code:'custom',path:['baseUrl'],message:'站内智能体需要填写模型接口地址'});
  if(!v.model)ctx.addIssue({code:'custom',path:['model'],message:'请填写模型标识'});
  if(!v.baseUrl) return;
  try {
    const u=new URL(v.baseUrl);
    const local=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
    if(!(u.protocol==='https:'||(u.protocol==='http:'&&local)))ctx.addIssue({code:'custom',path:['baseUrl'],message:'接口地址必须使用 HTTPS（本机调试可用 http://localhost）'});
    if(u.username||u.password||u.search||u.hash)ctx.addIssue({code:'custom',path:['baseUrl'],message:'接口地址不能包含账号、查询参数或片段'});
  } catch { ctx.addIssue({code:'custom',path:['baseUrl'],message:'接口地址不是合法 URL'}); }
});
const ok = (data: unknown) => NextResponse.json(data);
type Context = { params: Promise<{path:string[]}> };
async function body(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 64000) throw new AppError(413,'请求内容过大');
  try { return JSON.parse(raw || '{}'); } catch { throw new AppError(400,'请求格式错误'); }
}
async function ownProject(user:User,pid:string) {
  const p = (await query<{team_id:string}>('SELECT team_id FROM projects WHERE id=$1',[pid]))[0];
  if (!p) throw new AppError(404,'作品不存在');
  await ownTeam(user,p.team_id); return p;
}
async function builtinReady(pid:string) {
  return compatibleReady(pid);
}
async function stationReady(pid:string) {
  const bot=(await query<{bot_id:string}>('SELECT bot_id FROM coze_bots WHERE project_id=$1',[pid]))[0];
  return !!bot?.bot_id;
}
const chatBuckets=globalThis as unknown as {wqChatBuckets?:Map<string,number[]>};
function takeChatSlot(userId:string) {
  const buckets=chatBuckets.wqChatBuckets??=new Map<string,number[]>();
  const now=Date.now(), recent=(buckets.get(userId)||[]).filter(t=>now-t<60000);
  if(recent.length>=20) throw new AppError(429,'对话过于频繁，请稍后再试');
  recent.push(now); buckets.set(userId,recent);
}
async function handle(req:NextRequest, ctx:Context) {
  try {
    const path = (await ctx.params).path, p = path.join('/'), method = req.method;
    if (method !== 'GET') {
      const origin = req.headers.get('origin');
      if (!origin || origin !== new URL(process.env.APP_URL || 'http://localhost:3000').origin) throw new AppError(403,'请求来源不符');
    }
    if (p === 'health') { await db(); return ok({status:'ok',mode:isDemo()?'demo':'real'}); }
    if (p === 'me') return ok(await currentUser());
    if (p === 'projects' && method === 'GET') return ok(await projects());
    if (p === 'demo-login' && method === 'POST') {
      if (!isDemo() || !['localhost','127.0.0.1','[::1]'].includes(req.nextUrl.hostname)) throw new AppError(403,'演示登录仅限本机');
      const b = z.object({userId:text(80)}).parse(await body(req));
      const u = demoUsers.find(u=>u.id===b.userId); if (!u) throw new AppError(400,'演示身份不存在');
      await db(); await signIn(u); return ok({ok:true});
    }
    if (p === 'logout' && method === 'POST') { (await cookies()).delete('wq_session'); return ok({ok:true}); }
    if (p === 'results' && method === 'GET') return ok(await publicResults());
    const u = await requireUser();
    if (p === 'me/model-api' && method === 'GET') {
      const api = await loadUserModelApi(u.id);
      return ok({ api: api ? { provider: api.provider, baseUrl: api.base_url, model: api.model, keyHint: api.key_hint, updatedAt: api.updated_at, modelClass: api.model_class, cozeModelName: api.coze_model_name } : null, encryptionAvailable: encryptionAvailable() });
    }
    if (p === 'me/model-api' && method === 'PUT') {
      const b = z.object({ provider: z.enum(['openai-compatible', 'custom']).default('openai-compatible'), baseUrl: z.string().trim().max(500), model: z.string().trim().max(120), modelClass: z.number().int().refine(v => [1, 2, 3, 11, 15, 19, 20].includes(v)).default(1), apiKey: z.string().trim().max(500).optional(), clearKey: z.boolean().optional() }).superRefine((v,ctx) => {
        if (!v.baseUrl) ctx.addIssue({ code: 'custom', path: ['baseUrl'], message: '请填写模型接口地址' });
        if (!v.model) ctx.addIssue({ code: 'custom', path: ['model'], message: '请填写模型标识' });
        if (!v.baseUrl) return;
        try { const url = new URL(v.baseUrl), local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname); if (!(url.protocol === 'https:' || (url.protocol === 'http:' && local))) ctx.addIssue({ code: 'custom', path: ['baseUrl'], message: '接口地址必须使用 HTTPS（本机调试可用 http://localhost）' }); if (url.username || url.password || url.search || url.hash) ctx.addIssue({ code: 'custom', path: ['baseUrl'], message: '接口地址不能包含账号、查询参数或片段' }); } catch { ctx.addIssue({ code: 'custom', path: ['baseUrl'], message: '接口地址不是合法 URL' }); }
      }).parse(await body(req));
      const previous = await loadUserModelApi(u.id); let enc = previous?.api_key_enc || '', hint = previous?.key_hint || '';
      if (b.clearKey) { enc = ''; hint = ''; } else if (b.apiKey) { try { enc = encryptSecret(b.apiKey); hint = maskKey(b.apiKey); } catch (e) { if (e instanceof CredentialKeyError) throw new AppError(409, '未配置 CREDENTIAL_ENCRYPTION_KEY，无法安全保存密钥', 'CREDENTIAL_KEY_MISSING'); throw e; } }
      let cozeModel = previous?.coze_model_id ? { id: previous.coze_model_id, name: previous.coze_model_name } : null;
      let warning = '';
      const configChanged = !previous || b.baseUrl !== previous.base_url || b.model !== previous.model || b.modelClass !== previous.model_class || !!b.apiKey;
      await query(`INSERT INTO user_model_apis(user_id,provider,base_url,model,model_class,api_key_enc,key_hint,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,now())
        ON CONFLICT(user_id) DO UPDATE SET provider=excluded.provider,base_url=excluded.base_url,model=excluded.model,model_class=excluded.model_class,api_key_enc=excluded.api_key_enc,key_hint=excluded.key_hint,updated_at=now()`, [u.id, b.provider, b.baseUrl, b.model, b.modelClass, enc, hint]);
      if (previous?.coze_model_id && (b.clearKey || configChanged)) {
        await deleteCozeModel(previous.coze_model_id);
        cozeModel = null;
        await query("UPDATE user_model_apis SET coze_model_id='',coze_model_name='' WHERE user_id=$1", [u.id]);
      }
      if (b.clearKey) {
        cozeModel = null;
      } else if (configChanged || !cozeModel) {
        // 配置或密钥变化、或上次注册失败时才重新注册；重复保存不产生重复的扣子模型。
        let key = b.apiKey || '';
        if (!key && enc) { try { key = decryptSecret(enc); } catch { key = ''; } }
        if (key) {
          const name = `${b.model}（${u.name} 导入）`.slice(0, 60);
          try {
            cozeModel = await registerCozeModel({ baseUrl: b.baseUrl, model: b.model, apiKey: key, modelClass: b.modelClass, name });
            await query('UPDATE user_model_apis SET coze_model_id=$1,coze_model_name=$2 WHERE user_id=$3', [cozeModel.id, cozeModel.name, u.id]);
          } catch (e) { warning = `已保存，但注册到智能体工作台失败：${e instanceof Error ? e.message : '未知错误'}`; }
        } else {
          warning = '已保存，但还没有可用的 API Key，无法注册到智能体工作台。';
        }
      }
      await audit(u.id, 'user_model_api.update', u.id, `${b.provider}/${b.model}`); return ok({ ok: true, keyHint: hint, cozeModel, ...(warning ? { warning } : {}) });
    }
    if (p === 'me/model-api/register' && method === 'POST') {
      const saved = await loadUserModelApi(u.id);
      if (!saved?.api_key_enc) throw new AppError(409, '请先保存完整的模型接口与 API Key');
      if (saved.coze_model_id) {
        await deleteCozeModel(saved.coze_model_id);
        await query("UPDATE user_model_apis SET coze_model_id='',coze_model_name='' WHERE user_id=$1", [u.id]);
      }
      let key: string;
      try { key = decryptSecret(saved.api_key_enc); } catch { throw new AppError(409, '模型密钥无法解密，请重新保存 API Key'); }
      const name = `${saved.model}（${u.name} 导入）`.slice(0, 60);
      let cozeModel;
      try { cozeModel = await registerCozeModel({ baseUrl: saved.base_url, model: saved.model, apiKey: key, modelClass: saved.model_class, name }); }
      catch (e) { throw new AppError(502, `注册到智能体工作台失败：${e instanceof Error ? e.message : '未知错误'}`); }
      await query('UPDATE user_model_apis SET coze_model_id=$1,coze_model_name=$2 WHERE user_id=$3', [cozeModel.id, cozeModel.name, u.id]);
      return ok({ ok: true, cozeModel });
    }
    if (p === 'me/model-api/test' && method === 'POST') {
      const b = z.object({ baseUrl: z.string().trim().min(1).max(500), model: z.string().trim().min(1).max(120), apiKey: z.string().trim().max(500).optional() }).parse(await body(req));
      const saved = await loadUserModelApi(u.id); let apiKey = b.apiKey || '';
      if (!apiKey && saved?.api_key_enc) { try { apiKey = decryptSecret(saved.api_key_enc); } catch { return ok({ ok: false, code: 'MODEL_AUTH', message: modelErrorMessage('MODEL_AUTH') }); } }
      try { const result = await chatCompletion({ baseUrl: b.baseUrl, apiKey, model: b.model, messages: [{ role: 'user', content: 'ping' }], temperature: 0, maxTokens: 16 }); return ok({ ok: true, sample: result.text }); }
      catch (e) { const code = e instanceof ModelError ? e.code : 'MODEL_UNAVAILABLE'; return ok({ ok: false, code, message: modelErrorMessage(code) }); }
    }
    if (p === 'dashboard' && method === 'GET') return ok(await dashboard(u));
    if (p === 'teams' && method === 'POST') {
      const b = z.object({name:text(50)}).parse(await body(req)), tid=id();
      await (await db()).transaction(async tx=>{
        const n=await tx.query('SELECT * FROM members WHERE user_id=$1',[u.id]);
        if(n.rows.length) throw new AppError(409,'首届每位同学限加入一支团队');
        await tx.query('INSERT INTO teams VALUES($1,$2,$3)',[tid,b.name,u.id]);
        await tx.query('INSERT INTO members VALUES($1,$2)',[tid,u.id]);
      });
      await audit(u.id,'team.create',tid); return ok({id:tid});
    }
    if (path[0]==='teams' && path[2]==='invitations' && method==='POST') {
      await ownTeam(u,path[1],true); const token=id()+id();
      await query("INSERT INTO invitations(id,team_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '2 days')",[id(),path[1],createHash('sha256').update(token).digest('hex')]);
      return ok({token});
    }
    if (p==='invitations/accept' && method==='POST') {
      const b=z.object({token:text(200)}).parse(await body(req));
      await (await db()).transaction(async tx=>{
        const invite=(await tx.query<{id:string;team_id:string}>('SELECT id,team_id FROM invitations WHERE token_hash=$1 AND expires_at>now() AND used_by IS NULL',[createHash('sha256').update(b.token).digest('hex')])).rows[0];
        if(!invite) throw new AppError(400,'邀请无效、已使用或已过期');
        if((await tx.query('SELECT * FROM members WHERE user_id=$1',[u.id])).rows.length) throw new AppError(409,'你已加入团队');
        if((await tx.query('SELECT * FROM members WHERE team_id=$1',[invite.team_id])).rows.length>=4) throw new AppError(409,'团队已满4人');
        await tx.query('INSERT INTO members VALUES($1,$2)',[invite.team_id,u.id]);
        await tx.query('UPDATE invitations SET used_by=$1 WHERE id=$2',[u.id,invite.id]);
      }); return ok({ok:true});
    }
    if (p==='projects' && method==='POST') {
      const b=versionSchema.safeExtend({teamId:text(80),track:z.enum(['learn','life'])}).parse(await body(req));
      await ownTeam(u,b.teamId); const pid=id(),vid=id();
      const normalizedUrl=externalRuntime(b.runtime)?(b.runtime==='coze-agent'?validateCozeUrl(b.external_url):validateAgentVerseUrl(b.external_url)):'';
      await (await db()).transaction(async tx=>{
        await tx.query('INSERT INTO projects(id,team_id,track) VALUES($1,$2,$3)',[pid,b.teamId,b.track]);
        await tx.query("INSERT INTO versions(id,project_id,number,title,summary,scenario,example,limitations,sources,status) VALUES($1,$2,1,$3,$4,$5,$6,$7,$8,'draft')",[vid,pid,b.title,b.summary,b.scenario,b.example,b.limitations,b.sources]);
        await tx.query('UPDATE versions SET runtime=$1,external_url=$2,login_requirement=$3,external_version=$4 WHERE id=$5',[b.runtime,normalizedUrl,b.login_requirement,b.external_version,vid]);
      }); await audit(u.id,'project.create',pid); return ok({id:pid,versionId:vid});
    }
    if(path[0]==='projects' && path[2]==='versions' && method==='POST') {
      await ownProject(u,path[1]); const vid=id();
      await (await db()).transaction(async tx=>{
        const prior=(await tx.query<{title:string;summary:string;scenario:string;example:string;limitations:string;sources:string;runtime:string;external_url:string;login_requirement:string;external_version:string;number:number}>(`SELECT * FROM versions WHERE project_id=$1 ORDER BY number DESC LIMIT 1`,[path[1]])).rows[0];
        if((await tx.query("SELECT id FROM versions WHERE project_id=$1 AND status IN ('draft','submitted')",[path[1]])).rows.length) throw new AppError(409,'已有草稿或待审版本');
        await tx.query("INSERT INTO versions(id,project_id,number,title,summary,scenario,example,limitations,sources,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft')",[vid,path[1],prior.number+1,prior.title,prior.summary,prior.scenario,prior.example,prior.limitations,prior.sources]);
        await tx.query('UPDATE versions SET runtime=$1,external_url=$2,login_requirement=$3,external_version=$4 WHERE id=$5',[prior.runtime,prior.external_url,prior.login_requirement,prior.external_version,vid]);
      }); return ok({id:vid});
    }
    if(path[0]==='versions') {
      const v=(await query<{project_id:string;status:string}>('SELECT project_id,status FROM versions WHERE id=$1',[path[1]]))[0];
      if(!v) throw new AppError(404,'版本不存在'); await ownProject(u,v.project_id);
      if(!['draft','rejected'].includes(v.status)) throw new AppError(409,'只能修改草稿或退回版本');
      if(method==='PATCH') {
        const b=versionSchema.parse(await body(req));
        const normalizedUrl=externalRuntime(b.runtime)?(b.runtime==='coze-agent'?validateCozeUrl(b.external_url):validateAgentVerseUrl(b.external_url)):'';
        await query("UPDATE versions SET title=$1,summary=$2,scenario=$3,example=$4,limitations=$5,sources=$6,runtime=$8,external_url=$9,login_requirement=$10,external_version=$11,link_checked_by=NULL,link_checked_at=NULL,status='draft',feedback='' WHERE id=$7",[b.title,b.summary,b.scenario,b.example,b.limitations,b.sources,path[1],b.runtime,normalizedUrl,b.login_requirement,b.external_version]);
      } else if(path[2]==='submit' && method==='POST') {
        const full=(await query<{runtime:string;external_url:string}>('SELECT runtime,external_url FROM versions WHERE id=$1',[path[1]]))[0];
        if(externalRuntime(full.runtime)){
          if(full.runtime==='coze-agent')validateCozeUrl(full.external_url);else validateAgentVerseUrl(full.external_url);
        }
        if(full.runtime===BUILTIN_RUNTIME && !(await builtinReady(v.project_id))) throw new AppError(409,'请先在“智能体配置”填写人设，并在“我的模型 API”导入可用的模型接口后再提交');
        if(full.runtime===STATION_RUNTIME && !(await stationReady(v.project_id))) throw new AppError(409,'请先在“智能体工作台”创建并关联 智能体后再提交审核');
        await query("UPDATE versions SET status='submitted' WHERE id=$1",[path[1]]); await audit(u.id,'version.submit',path[1]);
      } else if(path[2]==='workflow' && method==='POST') {
        const b=z.object({content:z.string()}).parse(await body(req));
        let summary; try { summary=parseWorkflow(b.content); } catch(e) { throw new AppError(400,(e as Error).message); }
        await query('UPDATE versions SET workflow=$1 WHERE id=$2',[JSON.stringify(summary),path[1]]);
        await audit(u.id,'version.workflow',path[1],`${summary.name}：${summary.nodes.length} 节点`); return ok({ok:true,summary});
      } else throw new AppError(405,'操作不支持');
      return ok({ok:true});
    }
    if(p==='external-trials' && method==='POST') {
      const b=z.object({projectId:text(80)}).parse(await body(req));
      const t=(await query<{version_id:string;external_url:string;runtime:string}>(`SELECT t.version_id,v.external_url,v.runtime FROM targets t JOIN projects p ON p.id=t.project_id JOIN versions v ON v.id=t.version_id WHERE p.id=$1 AND NOT p.paused AND v.runtime IN ('coze-agent','agentverse-link') AND v.link_checked_at IS NOT NULL`,[b.projectId]))[0];
      if(!t)throw new AppError(409,'该外部作品尚未通过链接审核或已暂停');
      const url=t.runtime==='coze-agent'?validateCozeUrl(t.external_url):validateAgentVerseUrl(t.external_url),tid=id();
      await query('INSERT INTO trials(id,user_id,version_id,external_started_at) VALUES($1,$2,$3,now())',[tid,u.id,t.version_id]);
      await audit(u.id,'external.launch',tid,'登记跳转意向，不证明外部对话已完成');
      return ok({id:tid,url});
    }
    if(path[0]==='external-trials' && path.length===2 && method==='GET') {
      const t=(await query(`SELECT s.id,s.test_query,s.test_result,s.feedback,s.completed,p.id project_id FROM trials s JOIN versions v ON v.id=s.version_id JOIN projects p ON p.id=v.project_id JOIN targets t ON t.project_id=p.id AND t.version_id=v.id WHERE s.id=$1 AND s.user_id=$2 AND s.external_started_at IS NOT NULL AND v.runtime IN ('coze-agent','agentverse-link')`,[path[1],u.id]))[0];
      if(!t)throw new AppError(404,'体验记录不存在或无权访问');return ok(t);
    }
    if(path[0]==='projects' && path[2]==='coze-bot') {
      const pid=path[1];
      await ownProject(u,pid);
      if(method==='GET') {
        const bot=(await query<{bot_id:string;bot_name:string;workspace_id:string;source_url:string;updated_at:string}>('SELECT bot_id,bot_name,workspace_id,source_url,updated_at FROM coze_bots WHERE project_id=$1',[pid]))[0];
        return ok({bot:bot??null,ready:!!bot?.bot_id,workspaceUrl:process.env.COZE_STUDIO_URL||'http://localhost:8888'});
      }
      if(method==='PUT') {
        const b=z.object({ref:z.string().trim().max(500).default(''),clear:z.boolean().optional()}).parse(await body(req));
        if(b.clear||!b.ref) {
          await query('DELETE FROM coze_bots WHERE project_id=$1',[pid]);
          await audit(u.id,'coze_bot.clear',pid);
          return ok({ok:true,bot:null,ready:false});
        }
        let parsedBot;
        try { parsedBot=parseCozeBot(b.ref); } catch(e) { throw new AppError(400,(e as Error).message); }
        await query("INSERT INTO coze_bots(project_id,bot_id,bot_name,workspace_id,source_url,linked_by,updated_at) VALUES($1,$2,'',$3,$4,$5,now()) ON CONFLICT(project_id) DO UPDATE SET bot_id=excluded.bot_id,workspace_id=excluded.workspace_id,source_url=excluded.source_url,linked_by=excluded.linked_by,updated_at=now()",[pid,parsedBot.botId,parsedBot.workspaceId,parsedBot.sourceUrl,u.id]);
        await audit(u.id,'coze_bot.link',pid,`bot ${parsedBot.botId}`);
        return ok({ok:true,bot:{bot_id:parsedBot.botId,workspace_id:parsedBot.workspaceId,source_url:parsedBot.sourceUrl},ready:true});
      }
      throw new AppError(405,'操作不支持');
    }
    if(p==='agent/chat' && method==='POST') {
      const b=z.object({projectId:text(80),message:z.string().trim().min(1).max(2000),trialId:z.string().max(80).optional()}).parse(await body(req));
      takeChatSlot(u.id);
      type Sender={version_id:string;track:string;paused:boolean;runtime:string};
      let target=(await query<Sender>(`SELECT t.version_id,p.track,p.paused,v.runtime FROM targets t JOIN projects p ON p.id=t.project_id JOIN versions v ON v.id=t.version_id WHERE p.id=$1`,[b.projectId]))[0];
      if(!target) target=(await query<Sender>(`SELECT v.id version_id,p.track,p.paused,v.runtime FROM projects p JOIN members m ON m.team_id=p.team_id JOIN versions v ON v.project_id=p.id WHERE p.id=$1 AND m.user_id=$2 ORDER BY v.number DESC LIMIT 1`,[b.projectId,u.id]))[0];
      if(!target) throw new AppError(404,'作品不存在或尚未发布');
      if(target.paused) throw new AppError(409,'作品已暂停，请稍后再试');
      let trialId=b.trialId;
      if(trialId) {
        const t=(await query<{version_id:string}>('SELECT version_id FROM trials WHERE id=$1 AND user_id=$2',[trialId,u.id]))[0];
        if(!t||t.version_id!==target.version_id) throw new AppError(403,'无权使用该会话');
      } else {
        trialId=id(); await query('INSERT INTO trials(id,user_id,version_id) VALUES($1,$2,$3)',[trialId,u.id,target.version_id]);
      }
      const history=(await query<{role:'user'|'assistant';content:string}>('SELECT role,content FROM agent_chats WHERE trial_id=$1 ORDER BY created_at DESC LIMIT 8',[trialId])).reverse();
      if(isStationRuntime(target.runtime)) {
        const bot=(await query<{bot_id:string;linked_by:string|null}>('SELECT bot_id,linked_by FROM coze_bots WHERE project_id=$1',[b.projectId]))[0];
        if(!bot?.bot_id) throw new AppError(409,'作者尚未关联 智能体，暂时不能对话');
        // 用作者的 Coze 身份调用：草稿智能体只有创建者可见，体验者的会话没有权限
        const session=await ensureCozeSession({id:bot.linked_by||u.id});
        const result=await chatWithCozeBot({botId:bot.bot_id,sessionKey:session.value,message:b.message,history}).catch(e=>{ throw e instanceof AppError?e:new AppError(502,(e as Error).message); });
        await (await db()).transaction(async tx=>{
          await tx.query("INSERT INTO agent_chats(id,trial_id,project_id,user_id,role,content) VALUES($1,$2,$3,$4,'user',$5)",[id(),trialId,b.projectId,u.id,b.message]);
          await tx.query("INSERT INTO agent_chats(id,trial_id,project_id,user_id,role,content) VALUES($1,$2,$3,$4,'assistant',$5)",[id(),trialId,b.projectId,u.id,result.reply]);
        });
        return ok({reply:result.reply,trialId,provider:'coze-studio'});
      }
      if(target.runtime!==BUILTIN_RUNTIME) throw new AppError(409,'该作品不是站内智能体，请按页面提示体验');
      const profile=(await query<{instructions:string;temperature:number;max_tokens:number}>('SELECT instructions,temperature::float8,max_tokens FROM agent_profiles WHERE project_id=$1',[b.projectId]))[0];
      if(!profile?.instructions?.trim()) throw new AppError(409,'作者尚未配置智能体人设，暂时不能对话');
      const conn=await resolveCompatibleCredential(b.projectId);
      if(!conn) throw new AppError(409,'作者尚未导入模型 API，暂时不能对话');
      let apiKey='';
      if(conn.api_key_enc){ try{apiKey=decryptSecret(conn.api_key_enc);}catch{throw new AppError(409,'模型密钥无法解密，请作者重新保存连接');} }
      const system=`${profile.instructions}\n\n[平台约束] 你是学生在“无穹 Agent Lab”提交的智能体。请拒绝违法、越权或索取敏感个人信息的要求；不确定的信息要明确说明，不要编造。当前赛道：${target.track==='learn'?'问学（数理与 AI 学习）':'知行（校园事务与生活协同）'}。`;
      const result=await chatCompletion({baseUrl:conn.base_url,apiKey,model:conn.model,messages:[{role:'system',content:system},...history,{role:'user',content:b.message}],temperature:Number(profile.temperature),maxTokens:profile.max_tokens}).catch(e=>{throw e instanceof ModelError?new AppError(502,modelErrorMessage(e.code),e.code):e;});
      await (await db()).transaction(async tx=>{
        await tx.query("INSERT INTO agent_chats(id,trial_id,project_id,user_id,role,content) VALUES($1,$2,$3,$4,'user',$5)",[id(),trialId,b.projectId,u.id,b.message]);
        await tx.query("INSERT INTO agent_chats(id,trial_id,project_id,user_id,role,content,tokens) VALUES($1,$2,$3,$4,'assistant',$5,$6)",[id(),trialId,b.projectId,u.id,result.text,result.tokens]);
      });
      return ok({reply:result.text,trialId,tokens:result.tokens});
    }
    if(p==='trials' && method==='POST') {
      const b=z.object({projectId:text(80)}).parse(await body(req));
      const target=(await query<{version_id:string}>('SELECT t.version_id FROM targets t JOIN projects p ON p.id=t.project_id WHERE p.id=$1 AND NOT p.paused',[b.projectId]))[0];
      if(!target) throw new AppError(409,'作品尚未进入可体验阶段');
      const tid=id(); await query('INSERT INTO trials(id,user_id,version_id) VALUES($1,$2,$3)',[tid,u.id,target.version_id]); return ok({id:tid});
    }
    if(path[0]==='trials' && path[2]==='feedback' && method==='POST') {
      const b=z.object({feedback:text(2000),completed:z.boolean(),testQuery:z.string().trim().max(2000).optional(),testResult:z.string().trim().max(3000).optional(),externalConfirmed:z.boolean().optional()}).parse(await body(req));
      const t=(await query<{runtime:string;external_started_at:string|null}>("SELECT s.*,v.runtime FROM trials s JOIN versions v ON v.id=s.version_id WHERE s.id=$1 AND s.user_id=$2",[path[1],u.id]))[0]; if(!t) throw new AppError(403,'无权访问该体验');
      if(externalRuntime(t.runtime)) {
        if(!t.external_started_at||!b.externalConfirmed||!b.completed||(b.testQuery?.length||0)<5||(b.testResult?.length||0)<10||b.feedback.length<10)throw new AppError(409,'请确认已返回，并填写测试问题（至少5字）、结果与核对反馈（各至少10字）');
        await (await db()).transaction(async tx=>{
          const allowed=(await tx.query(`SELECT s.id FROM trials s JOIN versions v ON v.id=s.version_id JOIN projects p ON p.id=v.project_id JOIN targets t ON t.project_id=p.id AND t.version_id=v.id CROSS JOIN settings c WHERE s.id=$1 AND NOT p.paused AND c.id=1 AND c.phase='review' AND c.deadline>now()`,[path[1]])).rows;
          if(!allowed.length)throw new AppError(409,'作品已暂停、版本已变化或评审已截止');
          await tx.query('UPDATE trials SET feedback=$1,completed=true,test_query=$2,test_result=$3 WHERE id=$4',[b.feedback,b.testQuery,b.testResult,path[1]]);
          await tx.query("UPDATE reviews SET status='pending',reason='',updated_at=now() WHERE trial_id=$1",[path[1]]);
        });return ok({ok:true});
      }
      if(t.runtime===BUILTIN_RUNTIME||isStationRuntime(t.runtime)){
        if(!(await query('SELECT id FROM agent_chats WHERE trial_id=$1 LIMIT 1',[path[1]])).length) throw new AppError(409,'请先完成一次站内对话');
        await query('UPDATE trials SET feedback=$1,completed=$2 WHERE id=$3',[b.feedback,b.completed,path[1]]); return ok({ok:true});
      }
      const runs=await query("SELECT id FROM runs WHERE trial_id=$1 AND state IN ('succeeded','failed','timed_out')",[path[1]]);
      if(!runs.length) throw new AppError(409,'请先完成一次任务尝试');
      await query('UPDATE trials SET feedback=$1,completed=$2 WHERE id=$3',[b.feedback,b.completed,path[1]]); return ok({ok:true});
    }
    if(p==='reviews' && method==='PUT') {
      const b=z.object({projectId:text(80),trialId:text(80),scores:z.array(z.number().int().min(1).max(5)).length(4),comment:text(2000)}).parse(await body(req));
      if (usesDify(b.projectId)) throw new AppError(409,'Dify 联调作品暂不参与比赛评分');
      await (await db()).transaction(async tx=>{
        const s=(await tx.query<{phase:string;deadline:Date;public_review_mode:string}>('SELECT * FROM settings WHERE id=1')).rows[0];
        if(s.phase!=='review'||new Date(s.deadline).getTime()<=Date.now()) throw new AppError(409,'评审已截止');
        if(s.public_review_mode==='off') throw new AppError(409,'大众评审当前已关闭');
        if(s.public_review_mode==='assigned'&&!(await tx.query('SELECT 1 FROM assignments WHERE user_id=$1 AND project_id=$2',[u.id,b.projectId])).rows.length) throw new AppError(403,'大众评审为定向分配，你不在该作品的评审名单中');
        const t=(await tx.query<{version_id:string;excluded:string[]}>('SELECT * FROM targets WHERE project_id=$1',[b.projectId])).rows[0];
        if(!t) throw new AppError(404,'评审目标不存在');
        const current=await tx.query('SELECT m.user_id FROM members m JOIN projects p ON p.team_id=m.team_id WHERE p.id=$1 AND m.user_id=$2',[b.projectId,u.id]);
        if(t.excluded.includes(u.id)||current.rows.length) throw new AppError(403,'不能评价本队作品');
        const trials=await tx.query('SELECT id FROM trials WHERE id=$1 AND user_id=$2 AND version_id=$3 AND completed=true AND length(feedback)>0',[b.trialId,u.id,t.version_id]);
        if(!trials.rows.length) throw new AppError(409,'请先完成任务尝试与核对反馈');
        const paused=(await tx.query<{paused:boolean}>('SELECT paused FROM projects WHERE id=$1',[b.projectId])).rows[0];
        if(paused.paused) throw new AppError(409,'作品暂停，请等待补测');
        const version=(await tx.query<{runtime:string}>('SELECT runtime FROM versions WHERE id=$1',[t.version_id])).rows[0];
        const external=externalRuntime(version.runtime);
        if(external && !(await tx.query("SELECT id FROM trials WHERE id=$1 AND external_started_at IS NOT NULL AND length(test_query)>=5 AND length(test_result)>=10 AND length(feedback)>=10",[b.trialId])).rows.length)throw new AppError(409,'外部体验证据不完整');
        const saved=await tx.query<{id:string}>("INSERT INTO reviews(id,user_id,project_id,version_id,trial_id,scores,comment,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(user_id,project_id) DO NOTHING RETURNING id",[id(),u.id,b.projectId,t.version_id,b.trialId,JSON.stringify(b.scores),b.comment,external?'pending':'valid']);
        if(!saved.rows.length) throw new AppError(409,'每件作品只能评审一次，不能重复提交');
      }); await audit(u.id,'review.save',b.projectId); return ok({ok:true});
    }
    if(p==='assignments' && method==='GET') return ok(await query(`SELECT a.project_id,v.title,p.track, EXISTS(SELECT 1 FROM reviews r WHERE r.user_id=$1 AND r.project_id=a.project_id) reviewed FROM assignments a JOIN targets t ON t.project_id=a.project_id JOIN versions v ON v.id=t.version_id JOIN projects p ON p.id=a.project_id WHERE a.user_id=$1`,[u.id]));
    if(p==='judge/dashboard' && method==='GET') {
      const {user,judge}=await requireJudge();
      return ok({judge:{...judge,name:user.name},items:await judgeQueue(judge.id)});
    }
    if(p==='judge/reviews' && method==='POST') {
      const {user,judge}=await requireJudge();
      const b=z.object({projectId:text(80),stars:z.array(z.number().int().min(1).max(5)).length(4),comment:text(2000),conflict:z.boolean()}).parse(await body(req));
      const rubric=rubricFor(judge.track), stars=validateStars(b.stars,4), total=starsToScore(stars,rubric);
      await (await db()).transaction(async tx=>{
        const pj=(await tx.query<{track:string;paused:boolean;version_id:string}>('SELECT p.track,p.paused,t.version_id FROM projects p JOIN targets t ON t.project_id=p.id WHERE p.id=$1',[b.projectId])).rows[0];
        if(!pj) throw new AppError(404,'作品尚未进入评审');
        if(pj.track!==judge.track) throw new AppError(403,'不能评审其他赛道作品');
        if(pj.paused) throw new AppError(409,'作品已暂停');
        if(!(await tx.query('SELECT 1 FROM judge_assignments WHERE judge_id=$1 AND project_id=$2',[judge.id,b.projectId])).rows.length) throw new AppError(403,'该作品未分配给你');
        await tx.query('INSERT INTO judge_reviews(id,judge_id,project_id,version_id,stars,total,comment,conflict) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(judge_id,project_id) DO UPDATE SET stars=excluded.stars,total=excluded.total,comment=excluded.comment,conflict=excluded.conflict,updated_at=now()',[id(),judge.id,b.projectId,pj.version_id,JSON.stringify(stars),total,b.comment,b.conflict]);
      });
      await audit(user.id,'judge.review',b.projectId,`总分 ${total}`); return ok({ok:true,total});
    }
    if(path[0]==='projects' && path[2]==='agent') {
      const pid=path[1];
      if(u.role!=='admin') await ownProject(u,pid);
      if(method==='GET') {
        const profile=(await query<{instructions:string;greeting:string;temperature:number;max_tokens:number}>(`SELECT instructions,greeting,temperature::float8,max_tokens FROM agent_profiles WHERE project_id=$1`,[pid]))[0];
        return ok({profile:profile??null,ready:await builtinReady(pid)});
      }
      if(method==='PUT') {
        const b=agentProfileSchema.parse(await body(req));
        await query(`INSERT INTO agent_profiles(project_id,instructions,greeting,temperature,max_tokens,updated_by,updated_at) VALUES($1,$2,$3,$4,$5,$6,now())
          ON CONFLICT(project_id) DO UPDATE SET instructions=excluded.instructions,greeting=excluded.greeting,temperature=excluded.temperature,max_tokens=excluded.max_tokens,updated_by=$6,updated_at=now()`,
          [pid,b.instructions,b.greeting,b.temperature,b.maxTokens,u.id]);
        await audit(u.id,'agent.profile',pid,`${b.instructions.length} 字`);
        return ok({ok:true,ready:await builtinReady(pid)});
      }
    }
    if(path[0]==='projects' && path[2]==='connection') {
      const pid=path[1];
      if(u.role!=='admin') await ownProject(u,pid);
      if(method==='GET') {
        const c=(await query<{provider:string;base_url:string;model:string;key_hint:string;updated_at:string}>(`SELECT provider,base_url,model,key_hint,updated_at FROM agent_connections WHERE project_id=$1`,[pid]))[0];
        return ok({connection:c?{...c,hasKey:!!c.key_hint}:null,encryptionAvailable:encryptionAvailable()});
      }
      if(method==='PUT') {
        const b=connectionSchema.parse(await body(req));
        const prev=(await query<{api_key_enc:string;key_hint:string}>('SELECT api_key_enc,key_hint FROM agent_connections WHERE project_id=$1',[pid]))[0];
        let enc=prev?.api_key_enc||'', hint=prev?.key_hint||'';
        if(b.clearKey){enc='';hint='';}
        else if(b.apiKey){try{enc=encryptSecret(b.apiKey);hint=maskKey(b.apiKey);}catch(e){if(e instanceof CredentialKeyError)throw new AppError(409,'未配置 CREDENTIAL_ENCRYPTION_KEY，无法安全保存密钥','CREDENTIAL_KEY_MISSING');throw e;}}
        await query('INSERT INTO agent_connections(project_id,provider,base_url,model,api_key_enc,key_hint,updated_by,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()) ON CONFLICT(project_id) DO UPDATE SET provider=excluded.provider,base_url=excluded.base_url,model=excluded.model,api_key_enc=excluded.api_key_enc,key_hint=excluded.key_hint,updated_by=excluded.updated_by,updated_at=now()',[pid,b.provider,b.baseUrl,b.model,enc,hint,u.id]);
        await audit(u.id,'connection.update',pid,`${b.provider}${b.model?'/'+b.model:''}`); return ok({ok:true,keyHint:hint});
      }
    }
    if(path[0]==='admin') {
      await requireUser(true);
      if(p==='admin/data' && method==='GET') return ok({
        versions:await query(`SELECT v.*,p.track,t.name team_name FROM versions v JOIN projects p ON p.id=v.project_id JOIN teams t ON t.id=p.team_id ORDER BY v.status DESC,v.title`),
        projects:await projects(),scores:await results(),settings:await settings(),
        screening:await screeningRows(),judges:await judgeRows(),users:await query('SELECT id,name,role FROM users ORDER BY role,name'),
        agentReviews:await query(`SELECT a.*,v.title FROM agent_reviews a JOIN versions v ON v.id=a.version_id ORDER BY a.track,a.total DESC`),
        judgeReviews:await query(`SELECT jr.*,u.name judge_name,v.title FROM judge_reviews jr JOIN judges j ON j.id=jr.judge_id JOIN users u ON u.id=j.user_id JOIN versions v ON v.id=jr.version_id ORDER BY jr.updated_at DESC`),
        connections:await query(`SELECT c.project_id,c.provider,c.base_url,c.model,c.key_hint,c.updated_at,v.title FROM agent_connections c JOIN projects p ON p.id=c.project_id JOIN versions v ON v.id=p.published_version`),
        reviews:await query('SELECT r.*,u.name,s.test_query,s.test_result,s.feedback,s.external_started_at,v.runtime,v.external_url FROM reviews r JOIN users u ON u.id=r.user_id JOIN trials s ON s.id=r.trial_id JOIN versions v ON v.id=r.version_id ORDER BY r.updated_at DESC'),
        audit:await query('SELECT * FROM audit ORDER BY created_at DESC LIMIT 30'),
        runs:await query('SELECT state,count(*)::int count FROM runs GROUP BY state'),
      });
      const b=method==='GET'?{}:await body(req);
      if(p==='admin/moderate' && method==='POST') {
        const x=z.object({versionId:text(80),action:z.enum(['approve','reject']),reason:text(1000),externalChecked:z.boolean().optional()}).parse(b);
        await (await db()).transaction(async tx=>{
          const v=(await tx.query<{project_id:string;status:string;runtime:string;external_url:string}>('SELECT project_id,status,runtime,external_url FROM versions WHERE id=$1',[x.versionId])).rows[0];
          if(!v||v.status!=='submitted') throw new AppError(409,'该版本不在待审状态');
          if(x.action==='approve' && v.runtime===BUILTIN_RUNTIME) {
            const profile=(await tx.query<{instructions:string}>('SELECT instructions FROM agent_profiles WHERE project_id=$1',[v.project_id])).rows[0];
            const ready=(await tx.query<{ok:boolean}>(`SELECT EXISTS(
              SELECT 1 FROM agent_connections c WHERE c.project_id=$1 AND length(trim(c.base_url))>0 AND length(trim(c.model))>0
            ) OR EXISTS(
              SELECT 1 FROM user_model_apis a JOIN projects p ON p.id=$1 JOIN teams t ON t.id=p.team_id
              LEFT JOIN agent_profiles ap ON ap.project_id=p.id
              WHERE a.user_id=COALESCE(ap.updated_by,t.owner_id) AND length(trim(a.base_url))>0 AND length(trim(a.model))>0
            ) ok`,[v.project_id])).rows[0];
            if(!profile?.instructions?.trim()||!ready?.ok) throw new AppError(409,'兼容模式智能体尚未配置人设或模型 API，不能发布');
          }
          if(x.action==='approve' && v.runtime===STATION_RUNTIME) {
            const bot=(await tx.query<{bot_id:string}>('SELECT bot_id FROM coze_bots WHERE project_id=$1',[v.project_id])).rows[0];
            if(!bot?.bot_id) throw new AppError(409,'尚未关联 智能体，不能发布');
          }
          if(x.action==='approve' && externalRuntime(v.runtime)) {
            if(v.runtime==='coze-agent')validateCozeUrl(v.external_url);else validateAgentVerseUrl(v.external_url);
            if(!x.externalChecked)throw new AppError(409,'请先确认已用其他账号检查体验链接、作品内容和登录要求');
            const existing=(await tx.query<{version_id:string}>('SELECT version_id FROM targets WHERE project_id=$1',[v.project_id])).rows[0];
            if(existing&&existing.version_id!==x.versionId)throw new AppError(409,'已有固定参赛版本，不能替换链接影响既有评价；请创建独立作品补测');
            await tx.query('UPDATE versions SET link_checked_by=$1,link_checked_at=now() WHERE id=$2',[u.id,x.versionId]);
            const members=(await tx.query<{user_id:string}>('SELECT m.user_id FROM members m JOIN projects p ON p.team_id=m.team_id WHERE p.id=$1',[v.project_id])).rows;
            await tx.query('INSERT INTO targets(project_id,version_id,excluded) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[v.project_id,x.versionId,JSON.stringify(members.map(m=>m.user_id))]);
          }
          await tx.query('UPDATE versions SET status=$1,feedback=$2 WHERE id=$3',[x.action==='approve'?'approved':'rejected',x.reason,x.versionId]);
          if(x.action==='approve') {
            await tx.query('UPDATE projects SET published_version=$1 WHERE id=$2',[x.versionId,v.project_id]);
            if(['mock-v1',BUILTIN_RUNTIME,STATION_RUNTIME].includes(v.runtime)) {
              await tx.query('INSERT INTO targets(project_id,version_id,excluded) VALUES($1,$2,$3) ON CONFLICT(project_id) DO NOTHING',[v.project_id,x.versionId,'[]']);
            }
          }
        }); await audit(u.id,'version.'+x.action,x.versionId,x.reason); return ok({ok:true});
      }
      if(p==='admin/freeze' && method==='POST') {
        const x=z.object({projectId:text(80)}).parse(b);
        const published=(await query<{runtime:string}>('SELECT v.runtime FROM projects p JOIN versions v ON v.id=p.published_version WHERE p.id=$1',[x.projectId]))[0];
        if(!published) throw new AppError(409,'先发布通过审核的版本');
        if(!['mock-v1',BUILTIN_RUNTIME,STATION_RUNTIME].includes(published.runtime)) throw new AppError(409,'外部链接作品不使用站内冻结流程');
        if(published.runtime===BUILTIN_RUNTIME && !(await builtinReady(x.projectId))) throw new AppError(409,'兼容模式智能体尚未配置人设或导入模型 API，不能冻结');
        if(published.runtime===STATION_RUNTIME && !(await stationReady(x.projectId))) throw new AppError(409,'尚未关联 智能体，不能冻结');
        await (await db()).transaction(async tx=>{
          const v=(await tx.query<{published_version:string}>('SELECT published_version FROM projects WHERE id=$1',[x.projectId])).rows[0];
          if(!v?.published_version) throw new AppError(409,'先发布通过审核的版本');
          const m=(await tx.query<{user_id:string}>('SELECT m.user_id FROM members m JOIN projects p ON p.team_id=m.team_id WHERE p.id=$1',[x.projectId])).rows;
          if((await tx.query('SELECT * FROM targets WHERE project_id=$1',[x.projectId])).rows.length) throw new AppError(409,'该作品已冻结，修复需独立补测流程');
          await tx.query('INSERT INTO targets(project_id,version_id,excluded) VALUES($1,$2,$3)',[x.projectId,v.published_version,JSON.stringify(m.map(a=>a.user_id))]);
        }); await audit(u.id,'project.freeze',x.projectId); return ok({ok:true});
      }
      if(p==='admin/pause' && method==='POST') {
        const x=z.object({projectId:text(80),paused:z.boolean(),reason:text(500)}).parse(b);
        await query('UPDATE projects SET paused=$1 WHERE id=$2',[x.paused,x.projectId]); await audit(u.id,'project.pause',x.projectId,x.reason); return ok({ok:true});
      }
      if(p==='admin/expert' && method==='POST') {
        const x=z.object({projectId:text(80),professional:z.number().min(0).max(50),pilot:z.number().min(0).max(20),evidence:text()}).parse(b);
        await query('INSERT INTO expert_scores VALUES($1,$2,$3,$4) ON CONFLICT(project_id) DO UPDATE SET professional=excluded.professional,pilot=excluded.pilot,evidence=excluded.evidence',[x.projectId,x.professional,x.pilot,x.evidence]);
        await audit(u.id,'expert.save',x.projectId,x.evidence); return ok({ok:true});
      }
      if(p==='admin/review-status' && method==='POST') {
        const x=z.object({reviewId:text(80),status:z.enum(['valid','pending','excluded']),reason:text(500)}).parse(b);
        await query('UPDATE reviews SET status=$1,reason=$2 WHERE id=$3',[x.status,x.reason,x.reviewId]); await audit(u.id,'review.moderate',x.reviewId,x.reason); return ok({ok:true});
      }
      if(p==='admin/probe-link' && method==='POST') {
        const x=z.object({versionId:text(80)}).parse(b);
        const v=(await query<{external_url:string;runtime:string}>(`SELECT external_url,runtime FROM versions WHERE id=$1`,[x.versionId]))[0];
        if(!v||!v.external_url) throw new AppError(400,'该版本没有外部体验链接');
        const probe:LinkProbe=v.runtime==='coze-agent'?await probeCozeUrl(v.external_url):await probeAgentVerseUrl(v.external_url);
        await audit(u.id,'link.probe',x.versionId,`${probe.status}/${probe.httpStatus??'-'}`); return ok(probe);
      }
      if(p==='admin/settings' && method==='POST') {
        const x=z.object({phase:z.enum(['development','review','closed']),deadline:z.string().datetime({offset:true}),results_published:z.boolean().optional(),public_review_mode:z.enum(['open','assigned','off']).optional(),public_weight:z.number().min(0).max(1).optional(),agent_weight:z.number().min(0).max(1).optional(),screen_threshold:z.number().min(0).max(100).optional(),screen_pass_ratio:z.number().min(0).max(1).optional(),judge_weight:z.number().min(0).max(1).optional(),initial_weight:z.number().min(0).max(1).optional()}).superRefine((v,ctx)=>{
          if(v.public_weight!==undefined&&v.agent_weight!==undefined&&Math.abs(v.public_weight+v.agent_weight-1)>0.001)ctx.addIssue({code:'custom',path:['agent_weight'],message:'初审两项权重之和须为 1'});
          if(v.judge_weight!==undefined&&v.initial_weight!==undefined&&Math.abs(v.judge_weight+v.initial_weight-1)>0.001)ctx.addIssue({code:'custom',path:['initial_weight'],message:'复审两项权重之和须为 1'});
        }).parse(b);
        await query(`UPDATE settings SET phase=$1,deadline=$2,
          public_review_mode=COALESCE($3,public_review_mode),public_weight=COALESCE($4,public_weight),agent_weight=COALESCE($5,agent_weight),
          screen_threshold=COALESCE($6,screen_threshold),screen_pass_ratio=COALESCE($7,screen_pass_ratio),
          judge_weight=COALESCE($8,judge_weight),initial_weight=COALESCE($9,initial_weight) WHERE id=1`,
          [x.phase,x.deadline,x.public_review_mode??null,x.public_weight??null,x.agent_weight??null,x.screen_threshold??null,x.screen_pass_ratio??null,x.judge_weight??null,x.initial_weight??null]);
        if(x.results_published!==undefined) await query('UPDATE settings SET results_published=$1 WHERE id=1',[x.results_published]);
        await audit(u.id,'settings.update','1'); return ok({ok:true});
      }
      if(p==='admin/assign' && method==='POST') {
        await query(`INSERT INTO assignments(user_id,project_id) SELECT u.id,t.project_id FROM users u CROSS JOIN targets t JOIN projects p ON p.id=t.project_id WHERE u.role='student' AND NOT (t.excluded ? u.id) AND NOT EXISTS(SELECT 1 FROM members m WHERE m.team_id=p.team_id AND m.user_id=u.id) ON CONFLICT DO NOTHING`);
        await audit(u.id,'assignments.create','all'); return ok({ok:true});
      }
      if(p==='admin/review-agent' && method==='POST') {
        const x=z.object({projectId:text(80).optional()}).parse(b);
        const rows=await query<{id:string;track:string;version_id:string;title:string;summary:string;scenario:string;example:string;limitations:string;sources:string;workflow:unknown}>(`SELECT p.id,p.track,v.id version_id,v.title,v.summary,v.scenario,v.example,v.limitations,v.sources,v.workflow FROM projects p JOIN targets t ON t.project_id=p.id JOIN versions v ON v.id=t.version_id WHERE p.published_version IS NOT NULL ${x.projectId?'AND p.id=$1':''}`,[...(x.projectId?[x.projectId]:[])]);
        const done=[];
        for(const r of rows){
          const st=(await query<{valid_reviews:number;trials:number;failed_runs:number;completed_trials:number}>(`SELECT
            (SELECT count(*)::int FROM reviews rv WHERE rv.project_id=$1 AND rv.status='valid') valid_reviews,
            (SELECT count(*)::int FROM trials tr JOIN versions vv ON vv.id=tr.version_id WHERE vv.project_id=$1) trials,
            (SELECT count(*)::int FROM runs ru JOIN trials tr ON tr.id=ru.trial_id JOIN versions vv ON vv.id=tr.version_id WHERE vv.project_id=$1 AND ru.state IN ('failed','timed_out')) failed_runs,
            (SELECT count(*)::int FROM trials tr JOIN versions vv ON vv.id=tr.version_id WHERE vv.project_id=$1 AND tr.completed) completed_trials`,[r.id]))[0];
          const comments=(await query<{comment:string}>("SELECT comment FROM reviews WHERE project_id=$1 AND status='valid'",[r.id])).map(c=>c.comment);
          const result=scoreProject({project:{...r,workflow:(r.workflow as {nodes?:unknown[]}|null)},stats:{validReviews:st.valid_reviews,trials:st.trials,failedRuns:st.failed_runs,completedTrials:st.completed_trials},comments});
          await query(`INSERT INTO agent_reviews(project_id,version_id,track,rubric_version,dimensions,total,confidence,evidence,model)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
            ON CONFLICT(project_id) DO UPDATE SET version_id=excluded.version_id,track=excluded.track,rubric_version=excluded.rubric_version,dimensions=excluded.dimensions,total=excluded.total,confidence=excluded.confidence,evidence=excluded.evidence,model=excluded.model,created_at=now()`,
            [r.id,r.version_id,r.track,result.rubricVersion,JSON.stringify(result.dimensions),result.total,result.confidence,JSON.stringify(result.evidence),result.model]);
          done.push({projectId:r.id,title:r.title,total:result.total,confidence:result.confidence});
        }
        await audit(u.id,'review.agent',x.projectId||'all',`${done.length} 件`); return ok({count:done.length,rows:done});
      }
      if(p==='admin/screen' && method==='POST') {
        const cfg=(await query<{public_weight:number;agent_weight:number;judge_weight:number;initial_weight:number;screen_threshold:number;screen_pass_ratio:number}>(`SELECT public_weight::float8,agent_weight::float8,judge_weight::float8,initial_weight::float8,screen_threshold::float8,screen_pass_ratio::float8 FROM settings WHERE id=1`))[0];
        const weights:Weights={public:Number(cfg.public_weight),agent:Number(cfg.agent_weight),judge:Number(cfg.judge_weight),initial:Number(cfg.initial_weight)};
        const threshold=Number(cfg.screen_threshold), ratio=Number(cfg.screen_pass_ratio);
        const targets=await query<{id:string;track:string}>(`SELECT p.id,p.track FROM projects p JOIN targets t ON t.project_id=p.id WHERE p.published_version IS NOT NULL`);
        const pub=await results();
        const agents=await query<{project_id:string;total:number;confidence:number}>(`SELECT project_id,total::float8,confidence::float8 FROM agent_reviews`);
        type ScreenDraft={project_id:string;track:string;public_score:number|null;agent_score:number|null;initial_score:number|null;flags:string[];public_n:number;rank?:number;passed?:boolean};
        const rows:ScreenDraft[]=targets.map(t=>{
          const p=pub.find(x=>x.id===t.id), a=agents.find(x=>x.project_id===t.id);
          let initial:number|null=null; const flags:string[]=[];
          if(a&&p&&(p.n??0)>=3) initial=combineInitial(p.adjusted,a.total,weights,3).score;
          else if(a){initial=Number(a.total.toFixed(2));flags.push('public_insufficient');}
          else flags.push('agent_missing');
          return {project_id:t.id,track:t.track,public_score:p?.adjusted??null,agent_score:a?.total??null,initial_score:initial,flags,public_n:p?.n??0};
        });
        for(const track of ['learn','life'] as const){
          const group=rows.filter(r=>r.track===track).sort((a,b)=>(b.initial_score??-1)-(a.initial_score??-1));
          const passCount=Math.ceil(group.length*ratio);
          group.forEach((r,i)=>{
            r.rank=i+1;
            r.passed=(r.initial_score??-1)>=threshold&&r.rank<=passCount&&r.initial_score!==null;
          });
        }
        for(const r of rows){
          await query(`INSERT INTO screening(project_id,track,public_score,agent_score,initial_score,rank,passed,flags,inputs)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
            ON CONFLICT(project_id) DO UPDATE SET track=excluded.track,public_score=excluded.public_score,agent_score=excluded.agent_score,initial_score=excluded.initial_score,rank=excluded.rank,passed=excluded.passed,flags=excluded.flags,inputs=excluded.inputs,created_at=now()`,
            [r.project_id,r.track,r.public_score,r.agent_score,r.initial_score,r.rank??null,r.passed??false,JSON.stringify(r.flags),JSON.stringify({weights,threshold,ratio,public_n:r.public_n})]);
        }
        await audit(u.id,'review.screen','all',`${rows.length} 件，通过 ${rows.filter(r=>r.passed).length}`); return ok({rows:await screeningRows()});
      }
      if(p==='admin/judges' && method==='POST') {
        const x=z.object({userId:text(80),track:z.enum(['learn','life']),title:z.string().trim().max(80).default(''),org:z.string().trim().max(80).default(''),active:z.boolean().default(true)}).parse(b);
        const target=(await query<{id:string;role:string}>('SELECT id,role FROM users WHERE id=$1',[x.userId]))[0];
        if(!target) throw new AppError(404,'账号不存在');
        await query("UPDATE users SET role='judge' WHERE id=$1",[x.userId]);
        await query(`INSERT INTO judges(id,user_id,track,title,org,active) VALUES($1,$2,$3,$4,$5,$6)
          ON CONFLICT(user_id) DO UPDATE SET track=excluded.track,title=excluded.title,org=excluded.org,active=excluded.active`,
          [id(),x.userId,x.track,x.title,x.org,x.active]);
        await audit(u.id,'judge.upsert',x.userId,`${x.track}/${x.active?'启用':'停用'}`); return ok({ok:true});
      }
      if(p==='admin/judge-assign' && method==='POST') {
        const x=z.object({track:z.enum(['learn','life']).optional()}).parse(b);
        const before=await query<{n:number}>('SELECT count(*)::int n FROM judge_assignments');
        await query(`INSERT INTO judge_assignments(judge_id,project_id)
          SELECT j.id,s.project_id FROM judges j JOIN screening s ON s.track=j.track AND s.passed
          WHERE j.active AND ($1::text IS NULL OR j.track=$1)
          ON CONFLICT DO NOTHING`,[x.track??null]);
        const after=await query<{n:number}>('SELECT count(*)::int n FROM judge_assignments');
        await audit(u.id,'judge.assign',x.track||'all',`新增 ${after[0].n-before[0].n} 条`);
        return ok({added:after[0].n-before[0].n});
      }
      if(p==='admin/snapshot' && method==='POST') {
        const snapshotId=id(); await query('INSERT INTO snapshots(id,rule,data) VALUES($1,$2,$3)',[snapshotId,'v1:50+30+20;m=10',JSON.stringify({results:await results(),reviews:await query("SELECT * FROM reviews WHERE status='valid'"),expert:await query('SELECT * FROM expert_scores'),targets:await query('SELECT * FROM targets')})]);
        await audit(u.id,'scores.snapshot',snapshotId); return ok({id:snapshotId});
      }
      if(p==='admin/export' && method==='GET') {
        const rs=await results(); const csv='\uFEFF'+[['作品','有效样本','大众校正分','专业分','试点分','总分'],...rs.map(r=>[r.title,r.n,r.adjusted?.toFixed(2),r.professional,r.pilot,r.total?.toFixed(2)])].map(row=>row.map(csvCell).join(',')).join('\r\n');
        await audit(u.id,'scores.export','all');return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="wq-scores.csv"'}});
      }
    }
    throw new AppError(404,'接口不存在');
  } catch(e) {
    if(e instanceof ZodError) return NextResponse.json({error:{code:'INVALID_INPUT',message:'输入不符合要求：'+e.issues.map(x=>x.path.join('.')+' '+x.message).join('；')}},{status:400});
    if(e instanceof AppError) return NextResponse.json({error:{code:e.code,message:e.message}},{status:e.status});
    const requestId=id(); console.error('API_ERROR',requestId,e instanceof Error?e.name:'unknown');
    return NextResponse.json({error:{code:'INTERNAL_ERROR',message:'操作未完成，请稍后重试',requestId}},{status:500});
  }
}
export {handle as GET,handle as POST,handle as PATCH,handle as PUT};
