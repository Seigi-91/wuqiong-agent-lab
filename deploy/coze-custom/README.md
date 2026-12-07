# 工作台定制文件（Coze Studio）

把本目录的 `nginx/` 覆盖到 `coze-studio/docker/nginx/`，然后重启 `coze-web`：

```powershell
Copy-Item -Recurse -Force .\deploy\coze-custom\nginx\* D:\projects\coze-studio\docker\nginx\
docker restart coze-web
```

包含：

- `nginx/conf.d/default.conf`：把 `/__wq/` 指向主题目录，并向 HTML 注入主题资源（无需重建前端镜像）
- `nginx/theme/wuqiong.css`：米白 + 墨绿配色、Semi 组件令牌、品牌标记样式
- `nginx/theme/bridge.js`：中文界面与语言固定、去掉 Coze/扣子字样、替换左上角为「∞ 无穹」、隐藏注册入口、跨站路由与登录态桥接

同时确认 `coze-studio/docker/.env`：

```dotenv
ALLOW_REGISTRATION_EMAIL="admin@wuqiong.local"
WEB_LISTEN_ADDR="0.0.0.0:8888"
```

完整步骤与排障见 `docs/移交说明.md`。
