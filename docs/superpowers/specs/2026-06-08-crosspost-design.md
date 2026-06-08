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
- 平台实时预览：右侧面板可切换目标平台预览，纯前端渲染（各适配器暴露前端渲染函数，不走后端）
- 平台差异提示：对不支持的功能（如微信公众号不支持代码高亮）在编辑时标注警告图标

### 1.2 渲染引擎

Markdown → 各平台原生格式的转换层：

| 平台 | 输出格式 | 特殊处理 | 渲染位置 |
|---|---|---|---|
| 微信公众号 | HTML 富文本（内联 CSS） | 代码块→截图/高亮文本，公式→图片 | 前端预览，后端需上传图片 |
| 知乎 | Markdown（原生支持） | 直接透传，需处理知乎特有的引用块语法 | 前端直接预览 |
| 微博 | 纯文本 + 长文图片 | 截取 140 字摘要 + 全文生成图片卡片 | 后端生成图片 |
| CSDN | Markdown（GFM） | 基本透传 | 前端直接预览 |
| 掘金 | Markdown（GFM） | 基本透传，注意掘金草稿 API 字段差异 | 前端直接预览 |

每个适配器暴露能力白名单：

```typescript
interface AdapterCapabilities {
  supportsCodeHighlight: boolean;
  supportsMath: boolean;
  supportsMermaid: boolean;
  supportsTables: boolean;
  maxImageWidth: number;
}
```

渲染引擎根据白名单自动降级：不支持的功能转图片、表格转截图。

### 1.3 发布引擎

- 发布前进行全量检查（所有平台登录态、必填字段、图片上传状态）
- 支持定时发布（后期引入，初期仅即时发布）
- 发布失败自动重试（最多 3 次，指数退避）
- 发布状态追踪：草稿中 → 排队中 → 发布中 → 已发布 / 部分失败 / 失败
- **实时进度推送**：通过 SSE（Server-Sent Events）向前端推送每个平台的发布进度（开始转换 → 上传图片 → 提交平台 → 完成/失败）
- 后期引入 BullMQ + Redis 实现任务队列（初期用内存队列）

### 1.4 平台适配器

核心类型定义：

```typescript
// 登录凭证（平台特定，由各适配器自行解析）
interface Credentials {
  type: "cookie" | "qrcode" | "password";
  data: Record<string, string>;
}

// 登录会话
interface Session {
  platformId: string;
  cookies?: string;          // Cookie JSON（API 类平台）
  browserState?: string;     // Playwright storageState（浏览器类平台）
  expiresAt: string;         // ISO 8601
}

// 待发布文章
interface Article {
  id: string;
  title: string;
  content: string;           // Markdown 原文
  platformContent: string;   // 已转换的平台格式
  tags?: string[];
  coverImage?: string;       // 封面图 URL
}

// 发布结果
interface PublishResult {
  success: boolean;
  url?: string;              // 发布后的公开链接
  error?: string;
  platformId: string;
}

// 前端预览函数（纯前端，无副作用）
type PreviewRenderer = (markdown: string, element: HTMLElement) => void;
```

统一适配器接口：

```typescript
interface PlatformAdapter {
  readonly platformId: string;
  readonly platformName: string;
  readonly capabilities: AdapterCapabilities;
  readonly previewRenderer: PreviewRenderer;  // 前端渲染函数

  // 图片渲染工具（前端用）—— 渲染引擎降级用
  renderFallbackImage(markdown: string): Promise<Buffer>;

  // 后端方法
  login(credentials: Credentials): Promise<Session>;
  validateSession(session: Session): Promise<boolean>;
  publish(session: Session, article: Article, onProgress?: (progress: PublishProgress) => void): Promise<PublishResult>;
  uploadImage(session: Session, file: Buffer): Promise<string>;
}

// 发布进度事件
interface PublishProgress {
  phase: "converting" | "uploading_images" | "submitting" | "done";
  message: string;
  percent: number;
}
```

实现策略：

| 类型 | 平台 | 技术路线 |
|---|---|---|
| API 原生 | 掘金、CSDN | HTTP API + Cookie 持久化 |
| 混合 | 知乎 | 优先 API，失效时切 Playwright |
| 浏览器自动化 | 微信公众号、微博 | Playwright 模拟操作 |

**Playwright 生命周期**：

- 后端启动时预热一个浏览器实例（单例），全局复用
- 适配器在 `publish()` 中通过浏览器实例创建独立 context（隔离 Cookie）
- `validateSession()` 用轻量请求检查，不启动浏览器
- 浏览器进程随服务关闭而退出
- 不使用 `getPreview()` 走浏览器——预览走前端 `previewRenderer`

### 1.5 文章管理

- **草稿系统**：自动保存，版本历史
- **发布记录**：平台 × 文章矩阵，URL、发布时间、状态
- **跨平台关联**：同一篇文章在不同平台的对应关系
- **标签 & 分类**：按平台独立管理

---

## 2. 技术栈

| 层 | 选择 | 版本 |
|---|---|---|
| 前端框架 | React 18 + TypeScript | ^18 |
| Markdown 编辑器 | Milkdown | ^7 |
| UI 组件 | Tailwind CSS + shadcn/ui | tailwind ^3 |
| 后端运行时 | Node.js + TypeScript | >=20 LTS |
| Web 框架 | Hono | ^4 |
| 数据库 | SQLite (better-sqlite3) | latest |
| ORM | Drizzle ORM | latest |
| 浏览器自动化 | Playwright | latest |
| 实时推送 | SSE（Hono 原生 stream） | — |
| 构建工具（前端） | Vite | ^5 |
| 包管理 | pnpm workspace | latest |
| 部署 | Docker | — |

