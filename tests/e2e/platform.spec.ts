import { test,expect,type APIRequestContext } from '@playwright/test';
const origin={Origin:'http://localhost:3001'};
async function login(request:APIRequestContext,userId:string){const r=await request.post('/api/demo-login',{headers:origin,data:{userId}});expect(r.ok()).toBeTruthy();}
test('首页、筛选、移动端无横向溢出',async({page})=>{
  await page.goto('/');await expect(page.getByRole('heading',{name:/从身边的问题/})).toBeVisible();
  await page.getByRole('link',{name:'探索智能体',exact:true}).click();await expect(page).toHaveURL(/\/projects$/,{timeout:15000});await expect(page.getByText('发现 4 件作品')).toBeVisible();
  await page.getByRole('button',{name:'知行',exact:true}).click();await expect(page.getByText('发现 1 件作品')).toBeVisible();
  await page.setViewportSize({width:390,height:844});await page.goto('/');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
  await page.screenshot({path:'test-results/home-mobile.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:'test-results/home-desktop.png',fullPage:true});
});
test('视觉改版：三种尺寸、图片、移动导航与各页面无溢出',async({page,request})=>{
  test.setTimeout(90000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  for(const width of [1440,768,390]){
    await page.setViewportSize({width,height:width===390?844:1200});
    for(const route of ['/','/projects','/tracks','/results','/login','/studio','/reviews','/projects/project-1']){
      await page.goto(route);await expect(page.locator('main')).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${width} ${route}`).toBeTruthy();
    }
    await page.goto('/');
    await expect(page.locator('.hero-illustration img')).toHaveJSProperty('complete',true);
    expect(await page.locator('.hero-illustration img').evaluate((e:HTMLImageElement)=>e.naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({path:`test-results/workshop-${width}.png`,fullPage:true});
    const sizes=await page.locator('.hero-actions .button').evaluateAll(items=>items.map(e=>e.getBoundingClientRect().height));
    expect(sizes.every(h=>h>=44)).toBeTruthy();
  }
  await page.getByRole('button',{name:'展开导航'}).click();await expect(page.getByRole('button',{name:'收起导航'})).toHaveAttribute('aria-expanded','true');
  await page.getByRole('link',{name:'探索作品',exact:true}).click();await expect(page).toHaveURL(/\/projects$/);await expect(page.getByRole('button',{name:'展开导航'})).toHaveAttribute('aria-expanded','false');
  await login(request,'admin');await page.context().addCookies((await request.storageState()).cookies);
  for(const width of [1440,768,390]){
    await page.setViewportSize({width,height:1000});await page.goto('/admin');await expect(page.getByText('赛事概览', {exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`admin ${width}`).toBeTruthy();
  }
  expect(errors).toEqual([]);
});
test('游客和学生不能访问管理员接口；来源校验',async({request})=>{
  expect((await request.get('/api/admin/data')).status()).toBe(401);
  await login(request,'student-a');expect((await request.get('/api/admin/data')).status()).toBe(403);
  expect((await request.post('/api/teams',{data:{name:'伪造来源'}})).status()).toBe(403);
});
test('跨队访问被拒绝；队员不能评价自己作品',async({request})=>{
  await login(request,'student-a');
  expect((await request.post('/api/projects/project-2/versions',{headers:origin,data:{}})).status()).toBe(403);
  const trial=await (await request.post('/api/trials',{headers:origin,data:{projectId:'project-1'}})).json();
  const r=await request.put('/api/reviews',{headers:origin,data:{projectId:'project-1',trialId:trial.id,scores:[5,5,5,5],comment:'自评测试'}});
  expect(r.status()).toBe(403);
});
test('评审完整闭环：试用、反馈、评分、幂等、导出与快照',async({page,request})=>{
  await login(request,'reviewer');
  await page.context().addCookies((await request.storageState()).cookies);
  await page.goto('/projects/project-3');await page.getByRole('button',{name:'开始体验',exact:true}).click();
  await expect(page.locator('.agent-output')).toContainText('非真实 AI 回答');
  await expect(page.getByPlaceholder('核对了哪些信息？哪些准确，哪些需要改进？')).toBeEnabled();
  await page.getByPlaceholder('核对了哪些信息？哪些准确，哪些需要改进？').fill('核对了日期和材料，当前为规则演示。');
  await page.getByPlaceholder('给创作者留下一条具体建议').fill('建议补充原文日期定位。');
  await page.getByRole('button',{name:'提交 / 更新评价'}).click();await expect(page.getByText('评价已保存')).toBeVisible();
  const trial=await (await request.post('/api/trials',{headers:origin,data:{projectId:'project-2'}})).json();
  const idem=crypto.randomUUID();const payload={trialId:trial.id,query:'请给出两周科研计划',idem};
  expect((await request.post('/api/runs',{headers:origin,data:payload})).ok()).toBeTruthy();
  const duplicate=await (await request.post('/api/runs',{headers:origin,data:payload})).json();expect(duplicate.existing).toBe(true);
  await login(request,'admin');const d=await (await request.get('/api/admin/data')).json();expect(d.reviews.filter((r:{user_id:string;project_id:string})=>r.user_id==='reviewer'&&r.project_id==='project-3')).toHaveLength(1);
  expect((await request.get('/api/admin/export')).headers()['content-type']).toContain('text/csv');
  expect((await request.post('/api/admin/snapshot',{headers:origin,data:{}})).ok()).toBeTruthy();
});
test('失败体验可以反馈；未体验不可评分；跨会话不可访问',async({request})=>{
  await login(request,'reviewer');const trial=await (await request.post('/api/trials',{headers:origin,data:{projectId:'project-4'}})).json();
  expect((await request.put('/api/reviews',{headers:origin,data:{projectId:'project-4',trialId:trial.id,scores:[0,0,0,0],comment:'尚未尝试'}})).status()).toBe(409);
  const response=await request.post('/api/runs',{headers:origin,data:{trialId:trial.id,query:'/fail',idem:crypto.randomUUID()}});expect(await response.text()).toContain('failed');
  expect((await request.post(`/api/trials/${trial.id}/feedback`,{headers:origin,data:{feedback:'已尝试，运行返回失败。',completed:true}})).ok()).toBeTruthy();
  expect((await request.put('/api/reviews',{headers:origin,data:{projectId:'project-4',trialId:trial.id,scores:[0,1,2,0],comment:'失败测试，需要修复运行。'}})).ok()).toBeTruthy();
  await login(request,'student-a');expect((await request.post('/api/runs',{headers:origin,data:{trialId:trial.id,query:'跨会话测试',idem:crypto.randomUUID()}})).status()).toBe(403);
});
test('创作—审核—发布—冻结全流程及邀请码单次使用',async({page,request})=>{
  await login(request,'student-a');
  const fields={title:'端到端测试作品 '+Date.now(),summary:'自动化验收专用合成作品',scenario:'验证作品审核流程',example:'输入虚构通知',limitations:'仅供自动化验收',sources:'合成测试资料'};
  const create=await request.post('/api/projects',{headers:origin,data:{...fields,teamId:'team-a',track:'life'}});expect(create.ok()).toBeTruthy();const p=await create.json();
  const wf=JSON.stringify({name:'合成工作流',nodes:[{id:'start_1',data:{type:'start',name:'开始'}},{id:'llm_1',data:{type:'llm',name:'大模型-写作',v:{prompt:'这句提示词不应外泄'}}},{id:'end_1',data:{type:'end',name:'结束'}}],edges:[{source:'start_1',target:'llm_1'},{source:'llm_1',target:'end_1'}]});
  expect((await request.post(`/api/versions/${p.versionId}/workflow`,{headers:origin,data:{content:wf}})).ok()).toBeTruthy();
  expect((await request.post(`/api/versions/${p.versionId}/workflow`,{headers:origin,data:{content:'{bad'}})).status()).toBe(400);
  expect((await request.post(`/api/versions/${p.versionId}/submit`,{headers:origin,data:{}})).ok()).toBeTruthy();
  expect((await request.patch(`/api/versions/${p.versionId}`,{headers:origin,data:fields})).status()).toBe(409);
  const invite=await (await request.post('/api/teams/team-a/invitations',{headers:origin,data:{}})).json();
  await login(request,'admin');expect((await request.post('/api/invitations/accept',{headers:origin,data:{token:invite.token}})).ok()).toBeTruthy();
  expect((await request.post('/api/invitations/accept',{headers:origin,data:{token:invite.token}})).status()).toBe(400);
  expect((await request.post('/api/admin/moderate',{headers:origin,data:{versionId:p.versionId,action:'approve',reason:'自动化合成作品验收通过'}})).ok()).toBeTruthy();
  expect((await request.post('/api/admin/freeze',{headers:origin,data:{projectId:p.id}})).ok()).toBeTruthy();
  const projects=await (await request.get('/api/projects')).json();expect(projects.some((x:{id:string})=>x.id===p.id)).toBeTruthy();
  await page.context().addCookies((await request.storageState()).cookies);
  await page.goto('/projects/'+p.id);
  await expect(page.getByRole('heading',{name:'智能体结构'})).toBeVisible();
  await expect(page.locator('.workflow-canvas svg')).toBeVisible();
  const wfText=await page.locator('.workflow-canvas').textContent();
  expect(wfText).toContain('大模型-写作');
  expect(wfText).not.toContain('这句提示词不应外泄');
});
test('20个并发任务无串话，超过日额度被拒绝',async({request})=>{
  await login(request,'student-b');
  const trials=[];
  for(let i=0;i<20;i++)trials.push((await (await request.post('/api/trials',{headers:origin,data:{projectId:'project-3'}})).json()).id);
  const outputs=await Promise.all(trials.map(async(trialId,i)=>{
    const r=await request.post('/api/runs',{headers:origin,data:{trialId,query:`并发任务独立标识-${i}-END`,idem:crypto.randomUUID()}});
    expect(r.ok()).toBeTruthy();return r.text();
  }));
  for(let i=0;i<20;i++) {
    const events=outputs[i].split('\n\n').filter(x=>x.startsWith('data: ')).map(x=>JSON.parse(x.slice(6)));
    const text=events.filter(e=>e.type==='text_delta').map(e=>e.data.text).join('');
    expect(text).toContain(`独立标识-${i}-END`);expect(events.some(e=>e.type==='completed')).toBeTruthy();
  }
  for(let i=0;i<10;i++)expect((await request.post('/api/runs',{headers:origin,data:{trialId:trials[0],query:'/fail',idem:crypto.randomUUID()}})).ok()).toBeTruthy();
  expect((await request.post('/api/runs',{headers:origin,data:{trialId:trials[0],query:'超过额度',idem:crypto.randomUUID()}})).status()).toBe(429);
});
test('关闭评分窗口后服务端拒绝写入',async({request})=>{
  await login(request,'admin');
  expect((await request.post('/api/admin/settings',{headers:origin,data:{phase:'closed',deadline:new Date(Date.now()-1000).toISOString()}})).ok()).toBeTruthy();
  await login(request,'reviewer');
  expect((await request.put('/api/reviews',{headers:origin,data:{projectId:'project-3',trialId:'unused',scores:[3,3,3,3],comment:'截止后尝试'}})).status()).toBe(409);
  await login(request,'admin');await request.post('/api/admin/settings',{headers:origin,data:{phase:'review',deadline:new Date(Date.now()+86400000).toISOString()}});
});


test('AgentVerse 完整闭环：提交、退回、审核、广场、跳转恢复、待复核评分与保护',async({page,request,context})=>{
  const pageErrors:string[]=[];page.on('pageerror',e=>pageErrors.push(e.message));
  const title='AgentVerse 通知伙伴 '+Date.now();
  const externalUrl='https://www.xiaoda.tsinghua.edu.cn/share/e2e-not-a-real-agent';
  const fields={title,summary:'外部链接流程验收专用作品',scenario:'将虚构通知转为行动清单',example:'列出虚构通知的截止日期',limitations:'仅验证本站流程；测试链接并非真实智能体',sources:'合成测试资料，已获授权',runtime:'agentverse-link',external_url:externalUrl,login_requirement:'需清华账号登录',external_version:'v1.0 · 2026-10-23'};
  await login(request,'student-a');
  expect((await request.post('/api/projects',{headers:origin,data:{...fields,external_url:'https://evil.org',teamId:'team-a',track:'life'}})).status()).toBe(400);
  await context.addCookies((await request.storageState()).cookies);
  await page.goto('/studio');await page.getByRole('button',{name:'新建作品',exact:true}).click();
  for(const [label,value] of [['作品名称',title],['一句话介绍',fields.summary],['解决什么问题',fields.scenario],['示例输入',fields.example],['能力边界',fields.limitations],['资料来源与授权',fields.sources],['AgentVerse 体验链接',externalUrl],['访问与登录要求',fields.login_requirement],['外部版本标识与提交日期',fields.external_version]])await page.getByLabel(label,{exact:true}).fill(value);
  await page.getByRole('button',{name:'保存草稿',exact:true}).click();
  await expect(page.getByRole('heading',{name:title})).toBeVisible();
  const dashboard=await (await request.get('/api/dashboard')).json();const v=dashboard.versions.find((x:{title:string})=>x.title===title);const pid=v.id,vid=v.version_id;
  expect((await request.get('/api/projects')).ok()).toBeTruthy();
  expect((await (await request.get('/api/projects')).json()).some((p:{id:string})=>p.id===pid)).toBeFalsy();
  await page.locator('.version-card').filter({has:page.getByRole('heading',{name:title})}).getByRole('button',{name:'提交审核'}).click();
  await expect(page.locator('.version-card').filter({hasText:title})).toContainText('等待审核');
  expect((await request.post('/api/external-trials',{headers:origin,data:{projectId:pid}})).status()).toBe(409);
  await login(request,'admin');
  expect((await request.post('/api/admin/moderate',{headers:origin,data:{versionId:vid,action:'reject',reason:'请补充版本说明'}})).ok()).toBeTruthy();
  await login(request,'student-a');
  expect((await request.patch('/api/versions/'+vid,{headers:origin,data:fields})).ok()).toBeTruthy();
  await request.post('/api/versions/'+vid+'/submit',{headers:origin,data:{}});
  await login(request,'admin');
  expect((await request.post('/api/admin/moderate',{headers:origin,data:{versionId:vid,action:'approve',reason:'尚未核查'}})).status()).toBe(409);
  await context.addCookies((await request.storageState()).cookies);await page.goto('/admin');
  await page.getByRole('button',{name:'作品审核',exact:true}).click();
  const panel=page.locator('.editor-panel').filter({has:page.getByRole('heading',{name:title})});
  await expect(panel.getByRole('button',{name:'通过并发布'})).toBeDisabled();
  await panel.getByRole('checkbox').check();
  page.once('dialog',dialog=>dialog.accept('测试链接由浏览器拦截，用于验证本站审核流程'));
  await panel.getByRole('button',{name:'通过并发布'}).click();await expect(page.getByText('操作已保存',{exact:true})).toBeVisible();
  const published=(await (await request.get('/api/projects')).json()).find((x:{id:string})=>x.id===pid);
  expect(published.external_url).toBe(externalUrl);expect(published.frozen).toBe(true);expect(published.link_checked_at).toBeTruthy();
  await login(request,'reviewer');await context.addCookies((await request.storageState()).cookies);
  await page.goto('/projects');await page.getByRole('textbox',{name:'搜索作品',exact:true}).fill(title);
  await expect(page.getByRole('heading',{name:title})).toBeVisible();
  await page.getByRole('link',{name:'外部体验',exact:true}).click();
  await expect(page.getByRole('button',{name:'提交 / 更新外部评价'})).toBeDisabled();
  await context.route('https://www.xiaoda.tsinghua.edu.cn/share/**',route=>route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<h1>合成外部体验页</h1>'}));
  const popupPromise=page.waitForEvent('popup');await page.getByRole('button',{name:'前往 AgentVerse 体验 ↗'}).click();
  const popup=await popupPromise;await expect(popup.getByRole('heading',{name:'合成外部体验页'})).toBeVisible();await popup.close();
  await expect(page).toHaveURL(/externalTrial=/);const tid=new URL(page.url()).searchParams.get('externalTrial');
  expect((await request.post('/api/runs',{headers:origin,data:{trialId:tid,query:'不可运行外部作品',idem:crypto.randomUUID()}})).status()).toBe(409);
  expect((await request.put('/api/reviews',{headers:origin,data:{projectId:pid,trialId:tid,scores:[4,4,4,4],comment:'只有点击不能评分'}})).status()).toBe(409);
  expect((await request.post('/api/trials/'+tid+'/feedback',{headers:origin,data:{feedback:'没有完整外部体验证据',completed:true}})).status()).toBe(409);
  await page.reload();await expect(page.getByRole('button',{name:'重新开始外部体验'})).toBeEnabled();
  await page.getByRole('textbox',{name:'实际测试的问题',exact:true}).fill('请提取这份虚构通知的报名日期');
  await page.getByLabel('实际结果或失败情况',{exact:true}).fill('合成体验页面用于流程测试，没有真实模型输出');
  await page.getByLabel('核对反馈',{exact:true}).fill('核对后确认这是自动化测试记录，不代表真实智能体能力');
  await page.getByRole('checkbox').check();await page.getByLabel('总体评价',{exact:true}).fill('外部体验完整流程自动化测试');
  await page.getByRole('button',{name:'提交 / 更新外部评价'}).click();await expect(page.getByRole('status')).toContainText('待管理员复核');
  await page.reload();await expect(page.getByRole('textbox',{name:'实际测试的问题',exact:true})).toHaveValue('请提取这份虚构通知的报名日期');
  await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:process.env.TEMP+'/wuqiong-external-mobile.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:process.env.TEMP+'/wuqiong-external-desktop.png'});
  await login(request,'student-a');expect((await request.get('/api/external-trials/'+tid)).status()).toBe(404);
  expect((await request.post('/api/trials/'+tid+'/feedback',{headers:origin,data:{feedback:'冒用其他人的体验证据',completed:true}})).status()).toBe(403);
  const own=await (await request.post('/api/external-trials',{headers:origin,data:{projectId:pid}})).json();
  await request.post('/api/trials/'+own.id+'/feedback',{headers:origin,data:{feedback:'完整核对后如实填写反馈内容',testQuery:'测试本队作品不能评价',testResult:'测试结果达到最低字数并有具体描述',externalConfirmed:true,completed:true}});
  expect((await request.put('/api/reviews',{headers:origin,data:{projectId:pid,trialId:own.id,scores:[5,5,5,5],comment:'本队作品不可自评'}})).status()).toBe(403);
  await login(request,'admin');let data=await (await request.get('/api/admin/data')).json();const review=data.reviews.find((r:{project_id:string})=>r.project_id===pid);
  expect(review.status).toBe('pending');expect(review.test_query).toContain('虚构通知');expect(data.scores.find((x:{id:string})=>x.id===pid).n).toBe(0);
  await request.post('/api/admin/review-status',{headers:origin,data:{reviewId:review.id,status:'valid',reason:'已人工抽查合成流程证据'}});
  data=await (await request.get('/api/admin/data')).json();expect(data.scores.find((x:{id:string})=>x.id===pid).n).toBe(1);
  await request.post('/api/admin/pause',{headers:origin,data:{projectId:pid,paused:true,reason:'验收暂停访问'}});
  await login(request,'reviewer');expect((await request.post('/api/external-trials',{headers:origin,data:{projectId:pid}})).status()).toBe(409);
  expect((await request.put('/api/reviews',{headers:origin,data:{projectId:pid,trialId:tid,scores:[4,4,4,4],comment:'暂停后不可更新评价'}})).status()).toBe(409);
  await login(request,'admin');await request.post('/api/admin/pause',{headers:origin,data:{projectId:pid,paused:false,reason:'完成验收恢复'}});
  await login(request,'reviewer');await request.post('/api/trials/'+tid+'/feedback',{headers:origin,data:{feedback:'更新反馈内容后应重新进入待复核',testQuery:'更新后的虚构通知测试问题',testResult:'更新后的结果说明需要管理员再次核查',externalConfirmed:true,completed:true}});
  await login(request,'admin');data=await (await request.get('/api/admin/data')).json();expect(data.reviews.find((r:{id:string})=>r.id===review.id).status).toBe('pending');
  expect(pageErrors).toEqual([]);
});

test('公开榜单：未发布不泄露成绩，发布后匿名可见排名', async ({ page, request }) => {
  let res = await (await request.get('/api/results')).json() as { published: boolean; results: { id: string }[] };
  expect(res.published).toBe(false);
  expect(res.results).toEqual([]);
  await page.goto('/results');
  await expect(page.getByText('结果待发布')).toBeVisible();
  expect(await page.locator('.table-scroll').count()).toBe(0);

  await login(request, 'admin');
  expect((await request.post('/api/admin/snapshot', { headers: origin, data: {} })).ok()).toBeTruthy();
  expect((await request.post('/api/admin/settings', { headers: origin, data: { phase: 'closed', deadline: new Date(Date.now() + 86400000).toISOString(), results_published: true } })).ok()).toBeTruthy();

  res = await (await request.get('/api/results')).json();
  expect(res.published).toBe(true);
  expect(res.results.length).toBeGreaterThan(0);
  await page.context().clearCookies();
  await page.goto('/results');
  await expect(page.getByRole('heading', { name: '赛事榜单' })).toBeVisible();
  await expect(page.locator('.table-scroll')).toBeVisible();
  await expect(page.getByText('知微')).toBeVisible();

  await login(request, 'admin');
  await request.post('/api/admin/settings', { headers: origin, data: { phase: 'review', deadline: new Date(Date.now() + 86400000).toISOString(), results_published: false } });
});
