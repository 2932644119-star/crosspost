# Crosspost — 设计文档

> 版本: v0.1 | 日期: 2026-06-08 | 状态: 草案

## 概述

Crosspost 是一个开源的国内多平台内容分发工具。用户在 Web 编辑器中编写 Markdown，工具自动适配各平台格式，一键发布到微信公众号、知乎、微博、CSDN、掘金等平台。

**目标用户**：国内内容创作者（技术博主、自媒体运营），需要一次写作、多平台分发。

**核心价值**：消除平台格式差异带来的重复劳动，保存完整发布历史。

---

## 1. 核心模块

### 1.1 Markdown 编辑器

基于 Milkdown（React + TypeScript），扩展以下能力：

- 标准 Markdown 编辑：标题、粗体、斜体、代码块、表格、图片、数学公式（KaTeX）、Mermaid 图表
- 平台实时预览：右侧面板可切换目标平台预览，纯前端渲染，通过 `previewRegistry` 按 platformId 查找对应 `PreviewRenderer`
- 平台差异提示：对不支持的功能（如微信公众号不支持代码高亮）在编辑时标注警告图标

### 1.2 渲染引擎

Markdown → 各平台原生格式的转换层。**渲染引擎是转换逻辑的集中地**，从各适配器的 `capabilities` 读取该平台的能力白名单，据此决定转换策略。

渲染引擎只负责**文本格式转换**（MD→HTML / MD→MD 透传），不处理图片上传。图片上传属于平台特定操作，由适配器在 `publish()` 阶段完成。

| 平台 | 输出格式 | 降级处理 | 预览 |
|---|---|---|---|
| 微信公众号 | HTML 富文本（内联 CSS，`<img>` 保留本地路径） | 代码块→截图，公式→图片 | 前端 HTML 预览 |
| 知乎 | Markdown（原生支持） | 直接透传 | 前端 Markdown 预览 |
| 微博 | 纯文本 + 长文图片 | 截取 140 字摘要 + 全文生成图片卡片 | 后端生成预览图 |
| CSDN | Markdown（GFM） | 基本透传 | 前端 Markdown 预览 |
| 掘金 | Markdown（GFM） | 基本透传，注意掘金草稿 API 字段差异 | 前端 Markdown 预览 |

转换规则由 `AdapterCapabilities` 驱动：对不支持的语法，渲染引擎先将该片段渲染为 HTML，再调用 `adapter.renderFallbackImage(htmlFragment, type)` 生成图片替换。

- `supportsCodeHighlight === false` → 代码块 HTML → `renderFallbackImage(html, "code")`
- `supportsMath === false` → KaTeX HTML → `renderFallbackImage(html, "math")`
- `supportsTables === false` → 表格 HTML → `renderFallbackImage(html, "table")`
- `supportsMermaid === false` → Mermaid 图表 → `renderFallbackImage(html, "mermaid")`
- `maxImageWidth` → 缩放内嵌图片至该宽度

> `renderFallbackImage` 内部通过 Playwright 将 HTML 渲染为截图，因此依赖浏览器单例。该调用不涉及平台登录态，仅做通用截图。

转换在发布时按需执行：每个目标平台独立调用渲染引擎，生成该平台的 `platformContent`。转换失败时该平台标记 `status=failed`，不影响其他平台。

### 1.3 发布引擎

- 发布前全量检查（所有目标平台登录态、必填字段）
- 每次发布生成唯一 `publishId`（UUID），用于 SSE 流隔离
- 支持定时发布（后期引入，初期仅即时发布）
- 发布失败自动重试（最多 3 次，指数退避）
- 发布状态追踪：pending → converting → publishing → published / failed
- **实时进度推送**：通过 SSE 向前端推送每个平台的发布进度
- **SSE 断开恢复**：前端可通过 `GET /api/articles/:id/platforms` 轮询兜底
- **独立发布**：各平台发布互不影响，一个失败不影响其他
- **SSE 心跳**：每 15 秒发送 `:keepalive` 注释行，防止代理超时断开
- 后期引入 BullMQ + Redis 实现任务队列（初期用内存队列）

### 1.4 平台适配器

**平台标识约定**（kebab-case）：

| platformId | 平台 |
|---|---|
| `wechat` | 微信公众号 |
| `zhihu` | 知乎 |
| `weibo` | 微博 |
| `csdn` | CSDN |
| `juejin` | 掘金 |

**适配器发现**：服务端通过 `adapters/` 目录下的静态注册表加载适配器（`server/src/services/adapter-registry.ts` 维护 `Map<platformId, PlatformAdapter>`），非动态扫描。

**核心类型定义**：

