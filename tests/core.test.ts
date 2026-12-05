import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { calculateScores,publicScore,csvCell } from '../lib/scores';
import { executeAgent } from '../lib/agents';
import { assertEnvironment } from '../lib/config';
import { validateAgentVerseUrl, probeAgentVerseUrl } from '../lib/external-links';

test('AgentVerse 链接拒绝跨域、后台、非HTTPS及凭据，接受作品链接',()=>{
  assert.equal(validateAgentVerseUrl('https://www.xiaoda.tsinghua.edu.cn/share/test-agent'),'https://www.xiaoda.tsinghua.edu.cn/share/test-agent');
  for(const url of ['javascript:alert(1)','http://www.xiaoda.tsinghua.edu.cn/share/a','https://www.xiaoda.tsinghua.edu.cn.evil.org/share/a','https://evil.org/share/a','https://www.xiaoda.tsinghua.edu.cn/console/build/apps','https://www.xiaoda.tsinghua.edu.cn/%63onsole/build/apps','https://www.xiaoda.tsinghua.edu.cn/login','https://www.xiaoda.tsinghua.edu.cn/space/123/bot','https://user:pass@www.xiaoda.tsinghua.edu.cn/share/a','https://www.xiaoda.tsinghua.edu.cn/share/a?api_key=secret','https://www.xiaoda.tsinghua.edu.cn/','https://www.xiaoda.tsinghua.edu.cn/share/%2fconsole'])assert.throws(()=>validateAgentVerseUrl(url));
});

test('AgentVerse 链接可达性探测：区分可达、需登录、不可达与白名单拒绝',async()=>{
  const realFetch=globalThis.fetch;
  const mock=(fn:()=>Promise<Response>)=>{globalThis.fetch=fn as typeof fetch;};
  try {
    mock(async()=>new Response('ok',{status:200}));
    let r=await probeAgentVerseUrl('https://www.xiaoda.tsinghua.edu.cn/share/test-agent');
    assert.equal(r.status,'reachable');assert.equal(r.httpStatus,200);assert.match(r.note,/单页应用/);

    mock(async()=>new Response(null,{status:302,headers:{location:'https://www.xiaoda.tsinghua.edu.cn/login?redirect=x'}}));
    r=await probeAgentVerseUrl('https://www.xiaoda.tsinghua.edu.cn/share/test-agent');
    assert.equal(r.status,'login-required');assert.equal(r.httpStatus,302);

    mock(async()=>new Response(null,{status:302,headers:{location:'https://evil.org/x'}}));
    r=await probeAgentVerseUrl('https://www.xiaoda.tsinghua.edu.cn/share/test-agent');
    assert.equal(r.status,'unreachable');assert.match(r.note,/跳转到其他地址/);

    mock(async()=>new Response('err',{status:503}));
    r=await probeAgentVerseUrl('https://www.xiaoda.tsinghua.edu.cn/share/test-agent');
    assert.equal(r.status,'unreachable');assert.equal(r.httpStatus,503);

    mock(async()=>{const e=new Error('aborted');e.name='AbortError';throw e;});
    r=await probeAgentVerseUrl('https://www.xiaoda.tsinghua.edu.cn/share/test-agent');
    assert.equal(r.status,'unreachable');assert.match(r.note,/超时/);

    mock(async()=>{throw new Error('不应发起网络请求');});
    r=await probeAgentVerseUrl('https://www.xiaoda.tsinghua.edu.cn/console/build/apps');
    assert.equal(r.status,'unreachable');assert.match(r.note,/仅接受/);
  } finally { globalThis.fetch=realFetch; }
});

test('评分：精确权重、收缩均值、缺失与零样本',()=>{
  assert.equal(publicScore([5,5,5,5]),100);assert.equal(publicScore([5,0,0,0]),40);
  assert.throws(()=>publicScore([6,0,0,0]));
  const projects=[{id:'a',title:'A',track:'learn',professional:40,pilot:15},{id:'b',title:'B',track:'learn',professional:30,pilot:10},{id:'c',title:'C',track:'life',professional:null,pilot:null}];
  const reviews=[{project_id:'a',track:'learn',title:'A',scores:[5,5,5,5]},{project_id:'b',track:'learn',title:'B',scores:[0,0,0,0]}];
  const r=calculateScores(projects,reviews);
  assert.ok(Math.abs(r[0].adjusted!-600/11)<1e-8);assert.ok(Math.abs(r[0].total!-(55+180/11))<1e-8);
  assert.equal(r[2].total,null);assert.equal(r[2].adjusted,null);assert.equal(r[2].n,0);
});
test('CSV导出转义公式与引号',()=>{
  assert.equal(csvCell('=SUM(1)'), '"\'=SUM(1)"');assert.equal(csvCell('a"b'),'"a""b"');assert.equal(csvCell(null),'"待补测"');
});
test('模拟运行：隔离会话、失败与取消',async()=>{
  const input={query:'测试通知',track:'life',userId:'a',conversation:'',signal:new AbortController().signal};
  const a=await executeAgent(input),b=await executeAgent({...input,userId:'b'});
  assert.notEqual(a.conversation,b.conversation);assert.match(a.text,/非真实 AI/);
  await assert.rejects(executeAgent({...input,query:'/fail'}));
  const c=new AbortController();const task=executeAgent({...input,signal:c.signal});c.abort(new Error('CANCELLED'));await assert.rejects(task);
});
test('演示模式拒绝公网地址；正式模式不降级模拟',()=>{
  const url=process.env.APP_URL,mode=process.env.APP_MODE;
  try{process.env.APP_URL='https://example.org';assert.throws(assertEnvironment,/本机/);process.env.APP_MODE='real';assert.throws(assertEnvironment,/身份/);}finally{process.env.APP_URL=url;process.env.APP_MODE=mode;}
});
test('PostgreSQL备份恢复：隔离实例恢复后可查询原记录',async()=>{
  const d=new PGlite();await d.exec('CREATE TABLE evidence(id int primary key, value text);');await d.query('INSERT INTO evidence VALUES($1,$2)',[1,'可复核记录']);
  const dump=await d.dumpDataDir();await d.close();
  const restored=await PGlite.create({loadDataDir:dump});
  assert.deepEqual((await restored.query('SELECT * FROM evidence')).rows,[{id:1,value:'可复核记录'}]);await restored.close();
});
