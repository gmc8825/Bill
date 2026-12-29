# Bill · 云端记账本

基于原版 Bill 记账页面改造的云端多账号版本。

## 项目结构

- 根目录：GitHub Pages 静态前端，保留原有记账、分类、明细、月度统计和 Excel 导出。
- `server/Bill.Api`：ASP.NET Core 10 API，负责注册登录、会话校验、账单和期初余额。
- PostgreSQL：云端保存用户和账本数据。每个接口都按当前登录用户隔离数据。

## 部署前配置

### 1. PostgreSQL

在 Supabase 创建 PostgreSQL 项目，获取数据库连接 URI。数据库密码不要写入 GitHub 仓库。

### 2. Render API

使用 Render 创建 Docker Web Service，将 **Root Directory** 设置为 `server`，Dockerfile 路径填写 `Bill.Api/Dockerfile`。设置环境变量：

- `DATABASE_URL`：Supabase PostgreSQL 连接 URI。
- `JWT_SECRET`：至少 32 字节的随机长密钥。
- `FRONTEND_ORIGIN`：`https://gmc8825.github.io`

部署完成后，打开 Render 服务的 `/api/health`，确认返回 `{"status":"ok"}`。

### 3. 连接前端

编辑根目录 `index.html`，将 `API_BASE` 的占位地址替换为实际 Render 服务地址（不要在末尾加斜杠），再提交到 GitHub Pages 分支。

## 重要说明

- 登录采用 30 天 Bearer Token，保存在浏览器本地存储中，避免 GitHub Pages 与 Render 跨站 Cookie 被浏览器拦截。
- 新设备登录会立即使旧设备令牌失效；旧设备约每 15 秒检测并提示退出。
- 离线账单保存会在当前浏览器暂存，联网后自动重试。客户端生成账单 ID，避免网络超时重试造成重复账单。
- 首次启动 API 会通过 EF Core EnsureCreated 创建数据库表。后续数据库结构升级应切换到 EF Core Migrations。
- 免费托管可能休眠或暂停，首次访问可能需要等待服务唤醒。请定期备份数据库。
- 忘记密码目前不提供找回功能。

## 本地运行 API

安装 .NET 10 SDK，并设置 `DATABASE_URL`、`JWT_SECRET`、`FRONTEND_ORIGIN` 后运行：

```bash
dotnet run --project server/Bill.Api
```

API 健康检查：`GET /api/health`。
