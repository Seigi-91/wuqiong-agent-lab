# Coze Studio 站内智能体接入说明

> 站内智能体统一使用本机自部署的 Coze Studio。学生不需要另配模型 API，也不需要把作品做成外部链接。

## 1. 学生侧

1. 创作工作台新建作品，体验方式固定为「Coze 智能体」。
2. 点「打开 Coze 工作台」进入 `/studio/coze`；本站账号已自动登录，不需要再注册或登录。
3. 在工作台创建并调试智能体，复制地址栏 `…/space/<空间>/bot/<bot_id>`。
4. 回到 `/studio/agent`，选择作品，粘贴链接或 `bot_id`，保存关联。
5. 提交审核；管理员发布并冻结后，同学在作品页直接对话与评分。

## 2. 关联规则

- 支持粘贴工作台链接，或直接填数字 `bot_id`。
- 只接受 `COZE_STUDIO_URL` 的主机名，以及 `www.coze.cn`、`coze.cn`、`www.coze.com`、`coze.com`。
- 拒绝登录页、控制台、带账号密码或非 http(s) 的地址。
- 关联记录见 `coze_bots`；一个作品只保留一个当前 `bot_id`。

## 3. 管理员侧

1. 「作品审核」查看提交资料；打开作者关联的智能体实际对话测试。
2. 通过并发布后，系统写入 `targets`，作品进入广场。
3. 冻结时再次校验 `bot_id`；未关联不能冻结。
4. 历史外部链接作品的链接核验流程保留，但只用于旧数据。

## 4. 对话链路

- 作品页 → `/api/agent/chat` → 服务端用**作者**的 Coze 身份登录（影子账号，密码由 `COZE_SSO_SECRET` 派生）→ `POST /api/conversation/chat`。
- 聚合 SSE 中的 `answer` 文本后返回，并写入 `agent_chats`，评分流程不变。
- 使用作者身份是为了让未发布的草稿智能体也能被体验者调用；体验者不需要拥有该智能体权限。
- 若作者解绑或 Coze 不可用，接口返回明确中文提示，不降级为规则演示。
- 对话要求 Coze 侧已配置可用模型（`docker/.env` 的 `MODEL_*`），否则智能体无法真正回答。

## 5. 历史能力（只读兼容）

- `builtin-agent`：人设 + 模型 API（`agent_connections`），旧作品可继续查看，但不再作为新建选项。
- `coze-agent` / `agentverse-link`：外部链接体验，仅历史作品。
- `/studio/model-api`、`/studio/build` 已重定向到 `/studio/agent`。

## 6. 验收命令

```bash
npm run typecheck
npm test
npm run build
```

端到端测试中的外部网页由测试拦截提供合成内容，不使用真实 Coze 账号。

## 7. 自部署 Coze Studio（本机，已与本站打通）

本机 Coze Studio 位于 `D:\projects\coze-studio`，Web 入口 `http://localhost:8888`，本站工作台为 `/studio/coze`。

启动命令：

```powershell
$env:PATH='C:\Program Files\Docker\Docker\resources\bin;'+$env:PATH
cd D:\projects\coze-studio\docker
docker compose --env-file .env -f docker-compose.yml -f docker-compose.override.yml up -d
```

依赖：Docker Desktop + WSL2。Compose 包含 MySQL、Redis、Elasticsearch、MinIO、Milvus、NSQ、`coze-server` 与 `coze-web`。

### 7.1 账号打通（SSO）

- 本站登录后访问 `/studio/coze`，服务端路由 `/api/coze/session` 会用「`<用户ID>@wuqiong.local` + HMAC 派生密码」自动在 Coze 注册或登录影子账号。
- 登录态 `session_key` 写入 `localhost` 的 host-only Cookie，端口无关，Coze 的 8888 可直接读取，因此进入工作台不会再看到 Coze 登录页。
- 影子密码由 `COZE_SSO_SECRET`（缺省时依次使用 `CREDENTIAL_ENCRYPTION_KEY`、`AUTH_SECRET`）派生。更换该密钥会导致已有影子账号无法登录，需要清理 `coze_accounts` 或重建 Coze 数据。
- 账号映射记录在 `coze_accounts`（`user_id`、`coze_email`、`coze_user_id`、`last_login_at`）。会话在进程内缓存 10 分钟。
- Coze 登录态失效时，桥接脚本会通知本站自动重走一次单点登录（`?force=1`）。

### 7.2 视觉统一（主题注入）

- 不 fork Coze 前端。`docker/nginx/conf.d/default.conf` 在 `location /` 中通过 `sub_filter` 向页面注入 `/__wq/theme.css` 与 `/__wq/bridge.js`。
- 主题样式位于 `docker/nginx/theme/wuqiong.css`：覆盖 Coze 的设计令牌（背景、文字、品牌色、描边、圆角、阴影），使其与本站的纸张底色、墨绿主色一致；不修改任何功能逻辑。
- 桥接脚本 `docker/nginx/theme/bridge.js` 通过 `postMessage` 把 Coze 内部路由同步给本站工作台，并在登录态失效时触发重新登录。
- `docker-compose.yml` 的 `coze-web` 增加了 `./nginx/theme:/etc/nginx/theme:ro` 挂载。修改主题后执行 `docker compose up -d coze-web` 重新加载。
- 页面外壳由本站提供（站点导航 + 工作台栏），Coze 以整页工作区呈现，不再是带边框的「生硬 iframe」。

### 7.3 站内智能体统一为 Coze

- 新建作品固定 `runtime=coze-studio`，不再提供「站内轻量智能体 / Coze 外部链接」二选一；历史 `builtin-agent`、`coze-agent`、`agentverse-link` 作品只读兼容。
- 作者在 `/studio/coze` 创建工作台智能体，在 `/studio/agent` 粘贴智能体链接或 `bot_id` 完成关联：
  - `GET /api/projects/:id/coze-bot` 返回当前关联与工作台地址。
  - `PUT /api/projects/:id/coze-bot` 接收 `{ref}`（链接或 bot_id）或 `{clear:true}`；只接受本站 Coze 主机或 coze.cn / coze.com。
  - 关联记录写入 `coze_bots(project_id, bot_id, workspace_id, source_url, linked_by)`。
- 作品详情页的对话走 `/api/agent/chat`：服务端用**作者**的 Coze 身份（`linked_by` + 确定性影子密码）登录并调用 `/api/conversation/chat`，聚合 SSE 后返回文本。这样体验者不需要拥有该智能体的权限。
- 提交审核、管理员通过、冻结都会校验 `coze_bots.bot_id`；未关联不能进入评审。
- 旧 `/studio/model-api`、`/studio/build` 已重定向到 `/studio/agent`，模型 API 配置不再作为学生可选路线。

已知限制：

- MinIO 官方 Docker Hub 仓库已移除，`docker-compose.override.yml` 使用 `bitnamilegacy/minio:2025.7.23`，并把 `mc` 链接到 `/usr/bin/mc`。
- iframe 依赖同站 Cookie；若浏览器拦截第三方 Cookie，或 Coze 后续加上 `X-Frame-Options`，需要改为新窗口打开，或反向代理到本站同源路径。
- 首次启动要初始化 MySQL/Elasticsearch/向量库，页面可能等待数分钟。
- `docker/.env` 里的 `MODEL_*` 未配置有效 Key 时，只能搭建和编辑，无法真正对话。
- 空工作区首次打开时 Coze 会请求尚未创建的 `project_draft` 索引并返回 500；创建第一个智能体后该索引自动生成，属上游行为，不影响创建流程。
