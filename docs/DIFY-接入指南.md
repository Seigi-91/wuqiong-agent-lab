# 第一个真实智能体：本机 Dify 接入

本轮保留现有网站、演示账号和数据库。仅将一个指定作品连接到 Dify，其他作品仍输出规则演示。真实连接是联调用途，不参与正式比赛评分，也不代表已冻结上游应用配置。

## 你需要完成的配置

1. 在自己的 Dify 中配置模型供应商及可用额度。新建 **Chatbot 或 Chatflow** 应用，先在 Dify 内测试并发布。第一轮不要使用独立 Workflow 或新版 Agent 专属 API 应用。
2. 建议将应用设为“校园通知助手”，与默认绑定的“拾光”作品相符。提示词可用：

   > 你是校园通知助手。仅依据用户提供的通知，列出适用对象、截止日期、材料和下一步行动。缺失信息写“待确认”，不要编造政策、时间或链接。支持根据对话继续解释。

3. 在应用的 API 访问页面取得 **API 基础地址**和该应用的 **API Key**。不要复制网页分享链接，也不要使用模型供应商的密钥代替应用密钥。
4. 在 `platform/.env.local` 修改以下字段；已有 AUTH_SECRET、DATA_DIR 保留：

```dotenv
APP_MODE=demo
AGENT_PROVIDER=dify
DIFY_PROJECT_ID=project-3
DIFY_BASE_URL=https://api.dify.ai/v1
DIFY_API_KEY=填写你自己的应用密钥
DIFY_APP_TYPE=chat
DIFY_INPUTS_JSON={}
```

自部署时将地址换成 Dify API 页面给出的基础地址。支持本机 `http://localhost:端口/v1` 或 `http://127.0.0.1:端口/v1`；远程服务要求 HTTPS。仅管理员修改地址，不接受网页输入任意上游地址。

若应用有必填变量，将 `DIFY_INPUTS_JSON` 配成 JSON 对象，例如 `{"campus":"无穹书院"}`。优先用无必填变量应用完成首轮验证。密钥只保存在本机环境文件，不提交、不截图、不发到聊天。

5. 在 platform 目录运行 `npm run dify:check` 验证地址、应用密钥和应用类型（不会发送聊天或打印密钥）。成功后停止原服务，重新运行 `npm run dev`，访问 http://localhost:3000/projects/project-3 。使用演示身份登录后，应显示“Dify 真实对话”。不需要设置 APP_MODE=real；正式身份系统尚未接入。

## 验收

- 输入虚构通知，检查日期、对象与材料是否来自输入。
- 连续追问“刚才的报名截止时间是什么”，确认同一会话上下文可用。
- 点“新的会话”后再询问，确认不继承原上下文。
- 换演示身份测试，确认不共享对话。其他作品应继续显示规则演示。
- 密钥错误显示应用密钥提示；缺少配置显示填写环境变量提示。响应不会回传上游原始错误或密钥。

## 目前范围与限制

采用 Dify blocking 对话 API，等待完整答案后显示，现有前端分段显示不是上游实时 token 流。停止会中止本地请求；不保证 Dify 服务端或模型计费任务随之停止。调用受网站超时、次数和并发限制约束。

同一页面连续追问复用服务器保存的 Dify conversation_id；换连接或换应用密钥会新建上游会话。刷新页面当前会从新会话开始，尚无历史聊天列表。应用编辑、知识库和发布在 Dify 完成；未实现站内编辑器、多应用管理、上游版本冻结或公开部署。

本轮自动测试使用本地 HTTP 测试服务检验请求契约，不冒充真实模型验收。实际模型联调需要你完成上述配置。

官方参考：https://docs.dify.ai/en/api-reference/guides/get-started 与 https://docs.dify.ai/en/api-reference/guides/chatflow 。应用密钥必须仅由后端使用。
