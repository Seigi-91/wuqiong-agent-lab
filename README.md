# 无穹 Agent Lab

无穹书院智能体创意大赛平台，本地可运行的开发版。页面与业务闭环已实现；真实校内认证、真实智能体部署与正式公开发布尚未完成。

## 在 VS Code 打开与运行

打开本 `platform` 文件夹，在集成终端运行（Node.js 22.13+，已在24.15上验证）：

```powershell
npm ci
npm run setup
npm run db:init
npm run dev
```

访问 http://localhost:3000 。当前机器已安装依赖并生成随机本地密钥，不必重复初始化。`.env.local`、数据库和测试输出不提交。

开发服务只监听127.0.0.1。首页顶部明确提示演示；登录页可选择六种合成身份：林同学（团队A）、陈同学（团队B）、体验评审员、周评委（数理）、许评委（知行）、管理员。演示登录不是正式认证，不能公开部署。

VS Code可通过“终端→运行任务”启动开发服务、类型检查与测试。

## 已实现

- 响应式首页、两赛道指南（问学 / 知行，含书院课程映射）、作品搜索筛选、详情、空态和错误态。
- 大众评审可选自由评审 / 定向分配 / 关闭；评分统一为 1—5 星，不再使用下拉分数。
- 初审由大众评审与评审 Agent 共同打分（规则可解释、结果可复现），按赛道排名筛选后进入评委复审。
- 评委独立角色与工作台：按赛道授权、只看被分配作品、四维星数 + 复审意见 + 利益冲突声明。
- 站内智能体统一使用自部署的 Coze Studio：在 `/studio/coze` 工作台创建智能体，回到 `/studio/agent` 关联 `bot_id`，同学在作品页直接对话与评分。
- 账号已打通：进入 Coze 工作台自动使用本站身份登录，不再出现第二套登录。
- Coze 页面经过主题层改造，配色、字体与卡片样式和本站一致，不是裸 iframe。
- 历史内置智能体（人设 + 模型 API）与外部链接作品只读兼容，不再作为新建选项。
- 历史模型 API 密钥仍 AES-256-GCM 加密、前端只显示掩码；正式环境拒绝私网地址，防止 SSRF。
- 服务端签名会话、本地演示身份、团队创建、单次到期邀请、团队归属授权。
- 草稿编辑、新版本、提交、退回、通过并发布、暂停。
- 对话/文本任务输入，TXT/Markdown在浏览器导入正文；不将文件另行保存，不支持PDF或图片解析。
- 私有试用会话、规则运行器、SSE结果输出、幂等、并发限制、日额度、停止、超时与持久化终态。
- 固定规则版本冻结、回避快照、任务分配、任务反馈与评分资格、唯一评价更新、评分复核。
- 专业及试点汇总录入、大众校正计分、缺失数据标记、CSV导出、证据快照、操作审计。
- PGlite本地持久化PostgreSQL、自动建表与迁移版本记录、备份工具。

## 演示路径

1. 用“体验评审员”登录，打开“我的评审”，选择拾光助手。
2. 点击开始体验，看到明确标注的固定规则输出。
3. 填写任务核对、四项评分和总体评价，提交。
4. 退出并切换“赛事管理员”，打开“评审与结果”，检查有效样本并导出CSV。
5. 切换林同学，在创作工作台新建草稿并提交；管理员审核发布后冻结，作品才可公开体验。
6. 管理员在“初审与筛选”依次运行评审 Agent、计算初审分、分配评委；切换周评委，在“评委工作台”按星数评分并提交复审。
7. 作者在「Coze 工作台」创建智能体，回到「关联智能体」粘贴链接；管理员发布并冻结后，评审员在作品页直接对话、填写反馈与星数评价。

输入 `/fail` 可验证失败提示；输入 `/timeout` 可验证超时（默认45秒）。失败的有效尝试仍能反馈并评分；手动取消不算完成体验。

## 技术与范围

Next.js + React + TypeScript + Zod + JOSE + PGlite。具体锁定版本见package-lock.json。

本站业务数据库仍使用PGlite（不是Prisma），单进程本地运行，不支持多副本或serverless部署。Docker 承载 Coze Studio（站内智能体的运行底座）与本站业务数据分离。正式部署需要把数据库访问适配替换为独立PostgreSQL连接池，并完成迁移及并发测试。