```typescript
// 登录凭证（平台特定，由各适配器自行解析）
interface Credentials {
  type: "cookie" | "qrcode" | "password";
  data: Record<string, string>;
}

// 登录会话
interface Session {
  platformId: string;
  cookies?: string;             // Cookie JSON（API 类平台）
  browserState?: string;        // Playwright storageState（浏览器类平台）
  expiresAt: string;            // ISO 8601
}

// 发布输入——渲染引擎转换后传给适配器
interface PublishInput {
  title: string;
  platformContent: string;      // 渲染引擎已转换的平台格式
  tags?: string[];
  coverImage?: string;          // 封面图本地路径（适配器在 upload_images 阶段上传）
}

// 发布结果
interface PublishResult {
  success: boolean;
  url?: string;                 // 发布后的公开链接
  error?: string;
  platformId: string;
}

// 发布进度事件（通过 SSE 推送，JSON 序列化后作为 SSE data）
interface PublishProgress {
  publishId: string;
  platformId: string;
  phase: "converting" | "uploading_images" | "submitting" | "done" | "error";
  message: string;
  percent: number;
}

// 降级图片类型
type FallbackType = "code" | "math" | "table" | "mermaid";

// 前端预览函数签名（浏览器环境，同步渲染到 DOM）
type PreviewRenderer = (markdown: string, container: HTMLElement) => void;
```

**适配器包结构**（每个平台一个目录）：

```
adapters/wechat/
├── index.ts           # PlatformAdapter 实现（Node.js）
├── preview.ts         # PreviewRenderer 实现（纯浏览器兼容，零 Node 依赖）
├── types.ts           # 平台特有类型
└── utils.ts           # 平台特有工具函数
```

**统一适配器接口**：

```typescript
interface PlatformAdapter {
  readonly platformId: string;
  readonly platformName: string;
  readonly capabilities: AdapterCapabilities;

  // 前端方法（由 preview.ts 单独导出）
  // previewRenderer: PreviewRenderer;

  // 后端方法（Node.js 环境）
  renderFallbackImage(htmlFragment: string, type: FallbackType): Promise<Buffer>;
  login(credentials: Credentials): Promise<Session>;
  validateSession(session: Session): Promise<boolean>;
  publish(session: Session, input: PublishInput, onProgress?: (p: PublishProgress) => void): Promise<PublishResult>;
  uploadImage(session: Session, file: Buffer): Promise<string>;
}
```

**实现策略**：

| 类型 | 平台 | 技术路线 |
|---|---|---|
| API 原生 | 掘金、CSDN | HTTP API + Cookie 持久化 |
| 混合 | 知乎 | 优先 API，失效时切 Playwright |
| 浏览器自动化 | 微信公众号、微博 | Playwright 模拟操作 |

**Playwright 生命周期**：

- 后端启动时在 `server/src/services/browser.ts` 中预热单例浏览器实例
- 适配器在 `publish()` 中通过该实例创建独立 context（隔离 Cookie/Storage）
- `renderFallbackImage` 也使用该实例（创建临时 page 截图，不需要平台登录）
- `validateSession()` 用轻量请求检查，不启动浏览器
- 浏览器进程随服务关闭而退出

**微信扫码登录流程**：

```
1. 前端 POST /api/platforms/wechat/auth → 后端
2. 后端启动 Playwright，打开微信公众平台登录页
3. 后端截取二维码图片，保存到 data/qrcode/
4. 后端返回 { qrcodeUrl: "/api/platforms/wechat/qrcode" }
5. 前端展示二维码图片
6. 后端轮询检测登录状态（页面 URL 变化 / Cookie 出现）
7. 登录成功后，保存 browserState 到 platform_sessions
8. 前端通过 GET /api/platforms/wechat/status 轮询感知登录完成，关闭二维码
```

### 1.5 文章管理

- **草稿系统**：自动保存（每次编辑 debounce 2s），版本历史
- **发布记录**：平台 × 文章矩阵，URL、发布时间、状态
- **跨平台关联**：同一篇文章在不同平台的对应关系，文章的「已发布」状态由 `article_platforms` 推导
- **标签 & 分类**：按文章独立管理

---

## 2. 技术栈

