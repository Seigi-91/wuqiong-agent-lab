import { NextRequest, NextResponse } from 'next/server';
import { z, ZodError } from 'zod';
import { requireUser, AppError } from '@/lib/auth';
import { db, query, id } from '@/lib/db';
import { executeAgent } from '@/lib/agents';
import { agentErrorMessage } from '@/lib/dify';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const controllers=globalThis as unknown as {wqRuns?:Map<string,AbortController>};
const active=controllers.wqRuns??=new Map<string,AbortController>();
export async function POST(req:NextRequest) {
  try {
    if(req.headers.get('origin')!==new URL(process.env.APP_URL||'http://localhost:3000').origin) throw new AppError(403,'请求来源不符');
    const u=await requireUser();
    const raw=await req.text(); if(raw.length>24000) throw new AppError(413,'输入过长');
    const b=z.object({trialId:z.string().max(80),query:z.string().trim().min(3).max(6000),idem:z.string().uuid()}).parse(JSON.parse(raw));
    const t=(await query<{version_id:string;project_id:string;runtime:string;conversation:string;track:string;paused:boolean}>(`SELECT s.version_id,v.runtime,p.id AS project_id,s.conversation,p.track,p.paused FROM trials s JOIN versions v ON v.id=s.version_id JOIN projects p ON p.id=v.project_id WHERE s.id=$1 AND s.user_id=$2`,[b.trialId,u.id]))[0];
    if(!t) throw new AppError(403,'无权使用该会话');
    if(t.runtime==='coze-agent'||t.runtime==='agentverse-link') throw new AppError(409,'外部作品请前往对应页面体验，不使用站内运行器');
    if(t.runtime==='builtin-agent') throw new AppError(409,'站内智能体请使用作品页的对话体验');
    if(t.paused) throw new AppError(409,'作品已暂停');
    const run=await (await db()).transaction(async tx=>{
      const existing=(await tx.query<{id:string;state:string}>('SELECT id,state FROM runs WHERE user_id=$1 AND idem=$2',[u.id,b.idem])).rows[0];
      if(existing) return {...existing,existing:true};
      await tx.query("UPDATE runs SET state='timed_out',error='执行中断，请重新尝试',finished_at=now() WHERE state='running' AND created_at<now()-interval '2 minutes'");
      await tx.query("UPDATE quota_ledger q SET state='settled' FROM runs r WHERE r.id=q.run_id AND r.state<>'running' AND q.state='reserved'");
      const count=(await tx.query<{n:number}>(`SELECT count(*)::int n FROM runs WHERE user_id=$1 AND created_at >= date_trunc('day',now() AT TIME ZONE 'Asia/Shanghai') AT TIME ZONE 'Asia/Shanghai'`,[u.id])).rows[0].n;
      if(count>=Number(process.env.DAILY_RUN_LIMIT||30)) throw new AppError(429,'今日体验次数已用完');
      const concurrent=(await tx.query<{n:number}>("SELECT count(*)::int n FROM runs WHERE state='running'")).rows[0].n;
      if(concurrent>=Number(process.env.MAX_CONCURRENT_RUNS||20)) throw new AppError(429,'当前体验人数较多，请稍后重试');
      if((await tx.query("SELECT id FROM runs WHERE trial_id=$1 AND state='running'",[b.trialId])).rows.length) throw new AppError(409,'该会话有任务正在执行');
      const rid=id(); await tx.query('INSERT INTO runs(id,user_id,trial_id,idem,input,state) VALUES($1,$2,$3,$4,$5,\'running\')',[rid,u.id,b.trialId,b.idem,b.query]);
      await tx.query("INSERT INTO quota_ledger VALUES($1,'reserved')",[rid]);
      return {id:rid,state:'running',existing:false};
    });
    if(run.existing) return NextResponse.json({runId:run.id,state:run.state,existing:true});
    const controller=new AbortController(); active.set(run.id,controller);
    const timer=setTimeout(()=>controller.abort(new Error('RUN_TIMEOUT')),Number(process.env.RUN_TIMEOUT_MS||45000));
    const encoder=new TextEncoder();
    const stream=new ReadableStream({async start(out) {
      let closed=false;
      const emit=(type:string,data:unknown)=>{if(!closed)try{out.enqueue(encoder.encode(`data: ${JSON.stringify({runId:run.id,type,data})}\n\n`));}catch{closed=true;}};
      try {
        emit('started',{});
        const result=await executeAgent({projectId:t.project_id,query:b.query,userId:u.id,conversation:t.conversation,track:t.track,signal:controller.signal});
        if(controller.signal.aborted) throw controller.signal.reason;
        await (await db()).transaction(async tx=>{
          await tx.query("UPDATE runs SET state='succeeded',output=$1,finished_at=now() WHERE id=$2 AND state='running'",[result.text,run.id]);
          await tx.query('UPDATE trials SET conversation=$1 WHERE id=$2',[result.conversation,b.trialId]);
          await tx.query("UPDATE quota_ledger SET state='settled' WHERE run_id=$1",[run.id]);
        });
        for(let i=0;i<result.text.length;i+=32) {emit('text_delta',{text:result.text.slice(i,i+32)});await new Promise(r=>setTimeout(r,12));}
        emit('completed',{});
      } catch(e) {
        const reason=e instanceof Error?e.message:'';
        const state=reason==='CANCELLED'?'cancelled':reason==='RUN_TIMEOUT'?'timed_out':'failed';
        const message=state==='cancelled'?'已停止本次任务':state==='timed_out'?'任务超时，可重新尝试':agentErrorMessage(reason);
        await (await db()).transaction(async tx=>{
          await tx.query("UPDATE runs SET state=$1,error=$2,finished_at=now() WHERE id=$3 AND state='running'",[state,message,run.id]);
          await tx.query("UPDATE quota_ledger SET state='settled' WHERE run_id=$1",[run.id]);
        });emit('failed',{message});
      } finally {clearTimeout(timer);active.delete(run.id);if(!closed)try{out.close();}catch{}}
    }});
    return new Response(stream,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'}});
  } catch(e) {
    return NextResponse.json({error:{message:e instanceof AppError?e.message:e instanceof ZodError?'输入不符合要求':'请求未完成'}},{status:e instanceof AppError?e.status:400});
  }
}
export async function GET(req:NextRequest) {
  try {
    const u=await requireUser(); const rid=req.nextUrl.searchParams.get('id');
    const r=(await query('SELECT id,state,output,error FROM runs WHERE id=$1 AND user_id=$2',[rid,u.id]))[0];
    if(!r) throw new AppError(404,'运行不存在'); return NextResponse.json(r);
  }catch(e){return NextResponse.json({error:{message:e instanceof Error?e.message:'查询失败'}},{status:e instanceof AppError?e.status:500});}
}
export async function DELETE(req:NextRequest) {
  try {
    if(req.headers.get('origin')!==new URL(process.env.APP_URL||'http://localhost:3000').origin) throw new AppError(403,'请求来源不符');
    const u=await requireUser();const {runId}=z.object({runId:z.string().max(80)}).parse(await req.json());
    if(!(await query('SELECT id FROM runs WHERE id=$1 AND user_id=$2',[runId,u.id])).length) throw new AppError(403,'无权操作');
    active.get(runId)?.abort(new Error('CANCELLED')); return NextResponse.json({ok:true});
  }catch(e){return NextResponse.json({error:{message:e instanceof Error?e.message:'停止失败'}},{status:e instanceof AppError?e.status:400});}
}