Dify聊天/工作流的服务端调用骨架见 `lib/agents.ts`。当前未提供真实凭证，未运行真实调用；正式模式会明确拒绝启动，不会悄悄退回Mock。正式版本须增加按作品的加密连接配置、独立上游运行快照及学校认可的身份提供方后才能启用。

站内智能体由作者在 Coze 工作台搭建，平台服务端代理对话（使用作者的 Coze 身份），不代付模型费用；未关联 `bot_id` 时作品页显示「待作者关联」，不降级为规则演示。本地规则演示仍固定为 mock-v1，仅供历史演示作品使用。

当前专业分为组织者录入汇总，不含多评委独立打分工作流；结果仅管理员预览与导出，尚无公开排行榜；文本导入不等于私有对象存储服务。

## Coze Studio 本地部署（站内智能体底座）

本机已部署 Coze Studio 开源版，站内入口为 `/studio/coze`，地址由 `COZE_STUDIO_URL` 控制（默认 `http://localhost:8888`）。

启动：

```powershell
$env:PATH='C:\Program Files\Docker\Docker\resources\bin;'+$env:PATH
cd D:\projects\coze-studio\docker
docker compose --env-file .env -f docker-compose.yml -f docker-compose.override.yml up -d
```

说明：

- MinIO 官方 Docker Hub 仓库已被移除，`docker-compose.override.yml` 使用 `bitnamilegacy/minio:2025.7.23` 并适配 `mc` 路径。
- Docker 拉取慢时，在 `%USERPROFILE%\.docker\daemon.json` 配置 `registry-mirrors`（本机已配置 `https://docker.1ms.run`）。
- 账号已打通：`/api/coze/session` 基于本站登录态自动注册/登录影子账号，并把 `session_key` 写入 `localhost`，Coze 的 8888 端口直接复用，不再出现第二套登录。
- 视觉统一：`docker/nginx/conf.d/default.conf` 向 Coze 页面注入主题样式与桥接脚本（`docker/nginx/theme/`），覆盖配色、字体、卡片与按钮，不修改 Coze 功能逻辑。
- 关联方式：在 `/studio/agent` 粘贴智能体地址（`…/space/<空间>/bot/<bot_id>`）或 `bot_id`，作品页即由服务端代理对话。
- 模型在 `D:\projects\coze-studio\docker\.env` 的 `MODEL_*` 中配置；没有模型 Key 时界面能打开，但智能体无法真正对话。
- 修改主题后执行 `docker compose up -d coze-web` 重新加载；正式对外使用时，不要直接暴露 8888 端口，需要加 HTTPS、访问控制和账号打通。

## 检查与测试

```powershell
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
```

浏览器测试使用已安装的Edge无头模式，自动在3001端口启动独立测试服务，并创建独立的 `data/e2e-*` 数据库，不污染日常预览。测试需要允许本地网络和浏览器子进程运行。无Edge环境需调整Playwright浏览器配置。

Windows 上若 Turbopack 报创建依赖链接失败（os error 5），先执行 `npm run clean` 删除 `.next` 再重试；通常是旧的 `.next` 目录权限异常，不需要关闭系统权限检查或放宽 ACL。

## 数据、备份与隐私

本地数据在 `data/platform`；运行记录包含任务输入与输出，不用于真实私人内容。导入的文件在浏览器转成文本后随任务发送，原始文件不另存。

先停止开发服务再运行 `npm run backup`。PGlite数据目录不可由多个独立进程同时打开。备份位于backups，恢复操作见 `docs/OPERATIONS.md`。

正式留存与自动清理策略、对象存储、外部副作用工具、费用Token计量、真实邮件认证均待正式集成。调用额度目前按尝试次数计，失败尝试也计入；不冒充实际模型费用。

## 文档

- `docs/DECISIONS.md`：技术与范围决策。
- `docs/PROGRESS.md`：交付与后续事项。
- `docs/ACCEPTANCE.md`：实际验证结果。
- `docs/OPERATIONS.md`：运行、备份与正式化路线。

原始活动与平台规划在上级 `无穹智能体大赛方案/`。新增代码未修改sources参考资料。

## 单个真实智能体接入 Dify

详见 [Dify 接入指南](docs/DIFY-接入指南.md)。支持本机演示身份 + 指定作品真实对话；配置后执行 `npm run dify:check`。新增接入契约测试包含在 `npm test` 中，网页联调运行 `npm run test:dify:e2e`（本地测试上游，不调用真实模型）。