| 层 | 选择 | 版本 | 备注 |
|---|---|---|---|
| 前端框架 | React 18 + TypeScript | ^18 | |
| Markdown 编辑器 | Milkdown | ^7 | |
| UI 组件 | Tailwind CSS + shadcn/ui | tailwind ^3 | |
| 后端运行时 | Node.js + TypeScript | >=20 LTS | |
| Web 框架 | Hono | ^4 | 默认端口 3000，可通过 PORT 环境变量覆盖 |
| CORS | Hono cors 中间件 | — | 开发环境允许 localhost:5173 |
| 数据库 | SQLite (better-sqlite3) | latest | 路径 data/crosspost.db |
| ORM | Drizzle ORM | latest | 迁移命令：`pnpm --filter server db:push` |
| 浏览器自动化 | Playwright | latest | Docker 需 chromium 基础镜像 |
| 实时推送 | SSE（Hono stream） | — | 15s 心跳保活 |
| 构建（前端） | Vite | ^5 | 开发代理 /api → localhost:3000 |
| 包管理 | pnpm workspace | latest | |
| 部署 | Docker | — | 单容器，含 Node.js + Chromium |

---

## 3. 项目结构

```
crosspost/
├── data/                    # 运行时数据（gitignore）
│   ├── crosspost.db
│   ├── uploads/             # 用户上传的图片
│   └── qrcode/              # 扫码登录临时二维码
├── packages/
│   ├── web/                 # React 前端（Vite，端口 5173）
│   │   ├── src/
│   │   │   ├── editor/      # Markdown 编辑器 + 工具栏
│   │   │   ├── preview/     # 平台预览面板 + previewRegistry
│   │   │   ├── dashboard/   # 文章管理 & 发布历史
│   │   │   ├── settings/    # 平台账号配置（含扫码登录 UI）
│   │   │   ├── components/  # 通用 UI 组件
│   │   │   └── lib/         # 工具函数、API 客户端
│   │   ├── index.html
│   │   └── vite.config.ts   # @adapters alias + /api proxy → :3000
│   ├── server/              # Hono 后端 API（端口 3000，可配置）
│   │   ├── src/
│   │   │   ├── routes/      # REST API 路由
│   │   │   ├── services/
│   │   │   │   ├── renderer.ts           # 渲染引擎
│   │   │   │   ├── publisher.ts          # 发布编排器（SSE 流管理）
│   │   │   │   ├── adapter-registry.ts   # 适配器注册表
│   │   │   │   └── browser.ts            # Playwright 单例
│   │   │   ├── db/          # Drizzle schema & 查询
│   │   │   ├── middleware/  # cors、错误处理
│   │   │   └── index.ts     # 入口
│   │   └── drizzle.config.ts
│   └── adapters/            # 平台适配器包
│       ├── core/            # 接口定义 & 类型
│       ├── wechat/          # 微信公众号适配器
│       ├── zhihu/           # 知乎适配器
│       ├── weibo/           # 微博适配器
│       ├── csdn/            # CSDN 适配器
│       └── juejin/          # 掘金适配器
├── .env.example             # PORT=3000, DATABASE_PATH=./data/crosspost.db
├── docker-compose.yml       # Chromium 基础镜像
├── Dockerfile
├── pnpm-workspace.yaml
├── package.json             # workspace scripts: dev, build, start
└── docs/
```

---

## 4. 数据库设计

### articles（文章主表）
| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (UUID) | 主键 |
| title | TEXT | 文章标题 |
| content | TEXT | Markdown 原文 |
| tags | TEXT (JSON) | 标签数组 |
| created_at | TEXT | |
| updated_at | TEXT | |

### article_platforms（发布记录）
| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (UUID) | 主键 |
| article_id | TEXT | 关联 articles.id |
| publish_id | TEXT (UUID) | 发布批次 ID |
| platform_id | TEXT | 平台标识 |
| platform_content | TEXT | 转换后的平台格式 |
| publish_url | TEXT | 发布后的公开链接 |
| status | TEXT | pending / converting / publishing / published / failed |
| error_message | TEXT | 失败原因 |
| published_at | TEXT | |
| created_at | TEXT | |

### platform_sessions（平台登录态）
| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (UUID) | 主键 |
| platform_id | TEXT | 平台标识 |
| cookies | TEXT (JSON) | Cookie 序列化 |
| browser_state | TEXT (JSON) | Playwright storageState |
| expires_at | TEXT | 过期时间 |
| created_at | TEXT | |

### images（图片管理）
| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (UUID) | 主键 |
| article_id | TEXT | 关联文章，可空 |
| local_path | TEXT | 本地文件路径（相对 data/uploads/） |
| uploaded_urls | TEXT (JSON) | { platform_id: url } |
| created_at | TEXT | |

---

## 5. API 设计