---

## 3. 项目结构

```
crosspost/
├── packages/
│   ├── web/                 # React 前端
│   │   ├── src/
│   │   │   ├── editor/      # Markdown 编辑器 + 工具栏
│   │   │   ├── preview/     # 各平台预览面板（纯前端渲染）
│   │   │   ├── dashboard/   # 文章管理 & 发布历史
│   │   │   ├── settings/    # 平台账号配置
│   │   │   ├── components/  # 通用 UI 组件
│   │   │   └── lib/         # 工具函数
│   │   ├── index.html
│   │   └── vite.config.ts
│   ├── server/              # Hono 后端 API
│   │   ├── src/
│   │   │   ├── routes/      # REST API 路由
│   │   │   ├── services/    # 业务逻辑层
│   │   │   ├── db/          # Drizzle schema & 查询
│   │   │   ├── middleware/  # 认证、错误处理
│   │   │   └── index.ts     # 入口
│   │   └── drizzle.config.ts
│   └── adapters/            # 平台适配器包
│       ├── core/            # 接口定义 & 类型（Credentials, Session, Article, etc.）
│       ├── wechat/          # 微信公众号适配器
│       ├── zhihu/           # 知乎适配器
│       ├── weibo/           # 微博适配器
│       ├── csdn/            # CSDN 适配器
│       └── juejin/          # 掘金适配器
├── docker-compose.yml
├── Dockerfile
├── pnpm-workspace.yaml
├── package.json
└── docs/
    └── superpowers/
        └── specs/
```

---

## 4. 数据库设计

### articles（文章主表）
| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (UUID) | 主键 |
| title | TEXT | 文章标题 |
| content | TEXT | Markdown 原文 |
| status | TEXT | draft / published |
| created_at | TEXT | |
| updated_at | TEXT | |

### article_platforms（发布记录）
| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (UUID) | 主键 |
| article_id | TEXT | 关联 articles.id |
| platform_id | TEXT | 平台标识 |
| platform_content | TEXT | 转换后的平台内容 |
| publish_url | TEXT | 发布后的公开链接 |
| status | TEXT | pending / publishing / published / failed |
| error_message | TEXT | 失败原因 |
| published_at | TEXT | |
| created_at | TEXT | |

### platform_sessions（平台登录态）
| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (UUID) | 主键 |
| platform_id | TEXT | 平台标识 |
| cookies | TEXT (JSON) | Cookie 序列化（API 类平台） |
| browser_state | TEXT (JSON) | Playwright storageState（浏览器类平台） |
| expires_at | TEXT | 过期时间 |
| created_at | TEXT | |

### images（图片管理）
| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (UUID) | 主键 |
| article_id | TEXT | 关联文章 |
| local_path | TEXT | 本地文件路径 |
| uploaded_urls | TEXT (JSON) | { platform_id: url } |
| created_at | TEXT | |

---

## 5. API 设计

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/articles | 文章列表 |
| POST | /api/articles | 创建文章 |
| GET | /api/articles/:id | 文章详情 |
| PUT | /api/articles/:id | 更新文章 |
| DELETE | /api/articles/:id | 删除文章 |
| POST | /api/articles/:id/publish | 发布到指定平台 |
| GET | /api/articles/:id/publish/stream | SSE 实时进度流 |
| GET | /api/articles/:id/platforms | 查询各平台发布状态 |
| POST | /api/images/upload | 上传图片 |
| POST | /api/platforms/:platform/auth | 平台登录 |
| GET | /api/platforms/:platform/status | 检查登录态 |
| GET | /api/platforms | 列出支持的平台及能力 |

---

## 6. 发布流程

```
用户点击发布 → 选择目标平台
  → 渲染引擎转换 Markdown → 平台格式
  → 预处理（上传图片、检查登录态）
  → 前端建立 SSE 连接 → GET /api/articles/:id/publish/stream
  → 后端逐个平台调用 adapter.publish(onProgress)
  → onProgress 回调通过 SSE 推送到前端（phase + message + percent）
  → 记录发布结果到 article_platforms
  → SSE 推送最终摘要 → 关闭连接
```

---

## 7. 不做的（v0.1 范围外）

- 多用户/租户系统（初期单用户）
- 移动端适配（先做桌面 Web）
- 图片 CDN（图片存本地）
- 定时发布（先做即时发布）
- 数据分析（阅读量/点赞统计）
- AI 辅助写作
- 团队协作

---

## 8. 里程碑

| 里程碑 | 内容 |
|---|---|
| M1 - 骨架 | pnpm workspace + React + Hono + SQLite 搭起来，编辑器能写 Markdown |
| M2 - 渲染 | 渲染引擎实现，前端预览微信公众号和知乎效果 |
| M3 - 发布（知乎） | 知乎适配器（混合路线：API 优先 + Playwright 降级），端到端发布 |
| M4 - 发布（公众号） | 微信公众号适配器（Playwright），浏览器自动化发布 + SSE 进度推送 |
| M5 - 扩展 | CSDN、掘金、微博适配器 |
| M6 - 完善 | 草稿管理、发布历史、错误重试、Docker 部署 |
