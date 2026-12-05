import { validateAgentVerseUrl } from '@/lib/external-links';
import { usesDify } from '@/lib/dify';
import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { z, ZodError } from 'zod';
import { currentUser, requireUser, signIn, ownTeam, AppError } from '@/lib/auth';
import { db, query, id, audit } from '@/lib/db';
import { isDemo } from '@/lib/config';
import { demoUsers, type User } from '@/lib/catalog';
import { dashboard, projects, results, settings, publicResults } from '@/lib/data';
import { csvCell } from '@/lib/scores';
import { probeAgentVerseUrl } from '@/lib/external-links';
import { parseWorkflow } from '@/lib/workflow';
import { cookies } from 'next/headers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const text = (max = 3000) => z.string().trim().min(1).max(max);
const versionSchema = z.object({title:text(80),summary:text(200),scenario:text(),example:text(),limitations:text(),sources:text(),runtime:z.enum(['mock-v1','agentverse-link']).default('mock-v1'),external_url:z.string().max(2000).default(''),login_requirement:z.string().trim().max(300).default(''),external_version:z.string().trim().max(200).default('')}).superRefine((v,ctx)=>{
  if(v.runtime==='agentverse-link') {
    try { validateAgentVerseUrl(v.external_url); } catch(e) { ctx.addIssue({code:'custom',path:['external_url'],message:(e as Error).message}); }
    if(!v.login_requirement)ctx.addIssue({code:'custom',path:['login_requirement'],message:'请说明访问者的登录要求'});
    if(!v.external_version)ctx.addIssue({code:'custom',path:['external_version'],message:'请填写外部版本标识与提交日期'});
  }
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
      const b=versionSchema.safeExtend({teamId:text(80),track:z.enum(['learn','research','life','collab'])}).parse(await body(req));
      await ownTeam(u,b.teamId); const pid=id(),vid=id();
      await (await db()).transaction(async tx=>{
        await tx.query('INSERT INTO projects(id,team_id,track) VALUES($1,$2,$3)',[pid,b.teamId,b.track]);
        await tx.query("INSERT INTO versions(id,project_id,number,title,summary,scenario,example,limitations,sources,status) VALUES($1,$2,1,$3,$4,$5,$6,$7,$8,'draft')",[vid,pid,b.title,b.summary,b.scenario,b.example,b.limitations,b.sources]);
        await tx.query('UPDATE versions SET runtime=$1,external_url=$2,login_requirement=$3,external_version=$4 WHERE id=$5',[b.runtime,b.runtime==='agentverse-link'?validateAgentVerseUrl(b.external_url):'',b.login_requirement,b.external_version,vid]);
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
        await query("UPDATE versions SET title=$1,summary=$2,scenario=$3,example=$4,limitations=$5,sources=$6,runtime=$8,external_url=$9,login_requirement=$10,external_version=$11,link_checked_by=NULL,link_checked_at=NULL,status='draft',feedback='' WHERE id=$7",[b.title,b.summary,b.scenario,b.example,b.limitations,b.sources,path[1],b.runtime,b.runtime==='agentverse-link'?validateAgentVerseUrl(b.external_url):'',b.login_requirement,b.external_version]);
      } else if(path[2]==='submit' && method==='POST') {
        const full=(await query<{runtime:string;external_url:string}>('SELECT runtime,external_url FROM versions WHERE id=$1',[path[1]]))[0];
        if(full.runtime==='agentverse-link')validateAgentVerseUrl(full.external_url);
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
      const t=(await query<{version_id:string;external_url:string}>(`SELECT t.version_id,v.external_url FROM targets t JOIN projects p ON p.id=t.project_id JOIN versions v ON v.id=t.version_id WHERE p.id=$1 AND NOT p.paused AND v.runtime='agentverse-link' AND v.link_checked_at IS NOT NULL`,[b.projectId]))[0];
      if(!t)throw new AppError(409,'该外部作品尚未通过链接审核或已暂停');
      const url=validateAgentVerseUrl(t.external_url),tid=id();
      await query('INSERT INTO trials(id,user_id,version_id,external_started_at) VALUES($1,$2,$3,now())',[tid,u.id,t.version_id]);
      await audit(u.id,'external.launch',tid,'登记跳转意向，不证明外部对话已完成');
      return ok({id:tid,url});
    }
    if(path[0]==='external-trials' && path.length===2 && method==='GET') {
      const t=(await query(`SELECT s.id,s.test_query,s.test_result,s.feedback,s.completed,p.id project_id FROM trials s JOIN versions v ON v.id=s.version_id JOIN projects p ON p.id=v.project_id JOIN targets t ON t.project_id=p.id AND t.version_id=v.id WHERE s.id=$1 AND s.user_id=$2 AND s.external_started_at IS NOT NULL AND v.runtime='agentverse-link'`,[path[1],u.id]))[0];
      if(!t)throw new AppError(404,'体验记录不存在或无权访问');return ok(t);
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
      if(t.runtime==='agentverse-link') {
        if(!t.external_started_at||!b.externalConfirmed||!b.completed||(b.testQuery?.length||0)<5||(b.testResult?.length||0)<10||b.feedback.length<10)throw new AppError(409,'请确认已返回，并填写测试问题（至少5字）、结果与核对反馈（各至少10字）');
        await (await db()).transaction(async tx=>{
          const allowed=(await tx.query(`SELECT s.id FROM trials s JOIN versions v ON v.id=s.version_id JOIN projects p ON p.id=v.project_id JOIN targets t ON t.project_id=p.id AND t.version_id=v.id CROSS JOIN settings c WHERE s.id=$1 AND NOT p.paused AND c.id=1 AND c.phase='review' AND c.deadline>now()`,[path[1]])).rows;
          if(!allowed.length)throw new AppError(409,'作品已暂停、版本已变化或评审已截止');
          await tx.query('UPDATE trials SET feedback=$1,completed=true,test_query=$2,test_result=$3 WHERE id=$4',[b.feedback,b.testQuery,b.testResult,path[1]]);
          await tx.query("UPDATE reviews SET status='pending',reason='',updated_at=now() WHERE trial_id=$1",[path[1]]);
        });return ok({ok:true});
      }
      const runs=await query("SELECT id FROM runs WHERE trial_id=$1 AND state IN ('succeeded','failed','timed_out')",[path[1]]);
      if(!runs.length) throw new AppError(409,'请先完成一次任务尝试');
      await query('UPDATE trials SET feedback=$1,completed=$2 WHERE id=$3',[b.feedback,b.completed,path[1]]); return ok({ok:true});
    }
    if(p==='reviews' && method==='PUT') {
      const b=z.object({projectId:text(80),trialId:text(80),scores:z.array(z.number().int().min(0).max(5)).length(4),comment:text(2000)}).parse(await body(req));
      if (usesDify(b.projectId)) throw new AppError(409,'Dify 联调作品暂不参与比赛评分');
      await (await db()).transaction(async tx=>{
        const s=(await tx.query<{phase:string;deadline:Date}>('SELECT * FROM settings WHERE id=1')).rows[0];
        if(s.phase!=='review'||new Date(s.deadline).getTime()<=Date.now()) throw new AppError(409,'评审已截止');
        const t=(await tx.query<{version_id:string;excluded:string[]}>('SELECT * FROM targets WHERE project_id=$1',[b.projectId])).rows[0];
        if(!t) throw new AppError(404,'评审目标不存在');
        const current=await tx.query('SELECT m.user_id FROM members m JOIN projects p ON p.team_id=m.team_id WHERE p.id=$1 AND m.user_id=$2',[b.projectId,u.id]);
        if(t.excluded.includes(u.id)||current.rows.length) throw new AppError(403,'不能评价本队作品');
        const trials=await tx.query('SELECT id FROM trials WHERE id=$1 AND user_id=$2 AND version_id=$3 AND completed=true AND length(feedback)>0',[b.trialId,u.id,t.version_id]);
        if(!trials.rows.length) throw new AppError(409,'请先完成任务尝试与核对反馈');
        const paused=(await tx.query<{paused:boolean}>('SELECT paused FROM projects WHERE id=$1',[b.projectId])).rows[0];
        if(paused.paused) throw new AppError(409,'作品暂停，请等待补测');
        const version=(await tx.query<{runtime:string}>('SELECT runtime FROM versions WHERE id=$1',[t.version_id])).rows[0];
        const external=version.runtime==='agentverse-link';
        if(external && !(await tx.query("SELECT id FROM trials WHERE id=$1 AND external_started_at IS NOT NULL AND length(test_query)>=5 AND length(test_result)>=10 AND length(feedback)>=10",[b.trialId])).rows.length)throw new AppError(409,'外部体验证据不完整');
        await tx.query("INSERT INTO reviews(id,user_id,project_id,version_id,trial_id,scores,comment,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(user_id,project_id) DO UPDATE SET scores=excluded.scores,comment=excluded.comment,trial_id=excluded.trial_id,status=CASE WHEN $8='pending' THEN 'pending' ELSE reviews.status END,reason=CASE WHEN $8='pending' THEN '' ELSE reviews.reason END,updated_at=now()",[id(),u.id,b.projectId,t.version_id,b.trialId,JSON.stringify(b.scores),b.comment,external?'pending':'valid']);
      }); await audit(u.id,'review.save',b.projectId); return ok({ok:true});
    }
    if(p==='assignments' && method==='GET') return ok(await query(`SELECT a.project_id,v.title,p.track, EXISTS(SELECT 1 FROM reviews r WHERE r.user_id=$1 AND r.project_id=a.project_id) reviewed FROM assignments a JOIN targets t ON t.project_id=a.project_id JOIN versions v ON v.id=t.version_id JOIN projects p ON p.id=a.project_id WHERE a.user_id=$1`,[u.id]));
    if(path[0]==='admin') {
      await requireUser(true);
      if(p==='admin/data' && method==='GET') return ok({
        versions:await query(`SELECT v.*,p.track,t.name team_name FROM versions v JOIN projects p ON p.id=v.project_id JOIN teams t ON t.id=p.team_id ORDER BY v.status DESC,v.title`),
        projects:await projects(),scores:await results(),settings:await settings(),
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
          if(x.action==='approve' && v.runtime==='agentverse-link') {
            validateAgentVerseUrl(v.external_url);
            if(!x.externalChecked)throw new AppError(409,'请先确认已用其他账号检查体验链接、作品内容和登录要求');
            const existing=(await tx.query<{version_id:string}>('SELECT version_id FROM targets WHERE project_id=$1',[v.project_id])).rows[0];
            if(existing&&existing.version_id!==x.versionId)throw new AppError(409,'已有固定参赛版本，不能替换链接影响既有评价；请创建独立作品补测');
            await tx.query('UPDATE versions SET link_checked_by=$1,link_checked_at=now() WHERE id=$2',[u.id,x.versionId]);
            const members=(await tx.query<{user_id:string}>('SELECT m.user_id FROM members m JOIN projects p ON p.team_id=m.team_id WHERE p.id=$1',[v.project_id])).rows;
            await tx.query('INSERT INTO targets(project_id,version_id,excluded) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[v.project_id,x.versionId,JSON.stringify(members.map(m=>m.user_id))]);
          }
          await tx.query('UPDATE versions SET status=$1,feedback=$2 WHERE id=$3',[x.action==='approve'?'approved':'rejected',x.reason,x.versionId]);
          if(x.action==='approve') await tx.query('UPDATE projects SET published_version=$1 WHERE id=$2',[x.versionId,v.project_id]);
        }); await audit(u.id,'version.'+x.action,x.versionId,x.reason); return ok({ok:true});
      }
      if(p==='admin/freeze' && method==='POST') {
        const x=z.object({projectId:text(80)}).parse(b);
        await (await db()).transaction(async tx=>{
          const v=(await tx.query<{published_version:string;runtime:string}>('SELECT p.published_version,v.runtime FROM projects p JOIN versions v ON v.id=p.published_version WHERE p.id=$1',[x.projectId])).rows[0];
          if(!v) throw new AppError(409,'先发布通过审核的版本');
          if(v.runtime!=='mock-v1') throw new AppError(409,'真实应用必须先完成独立运行快照验证');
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
        const v=(await query<{external_url:string}>(`SELECT external_url FROM versions WHERE id=$1`,[x.versionId]))[0];
        if(!v||!v.external_url) throw new AppError(400,'该版本没有 AgentVerse 外部链接');
        const probe=await probeAgentVerseUrl(v.external_url);
        await audit(u.id,'link.probe',x.versionId,`${probe.status}/${probe.httpStatus??'-'}`); return ok(probe);
      }
      if(p==='admin/settings' && method==='POST') {
        const x=z.object({phase:z.enum(['development','review','closed']),deadline:z.string().datetime({offset:true}),results_published:z.boolean().optional()}).parse(b);
        await query('UPDATE settings SET phase=$1,deadline=$2 WHERE id=1',[x.phase,x.deadline]);
        if(x.results_published!==undefined) await query('UPDATE settings SET results_published=$1 WHERE id=1',[x.results_published]);
        await audit(u.id,'settings.update','1'); return ok({ok:true});
      }
      if(p==='admin/assign' && method==='POST') {
        await query(`INSERT INTO assignments(user_id,project_id) SELECT u.id,t.project_id FROM users u CROSS JOIN targets t JOIN projects p ON p.id=t.project_id WHERE u.role='student' AND NOT (t.excluded ? u.id) AND NOT EXISTS(SELECT 1 FROM members m WHERE m.team_id=p.team_id AND m.user_id=u.id) ON CONFLICT DO NOTHING`);
        await audit(u.id,'assignments.create','all'); return ok({ok:true});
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
