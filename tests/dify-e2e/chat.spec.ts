import { test, expect } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
let server:Server;
test.beforeAll(async()=>{
  server=createServer(async(req,res)=>{
    let raw='';for await(const chunk of req)raw+=chunk;
    const b=JSON.parse(raw);
    if(b.query.includes('失败')){res.writeHead(401);res.end('secret internal error');return;}
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({answer:b.conversation_id?'连续追问成功：截止时间周五18:00':'测试服务回答：截止时间周五18:00',conversation_id:'fixture-conversation'}));
  });
  await new Promise<void>(resolve=>server.listen(19871,'127.0.0.1',resolve));
});
test.afterAll(async()=>{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));});
test('Dify binding UI: dialogue, followup, reset, safe errors and review guard',async({page,request})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await request.post('/api/demo-login',{headers:{Origin:'http://localhost:3001'},data:{userId:'reviewer'}});
  await page.context().addCookies((await request.storageState()).cookies);
  await page.goto('/projects/project-3');
  await expect(page.getByText('Dify 真实对话',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'开始体验',exact:true}).click();
  await expect(page.locator('.agent-output')).toContainText('测试服务回答');
  await page.locator('#query').fill('刚才的截止时间是什么');
  await page.getByRole('button',{name:'开始体验',exact:true}).click();
  await expect(page.locator('.agent-output')).toContainText('连续追问成功');
  await expect(page.getByRole('button',{name:'提交 / 更新评价'})).toBeDisabled();
  await page.getByRole('button',{name:'开始体验',exact:true}).waitFor({state:'visible'});
  await expect(page.getByRole('button',{name:'开始体验',exact:true})).toBeEnabled();
  await page.locator('#query').blur();await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:join(tmpdir(),'wuqiong-dify-desktop.png'),fullPage:false});
  await page.getByRole('button',{name:'新的会话'}).click();
  await page.getByRole('button',{name:'开始体验',exact:true}).click();
  await expect(page.locator('.agent-output')).toContainText('测试服务回答');
  await page.locator('#query').fill('测试失败场景');
  await page.getByRole('button',{name:'开始体验',exact:true}).click();
  await expect(page.locator('p.error[role=alert]')).toContainText('应用密钥无效');
  await expect(page.locator('body')).not.toContainText('secret internal error');
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:join(tmpdir(),'wuqiong-dify-mobile.png'),fullPage:true});
  await page.goto('/projects/project-1');await expect(page.getByText('规则演示',{exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});
