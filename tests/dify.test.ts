import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { executeAgent } from '../lib/agents';
import { executeDify, difyConfig } from '../lib/dify';

test('Dify HTTP contract: binding, continuity, app isolation, safe errors and cancellation', async () => {
  const saved = {...process.env};
  const requests: Record<string, unknown>[] = [];
  const server = createServer(async (req,res) => {
    let raw=''; for await (const chunk of req) raw+=chunk;
    const body=JSON.parse(raw);requests.push(body);
    assert.equal(req.url,'/v1/chat-messages');
    assert.equal(req.headers.authorization,'Bearer test-secret');
    if(body.query==='slow') return;
    if(body.query==='bad-key'){res.writeHead(401);res.end('private-upstream-details');return;}
    if(body.query==='malformed'){res.end('{}');return;}
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({answer:body.conversation_id?'记得之前的问题':'你好',conversation_id:'upstream-conversation'}));
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address() as {port:number};
  try {
    Object.assign(process.env,{APP_MODE:'demo',AGENT_PROVIDER:'dify',DIFY_PROJECT_ID:'project-3',DIFY_BASE_URL:`http://127.0.0.1:${address.port}/v1/`,DIFY_API_KEY:'test-secret',DIFY_APP_TYPE:'chat',DIFY_INPUTS_JSON:'{"campus":"无穹"}'});
    const input={projectId:'project-3',query:'你好呀',userId:'student-a',conversation:'old-mock-id',track:'life',signal:new AbortController().signal};
    const first=await executeAgent(input);assert.equal(first.text,'你好');
    assert.equal(requests[0].conversation_id,undefined);assert.equal(requests[0].user,'wuqiong:student-a');assert.deepEqual(requests[0].inputs,{campus:'无穹'});
    const second=await executeAgent({...input,conversation:first.conversation});assert.equal(second.text,'记得之前的问题');
    assert.equal(requests[1].conversation_id,'upstream-conversation');
    process.env.DIFY_PROJECT_ID='other';
    await executeDify({...input,conversation:first.conversation});assert.equal(requests[2].conversation_id,undefined);
    const mock=await executeAgent(input);assert.match(mock.text,/规则演示/);
    await assert.rejects(executeDify({...input,query:'bad-key'}),/^Error: DIFY_AUTH$/);
    await assert.rejects(executeDify({...input,query:'malformed'}),/DIFY_INVALID_RESPONSE/);
    await assert.rejects(executeDify({...input,query:'slow',signal:AbortSignal.timeout(100)}));
    process.env.DIFY_BASE_URL='http://example.com/v1';assert.throws(difyConfig,/DIFY_INVALID_URL/);
    process.env.DIFY_API_KEY='';assert.throws(difyConfig,/DIFY_NOT_CONFIGURED/);
  } finally {
    for(const key of Object.keys(process.env)) if(!(key in saved)) delete process.env[key];
    Object.assign(process.env,saved);server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});