| 方法 | 路径 | 请求体 | 响应 | 说明 |
|---|---|---|---|---|
| GET | /api/articles | — | `{ articles: [{ id, title, tags, platformStatuses: { wechat: "published", zhihu: null }, created_at, updated_at }] }` | 文章列表 |
| POST | /api/articles | `{ title, content, tags? }` | `{ id, title, ... }` | 创建文章 |
| GET | /api/articles/:id | — | `{ id, title, content, tags, platformStatuses, ... }` | 文章详情 |
| PUT | /api/articles/:id | `{ title?, content?, tags? }` | `{ id, ... }` | 更新文章 |
| DELETE | /api/articles/:id | — | `{ ok: true }` | 删除文章 |
| POST | /api/articles/:id/publish | `{ platforms: string[] }` | `{ ok: true, publishId }` | 发布到指定平台 |
| GET | /api/articles/:id/publish/stream | `?publishId=xxx` | SSE 流 | SSE 实时进度 |
| GET | /api/articles/:id/platforms | — | `{ platforms: [{ id, platform_id, status, publish_url, error_message, published_at }] }` | 各平台发布状态 |
| POST | /api/images/upload | `multipart/form-data` | `{ id, local_path }` | 上传图片 |
| POST | /api/platforms/:platform/auth | `{ type, data }` 或空 | `{ ok: true }` 或 `{ qrcodeUrl }` | 平台登录 |
| GET | /api/platforms/:platform/qrcode | — | 图片二进制 | 扫码登录二维码 |
| GET | /api/platforms/:platform/status | — | `{ isLoggedIn: boolean, expiresAt }` | 检查登录态 |
| POST | /api/platforms/:platform/preview | `{ content: string }` | `{ imageUrl: string }` | 后端生成预览图 |
| GET | /api/platforms | — | `{ platforms: [{ id, name, capabilities, isLoggedIn }] }` | 平台列表 |

> SSE 事件格式：`data: {"publishId":"...","platformId":"wechat","phase":"uploading_images","message":"上传图片 2/5","percent":30}\n\n`，每 15 秒插入 `:keepalive\n\n`。

---

## 6. 发布流程

```
1. 用户在编辑器写完文章 → 点击「发布」
2. 前端弹出平台选择对话框 → 勾选 wechat, zhihu
3. 前端 POST /api/articles/:id/publish { platforms: ["wechat", "zhihu"] }
4. 后端生成 publishId（UUID），返回 { ok: true, publishId }
5. 前端建立 SSE: GET /api/articles/:id/publish/stream?publishId=xxx
6. 渲染引擎并行转换（每平台独立，含 renderFallbackImage 调用）
   - 成功：platformContent → 存入 article_platforms（status=pending）
   - 失败：该平台 status=failed，SSE 推送 { phase: "error", message }
7. 逐个平台串行调用 adapter.publish(input, onProgress)
   串行原因：Playwright 单实例并行会冲突
   - 阶段 1（uploading_images）：
     上传封面图 coverImage（如有）
     遍历 platformContent 中的 <img>，uploadImage() 上传到平台
     替换 platformContent 中的本地路径为平台 URL
     SSE: { phase: "uploading_images", percent: 0-50 }
   - 阶段 2（submitting）：
     提交最终 platformContent 到平台
     SSE: { phase: "submitting", percent: 50-100 }
8. 每个平台完成/失败 → 更新 article_platforms.status + publish_url + published_at
9. 全部完成 → SSE: { phase: "done", summary: [PublishResult, ...] } → 关闭
```

> SSE 意外断开时，前端轮询 `GET /api/articles/:id/platforms` 恢复状态。

---

## 7. 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `3000` | 服务端端口 |
| `DATABASE_PATH` | `./data/crosspost.db` | SQLite 路径 |
| `UPLOAD_DIR` | `./data/uploads` | 图片上传目录 |
| `CORS_ORIGIN` | `http://localhost:5173` | 允许的前端来源 |

---

## 8. 不做的（v0.1 范围外）

- 多用户/租户系统
- 移动端适配
- 图片 CDN
- 定时发布
- 数据分析
- AI 辅助写作
- 团队协作
- 历史版本 diff / 回滚

---

## 9. 里程碑

| 里程碑 | 内容 |
|---|---|
| M1 - 骨架 | pnpm workspace + Vite + Hono(:3000) + SQLite + Playwright 单例 + .env |
| M2 - 渲染 | 渲染引擎 + previewRegistry，前端预览微信公众号和知乎 |
| M3 - 发布（知乎） | 知乎适配器 + adapter-registry + SSE publishId 流 |
| M4 - 发布（公众号） | 公众号适配器（Playwright）+ 扫码登录 + 封面/图片上传 + SSE |
| M5 - 扩展 | CSDN、掘金、微博适配器 + 后端预览图 API |
| M6 - 完善 | 草稿自动保存、发布历史、错误重试、Docker + Chromium |
